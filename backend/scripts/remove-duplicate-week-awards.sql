-- Снятие недельных наград, начисленных за турнирные недели.
--
-- При переходе на v3 уровень стал считаться вместе с историей турниров, и планировщик,
-- награждая «прошлую неделю», выдал недельные медали за неделю, в которой уже прошёл
-- турнир. За одни и те же результаты люди получили награды дважды, причём с разными
-- местами: Фёдор — бронзу за турнир и золото за ту же неделю.
--
-- Удаляем только те недельные награды, на чью неделю приходится завершённый турнир
-- и в которой нет ни одного записанного подхода. Награды за настоящие недельные
-- соревнования под это условие не попадают.
BEGIN;

CREATE TEMP TABLE bogus AS
SELECT a.id, a.user_id, a.week_key, a.type, a.category
  FROM achievements a
 WHERE a.week_key IS NOT NULL
   -- В этой неделе не было ни одного подхода: значит недельного соревнования не было.
   AND NOT EXISTS (
     SELECT 1 FROM workout_sets w
      WHERE w.exercise_id = a.exercise_id
        AND to_char(w.performed_on, 'IYYY-"W"IW') = a.week_key
   )
   -- Зато был турнир, за который награды уже выданы.
   AND EXISTS (
     SELECT 1 FROM tournaments t
      WHERE t.exercise_id = a.exercise_id
        AND t.status = 'finished'
        AND t.finished_at IS NOT NULL
        AND to_char(t.finished_at, 'IYYY-"W"IW') = a.week_key
   );

DO $$
DECLARE v_cnt int;
BEGIN
  SELECT count(*) INTO v_cnt FROM bogus;
  RAISE NOTICE 'Под удаление попало наград: %', v_cnt;
  IF v_cnt > 20 THEN
    RAISE EXCEPTION 'Слишком много (%) — это не похоже на разовую ошибку, разберитесь вручную', v_cnt;
  END IF;
END $$;

INSERT INTO audit_logs (action, resource_type, resource_id, before_json, after_json, created_at)
SELECT 'achievement.revoke', 'achievement', b.id::text,
       json_build_object('userId', b.user_id, 'weekKey', b.week_key,
                         'type', b.type, 'category', b.category)::jsonb,
       json_build_object('reason', 'недельная награда за турнирную неделю')::jsonb,
       now()
  FROM bogus b;

DELETE FROM achievements WHERE id IN (SELECT id FROM bogus);

COMMIT;
