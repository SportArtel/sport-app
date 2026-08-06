-- Режим по умолчанию для новых турниров — подсчёт с гандикапом.
-- Отдельной миграцией: PostgreSQL не даёт использовать значение enum в той же транзакции,
-- где оно было добавлено (см. 20260804120000_handicap_scoring).
ALTER TABLE "tournaments" ALTER COLUMN "scoring_method" SET DEFAULT 'DEVIATION_SUM';
