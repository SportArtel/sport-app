-- Отмена незавершённых турниров при переходе на недельные соревнования.
--
-- Безопасно только пока в турнире нет результатов: люди ничего не сдавали, терять нечего.
-- Если результаты появились — турнир надо не отменять, а дать ему завершиться, иначе
-- пропадут чужие подходы.
BEGIN;

DO $$
DECLARE v_cnt int;
BEGIN
  SELECT count(*) INTO v_cnt
    FROM results r
    JOIN tournaments t ON t.id = r.tournament_id
   WHERE t.status <> 'finished' AND t.deleted_at IS NULL;
  IF v_cnt > 0 THEN
    RAISE EXCEPTION 'В незавершённых турнирах есть % результат(ов) — отмена запрещена', v_cnt;
  END IF;
END $$;

-- Записи об участии удаляем: без турнира они бессмысленны.
DELETE FROM participations
 WHERE tournament_id IN (
   SELECT id FROM tournaments WHERE status <> 'finished' AND deleted_at IS NULL);

-- Сам турнир помечаем удалённым, а не стираем: строка остаётся в истории базы.
UPDATE tournaments
   SET deleted_at = now(), status = 'finished', finished_at = now()
 WHERE status <> 'finished' AND deleted_at IS NULL;

INSERT INTO audit_logs (action, resource_type, resource_id, before_json, after_json, created_at)
SELECT 'tournament.cancel', 'tournament', t.id::text,
       json_build_object('status', 'active')::jsonb,
       json_build_object('reason', 'переход на недельные соревнования')::jsonb,
       now()
  FROM tournaments t WHERE t.deleted_at >= now() - interval '1 minute';

COMMIT;
