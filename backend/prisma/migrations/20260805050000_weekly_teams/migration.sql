-- Недельные команды: все участники автоматически делятся на две равные по силе команды.
--
-- Команда назначается в момент первого подхода недели и не меняется. Человек не знает заранее,
-- куда попадёт, поэтому не может уйти к тем, кто выигрывает, — по той же причине, по которой
-- нельзя было выбрать команду в турнирах.
CREATE TABLE "weekly_teams" (
    "id"          SERIAL       NOT NULL,
    "user_id"     INTEGER      NOT NULL,
    "exercise_id" INTEGER      NOT NULL,
    "week_key"    VARCHAR(8)   NOT NULL,
    "team"        INTEGER      NOT NULL,
    "level"       DECIMAL(6,2),
    "created_at"  TIMESTAMPTZ  NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "weekly_teams_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "weekly_teams_user_id_exercise_id_week_key_key" ON "weekly_teams"("user_id", "exercise_id", "week_key");
CREATE INDEX "weekly_teams_exercise_id_week_key_idx" ON "weekly_teams"("exercise_id", "week_key");

ALTER TABLE "weekly_teams" ADD CONSTRAINT "weekly_teams_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "weekly_teams" ADD CONSTRAINT "weekly_teams_exercise_id_fkey"
    FOREIGN KEY ("exercise_id") REFERENCES "exercises"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
