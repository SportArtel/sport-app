-- Дневник тренировок: ежедневные записи участника вне турниров.
--
-- Эти записи намеренно не участвуют в подсчёте уровня и турниров: их никто не проверяет,
-- видео к ним нет, и влияй они на уровень — его можно было бы занижать десятком лёгких
-- подходов ради дарового прироста в турнире.
CREATE TABLE "workout_entries" (
    "id"           SERIAL       NOT NULL,
    "user_id"      INTEGER      NOT NULL,
    "exercise_id"  INTEGER      NOT NULL,
    "performed_on" DATE         NOT NULL,
    "repetitions"  INTEGER      NOT NULL,
    "note"         VARCHAR(200),
    "created_at"   TIMESTAMPTZ  NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at"   TIMESTAMPTZ  NOT NULL,

    CONSTRAINT "workout_entries_pkey" PRIMARY KEY ("id")
);

-- Одна запись на упражнение в день: повторная отправка правит существующую.
CREATE UNIQUE INDEX "workout_entries_user_id_exercise_id_performed_on_key"
    ON "workout_entries"("user_id", "exercise_id", "performed_on");
CREATE INDEX "workout_entries_user_id_exercise_id_performed_on_idx"
    ON "workout_entries"("user_id", "exercise_id", "performed_on");

ALTER TABLE "workout_entries" ADD CONSTRAINT "workout_entries_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "workout_entries" ADD CONSTRAINT "workout_entries_exercise_id_fkey"
    FOREIGN KEY ("exercise_id") REFERENCES "exercises"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
