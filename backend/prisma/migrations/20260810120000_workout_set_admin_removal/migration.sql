-- Снятие подхода администратором: мягко, с причиной и следом о том, кто снял.
--
-- Индекс по deleted_at не заводим: этот фильтр всегда идёт вместе с упражнением и датой,
-- а их уже обслуживают существующие индексы.
ALTER TABLE "workout_sets" ADD COLUMN "deleted_at" TIMESTAMPTZ;
ALTER TABLE "workout_sets" ADD COLUMN "deleted_by_id" INTEGER;
ALTER TABLE "workout_sets" ADD COLUMN "deleted_reason" VARCHAR(500);
