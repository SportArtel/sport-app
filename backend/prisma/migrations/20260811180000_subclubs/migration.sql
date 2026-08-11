-- Части клуба: клуб делится надвое и соревнуется сам с собой.
CREATE TABLE "subclubs" (
    "id" SERIAL NOT NULL,
    "club_id" INTEGER NOT NULL,
    "name" VARCHAR(64) NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ,

    CONSTRAINT "subclubs_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "subclubs_club_id_name_key" ON "subclubs" ("club_id", "name");
CREATE INDEX "subclubs_club_id_deleted_at_idx" ON "subclubs" ("club_id", "deleted_at");

ALTER TABLE "subclubs" ADD CONSTRAINT "subclubs_club_id_fkey"
    FOREIGN KEY ("club_id") REFERENCES "clubs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Принадлежность части едет вместе с клубным членством: те же правила заморозки по неделям.
ALTER TABLE "club_memberships" ADD COLUMN "subclub_id" INTEGER;

-- SET NULL, а не CASCADE: распущенная часть не должна стирать сам факт членства в клубе.
ALTER TABLE "club_memberships" ADD CONSTRAINT "club_memberships_subclub_id_fkey"
    FOREIGN KEY ("subclub_id") REFERENCES "subclubs"("id") ON DELETE SET NULL ON UPDATE CASCADE;
