-- Награды за недельные зачёты.
--
-- Раньше медаль была одна на турнир и означала «топ-3 по повторениям». Теперь зачётов три,
-- и золото за силу нельзя путать с золотом за прогресс: это принципиально разные достижения.
-- Поэтому у награды появилась категория.
CREATE TYPE "AchievementCategory" AS ENUM ('ABSOLUTE', 'PROGRESS', 'TEAM', 'CLUB');
ALTER TYPE "AchievementType" ADD VALUE IF NOT EXISTS 'CLUB_CUP';

-- Недельные награды не привязаны к турниру: турниров больше нет.
ALTER TABLE "achievements" ALTER COLUMN "tournament_id" DROP NOT NULL;
ALTER TABLE "achievements" ADD COLUMN "week_key"    VARCHAR(8);
ALTER TABLE "achievements" ADD COLUMN "exercise_id" INTEGER;
ALTER TABLE "achievements" ADD COLUMN "category" "AchievementCategory" NOT NULL DEFAULT 'ABSOLUTE';

-- Старые кубки — командные: проставляем им верную категорию, медали остаются ABSOLUTE.
UPDATE "achievements" SET "category" = 'TEAM' WHERE "type" = 'TEAM_CUP';

CREATE UNIQUE INDEX "achievements_user_week_exercise_type_category_key"
  ON "achievements"("user_id", "week_key", "exercise_id", "type", "category");
CREATE INDEX "achievements_week_key_exercise_id_idx" ON "achievements"("week_key", "exercise_id");

ALTER TABLE "achievements" ADD CONSTRAINT "achievements_exercise_id_fkey"
  FOREIGN KEY ("exercise_id") REFERENCES "exercises"("id") ON DELETE SET NULL ON UPDATE CASCADE;
