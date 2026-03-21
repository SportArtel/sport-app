-- Rename tournament statuses: registration_open -> upcoming, remove registration_closed
UPDATE tournaments SET status = 'registration_open' WHERE status = 'registration_closed';

ALTER TYPE "TournamentStatus" RENAME VALUE 'registration_open' TO 'upcoming';

-- Remove registration_closed: create new type without it, swap
ALTER TYPE "TournamentStatus" RENAME TO "TournamentStatus_old";
CREATE TYPE "TournamentStatus" AS ENUM ('draft', 'upcoming', 'active', 'finished');
ALTER TABLE "tournaments" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "tournaments" ALTER COLUMN "status" TYPE "TournamentStatus" USING "status"::text::"TournamentStatus";
ALTER TABLE "tournaments" ALTER COLUMN "status" SET DEFAULT 'draft';
DROP TYPE "TournamentStatus_old";
