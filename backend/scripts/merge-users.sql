-- Слияние дублирующегося аккаунта в основной, версия для psql.
-- Повторяет scripts/merge-users.ts (включая проверки) для случаев, когда до базы
-- нельзя дотянуться Prisma-клиентом и остаётся только psql на сервере.
--
--   psql -v from=14 -v into=8 -f merge-users.sql
--
-- Вся операция в одной транзакции: при срабатывании любой проверки не применяется ничего.
-- Перед запуском на проде обязательно снять дамп.

BEGIN;

-- psql не подставляет переменные внутри $$-блока, поэтому передаём их через временную таблицу.
CREATE TEMP TABLE merge_params ON COMMIT DROP AS
  SELECT :from::int AS from_id, :into::int AS into_id;

DO $$
DECLARE
  v_from int;
  v_into int;
  v_cnt  int;
  v_list text;
BEGIN
  SELECT from_id, into_id INTO v_from, v_into FROM merge_params;
  IF v_from = v_into THEN
    RAISE EXCEPTION 'from и into совпадают';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM users WHERE id = v_from) THEN
    RAISE EXCEPTION 'Пользователь % не найден', v_from;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM users WHERE id = v_into) THEN
    RAISE EXCEPTION 'Пользователь % не найден', v_into;
  END IF;

  -- Один турнир — одно участие. Пересечение означает, что это разные люди.
  SELECT count(*), string_agg(DISTINCT p1.tournament_id::text, ', ')
    INTO v_cnt, v_list
    FROM participations p1
    JOIN participations p2 ON p2.tournament_id = p1.tournament_id
   WHERE p1.user_id = v_from AND p2.user_id = v_into;
  IF v_cnt > 0 THEN
    RAISE EXCEPTION 'Аккаунты пересекаются в турнирах: % — слияние отменено', v_list;
  END IF;

  -- Один голос на результат от пользователя.
  SELECT count(*), string_agg(DISTINCT v1.result_id::text, ', ')
    INTO v_cnt, v_list
    FROM votes v1
    JOIN votes v2 ON v2.result_id = v1.result_id
   WHERE v1.user_id = v_from AND v2.user_id = v_into;
  IF v_cnt > 0 THEN
    RAISE EXCEPTION 'Оба аккаунта голосовали за результаты: % — слияние отменено', v_list;
  END IF;
END $$;

UPDATE participations   SET user_id     = :into WHERE user_id     = :from;
UPDATE results          SET user_id     = :into WHERE user_id     = :from;
UPDATE votes            SET user_id     = :into WHERE user_id     = :from;
UPDATE achievements     SET user_id     = :into WHERE user_id     = :from;
UPDATE reports          SET reporter_id = :into WHERE reporter_id = :from;
-- Способ входа переезжает вместе с историей, иначе человек потеряет доступ.
UPDATE oauth_identities SET user_id     = :into WHERE user_id     = :from;
DELETE FROM refresh_tokens WHERE user_id = :from;

UPDATE users
   SET status     = 'deleted',
       deleted_at = now(),
       full_name  = 'Пользователь удален',
       email      = 'merged-' || :from || '-into-' || :into || '@noemail.invalid',
       avatar_url = NULL,
       city       = NULL,
       age        = NULL,
       updated_at = now()
 WHERE id = :from;

INSERT INTO audit_logs (action, resource_type, resource_id, before_json, after_json, created_at)
VALUES ('user.merge', 'user', :'from',
        json_build_object('userId', :from)::jsonb,
        json_build_object('mergedInto', :into)::jsonb,
        now());

COMMIT;
