-- Составы «Абсолюта» и «Прогресса» разделяются: это разные соревнования, и делить людей
-- в них надо по-разному. Существующие строки — это составы «Абсолюта».
ALTER TABLE "weekly_teams" ADD COLUMN "scope" VARCHAR(10) NOT NULL DEFAULT 'ABSOLUTE';

DROP INDEX IF EXISTS "weekly_teams_user_id_exercise_id_week_key_key";
DROP INDEX IF EXISTS "weekly_teams_exercise_id_week_key_idx";

CREATE UNIQUE INDEX "weekly_teams_user_id_exercise_id_week_key_scope_key"
  ON "weekly_teams" ("user_id", "exercise_id", "week_key", "scope");
CREATE INDEX "weekly_teams_exercise_id_week_key_scope_idx"
  ON "weekly_teams" ("exercise_id", "week_key", "scope");
