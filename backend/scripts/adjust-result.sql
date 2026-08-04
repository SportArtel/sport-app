-- Исправление количества повторений в уже завершённом турнире.
--
-- Правится final_repetitions, а не repetitions: отправленное участником значение остаётся
-- в истории, а в расчётах используется исправленное (см. docs/logics.md 3.5). Так виден след
-- «отправлено столько, засчитано столько», а не молчаливая подмена.
--
-- После этого обязательно пересчитать турнир — снимки победителя и счёта команд остаются
-- от старого значения:
--   npx tsx --env-file=.env scripts/recalc-tournament.ts --tournament <id> --apply
--
--   psql -v result=36 -v value=18 -v admin=5 -v reason="'текст причины'" -f adjust-result.sql

BEGIN;

UPDATE results
   SET final_repetitions = :value,
       adjusted_at       = now(),
       adjusted_by       = :admin,
       adjust_reason     = :reason
 WHERE id = :result;

INSERT INTO audit_logs (actor_user_id, action, resource_type, resource_id, before_json, after_json, created_at)
SELECT :admin, 'result.adjust', 'result', r.id::text,
       json_build_object('finalRepetitions', r.repetitions)::jsonb,
       json_build_object('finalRepetitions', r.final_repetitions, 'reason', r.adjust_reason)::jsonb,
       now()
  FROM results r WHERE r.id = :result;

COMMIT;
