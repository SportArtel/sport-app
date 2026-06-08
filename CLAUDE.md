# Project Guide For LLM Agents

This repository contains an existing sports tournament web application. The product already works; current work is modernization, not a greenfield rewrite.

## Core Requirement

Rewrite the entire website frontend to Next.js. Keep the existing PostgreSQL database and Prisma schema as the source of truth. Do not redesign the backend or database unless a task explicitly requires a compatible migration.

## Repository Shape

- `backend/` - Node.js TypeScript backend implemented as a Fastify modular monolith.
- `backend/prisma/schema.prisma` - canonical database model for PostgreSQL.
- `backend/src/modules/*` - domain modules. Each module follows routes, schemas, controller, service, repo.
- `backend/src/plugins/*` - Fastify plugins for Prisma, auth, CORS, rate limiting, multipart uploads, logging, and Swagger.
- `backend/src/jobs/*` - background jobs such as tournament scheduling, outbox delivery, and user deletion cleanup.
- `frontend/` - Next.js website. UI route components live in `src/app`; reusable screen components live in `src/views`.
- `docs/` - English project documentation. Read it before making architectural or product changes.

## Current Architecture

The backend is the central business layer. It owns authentication, authorization, tournament rules, result submission, moderation, achievements, audit records, and all database access through Prisma.

The frontend is a Next.js App Router application using TypeScript, Tailwind CSS, axios, and react-query. It calls the backend through `/api/v1` and keeps the access token in memory while refresh tokens are handled with cookies.

Preserve existing user-facing routes where practical. The Next.js app should call the existing Fastify API and must not access the database directly unless a task explicitly changes the architecture.

## Backend Conventions

Each backend domain module is split into:

- `*.routes.ts` - HTTP routes and guards.
- `*.schemas.ts` - request and response schemas.
- `*.controller.ts` - HTTP adapter layer.
- `*.service.ts` - business logic and transactions.
- `*.repo.ts` - Prisma reads and writes only.

Keep business rules in services. Keep database access in repos. Use Prisma transactions for state changes that touch tournament participation, results, finishing, awards, reports, or audit/outbox records.

## Important Domain Rules

- Users have statuses `active`, `banned`, and `deleted`.
- Roles are `user`, `admin`, and `superuser` in the current codebase.
- Tournaments have exactly two teams.
- A user can have only one participation per tournament.
- A participation can have only one result.
- Result videos are external/uploaded file metadata; the database stores metadata and paths/URLs, not the application video processing pipeline.
- Finished tournaments are immutable for normal user flows.
- Admin adjustments can only reduce `finalRepetitions`.
- Likes and dislikes are mutually exclusive. A dislike creates or represents a moderation report.
- Awards and points are fixed when a tournament is finished.

## Documentation Map

- `docs/architecture.md` - system architecture and modernization direction.
- `docs/api.md` - REST API overview and endpoint map.
- `docs/db.md` - PostgreSQL and Prisma schema guide.
- `docs/logics.md` - business rules.
- `docs/ui.md` - screens, routes, and expected UI behavior.
- `docs/design.md` - Tailwind design system and UI patterns.

## Local Commands

Backend:

```bash
cd backend
npm install
npm run dev
npm run build
npm run db:migrate
npm run db:seed
```

Frontend:

```bash
cd frontend
npm install
npm run dev
npm run build
```

## Agent Notes

- Preserve existing behavior unless the user explicitly asks to change it.
- Prefer adapting the Next.js frontend to the existing API contract over changing backend contracts.
- When backend changes are necessary, update the relevant docs in `docs/` and keep Prisma migrations compatible with the existing database.
- Keep Next.js route files in `src/app` and non-route screen components outside `src/pages`, because Next treats `pages` as Pages Router routes.
- Use Context7 MCP only when working with specific library APIs, installation, or configuration. Do not use it for general logic or refactoring.
