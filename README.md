# SportApp — daily workouts and weekly contests

Web and Android apps for a small fitness community: participants record their sets on video, and the weekly standings are computed automatically.

Live at [sport-app.duckdns.org](https://sport-app.duckdns.org). You sign in with Telegram or Google; the interface is in Russian.

To see it in use without signing in, open the community's public Telegram group [@fizkultura_vmeste](https://t.me/fizkultura_vmeste): the bot posts participants' sets there with their videos.

## Features

- **Video-verified sets.** A participant records a set on video. The video is compressed on the device and uploaded, and every result can be checked against its video.
- **Weekly contests.** Standings are computed by calendar week from each participant's best set of the week. There are three standings: *Absolute* (personal results), *Progress* (growth against one's own level in previous weeks, with two teams assembled automatically) and clubs. Each week ends with awards and a recap.
- **Community.** A feed of sets with reactions, comments and reports; clubs and sub-clubs; profiles and statistics.
- **Telegram.** Sign-in with Telegram, notifications, and a separate bot that posts new sets to the community group (a participant can untick a set, such as a warm-up).
- **Android app.** A native app for recording and uploading sets. The upload runs in the background and survives a minimized app, a locked screen and a poor connection in the gym. The app also shows the feed and the weekly table.
- **Administration.** Users, exercises, clubs and moderation.

## Stack

| Part | Technologies |
|---|---|
| Backend — `backend/` | Node.js, TypeScript, Fastify, Prisma, PostgreSQL 16, JWT (access token and refresh cookie), Swagger UI |
| Web app — `FrontendServer/` | React, TypeScript, Vite, Tailwind CSS, in-browser video compression (Mediabunny) |
| Android app — `AndroidApp/` | Kotlin, Jetpack Compose, Retrofit, Media3 Transformer, WorkManager |
| Server — `deploy/`, `deploy.sh` | Linux, systemd, nginx, Let's Encrypt |

## Running locally

You need Node.js 20.6 or newer and Docker.

```bash
# Database: PostgreSQL 16 in Docker, listening on 127.0.0.1:5432
cd backend/docker && docker compose up -d && cd ..

# Backend: http://localhost:3001, API docs (Swagger UI) at /docs
cp .env.example .env
npm install
npx prisma migrate deploy   # create the tables
npm run db:generate         # generate the Prisma client
npm run db:seed             # optional: demo users
npm run dev
```

In a second terminal, from the repository root:

```bash
# Web app: http://localhost:3000; /api and /uploads go to the backend
cd FrontendServer
npm install
npm run dev
```

Sign-in uses Google or Telegram, so at least one of them has to be configured in `backend/.env` (see `.env.example`). To test without them, `AndroidApp/tools/local-site.mjs` serves a sign-in page signed with a test Telegram bot token; see [AndroidApp/README.md](AndroidApp/README.md).

## Android app

Build steps, the upload pipeline and testing against a local server are described in [AndroidApp/README.md](AndroidApp/README.md) (in Russian). In short: install JDK 21 and the Android SDK, then run `./gradlew assembleDebug`. Release APKs are published with `AndroidApp/publish.sh`, and the site offers them for download at `/app`.

## Deployment

`deploy.sh` updates the code on the server with `git pull`, builds the backend and the web app, applies database migrations and restarts the `sport-backend` and `sport-frontend` systemd services. The nginx configuration is in `deploy/nginx-sport.conf`.

## Documentation

Design documents are in [docs/](docs/), in Russian: the system logic ([logics.md](docs/logics.md)), architecture, database, REST API, UI, design system, the Android app and the Telegram channel.

## License

Copyright © 2026 Roman Prybluda, Anatoliy Solomichev, Eugene Tsarev.

Licensed under the [GNU Affero General Public License v3.0](LICENSE) only (AGPL-3.0-only). You can use, study, modify and share this code. If you distribute a modified version or run it as a network service, you must make its source code available under the same license.

## Authors

[Roman Prybluda](https://github.com/RomanPrybluda), [Anatoliy Solomichev](https://github.com/AnatoliySolomichev), [Eugene Tsarev](https://github.com/eugene-tsarev).
