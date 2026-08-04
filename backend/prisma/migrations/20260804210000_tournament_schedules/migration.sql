-- «Конвейер» регулярных турниров: расписание само создаёт следующий турнир заранее
-- и продолжает это делать, пока администратор не остановит его вручную.
CREATE TABLE "tournament_schedules" (
    "id"                 SERIAL         NOT NULL,
    "title"              VARCHAR(200)   NOT NULL,
    "description"        TEXT,
    "exercise_id"        INTEGER        NOT NULL,
    "scoring_method"     "ScoringMethod" NOT NULL DEFAULT 'DEVIATION_SUM',
    "team_a_name"        VARCHAR(64)    NOT NULL DEFAULT 'Команда A',
    "team_b_name"        VARCHAR(64)    NOT NULL DEFAULT 'Команда B',
    "interval_days"      INTEGER        NOT NULL DEFAULT 7,
    "duration_minutes"   INTEGER        NOT NULL,
    "create_ahead_days"  INTEGER        NOT NULL DEFAULT 7,
    "next_start_at"      TIMESTAMPTZ    NOT NULL,
    "is_active"          BOOLEAN        NOT NULL DEFAULT true,
    "last_tournament_id" INTEGER,
    "last_run_at"        TIMESTAMPTZ,
    "created_by"         INTEGER,
    "created_at"         TIMESTAMPTZ    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at"         TIMESTAMPTZ    NOT NULL,
    "deleted_at"         TIMESTAMPTZ,

    CONSTRAINT "tournament_schedules_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "tournament_schedules_is_active_next_start_at_idx" ON "tournament_schedules"("is_active", "next_start_at");
CREATE INDEX "tournament_schedules_deleted_at_idx" ON "tournament_schedules"("deleted_at");

ALTER TABLE "tournament_schedules" ADD CONSTRAINT "tournament_schedules_exercise_id_fkey"
    FOREIGN KEY ("exercise_id") REFERENCES "exercises"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "tournament_schedules" ADD CONSTRAINT "tournament_schedules_created_by_fkey"
    FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
