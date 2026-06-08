# REST API

## Overview

The backend exposes a versioned JSON REST API under `/api/v1`. It is implemented with Fastify modules in `backend/src/modules`.

The API is the data source for the Next.js frontend. The website should call these endpoints rather than reading PostgreSQL directly.

## Common Conventions

- Base path: `/api/v1`
- Response format: JSON
- Authenticated requests use `Authorization: Bearer <accessToken>`.
- Refresh is handled by `/api/v1/auth/token/refresh`, normally using the refresh cookie.
- Admin endpoints require `admin` or `superuser`.
- Superuser-only endpoints are reserved for role changes, hard administrative decisions, and audit access.
- IDs are currently integer IDs, matching the Prisma schema.

## Auth

Base path: `/api/v1/auth`

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/oauth/:provider/start` | public | Start OAuth flow for `google` or `telegram`. |
| GET | `/oauth/google/callback` | public | Complete Google OAuth callback. |
| GET | `/oauth/telegram/callback` | public | Complete Telegram OAuth callback. |
| POST | `/token/refresh` | refresh cookie | Issue a new access token. |
| POST | `/logout` | authenticated | Revoke current session. |
| GET | `/me` | authenticated | Return current authenticated user. |

The frontend stores the access token in memory and retries failed authenticated calls after refresh.

## Users

Base path: `/api/v1`

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/me` | authenticated | Full current user profile. |
| PATCH | `/me` | authenticated | Update profile fields such as display name, city, age, avatar URL. |
| POST | `/me/avatar` | authenticated | Upload profile avatar. |
| DELETE | `/me` | authenticated | Soft-delete own account and schedule cleanup. |
| GET | `/users/top` | public | Ranking list based on achievements/points. |
| GET | `/users/:userId` | authenticated | Public profile for another user. |

Soft-deleted users remain in historical tournament data but personal fields are anonymized or cleared.

## Exercises

Base path: `/api/v1`

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/exercises` | public | List active exercises. |
| GET | `/exercises/:exerciseId` | public | Read exercise details. |
| POST | `/admin/exercises` | admin, superuser | Create an exercise. |
| PATCH | `/admin/exercises/:exerciseId` | admin, superuser | Update an exercise. |
| DELETE | `/admin/exercises/:exerciseId` | superuser | Delete or deactivate an exercise. |

Exercises are referenced by tournaments. Prefer deactivation over destructive deletion when history exists.

## Tournaments

Base path: `/api/v1`

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/tournaments` | public | List tournaments. |
| GET | `/tournaments/:tournamentId` | public | Read tournament details. |
| GET | `/tournaments/:tournamentId/leaderboard` | public | Tournament leaderboard. |
| GET | `/tournaments/:tournamentId/teams` | public | Teams for a tournament. |
| POST | `/tournaments` | admin, superuser | Create a tournament with two teams. |
| PATCH | `/tournaments/:tournamentId` | admin, superuser | Update editable tournament fields. |
| DELETE | `/tournaments/:tournamentId` | admin, superuser | Delete or soft-delete a tournament where allowed. |
| POST | `/tournaments/:tournamentId/publish` | admin, superuser | Publish draft/upcoming tournament. |
| POST | `/tournaments/:tournamentId/start` | admin, superuser | Start a tournament manually. |
| POST | `/tournaments/:tournamentId/finish` | admin, superuser | Finish a tournament and award achievements. |
| PATCH | `/tournaments/:tournamentId/teams/:teamId` | admin, superuser | Update team metadata. |

Current statuses in Prisma are `draft`, `upcoming`, `active`, and `finished`.

## Participations

Base path: `/api/v1/tournaments/:tournamentId`

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/participations/me` | authenticated | Read current user's participation in a tournament. |
| POST | `/participations` | authenticated | Join a tournament team. |
| DELETE | `/participations/me` | authenticated | Leave a tournament before start. |
| PATCH | `/participations/me` | authenticated | Switch team before start. |
| GET | `/participations` | authenticated | List tournament participations. |

Rules:

- One user can have only one participation per tournament.
- Team switching is allowed only before the active phase.
- Banned and deleted users cannot join.

## Results

Base path: `/api/v1`

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/results/:resultId` | public | Read a result/proof. |
| POST | `/tournaments/:tournamentId/results` | authenticated | Submit result and video metadata. |
| GET | `/tournaments/:tournamentId/results/me` | authenticated | Read current user's tournament result. |
| PATCH | `/tournaments/:tournamentId/results/me/video` | authenticated | Update current user's result video metadata. |
| POST | `/tournaments/:tournamentId/results/me/upload` | authenticated | Upload a result video file. |
| GET | `/tournaments/:tournamentId/results` | admin, superuser | Admin list of tournament results. |
| POST | `/admin/results/:resultId/adjust` | admin, superuser | Reduce final repetitions with a reason. |

Rules:

- A participation can have only one result.
- `repetitions` is the submitted value.
- `finalRepetitions` is the value used for scoring after moderation.
- Admin adjustments must not increase `finalRepetitions`.
- Normal users cannot edit results after the tournament is finished.

## Votes

Base path: `/api/v1/results/:resultId`

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/votes` | authenticated | Read vote counts/current vote. |
| PUT | `/vote` | authenticated | Create or update a like/dislike. |
| DELETE | `/vote` | authenticated | Remove a vote where allowed. |

Rules:

- One vote per user per result.
- Users cannot vote for their own result.
- Like and dislike are mutually exclusive.
- Dislike requires a reason and is tied to moderation.

## Reports

Base path: `/api/v1`

| Method | Path | Access | Purpose |
|---|---|---|---|
| POST | `/results/:resultId/reports` | authenticated | Create a report for a result. |
| GET | `/admin/reports` | admin, superuser | List moderation reports. |
| GET | `/admin/reports/:reportId` | admin, superuser | Read report details. |
| POST | `/admin/reports/:reportId/review` | admin, superuser | Review and resolve a report. |

Reports do not automatically change tournament scoring. Admin action is required to adjust or remove a result.

## Achievements

Base path: `/api/v1`

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/me/achievements` | authenticated | Current user's achievements. |
| GET | `/tournaments/:tournamentId/achievements` | public | Achievements awarded for a tournament. |

Achievements are awarded when a tournament is finished. They drive weekly, monthly, and all-time rankings.

## Admin

Base path: `/api/v1/admin`

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/dashboard/stats` | admin, superuser | Dashboard metrics. |
| GET | `/dashboard/activity` | admin, superuser | Recent administrative activity. |
| GET | `/tournaments` | admin, superuser | Admin tournament list. |
| POST | `/tournaments/:tournamentId/duplicate` | admin, superuser | Duplicate tournament setup. |
| POST | `/tournaments/:tournamentId/participations` | admin, superuser | Add a participation. |
| DELETE | `/tournaments/:tournamentId/participations/:participationId` | admin, superuser | Remove a participation. |
| PATCH | `/tournaments/:tournamentId/participations/:participationId` | admin, superuser | Change a participation. |
| GET | `/users` | admin, superuser | List users. |
| GET | `/users/:userId` | admin, superuser | Read full admin user details. |
| GET | `/users/:userId/participations` | admin, superuser | User participation history. |
| GET | `/users/:userId/results` | admin, superuser | User result history. |
| GET | `/users/:userId/achievements` | admin, superuser | User achievement history. |
| POST | `/users/:userId/ban` | admin, superuser | Ban a user. |
| POST | `/users/:userId/unban` | admin, superuser | Unban a user. |
| PATCH | `/users/:userId/role` | superuser | Change user role. |
| POST | `/users/:userId/soft-delete` | superuser | Soft-delete and anonymize a user. |
| GET | `/audit-logs` | superuser | Read audit logs. |

## Error Handling

The backend should keep errors consistent across modules:

```json
{
  "statusCode": 400,
  "code": "VALIDATION_ERROR",
  "message": "Invalid request",
  "details": []
}
```

Use specific conflict codes for domain failures, such as:

- `ALREADY_PARTICIPATING`
- `TOURNAMENT_NOT_OPEN`
- `SUBMISSION_WINDOW_CLOSED`
- `RESULT_ALREADY_SUBMITTED`
- `CANNOT_VOTE_OWN_RESULT`
- `REPORT_ALREADY_EXISTS`
- `TOURNAMENT_FINISHED_IMMUTABLE`

## Next.js Integration Notes

- Keep the API base URL configurable.
- Preserve refresh-token cookie behavior.
- Avoid localStorage for access tokens unless the auth strategy is intentionally changed.
- Reuse the current axios behavior or an equivalent fetch wrapper with refresh retry handling.
- Do not move tournament mutation logic into Next.js server actions during this modernization phase.
