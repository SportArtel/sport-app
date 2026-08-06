-- AlterTable
-- IF NOT EXISTS: на проде эти колонки были добавлены напрямую (db push), минуя миграцию,
-- поэтому без защиты `prisma migrate deploy` падает с "column already exists" и блокирует
-- все последующие миграции.
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "age" INTEGER,
ADD COLUMN IF NOT EXISTS "city" VARCHAR(128);
