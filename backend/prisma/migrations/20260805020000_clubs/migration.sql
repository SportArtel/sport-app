-- Клубы: постоянные компании людей, а не секции по упражнению. Вступаешь один раз
-- и выступаешь за клуб во всех упражнениях сразу.
CREATE TABLE "clubs" (
    "id"          SERIAL       NOT NULL,
    "name"        VARCHAR(64)  NOT NULL,
    "description" TEXT,
    "links_json"  JSONB,
    "city"        VARCHAR(128),
    "logo_url"    TEXT,
    "is_open"     BOOLEAN      NOT NULL DEFAULT true,
    "created_by"  INTEGER,
    "created_at"  TIMESTAMPTZ  NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at"  TIMESTAMPTZ  NOT NULL,
    "deleted_at"  TIMESTAMPTZ,

    CONSTRAINT "clubs_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "clubs_name_key" ON "clubs"("name");
CREATE INDEX "clubs_deleted_at_idx" ON "clubs"("deleted_at");

ALTER TABLE "clubs" ADD CONSTRAINT "clubs_created_by_fkey"
    FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Членство по неделям: смена клуба вступает в силу со следующей недели, потому что
-- иначе можно было бы перебежать к лидеру в воскресенье вечером, увидев, кто выигрывает.
-- Отсутствие записи на неделю означает «без клуба» — нормальное состояние.
CREATE TABLE "club_memberships" (
    "id"         SERIAL      NOT NULL,
    "user_id"    INTEGER     NOT NULL,
    "club_id"    INTEGER     NOT NULL,
    "from_week"  VARCHAR(8)  NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "club_memberships_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "club_memberships_user_id_from_week_key" ON "club_memberships"("user_id", "from_week");
CREATE INDEX "club_memberships_club_id_from_week_idx" ON "club_memberships"("club_id", "from_week");

ALTER TABLE "club_memberships" ADD CONSTRAINT "club_memberships_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "club_memberships" ADD CONSTRAINT "club_memberships_club_id_fkey"
    FOREIGN KEY ("club_id") REFERENCES "clubs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
