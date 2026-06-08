# Business Logic

## 1. Authentication And Registration

Users authenticate through OAuth providers:

- Google
- Telegram

Classic email/password signup is not part of the product flow, although the current database contains fields needed by earlier auth implementations.

On first OAuth login:

1. Create a user.
2. Create an OAuth identity record.
3. Assign the default `user` role.
4. Set status to `active`.
5. Create a refresh token/session.

On later logins, the provider identity is matched and a new session is created.

## 2. Onboarding

After first login:

- If the display name is missing, redirect to onboarding.
- If the display name exists, redirect to the main authenticated area.

Required field:

- name/display name

Optional fields:

- city
- age
- avatar

Provider data may prefill name and avatar. City and age are entered manually.

## 3. Roles And Permissions

Current roles:

- `user`
- `admin`
- `superuser`

Role permissions:

- `user`: join tournaments, submit results, vote, report suspicious results, view profile and rankings.
- `admin`: manage tournaments, exercises, users, results, and moderation queues.
- `superuser`: all admin permissions plus role changes, audit log access, and high-risk deletion actions.

The codebase also has role records in the database, so role names must stay consistent between seeds, guards, and UI checks.

## 4. User Statuses

Statuses:

- `active`
- `banned`
- `deleted`

`active` users have normal access based on role.

`banned` users:

- cannot join tournaments
- cannot submit results
- cannot vote
- can still view public tournament/proof content when authenticated access permits it
- have active sessions invalidated

`deleted` users:

- cannot log in
- are anonymized
- keep historical tournament records for statistics
- have personal data cleared
- have owned videos physically removed from storage by cleanup logic

## 5. Account Deletion

Account deletion is soft deletion with anonymization.

User-initiated deletion:

1. User confirms the destructive action.
2. Backend marks the user as `deleted`.
3. Active sessions are revoked.
4. Personal fields are cleared or replaced.
5. Video cleanup is scheduled.
6. Frontend logs the user out and returns to auth.

Historical records remain:

- participations
- results, without private user identity
- achievements and points
- reports
- moderation/audit history

## 6. Tournament Model

A tournament:

- has exactly two teams
- has one exercise
- has a scoring method
- has a start and end time
- has a result submission window
- has a status
- can have a winning team after finish

Current statuses:

- `draft`
- `upcoming`
- `active`
- `finished`

Status behavior:

- `draft`: admin-only setup state.
- `upcoming`: visible before start; users can join, leave, or switch teams where allowed.
- `active`: registration is closed; participants can submit results.
- `finished`: results, awards, and winner are fixed.

The scheduler may transition tournaments by time. Admins can also publish, start, and finish where the backend allows it.

## 7. Participation

Rules:

- A user may participate in multiple tournaments.
- A user may have only one participation per tournament.
- A participation belongs to exactly one team.
- A user can switch teams only before the active phase.
- Leaving a tournament is allowed only before the active phase.
- If a user is deleted during or after a tournament, participation records remain.

The database enforces one participation per tournament/user pair.

## 8. Results And Proofs

A result can be submitted only by a participant of an active tournament.

Result data:

- repetitions
- final repetitions
- video metadata or uploaded video path
- submitted timestamp
- video edited flag
- optional moderation adjustment fields

Rules:

- One participation has at most one result.
- `repetitions` is the user's submitted value.
- `finalRepetitions` is used for scoring.
- Admin moderation may reduce `finalRepetitions`.
- Normal users cannot change results after tournament finish.
- Video replacement sets the video edited flag.

If result deletion is allowed during active tournaments, resubmission is allowed until the submission window closes. After finish, deletion is blocked.

## 9. Team Scoring

The scoring method is selected when the tournament is created.

Supported methods:

- `SUM`: team score is the sum of final repetitions.
- `AVERAGE`: team score is the average final repetitions among users who submitted results.

Individual ranking always uses personal final repetitions, independent of team scoring method.

Tie-breaking should be explicit before implementation. A reasonable default is highest individual final repetition, then earliest submission time.

## 10. Finishing A Tournament

When a tournament is finished:

1. Validate that finishing is allowed.
2. Compute team scores from `finalRepetitions`.
3. Set the winning team.
4. Determine the top three individual participants.
5. Award achievements.
6. Write audit/outbox records when configured.
7. Mark the tournament as `finished`.

After finish:

- normal result changes are blocked
- awards are fixed
- ranking points are derived from awarded achievements
- the frontend should display final score, winning team, and top participants

## 11. Achievements And Points

Achievements:

- `GOLD`
- `SILVER`
- `BRONZE`
- `TEAM_CUP`

Point values:

- Team cup: 1 point
- Bronze: 3 points
- Silver: 4 points
- Gold: 5 points

Ranking views:

- weekly leaders
- monthly leaders
- all-time top

Ratings should be computed from fixed achievement records. Store awards once at tournament finish and aggregate for leaderboard views.

## 12. Voting And Reports

Vote rules:

- One vote per user per result.
- A user cannot vote on their own result.
- Like and dislike are mutually exclusive.
- Likes can be removed.
- Dislikes require a reason and are connected to moderation.

Dislike/report reasons:

- incorrect repetition count, with the proposed correct number
- incorrect exercise execution, with text explanation
- violation, with text explanation

Reports:

- are visible in admin moderation
- cannot automatically change results
- require admin action for score adjustment, rejection, ban, or deletion
- keep a review status and resolution

## 13. Administration

Admins can:

- create and edit tournaments
- duplicate tournaments
- publish, start, and finish tournaments
- manage exercises
- manage users
- review reports
- adjust results downward
- ban and unban users

Superusers can additionally:

- change roles
- soft-delete users administratively
- access audit logs
- perform high-risk cleanup actions

Administrative changes that affect user status, roles, results, tournaments, or reports should be audited.

## 14. Next.js Frontend Rules

The website must preserve these business rules by calling the backend API.

The Next.js app may do client-side validation for UX, but the backend remains authoritative. Do not implement separate tournament scoring, award issuance, moderation effects, or role checks only in the frontend.
