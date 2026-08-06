-- Не всякое упражнение меряется повторениями: утренняя зарядка — это минуты.
-- Заставлять её считать «повторения» бессмысленно, поэтому единица стала свойством упражнения.
-- Для обеих единиц правило одинаковое: больше — лучше, в зачёт недели идёт максимум.
CREATE TYPE "Measurement" AS ENUM ('REPS', 'MINUTES');

ALTER TABLE "exercises" ADD COLUMN "measurement" "Measurement" NOT NULL DEFAULT 'REPS';
