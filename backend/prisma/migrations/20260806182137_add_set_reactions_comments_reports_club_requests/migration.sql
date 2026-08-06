-- CreateEnum
CREATE TYPE "ReactionType" AS ENUM ('LIKE', 'WEAK');

-- CreateEnum
CREATE TYPE "ClubRequestStatus" AS ENUM ('pending', 'approved', 'rejected');

-- CreateTable
CREATE TABLE "set_reactions" (
    "id" SERIAL NOT NULL,
    "set_id" INTEGER NOT NULL,
    "user_id" INTEGER NOT NULL,
    "type" "ReactionType" NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "set_reactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "set_comments" (
    "id" SERIAL NOT NULL,
    "set_id" INTEGER NOT NULL,
    "user_id" INTEGER NOT NULL,
    "text" VARCHAR(500) NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    "deleted_at" TIMESTAMPTZ,

    CONSTRAINT "set_comments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "set_reports" (
    "id" SERIAL NOT NULL,
    "set_id" INTEGER NOT NULL,
    "reporter_id" INTEGER,
    "reason_code" VARCHAR(50) NOT NULL,
    "comment" TEXT,
    "status" "ReportStatus" NOT NULL DEFAULT 'pending',
    "reviewed_at" TIMESTAMPTZ,
    "reviewed_by" INTEGER,
    "resolution" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "set_reports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "club_requests" (
    "id" SERIAL NOT NULL,
    "user_id" INTEGER NOT NULL,
    "name" VARCHAR(64) NOT NULL,
    "description" TEXT,
    "city" VARCHAR(128),
    "links_json" JSONB,
    "status" "ClubRequestStatus" NOT NULL DEFAULT 'pending',
    "review_note" TEXT,
    "reviewed_at" TIMESTAMPTZ,
    "reviewed_by" INTEGER,
    "club_id" INTEGER,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "club_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "set_reactions_set_id_idx" ON "set_reactions"("set_id");

-- CreateIndex
CREATE UNIQUE INDEX "set_reactions_set_id_user_id_key" ON "set_reactions"("set_id", "user_id");

-- CreateIndex
CREATE INDEX "set_comments_set_id_created_at_idx" ON "set_comments"("set_id", "created_at");

-- CreateIndex
CREATE INDEX "set_reports_status_created_at_idx" ON "set_reports"("status", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "set_reports_set_id_reporter_id_key" ON "set_reports"("set_id", "reporter_id");

-- CreateIndex
CREATE INDEX "club_requests_status_created_at_idx" ON "club_requests"("status", "created_at");

-- CreateIndex
CREATE INDEX "club_requests_user_id_idx" ON "club_requests"("user_id");

-- AddForeignKey
ALTER TABLE "set_reactions" ADD CONSTRAINT "set_reactions_set_id_fkey" FOREIGN KEY ("set_id") REFERENCES "workout_sets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "set_reactions" ADD CONSTRAINT "set_reactions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "set_comments" ADD CONSTRAINT "set_comments_set_id_fkey" FOREIGN KEY ("set_id") REFERENCES "workout_sets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "set_comments" ADD CONSTRAINT "set_comments_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "set_reports" ADD CONSTRAINT "set_reports_set_id_fkey" FOREIGN KEY ("set_id") REFERENCES "workout_sets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "set_reports" ADD CONSTRAINT "set_reports_reporter_id_fkey" FOREIGN KEY ("reporter_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "set_reports" ADD CONSTRAINT "set_reports_reviewed_by_fkey" FOREIGN KEY ("reviewed_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "club_requests" ADD CONSTRAINT "club_requests_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "club_requests" ADD CONSTRAINT "club_requests_reviewed_by_fkey" FOREIGN KEY ("reviewed_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "club_requests" ADD CONSTRAINT "club_requests_club_id_fkey" FOREIGN KEY ("club_id") REFERENCES "clubs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- RenameIndex
ALTER INDEX "achievements_user_week_exercise_type_category_key" RENAME TO "achievements_user_id_week_key_exercise_id_type_category_key";
