# Architecture

## Status

This is an existing working sports tournament application. The website frontend now runs on Next.js while the backend, PostgreSQL database, and Prisma schema remain in place.

The Next.js frontend in `frontend/` should preserve user flows and API behavior unless a task explicitly changes the product.

## High-Level System

```text
Browser
  |
  | Next.js website
  v
Fastify REST API
  |
  | Prisma Client
  v
PostgreSQL

External video/file storage
  ^
  | metadata and uploaded paths are referenced by backend records
Fastify REST API
```

The backend is the business boundary. It owns authentication, authorization, tournament lifecycle rules, result submission, moderation, achievements, audit records, and all database writes.

The frontend renders product pages, handles user interaction, manages session state, and calls the backend API. It must not duplicate tournament business logic beyond UI affordances and client-side validation.

## Current Stack

Backend:

- Node.js
- TypeScript
- Fastify
- Prisma ORM
- PostgreSQL
- JWT access tokens
- Refresh tokens stored server-side and sent through cookies
- Swagger plugin for API documentation
- Multipart and static serving for uploaded files

Frontend:

- Next.js App Router
- TypeScript
- Tailwind CSS
- axios
- react-query
- Existing Fastify API as the data source
- Existing PostgreSQL database remains behind the backend

## Backend Structure

The backend is a modular monolith. Each domain is isolated by folder but deployed as one Fastify service.

```text
backend/
  prisma/
    schema.prisma
    migrations/
    seed.ts
  src/
    app.ts
    server.ts
    config/
    plugins/
    common/
    modules/
      auth/
      users/
      tournaments/
      participations/
      results/
      votes/
      reports/
      achievements/
      exercises/
      admin/
      webhooks/
    jobs/
```

Module responsibilities:

- `routes` define HTTP endpoints and attach auth/role guards.
- `schemas` validate request and response shapes.
- `controllers` adapt Fastify requests to service calls.
- `services` contain business rules and Prisma transactions.
- `repos` contain Prisma queries and persistence helpers.

The service layer is the correct place for rules such as status transitions, participation restrictions, result immutability, moderation effects, awarding achievements, and audit/outbox writes.

## Frontend

The Next.js app in `frontend/` defines the working routes and screens:

- `/auth`
- `/auth/callback`
- `/onboarding`
- `/tournaments`
- `/tournaments/:id/upcoming`
- `/tournaments/:id/active`
- `/tournaments/:id/finished`
- `/tournaments/:id/participate`
- `/top`
- `/results/:resultId/proof`
- `/profile`
- `/admin`
- `/admin/tournaments`
- `/admin/tournaments/new`
- `/admin/tournaments/:id`
- `/admin/users`
- `/admin/users/:userId`
- `/admin/exercises`
- `/admin/moderation`

Recommended Next.js approach:

- Use the App Router unless a task specifies otherwise.
- Keep public URL paths stable where possible.
- Keep route files in `src/app`.
- Keep non-route screen components in `src/views`.
- Put shared API client code in a dedicated library module.
- Keep browser-only auth state isolated in client components.
- Use server components for static or public reads only when token handling is clear.
- Continue calling the Fastify API at `/api/v1`.
- Avoid direct Prisma access from the Next.js app in this modernization phase.

## Data Boundary

PostgreSQL and `backend/prisma/schema.prisma` are the source of truth. The frontend rewrite must not alter database semantics.

The main data areas are:

- users, roles, OAuth identities, refresh tokens
- exercises
- tournaments and per-tournament teams
- participations
- results and video metadata
- votes and reports
- achievements
- audit logs
- outbox events

Video files are outside the core database model. The database stores metadata such as provider, external id, URL/path, duration, upload timestamp, content hash, and video edit flags.

## Runtime Flow

1. Browser loads the website from the frontend service.
2. User authenticates through Google or Telegram OAuth.
3. Backend issues a short-lived access token and refresh cookie.
4. Frontend sends API calls with `Authorization: Bearer <accessToken>`.
5. Backend applies domain rules and persists through Prisma.
6. Frontend refreshes access tokens through `/api/v1/auth/token/refresh` when needed.

## Background Jobs

The backend starts a tournament scheduler from `server.ts` every 60 seconds. Jobs are also structured for outbox delivery and user deletion cleanup.

Use jobs for asynchronous or scheduled work:

- automatic tournament status transitions
- outbox event delivery
- physical cleanup of user-owned videos after soft deletion

## Deployment Notes

The backend has Railway and Docker-related files. The frontend has a Railway config and runs through the Next.js runtime.

Keep backend deployment independent so the API and database can continue operating while the frontend changes.

## Engineering Guidelines

- Keep backend contracts stable during frontend work.
- Add API changes only when the current contract cannot support the Next.js UI.
- Update docs with any intentional domain or contract changes.
- Keep database migrations backward-compatible when possible.
- Do not place reusable screen components under `src/pages`; Next will treat them as routes.
