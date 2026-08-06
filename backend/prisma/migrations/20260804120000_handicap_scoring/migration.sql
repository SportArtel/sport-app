-- Переход на автоматическое назначение команд и подсчёт с гандикапом (см. docs/logics.md 2.3-2.5)

-- Новые режимы подсчёта командного счёта
ALTER TYPE "ScoringMethod" ADD VALUE IF NOT EXISTS 'DEVIATION_SUM';
ALTER TYPE "ScoringMethod" ADD VALUE IF NOT EXISTS 'DEVIATION_AVG';

-- Снимок оценки уровня участника на момент вступления в турнир.
-- NULL/0 у участий, созданных до этой миграции: старые турниры уже завершены и не пересчитываются.
ALTER TABLE "participations" ADD COLUMN "baseline"   DECIMAL(6,2);
ALTER TABLE "participations" ADD COLUMN "baseline_n" INTEGER      NOT NULL DEFAULT 0;
ALTER TABLE "participations" ADD COLUMN "weight"     DECIMAL(4,3) NOT NULL DEFAULT 0;

-- Взвешенное отклонение результата от baseline, фиксируется при завершении турнира.
ALTER TABLE "results" ADD COLUMN "deviation" DECIMAL(7,2);

-- Снимки командного счёта, фиксируются при завершении турнира.
ALTER TABLE "teams" ADD COLUMN "expected_score" DECIMAL(8,2);
ALTER TABLE "teams" ADD COLUMN "actual_score"   DECIMAL(8,2);
ALTER TABLE "teams" ADD COLUMN "final_score"    DECIMAL(8,2);
