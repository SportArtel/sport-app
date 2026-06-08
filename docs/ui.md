# UI And Pages

## Overview

The current UI exists in `frontend/src/app` for routes and `frontend/src/views` for reusable screen components.

Keep public paths stable where practical. Internally, map them to Next.js App Router segments.

## Global Navigation

Authenticated user navigation:

- Tournaments
- Top participants
- Profile
- Admin, only for `admin` and `superuser`

Mobile layout should keep the core actions reachable through a bottom navigation or equivalent compact navigation.

## Auth Page

Path: `/auth`

Access:

- unauthenticated users

Content:

- application name/logo
- short product description
- "Sign in with Telegram"
- "Sign in with Google"

Behavior:

- authenticated users are redirected to tournaments or profile
- successful first login redirects to onboarding if required
- successful returning login redirects to the authenticated area

## Auth Callback

Path: `/auth/callback`

Purpose:

- complete OAuth handoff in the frontend
- store access token in memory/session state
- load current user
- redirect based on onboarding state

## Onboarding

Path: `/onboarding`

Access:

- authenticated users who still need required profile fields

Fields:

- name, required
- city, optional
- age, optional
- avatar, optional

Behavior:

- provider name/avatar may be prefilled
- continue action is disabled until name is valid
- successful save redirects to tournaments or profile

## Tournament List

Path: `/tournaments`

Access:

- authenticated and onboarded users

Tabs:

- Upcoming
- Active
- Finished

Upcoming tournament card:

- title
- description
- exercise
- start time
- team A and team B join buttons when not joined
- current team state when joined
- switch team action while allowed
- leave tournament action while allowed

Active tournament card:

- title
- exercise
- current team participant counts
- link to active tournament page
- no registration actions

Finished tournament card:

- title
- winning team
- final team score
- top three participants

## Upcoming Tournament Page

Path: `/tournaments/:id/upcoming`

Content:

- title and description
- exercise and rules
- countdown to start
- team rosters
- participant avatars with team-colored rings
- join/switch/leave actions where allowed

Team A uses blue visual treatment. Team B uses red visual treatment.

## Active Tournament Page

Path: `/tournaments/:id/active`

Content:

- prominent participate action for joined users
- team score panels
- submitted participant list
- result count and final repetitions
- proof links for submitted results

Behavior:

- participate action goes to `/tournaments/:id/participate`
- clicking a submitted participant opens `/results/:resultId/proof`
- non-participants can view but cannot submit

## Finished Tournament Page

Path: `/tournaments/:id/finished`

Content:

- winning team
- final team score
- all participants sorted by final repetitions
- top three medal treatment
- tournament achievements

Finished data is read-only in normal user flows.

## Tournament Participation

Path: `/tournaments/:id/participate`

Access:

- authenticated and onboarded participants
- tournament must be active

Content:

- video upload from device
- repetitions input
- video metadata or upload status
- "video edited" indicator after replacement
- submit action

Behavior:

- one result per participation
- show locked or submitted state after successful submission if the backend disallows further edits
- block submit when tournament is not active or user is not participating

## Proof View

Path: `/results/:resultId/proof`

Access:

- authenticated users

Content:

- participant name
- team
- repetitions and final repetitions
- video player or video link
- video edited indicator
- like action
- dislike/report action

Dislike/report menu:

- incorrect repetition count
- incorrect exercise execution
- violation

Each reason opens a focused dialog for the required details.

## Top Participants

Path: `/top`

Access:

- authenticated and onboarded users

Tabs:

- weekly leaders
- monthly leaders
- all-time top

Default view:

- show top seven users
- provide action to load top 100

Participant card:

- avatar
- name
- gold count
- silver count
- bronze count
- team cup count
- total points or rank where available

## Profile

Path: `/profile`

Access:

- authenticated and onboarded users

Sections:

- profile header
- statistics
- achievements
- profile edit
- account deletion

Profile header:

- large avatar
- avatar edit action
- display name
- city
- age
- registration date

Statistics:

- total tournaments
- team wins
- individual medals
- best result
- current all-time rank

Achievements:

- gold
- silver
- bronze
- team cups

Empty state:

- tell the user they have no awards yet
- provide a tournament navigation action

Profile editing:

- name, required
- city, optional
- age, optional
- save and cancel actions

Account deletion:

- separate destructive section
- confirmation dialog
- require explicit confirmation text
- after success, log out and redirect to `/auth`

## Admin Layout

Path: `/admin`

Access:

- `admin`
- `superuser`

Admin pages:

- dashboard
- tournaments
- tournament detail
- new tournament
- users
- user detail
- exercises
- moderation

Admin UI should be dense and operational. Prefer tables, filters, segmented controls, and clear actions over decorative cards.

## Admin Dashboard

Path: `/admin`

Content:

- system statistics
- active/upcoming/finished tournament counts
- user counts by status
- recent activity
- moderation summary

## Admin Tournaments

Paths:

- `/admin/tournaments`
- `/admin/tournaments/new`
- `/admin/tournaments/:id`

Capabilities:

- create tournament
- duplicate tournament
- edit tournament
- manage teams
- publish, start, finish where allowed
- view participations and results

## Admin Users

Paths:

- `/admin/users`
- `/admin/users/:userId`

Capabilities:

- search and filter users
- view profile, participations, results, achievements
- ban and unban
- change role, superuser only
- soft-delete, superuser only

## Admin Exercises

Path: `/admin/exercises`

Capabilities:

- list exercises
- create exercise
- edit exercise
- deactivate or delete where allowed

## Admin Moderation

Path: `/admin/moderation`

Content:

- pending reports
- reviewed/resolved filters
- result proof context
- reporter details
- decision form

Actions:

- resolve report
- reject report
- adjust final repetitions downward
- ban user where appropriate
- remove result where backend allows it

## Next.js Notes

- Keep these URL paths stable if possible.
- Auth guards should stay in Next layouts or client-side guard components depending on auth requirements.
- Keep API calls centralized.
- Preserve token refresh behavior.
- Avoid duplicating backend-only business rules in page components.
