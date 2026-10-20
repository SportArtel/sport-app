-- «Разное» — упражнения вне зачёта: что за упражнение и результат человек пишет словами.
ALTER TYPE "Measurement" ADD VALUE 'FREE';

ALTER TABLE "workout_sets" ADD COLUMN "free_name" VARCHAR(80);
ALTER TABLE "workout_sets" ADD COLUMN "free_result" VARCHAR(80);
