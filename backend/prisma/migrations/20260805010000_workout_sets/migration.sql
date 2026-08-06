-- Переход от «одна запись в день без видео» к «сколько угодно подходов, у каждого видео».
--
-- Видео обязательно: подход без доказательства нельзя ни зачесть в соревнование, ни оспорить.
-- В зачёт недели идёт лучший подход — это правило само защищает от занижения уровня, потому
-- что лишние лёгкие подходы максимум не уменьшают.
CREATE TABLE "workout_sets" (
    "id"                 SERIAL      NOT NULL,
    "user_id"            INTEGER     NOT NULL,
    "exercise_id"        INTEGER     NOT NULL,
    "performed_on"       DATE        NOT NULL,
    "repetitions"        INTEGER     NOT NULL,
    "note"               VARCHAR(200),
    "video_url"          TEXT        NOT NULL,
    "video_duration_sec" INTEGER,
    "video_uploaded_at"  TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "video_keep_until"   TIMESTAMPTZ,
    "video_deleted_at"   TIMESTAMPTZ,
    "created_at"         TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at"         TIMESTAMPTZ NOT NULL,

    CONSTRAINT "workout_sets_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "workout_sets_user_id_exercise_id_performed_on_idx" ON "workout_sets"("user_id", "exercise_id", "performed_on");
CREATE INDEX "workout_sets_exercise_id_performed_on_idx"         ON "workout_sets"("exercise_id", "performed_on");
CREATE INDEX "workout_sets_video_keep_until_idx"                 ON "workout_sets"("video_keep_until");

ALTER TABLE "workout_sets" ADD CONSTRAINT "workout_sets_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "workout_sets" ADD CONSTRAINT "workout_sets_exercise_id_fkey"
    FOREIGN KEY ("exercise_id") REFERENCES "exercises"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Старые записи дневника видео не имели, поэтому в новую таблицу не переносятся:
-- зачесть их всё равно нельзя. Таблица удаляется вместе с ними.
DROP TABLE IF EXISTS "workout_entries";
