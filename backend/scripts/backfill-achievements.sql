-- Начисление наград за уже завершённые турниры, версия для psql.
--
-- Повторяет scripts/backfill-achievements.ts для случаев, когда до базы нельзя дотянуться
-- Prisma-клиентом и остаётся только psql на сервере.
--
-- Награды пишутся один раз, в момент завершения турнира (docs/logics.md 5.6), но завершение
-- по расписанию долгое время шло мимо начисления — у прошедших турниров таблица наград пустая.
--
-- Идемпотентно: ON CONFLICT DO NOTHING, повторный запуск ничего не дублирует.
--
--   psql -f backfill-achievements.sql

BEGIN;

-- Кубок — всем участникам победившей команды.
INSERT INTO achievements (user_id, tournament_id, type, awarded_at)
SELECT r.user_id, t.id, 'TEAM_CUP', COALESCE(t.finished_at, now())
  FROM tournaments t
  JOIN results r ON r.tournament_id = t.id AND r.team_id = t.winner_team_id
 WHERE t.status = 'finished' AND t.deleted_at IS NULL AND t.winner_team_id IS NOT NULL
ON CONFLICT (user_id, tournament_id, type) DO NOTHING;

-- Медали — по сырым повторениям, гандикап на личный зачёт не влияет.
-- id как второй ключ сортировки: при равных повторениях порядок должен совпадать
-- с TypeScript-версией скрипта.
INSERT INTO achievements (user_id, tournament_id, type, awarded_at)
SELECT p.user_id, p.tournament_id,
       (ARRAY['GOLD', 'SILVER', 'BRONZE'])[p.place]::"AchievementType",
       p.awarded_at
  FROM (
    SELECT r.user_id, r.tournament_id, COALESCE(t.finished_at, now()) AS awarded_at,
           row_number() OVER (PARTITION BY r.tournament_id
                              ORDER BY r.final_repetitions DESC, r.id ASC) AS place
      FROM results r
      JOIN tournaments t ON t.id = r.tournament_id
     WHERE t.status = 'finished' AND t.deleted_at IS NULL
  ) p
 WHERE p.place <= 3
ON CONFLICT (user_id, tournament_id, type) DO NOTHING;

COMMIT;
