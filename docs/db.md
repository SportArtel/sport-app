# Database

## Overview

The database is PostgreSQL and is accessed by the backend through Prisma. The canonical schema is `backend/prisma/schema.prisma`.

The modernization requirement keeps the database in place. The Next.js frontend must use the existing Fastify API and must not bypass the backend to query Prisma directly.

## Prisma Setup

```prisma
datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}
```

Common commands:

```bash
cd backend
npm run db:generate
npm run db:migrate
npm run db:push
npm run db:seed
```

Use Prisma migrations for schema changes. Avoid manual database edits that are not represented in migrations.

## Enums

Current enums:

- `UserStatus`: `active`, `banned`, `deleted`
- `TournamentStatus`: `draft`, `upcoming`, `active`, `finished`
- `ScoringMethod`: `SUM`, `AVERAGE`
- `VoteType`: `LIKE`, `DISLIKE`
- `ReportStatus`: `pending`, `reviewed`, `resolved`
- `AchievementType`: `GOLD`, `SILVER`, `BRONZE`, `TEAM_CUP`
- `OutboxStatus`: `pending`, `delivered`, `failed`

## Main Models

### User

Stores account profile, status, role relations, OAuth identities, refresh tokens, and historical links.

Important fields:

- `email`
- `passwordHash`
- `fullName`
- `avatarUrl`
- `city`
- `age`
- `rating`
- `status`
- `banReason`, `bannedAt`
- `deletedAt`

Relations:

- roles through `UserRole`
- participations
- results
- votes
- reports
- achievements
- refresh tokens
- OAuth identities
- audit logs

Indexes:

- unique `email`
- `status`
- `deletedAt`
- `bannedAt`

### Role and UserRole

Roles are stored in `roles` and assigned through the `user_roles` join table.

Current application roles:

- `user`
- `admin`
- `superuser`

`UserRole` uses a composite primary key of `userId` and `roleId`.

### Exercise

Exercises are reusable definitions used by tournaments.

Important fields:

- `name`
- `description`
- `rules`
- `isActive`
- `deletedAt`

Exercise names are unique. Prefer deactivation or soft deletion when an exercise has tournament history.

### Tournament

Represents a competition with exactly two per-tournament teams.

Important fields:

- `title`
- `description`
- `exerciseId`
- `status`
- `scoringMethod`
- `startAt`, `endAt`
- `submissionOpenAt`, `submissionCloseAt`
- `winnerTeamId`
- `finishedAt`
- `deletedAt`

Indexes:

- `(status, startAt)`
- `deletedAt`

### Team

Teams are scoped to a tournament. A tournament has two teams, usually ordinal `0` and `1`.

Important fields:

- `tournamentId`
- `name`
- `ordinal`

Constraints:

- unique `(tournamentId, ordinal)`

### Participation

Links a user to a tournament and one of its teams.

Important fields:

- `tournamentId`
- `userId`
- `teamId`
- `joinedAt`
- `leftAt`

Constraints:

- unique `(tournamentId, userId)`
- indexes on `(tournamentId, teamId)` and `userId`

This enforces one team per user per tournament.

### Result

Stores submitted repetitions and video metadata for one participation.

Important fields:

- `tournamentId`
- `participationId`
- `userId`
- `teamId`
- `repetitions`
- `finalRepetitions`
- `isVideoEdited`
- `videoProvider`
- `videoExternalId`
- `videoUrl`
- `videoDurationSec`
- `videoUploadedAt`
- `videoContentHash`
- `adjustedAt`
- `adjustedBy`
- `adjustReason`
- `submittedAt`

Constraints:

- unique `participationId`
- index `(tournamentId, teamId)`
- index `(tournamentId, finalRepetitions desc)`
- index `userId`

The database stores metadata and file references. It does not own external video processing.

### Vote

Stores likes and dislikes for results.

Important fields:

- `resultId`
- `userId`
- `type`
- `reasonCode`
- `comment`

Constraints:

- unique `(resultId, userId)`
- index `resultId`

### Report

Stores moderation reports for results.

Important fields:

- `resultId`
- `reporterId`
- `reasonCode`
- `comment`
- `status`
- `reviewedAt`
- `reviewedBy`
- `resolution`

Indexes:

- `(status, createdAt)`
- `resultId`
- `reporterId`

### Achievement

Stores medals and team cups awarded when tournaments finish.

Important fields:

- `userId`
- `tournamentId`
- `type`
- `awardedAt`
- `metaJson`

Constraints:

- unique `(userId, tournamentId, type)`
- indexes on `userId` and `tournamentId`

### AuditLog

Stores important administrative and domain actions.

Important fields:

- `actorUserId`
- `action`
- `resourceType`
- `resourceId`
- `beforeJson`
- `afterJson`
- `ip`
- `userAgent`
- `traceId`

Indexes:

- `createdAt`
- `(actorUserId, createdAt)`
- `(resourceType, resourceId)`

### OutboxEvent

Stores events for asynchronous delivery or processing.

Important fields:

- `type`
- `tournamentId`
- `payloadJson`
- `status`
- `attempts`
- `lastError`
- `availableAt`

Indexes:

- `(status, availableAt)`
- `createdAt`

### OauthIdentity and RefreshToken

`OauthIdentity` links a user to an OAuth provider and provider-specific user id.

`RefreshToken` stores refresh token hashes, expiration, revocation state, user agent, and IP.

Important constraints:

- unique `(provider, providerUserId)`
- unique `tokenHash`

## Deletion Policy

User deletion is a soft delete with anonymization:

- set `status` to `deleted`
- set `deletedAt`
- clear personal fields where required
- keep tournament history, results, participations, achievements, reports, and moderation history
- physically delete user-owned video files through cleanup jobs

Tournament and exercise deletion should preserve historical consistency. Prefer soft deletion or deactivation when records are referenced by finished tournaments.

## Transaction Boundaries

Use Prisma transactions for operations that change multiple related records:

- joining, leaving, or switching teams
- submitting or replacing a result
- admin result adjustment
- reviewing reports with actions
- finishing a tournament
- awarding achievements
- writing audit and outbox records

## Migration Notes

- Keep schema changes backward-compatible during frontend work.
- Do not rename fields only for frontend convenience.
- Prefer API DTO mapping over database churn.
- Add indexes when query patterns require them, especially leaderboards and admin lists.
- If partial indexes or advanced PostgreSQL constraints are needed, add them through SQL migrations and document why.
