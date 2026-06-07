# REST API для проекта командных турниров с видео-результатами

Файл: [Download description_api.md](sandbox:/mnt/data/description_api.md)  
Дата: 2026-02-27 (America/Chicago)  

## Сводка руководителя

Этот документ описывает **концептуальный дизайн REST API** для backend-сервиса турниров по упражнениям с подтверждением результата видео-метаданными. Дизайн построен вокруг доменной модели: **Users, Tournaments, Teams, Participations, Results, Exercises, Votes, Reports, Achievements, Auth, Admin**.

Ключевые проектные решения:

- Граница агрегата: **Tournament aggregate** отвечает за консистентные операции, влияющие на состав команд, участие, результаты и статус турнира (регистрация → активный → завершён).  
- Безопасность: единый вход через **JWT (Bearer)**, роли (**user/admin/superuser**), сквозной аудит, строгая валидация ввода. OAuth используется только как способ первичного получения идентичности.  
- Видео: **сырой аплоад видео не описывается**; API принимает/обновляет **метаданные** (provider/id/url/длительность/хэш/временные метки). Хранилище видео считается внешним и **не специфицировано**.  
- Идемпотентность: критичные POST/PUT операции (join/submit/vote/finish) поддерживают `Idempotency-Key`.  
- Масштаб и UX: списки поддерживают пагинацию/фильтры/сортировки; “тяжёлые” агрегации (лидерборды) допускают кэш/денормализацию.  
- Интеграции: событие **`tournament.finished`** публикуется во внутреннюю outbox и может доставляться по webhook подписчикам.

Ограничения источников: в текущем чате отсутствует доступ к упомянутым файлам `description_all_ui`, `logics`, `architecture`; поэтому конкретика UI/деталей логики отмечена как **не указано** и заполнена разумными дефолтами, согласованными с ранее зафиксированной доменной моделью.

## Контекст, допущения и терминология

- **Роли**
  - `user`: обычный пользователь
  - `admin`: администратор (управление турнирами/упражнениями, модерация)
  - `superuser`: расширенный администратор (управление ролями, критические операции)
- **Состояния пользователя**
  - `active`, `banned`, `deleted` (soft-delete)
- **Типы идентификаторов**
  - Все `id` — UUID (строка), если не указано иное.
- **Время**
  - Все `*_at` храним и передаём в ISO 8601 UTC (например, `2026-02-27T18:30:00Z`).
- **Инварианты домена (обязательные ограничения)**
  - Турнир имеет **ровно 2 команды**.
  - Пользователь может иметь **не более одного Participation** на турнир (то есть быть в одной из двух команд или не участвовать).
  - Результат (**Result**) — **не более одного** на Participation.
  - `repetitions` (кол-во повторений, заявленное пользователем) **неизменяемо** после первой отправки; администратор может только **снизить** `finalRepetitions` (≤ `repetitions`) с причиной.
  - Отправка результата допустима **только в разрешённом окне** (не указано в файлах → дефолт: `[start_at, end_at]` или отдельные `submission_open_at/submission_close_at`).
  - После `finished` турнир неизменяем (кроме строго административных пост-фактум действий, если бизнес это допускает; дефолт: запрещено).

## Общие стандарты API

### Версионирование и базовый URL

- Базовый путь: `/api/v1`
- Все ответы: `Content-Type: application/json; charset=utf-8`
- Для ошибок — `application/problem+json` (рекомендуется).

### Аутентификация, JWT и OAuth

- Доступ к защищённым эндпоинтам: `Authorization: Bearer <access_token>`.
- Refresh-token (дефолт): HttpOnly cookie `refresh_token` + CSRF защита для браузерных клиентов (не указано в источниках → дефолт).
- OAuth провайдеры (дефолт): entity["company","Google","tech company"] и entity["company","Telegram","messaging company"].

JWT payload (пример):
```json
{
  "sub": "uuid-user",
  "role": "user",
  "status": "active",
  "iat": 1760000000,
  "exp": 1760000900,
  "jti": "uuid-token-id"
}
```

### Ролевые проверки и “scopes”

- Для большинства операций достаточно ролей.
- Если нужно finer-grained управление (не указано → опционально), можно добавить scopes вида:
  - `tournaments:write`, `exercises:write`, `moderation:write`, `users:write`.

### Идемпотентность

Для операций, которые часто “дублируются” клиентом (повтор клика, повторы запросов из-за сети):

- Заголовок: `Idempotency-Key: <uuid-or-random-string>`
- Область: `(user_id, endpoint, idempotency_key)`
- TTL хранения: 24 часа (дефолт)
- Поведение: при повторе возвращаем **тот же** HTTP статус и тело ответа (или 409 при несовместимом повторе).

Операции, где **рекомендуется/требуется** `Idempotency-Key`:
- join/leave/switch team
- submit result / update video metadata
- vote up/down
- finish tournament (админ/система)

### Пагинация, фильтры, сортировка

Стандарт для списков:

- `limit` (1..100, дефолт 20)
- `cursor` (строка, курсорная пагинация)
- `sort` (например, `created_at` или `-created_at`)
- Фильтры — query params (например `status=active&from=...&to=...`).

Пример:
`GET /api/v1/tournaments?status=registration_open&sort=start_at&limit=20`

Ответ списка (общее соглашение):
```json
{
  "items": [ /* ... */ ],
  "page": {
    "limit": 20,
    "nextCursor": "opaque_cursor_string"
  }
}
```

### Rate limits (дефолт)

Если источники не задают лимиты, разумные дефолты:

- Общие: `60 req/min` на user_id, `120 req/min` на IP (для guest).
- Голосования: `20 req/min` на user_id.
- Отправка результата: `10 req/min` на user_id.
- Админ-операции: `30 req/min` на user_id.

В ответах можно добавлять:
- `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `X-RateLimit-Reset`.

### Формат ошибок

Рекомендуемый формат (Problem Details):
```json
{
  "type": "https://example.com/problems/validation-error",
  "title": "Validation error",
  "status": 400,
  "detail": "Field repetitions must be >= 0",
  "instance": "/api/v1/tournaments/..../results",
  "code": "VALIDATION_ERROR",
  "traceId": "req-uuid",
  "errors": [
    { "field": "repetitions", "message": "must be integer >= 0" }
  ]
}
```

### Безопасность и валидация ввода

- Валидация типов и границ (int диапазоны, длины строк, enum).
- Нормализация времени, запрет локальных времён без timezone.
- Защита от mass-assignment: PATCH принимает только whitelist полей.
- Для URL видео: allowlist доменов/провайдеров (если videoUrl передаётся), либо хранить только provider+id.
- Логи безопасности:
  - все `401/403` с причиной
  - вход/выход, refresh, revoke, смена роли, бан, админ-правки результатов
- Политика приватности:
  - у `deleted` пользователей публичный профиль возвращается в анонимизированном виде.

### Транзакционные границы и агрегаты

- **Tournament aggregate**: операции, меняющие состав участников/результаты/статус турнира, выполняются в транзакции и под блокировкой строки турнира (или альтернативой: optimistic concurrency + `version`).  
- События домена (например `tournament.finished`) формируются **в той же транзакции** через **outbox** (таблица `outbox_events`). Доставка webhook выполняется асинхронным воркером по outbox.

## Домены и эндпоинты

Ниже — домены API. Для краткости общие DTO/форматы ошибок вынесены в “Приложения”, а в эндпоинтах приведены “локальные” схемы и примеры.

### Домен Auth

**Назначение:** вход через OAuth, выдача/обновление JWT, завершение сессии, получение текущей сессии.  
**Base path:** `/api/v1/auth`  
**Ресурсы:** `Session`, `OAuthProvider`

#### GET /auth/oauth/{provider}/start

- **Доступ:** public
- **Назначение:** инициировать OAuth flow (получить redirect).
- **Path params:** `provider` = `google|telegram` (дефолт)
- **Query:** `redirect_uri` (куда вернуть UI), `state` (опционально)
- **Ответ 302** (redirect) или **200** (если backend отдаёт URL, зависит от фронта; не указано → дефолт 200):
```json
{ "authUrl": "https://provider/.../authorize?...",
  "state": "opaque" }
```
- **Ошибки:** `400 INVALID_PROVIDER`, `400 INVALID_REDIRECT_URI`.

**Побочные эффекты:** создаёт серверный `oauth_state` (если используется).

#### GET /auth/oauth/{provider}/callback

- **Доступ:** public
- **Назначение:** обработка `code` от провайдера, создание/обновление пользователя.
- **Query:** `code`, `state`
- **Ответ 200**:
```json
{
  "accessToken": "jwt",
  "expiresInSec": 900,
  "user": {
    "id": "uuid",
    "role": "user",
    "status": "active",
    "displayName": "Иван",
    "avatarUrl": "https://..."
  }
}
```
- **Валидация/инварианты:**
  - `state` должен совпадать (если включён).
  - пользователь в статусе `deleted` → дефолт: запрет логина или восстановление по политике (не указано → предложить: запрет, 403).
- **Ошибки:** `400 OAUTH_CODE_INVALID`, `401 OAUTH_EXCHANGE_FAILED`, `403 USER_BANNED`, `409 USER_DELETED`.

**Побочные эффекты:** upsert User, запись audit `auth.login`.

#### POST /auth/token/refresh

- **Доступ:** public (но требует refresh-cookie)
- **Назначение:** обновить access token.
- **Request:** пусто или `{ "refreshToken": "..." }` (если не cookie; не указано → дефолт cookie).
- **Ответ 200**:
```json
{ "accessToken": "jwt", "expiresInSec": 900 }
```
- **Ошибки:** `401 REFRESH_INVALID`, `403 USER_BANNED`.

#### POST /auth/logout

- **Доступ:** authenticated
- **Назначение:** инвалидировать refresh token(s) текущей сессии.
- **Ответ 204**  
- **Побочные эффекты:** revoke refresh tokens, audit `auth.logout`.

#### GET /auth/me

- **Доступ:** authenticated
- **Ответ 200:** User DTO (см. Users).

**Предложение для БД (Auth):**
- `users` (см. домен Users)
- `refresh_tokens`: `id`, `user_id`, `token_hash`, `issued_at`, `expires_at`, `revoked_at`, `user_agent`, `ip`
  - индексы: `user_id`, `token_hash` unique
- `oauth_identities`: `id`, `user_id`, `provider`, `provider_user_id`, `email`, `created_at`
  - unique `(provider, provider_user_id)`

### Домен Users

**Назначение:** профиль пользователя, публичные карточки, self soft-delete.  
**Base path:** `/api/v1` (эндпоинты под `/me`, `/users`)  
**Ресурсы:** `User`, `UserPublicProfile`

#### GET /me

- **Доступ:** authenticated
- **Ответ 200:**
```json
{
  "id": "uuid",
  "role": "user",
  "status": "active",
  "displayName": "Иван",
  "avatarUrl": "https://...",
  "rating": 1200,
  "createdAt": "2026-02-01T10:00:00Z"
}
```

#### PATCH /me

- **Доступ:** authenticated
- **Назначение:** обновить профиль (только whitelist).
- **Request (пример):**
```json
{
  "displayName": "Новое имя",
  "avatarUrl": "https://..."
}
```
- **Валидация:**
  - `displayName`: 1..64, без html
  - `avatarUrl`: валидный URL, allowlist доменов (опционально)
- **Ответ 200:** обновлённый профиль
- **Ошибки:** `400 VALIDATION_ERROR`.

#### DELETE /me

- **Доступ:** authenticated
- **Назначение:** soft-delete аккаунта.
- **Ответ 202** (если асинхронная очистка) или 204 (если сразу). Дефолт: `202`:
```json
{ "status": "delete_scheduled" }
```
- **Инварианты/побочные эффекты:**
  - Удаление не стирает исторические записи турниров; публичное имя/аватар могут быть анонимизированы.
  - audit `user.soft_delete`.

#### GET /users/{userId}

- **Доступ:** authenticated (или public, не указано → дефолт: authenticated)
- **Ответ 200 (public profile):**
```json
{
  "id": "uuid",
  "displayName": "Иван",
  "avatarUrl": "https://...",
  "rating": 1200,
  "achievementsSummary": {
    "gold": 1, "silver": 0, "bronze": 2, "teamCup": 1
  }
}
```
- **Особое поведение:** если пользователь `deleted` → возвращать:
```json
{ "id":"uuid", "displayName":"Удалённый пользователь", "avatarUrl": null, "rating": null }
```

**Предложение для БД (Users):**
- `users`: `id`, `role`, `status`, `display_name`, `avatar_url`, `rating`, `created_at`, `updated_at`, `deleted_at`, `banned_at`, `ban_reason`
  - индексы: `(status, role)`, `deleted_at`, `banned_at`

### Домен Tournaments

**Назначение:** жизненный цикл турнира, чтение публичных данных, админ CRUD, старт/финиш, лидерборды.  
**Base path:** `/api/v1/tournaments`  
**Ресурсы:** `Tournament`, `Team`, `Leaderboard`

#### GET /tournaments

- **Доступ:** public или authenticated (не указано → дефолт: public)
- **Фильтры (пример):** `status`, `exerciseId`, `from`, `to`, `q`
- **Ответ 200:** список турниров (пагинация стандартная)
```json
{
  "items": [
    {
      "id": "uuid",
      "title": "Турнир по отжиманиям",
      "status": "registration_open",
      "exerciseId": "uuid",
      "startAt": "2026-03-01T10:00:00Z",
      "endAt": "2026-03-01T18:00:00Z"
    }
  ],
  "page": { "limit": 20, "nextCursor": null }
}
```
- **Ошибки:** `400 INVALID_FILTER`.

#### GET /tournaments/{tournamentId}

- **Доступ:** public (дефолт)
- **Ответ 200:** детальная карточка
```json
{
  "id": "uuid",
  "title": "Турнир по отжиманиям",
  "description": "…",
  "status": "active",
  "exercise": { "id": "uuid", "name": "Отжимания" },
  "scoringMethod": "SUM",
  "startAt": "2026-03-01T10:00:00Z",
  "endAt": "2026-03-01T18:00:00Z",
  "submissionOpenAt": "2026-03-01T10:00:00Z",
  "submissionCloseAt": "2026-03-01T18:00:00Z",
  "teams": [
    { "id": "uuidA", "name": "Команда A", "membersCount": 12 },
    { "id": "uuidB", "name": "Команда B", "membersCount": 11 }
  ],
  "score": {
    "teamA": { "sum": 230, "avg": 19.2 },
    "teamB": { "sum": 210, "avg": 17.5 }
  }
}
```
- **Ошибки:** `404 TOURNAMENT_NOT_FOUND`.

#### GET /tournaments/{tournamentId}/leaderboard

- **Доступ:** public (дефолт)
- **Query:** `teamId` (опционально), `sort=finalRepetitions|-finalRepetitions`, `limit/cursor`
- **Ответ 200:**
```json
{
  "items": [
    {
      "user": { "id": "uuid", "displayName": "Иван" },
      "teamId": "uuidA",
      "repetitions": 25,
      "finalRepetitions": 22,
      "resultId": "uuidR"
    }
  ],
  "page": { "limit": 50, "nextCursor": "..." }
}
```

#### POST /tournaments

- **Доступ:** admin/superuser
- **Назначение:** создать турнир (в статусе `draft`).
- **Request:**
```json
{
  "title": "Турнир по отжиманиям",
  "description": "…",
  "exerciseId": "uuid",
  "startAt": "2026-03-01T10:00:00Z",
  "endAt": "2026-03-01T18:00:00Z",
  "submissionOpenAt": "2026-03-01T10:00:00Z",
  "submissionCloseAt": "2026-03-01T18:00:00Z",
  "scoringMethod": "SUM",
  "teams": [
    { "name": "Команда A" },
    { "name": "Команда B" }
  ]
}
```
- **Валидация/инварианты:**
  - `endAt > startAt`
  - `submissionCloseAt >= submissionOpenAt`
  - `teams.length == 2`
  - имена команд 1..64, уникальны внутри турнира
- **Ответ 201:** Tournament DTO
- **Ошибки:** `400 VALIDATION_ERROR`, `404 EXERCISE_NOT_FOUND`.

**Побочные эффекты:** audit `tournament.create`.

#### PATCH /tournaments/{tournamentId}

- **Доступ:** admin/superuser
- **Назначение:** изменить турнир (ограниченно).
- **Ограничения (дефолт):**
  - `draft` и `registration_open`: можно править большинство полей.
  - `active`: можно править только текстовые поля (title/description) и только если не влияет на правила (на усмотрение); дефолт: запрет → 409.
  - `finished`: запрет.
- **Request (пример):**
```json
{ "title": "Новое название", "description": "..." }
```
- **Ответ 200**
- **Ошибки:** `409 TOURNAMENT_IMMUTABLE`.

#### DELETE /tournaments/{tournamentId}

- **Доступ:** admin/superuser
- **Назначение:** удалить турнир (дефолт: soft-delete) только пока `draft`.
- **Ответ 204**
- **Ошибки:** `409 TOURNAMENT_NOT_DRAFT`.

#### POST /tournaments/{tournamentId}/registration/open

- **Доступ:** admin/superuser
- **Назначение:** открыть регистрацию (перевести `draft` → `registration_open`).
- **Идемпотентность:** поддерживается (Idempotency-Key).
- **Ответ 200:** турнир
- **Ошибки:** `409 INVALID_STATUS_TRANSITION`.

#### POST /tournaments/{tournamentId}/registration/close

- **Доступ:** admin/superuser
- **Назначение:** закрыть регистрацию (`registration_open` → `registration_closed` если используется, либо остаётся registration_open до start; не указано → дефолт добавляем статус `registration_closed`).
- **Ответ 200**
- **Ошибки:** `409 INVALID_STATUS_TRANSITION`.

#### POST /tournaments/{tournamentId}/start

- **Доступ:** admin/superuser или system (внутренний ключ)
- **Назначение:** начать турнир (`registration_open|registration_closed` → `active`).
- **Валидация:**
  - текущее время ≥ `startAt` (если forcedStart=false; не указано → дефолт: enforced)
- **Request (опционально):**
```json
{ "force": false }
```
- **Ответ 200**
- **Ошибки:** `409 INVALID_STATUS_TRANSITION`, `409 START_TIME_NOT_REACHED`.

#### POST /tournaments/{tournamentId}/finish

- **Доступ:** admin/superuser или system
- **Назначение:** завершить турнир, вычислить победителя, зафиксировать награды, сгенерировать событие `tournament.finished`.
- **Транзакция (Tournament aggregate):**
  - lock tournament row
  - freeze results (если требуется)
  - compute team scores (SUM/AVERAGE по `finalRepetitions`)
  - set `winnerTeamId`, `status=finished`, `finishedAt`
  - award achievements (gold/silver/bronze/teamCup — политика не указана → дефолт описан ниже)
  - insert outbox event `tournament.finished`
- **Request (опционально):**
```json
{ "force": false, "reason": "manual finish" }
```
- **Ответ 200:**
```json
{
  "tournamentId": "uuid",
  "status": "finished",
  "winnerTeamId": "uuidA",
  "score": { "teamA": { "sum": 230 }, "teamB": { "sum": 210 } },
  "awarded": { "achievementsCreated": 25 }
}
```
- **Ошибки:** `409 END_TIME_NOT_REACHED`, `409 INVALID_STATUS_TRANSITION`, `500 FINISH_COMPUTE_FAILED`.

**Политика наград (дефолт, если не указано):**
- `TEAM_CUP` всем участникам команды-победителя
- индивидуальные `GOLD/SILVER/BRONZE` — топ-3 по `finalRepetitions` среди всех участников турнира (или отдельно по командам — не указано → дефолт “в целом по турниру”).

**Предложение для БД (Tournaments):**
- `tournaments`: `id`, `title`, `description`, `exercise_id`, `status`, `scoring_method`, `start_at`, `end_at`, `submission_open_at`, `submission_close_at`, `winner_team_id`, `created_by`, `created_at`, `updated_at`, `finished_at`, `deleted_at`
  - индексы: `(status, start_at)`, `exercise_id`, `deleted_at`
- `teams`: `id`, `tournament_id`, `name`, `ordinal` (0/1), `created_at`, `updated_at`
  - unique `(tournament_id, ordinal)`, index `tournament_id`
- Опционально денормализация: `tournament_stats` для сумм/средних/кол-ва участников (если нужно оптимизировать лидерборды).

### Домен Teams (внутри турнира)

**Назначение:** чтение команд и, при необходимости, настройка команд до старта.  
**Base path:** `/api/v1/tournaments/{tournamentId}/teams`  
**Ресурсы:** `Team`

#### GET /tournaments/{tournamentId}/teams

- **Доступ:** public
- **Ответ 200:**
```json
{
  "items": [
    { "id": "uuidA", "name": "Команда A", "membersCount": 12 },
    { "id": "uuidB", "name": "Команда B", "membersCount": 11 }
  ]
}
```

#### PATCH /tournaments/{tournamentId}/teams/{teamId}

- **Доступ:** admin/superuser
- **Назначение:** изменить имя команды (если разрешено политикой).
- **Ограничения:** только до `active`.
- **Request:**
```json
{ "name": "Новая команда A" }
```
- **Ответ 200**
- **Ошибки:** `409 TEAM_IMMUTABLE_AFTER_START`, `404 TEAM_NOT_FOUND`.

**Предложение для БД (Teams):** см. домен Tournaments (таблица `teams`).

### Домен Participations

**Назначение:** вступление/выход/смена команды в турнире, просмотр состава.  
**Base path:** `/api/v1/tournaments/{tournamentId}/participations`  
**Ресурсы:** `Participation`

#### POST /tournaments/{tournamentId}/participations

- **Доступ:** authenticated (role user/admin/superuser), пользователь должен быть `active`
- **Назначение:** вступить в выбранную команду.
- **Request:**
```json
{ "teamId": "uuidA" }
```
- **Валидация/инварианты:**
  - турнир в статусе регистрации (`registration_open`)
  - user не banned/deleted
  - unique `(tournamentId, userId)`
  - `teamId` принадлежит турниру
- **Идемпотентность:** рекомендуется
- **Ответ 201:**
```json
{
  "id": "uuidP",
  "tournamentId": "uuidT",
  "userId": "uuidU",
  "teamId": "uuidA",
  "status": "active",
  "joinedAt": "2026-02-27T18:00:00Z"
}
```
- **Ошибки:** `409 TOURNAMENT_NOT_OPEN`, `409 ALREADY_PARTICIPATING`, `404 TEAM_NOT_FOUND`, `403 USER_BANNED`.

**Побочные эффекты:** audit `participation.join`, обновление счётчиков участников (если денормализовано).

#### DELETE /tournaments/{tournamentId}/participations/me

- **Доступ:** authenticated
- **Назначение:** выйти из турнира (пока позволяет статус).
- **Ограничения:** только до `active`, либо политика разрешает выход в active (не указано → дефолт: нельзя).
- **Ответ 204**
- **Ошибки:** `409 CANNOT_LEAVE_AFTER_START`, `404 NOT_PARTICIPATING`.

#### PATCH /tournaments/{tournamentId}/participations/me

- **Доступ:** authenticated
- **Назначение:** сменить команду до старта.
- **Request:**
```json
{ "teamId": "uuidB" }
```
- **Ответ 200**
- **Ошибки:** `409 CANNOT_SWITCH_AFTER_START`, `404 TEAM_NOT_FOUND`, `404 NOT_PARTICIPATING`.

#### GET /tournaments/{tournamentId}/participations

- **Доступ:** admin/superuser
- **Назначение:** список участий (для админ панели).
- **Фильтры:** `teamId`, `status`, `q` (по имени пользователя)
- **Ответ 200** (пагинация)
- **Ошибки:** `403 FORBIDDEN`.

**Предложение для БД (Participations):**
- `participations`: `id`, `tournament_id`, `user_id`, `team_id`, `status`, `joined_at`, `left_at`
  - unique `(tournament_id, user_id)`
  - индексы: `tournament_id`, `(tournament_id, team_id)`, `user_id`

### Домен Results

**Назначение:** отправка результата и видео-метаданных, просмотр результатов, административное снижение результата, отметка “видео изменено”.  
**Base path:** `/api/v1/tournaments/{tournamentId}/results` (для user) и `/api/v1/admin/results` (для админ действий)  
**Ресурсы:** `Result`, `VideoMetadata`

#### POST /tournaments/{tournamentId}/results

- **Доступ:** authenticated, user `active`
- **Назначение:** отправить результат участника.
- **Request:**
```json
{
  "repetitions": 25,
  "video": {
    "provider": "youtube",
    "externalId": "abcd1234",
    "url": "https://...",
    "durationSec": 45,
    "uploadedAt": "2026-03-01T12:00:00Z",
    "contentHash": "sha256:..."
  }
}
```
- **Валидация/инварианты:**
  - пользователь состоит в турнире (Participation существует, status active)
  - турнир `active`
  - текущее время внутри `[submissionOpenAt, submissionCloseAt]`
  - нет существующего Result для Participation (unique)
  - `repetitions`: integer 0..10000 (дефолт)
  - `video.provider` в allowlist, `durationSec` 1..600 (дефолт)
- **Побочные эффекты:**
  - создаёт Result (`finalRepetitions = repetitions`)
  - audit `result.submit`
  - (опционально) обновляет денормализованный счёт турнира
- **Идемпотентность:** рекомендуется (критично для UX)
- **Ответ 201:**
```json
{
  "id": "uuidR",
  "tournamentId": "uuidT",
  "userId": "uuidU",
  "teamId": "uuidA",
  "repetitions": 25,
  "finalRepetitions": 25,
  "isVideoEdited": false,
  "submittedAt": "2026-03-01T12:05:00Z"
}
```
- **Ошибки:** `404 TOURNAMENT_NOT_FOUND`, `404 NOT_PARTICIPATING`, `409 RESULT_ALREADY_SUBMITTED`, `409 SUBMISSION_WINDOW_CLOSED`, `403 USER_BANNED`.

#### GET /tournaments/{tournamentId}/results/me

- **Доступ:** authenticated
- **Ответ 200:** Result DTO + агрегаты (лайки/жалобы могут быть ограничены).

#### PATCH /tournaments/{tournamentId}/results/me/video

- **Доступ:** authenticated
- **Назначение:** обновить только видео-метаданные (например, если пользователь перезалил видео).  
- **Инвариант:** `repetitions` не меняется; если видео отличается → `isVideoEdited=true`, фиксируем `videoEditedAt`.
- **Request:**
```json
{
  "video": {
    "provider": "youtube",
    "externalId": "newid5678",
    "url": "https://...",
    "durationSec": 44,
    "uploadedAt": "2026-03-01T12:10:00Z",
    "contentHash": "sha256:..."
  }
}
```
- **Ограничения:** допустимо только пока окно сдачи открыто (дефолт).
- **Ответ 200**
- **Ошибки:** `409 SUBMISSION_WINDOW_CLOSED`, `404 RESULT_NOT_FOUND`.

#### GET /tournaments/{tournamentId}/results

- **Доступ:** admin/superuser (или public, если результаты публичны; не указано → дефолт: public leaderboard отдельным эндпоинтом, а сырые results — admin)
- **Фильтры:** `teamId`, `minFinalRepetitions`, `moderationStatus`, `sort=-finalRepetitions`
- **Ответ 200** (пагинация)

#### POST /admin/results/{resultId}/adjust

- **Доступ:** admin/superuser
- **Назначение:** снизить `finalRepetitions` (админ-мера).
- **Request:**
```json
{ "finalRepetitions": 22, "reason": "подозрение на читинг" }
```
- **Валидация/инварианты:**
  - `0 <= finalRepetitions <= repetitions`
  - результат принадлежит турниру (не важен статус турнира? дефолт: только до `finished`; если finished — 409)
- **Идемпотентность:** рекомендуется
- **Ответ 200:**
```json
{
  "id": "uuidR",
  "repetitions": 25,
  "finalRepetitions": 22,
  "adjustedAt": "2026-03-01T13:00:00Z",
  "adjustedBy": "uuidAdmin",
  "adjustReason": "подозрение на читинг"
}
```
- **Ошибки:** `400 VALIDATION_ERROR`, `409 FINAL_EXCEEDS_ORIGINAL`, `403 FORBIDDEN`, `404 RESULT_NOT_FOUND`, `409 TOURNAMENT_FINISHED_IMMUTABLE`.

**Побочные эффекты:** audit `result.adjust`, пересчёт командного счёта (если хранится), возможное изменение победителя (если допустить после финала — не рекомендуется).

**Предложение для БД (Results):**
- `results`: `id`, `tournament_id`, `participation_id`, `user_id`, `team_id` (денорм), `repetitions`, `final_repetitions`, `submitted_at`, `is_video_edited`, `video_edited_at`, `video_provider`, `video_external_id`, `video_url`, `video_duration_sec`, `video_uploaded_at`, `video_content_hash`, `adjusted_at`, `adjusted_by`, `adjust_reason`
  - unique `participation_id`
  - индексы: `(tournament_id, team_id)`, `(tournament_id, final_repetitions desc)`, `user_id`

### Домен Votes

**Назначение:** лайк/дизлайк результата. Дизлайк может создавать Report (жалобу).  
**Base path:** `/api/v1/results/{resultId}/vote`  
**Ресурсы:** `Vote`

#### PUT /results/{resultId}/vote

- **Доступ:** authenticated
- **Назначение:** поставить/обновить голос (идемпотентный PUT).
- **Request:**
```json
{ "type": "LIKE" }
```
или
```json
{ "type": "DISLIKE", "reasonCode": "FAKE_VIDEO", "comment": "похоже на монтаж" }
```
- **Валидация/инварианты:**
  - нельзя голосовать за собственный результат (дефолт: 409)
  - `DISLIKE` требует `reasonCode`
  - unique `(resultId, userId)`
- **Ответ 200:**
```json
{
  "resultId": "uuidR",
  "myVote": { "type": "DISLIKE", "reasonCode": "FAKE_VIDEO" },
  "counts": { "likes": 10, "dislikes": 2 }
}
```
- **Побочные эффекты:**
  - upsert Vote
  - если `DISLIKE` и политика включает автожалобу → создать/обновить Report в статусе `pending` (см. Reports)
  - audit `vote.set`
- **Ошибки:** `404 RESULT_NOT_FOUND`, `409 CANNOT_VOTE_OWN_RESULT`, `400 VALIDATION_ERROR`.

#### DELETE /results/{resultId}/vote

- **Доступ:** authenticated
- **Ответ 204**
- **Побочные эффекты:** удалить Vote, audit `vote.remove`.

**Предложение для БД (Votes):**
- `votes`: `id`, `result_id`, `user_id`, `type`, `reason_code`, `comment`, `created_at`, `updated_at`
  - unique `(result_id, user_id)`
  - индекс `result_id`

### Домен Reports

**Назначение:** жалобы на результаты, админ-ревью, принятие мер (включая adjust).  
**Base path:** `/api/v1` (user под `/results/{id}/reports`, admin под `/admin/reports`)  
**Ресурсы:** `Report`

#### POST /results/{resultId}/reports

- **Доступ:** authenticated
- **Назначение:** создать жалобу (если не создаётся автоматически по дизлайку).
- **Request:**
```json
{ "reasonCode": "FAKE_VIDEO", "comment": "..." }
```
- **Инварианты:**
  - один активный pending report от пользователя на результат (дефолт: unique `(result_id, reporter_id, status=pending)`)
- **Ответ 201:**
```json
{ "id": "uuidRep", "status": "pending", "createdAt": "2026-03-01T13:10:00Z" }
```
- **Ошибки:** `409 REPORT_ALREADY_EXISTS`, `404 RESULT_NOT_FOUND`.

#### GET /admin/reports

- **Доступ:** admin/superuser
- **Фильтры:** `status=pending|reviewed|resolved`, `tournamentId`, `resultId`, `sort=created_at|-created_at`, `limit/cursor`
- **Ответ 200**

#### GET /admin/reports/{reportId}

- **Доступ:** admin/superuser
- **Ответ 200:**
```json
{
  "id": "uuidRep",
  "status": "pending",
  "reasonCode": "FAKE_VIDEO",
  "comment": "...",
  "result": { "id": "uuidR", "userId": "uuidU", "tournamentId": "uuidT" },
  "reporter": { "id": "uuidX", "displayName": "..." },
  "createdAt": "..."
}
```

#### POST /admin/reports/{reportId}/review

- **Доступ:** admin/superuser
- **Назначение:** закрыть жалобу с решением; опционально инициировать админ-действие (например, adjust result).
- **Request:**
```json
{
  "decision": "RESOLVED", 
  "resolution": "Снижение результата на 3",
  "actions": [
    { "type": "ADJUST_RESULT", "resultId": "uuidR", "finalRepetitions": 22, "reason": "..." }
  ]
}
```
- **Транзакция:** review report + (если actions) применяются как единая админ-операция (лучше атомарно).
- **Ответ 200:** Report DTO
- **Ошибки:** `409 REPORT_ALREADY_REVIEWED`, `400 VALIDATION_ERROR`.

**Предложение для БД (Reports):**
- `reports`: `id`, `result_id`, `reporter_id`, `reason_code`, `comment`, `status`, `created_at`, `reviewed_at`, `reviewed_by`, `resolution`
  - индексы: `(status, created_at)`, `result_id`, `reporter_id`

### Домен Achievements

**Назначение:** выдача наград и просмотр достижений.  
**Base path:** `/api/v1` (user под `/me/achievements`, турнирные под `/tournaments/{id}/achievements`)  
**Ресурсы:** `Achievement`

#### GET /me/achievements

- **Доступ:** authenticated
- **Query:** `type` (опционально), `limit/cursor`, `sort=-awardedAt`
- **Ответ 200:**
```json
{
  "items": [
    {
      "id": "uuidA",
      "type": "TEAM_CUP",
      "tournamentId": "uuidT",
      "awardedAt": "2026-03-01T18:05:00Z",
      "meta": { "teamId": "uuidTeamWinner" }
    }
  ],
  "page": { "limit": 20, "nextCursor": null }
}
```

#### GET /tournaments/{tournamentId}/achievements

- **Доступ:** public
- **Ответ 200:** список наград турнира (например, победители/топ-3).

#### POST /admin/tournaments/{tournamentId}/achievements/recompute

- **Доступ:** superuser (дефолт)
- **Назначение:** пересчитать награды (опасная операция). По умолчанию запрещено после финала, но может потребоваться при админ-правках.  
- **Request:** `{ "force": true, "reason": "..." }`
- **Ответ 200**
- **Ошибки:** `409 IMMUTABLE`, `403 FORBIDDEN`.

**Предложение для БД (Achievements):**
- `achievements`: `id`, `user_id`, `tournament_id`, `type`, `awarded_at`, `meta_json`
  - unique `(user_id, tournament_id, type)`
  - индексы: `user_id`, `tournament_id`, `(type, awarded_at)`

### Домен Exercises

**Назначение:** справочник упражнений для турниров.  
**Base path:** `/api/v1/exercises` (read) и `/api/v1/admin/exercises` (write)  
**Ресурсы:** `Exercise`

#### GET /exercises

- **Доступ:** public
- **Фильтры:** `q`, `isActive` (если есть)
- **Ответ 200:** список упражнений

#### GET /exercises/{exerciseId}

- **Доступ:** public
- **Ответ 200:** карточка упражнения

#### POST /admin/exercises

- **Доступ:** admin/superuser
- **Request:**
```json
{
  "name": "Отжимания",
  "description": "…",
  "rules": "…",
  "isActive": true
}
```
- **Валидация:** `name` 1..128, уникально (дефолт)
- **Ответ 201**
- **Ошибки:** `409 EXERCISE_NAME_TAKEN`.

#### PATCH /admin/exercises/{exerciseId}

- **Доступ:** admin/superuser
- **Ответ 200**

#### DELETE /admin/exercises/{exerciseId}

- **Доступ:** superuser (дефолт)
- **Назначение:** деактивировать/удалить (рекомендуется soft-delete/deactivate, чтобы не ломать историю турниров).
- **Ответ 204**

**Предложение для БД (Exercises):**
- `exercises`: `id`, `name`, `description`, `rules`, `is_active`, `created_at`, `updated_at`, `deleted_at`
  - unique `name`, индекс `is_active`

### Домен Admin и модерация

**Назначение:** админ-управление пользователями, ролями, банами, аудит, опасные операции.  
**Base path:** `/api/v1/admin`  
**Ресурсы:** `AdminUserAction`, `AuditLog`

#### GET /admin/users

- **Доступ:** admin/superuser
- **Фильтры:** `status`, `role`, `q`, `sort`
- **Ответ 200** (пагинация)

#### POST /admin/users/{userId}/ban

- **Доступ:** admin/superuser
- **Request:**
```json
{ "reason": "спам" }
```
- **Ответ 200:** User (status=banned)
- **Ошибки:** `404 USER_NOT_FOUND`, `409 USER_ALREADY_BANNED`.
- **Побочные эффекты:** audit `user.ban`.

#### POST /admin/users/{userId}/unban

- **Доступ:** admin/superuser
- **Ответ 200**, audit `user.unban`.

#### PATCH /admin/users/{userId}/role

- **Доступ:** superuser
- **Request:**
```json
{ "role": "admin" }
```
- **Ответ 200**
- **Ошибки:** `403 FORBIDDEN`, `400 INVALID_ROLE`.
- **Побочные эффекты:** audit `user.role_change`.

#### POST /admin/users/{userId}/soft-delete

- **Доступ:** superuser
- **Назначение:** административный soft-delete (например по запросу пользователя).
- **Ответ 200/202**, audit `user.admin_soft_delete`.

#### GET /admin/audit-logs

- **Доступ:** superuser (дефолт)
- **Фильтры:** `actorUserId`, `action`, `resourceType`, `resourceId`, `from`, `to`
- **Ответ 200** (пагинация)

**Предложение для БД (Audit):**
- `audit_logs`: `id`, `actor_user_id`, `action`, `resource_type`, `resource_id`, `before_json`, `after_json`, `ip`, `user_agent`, `created_at`, `trace_id`
  - индексы: `(created_at)`, `(actor_user_id, created_at)`, `(resource_type, resource_id)`

### Домен Webhooks и события

**Назначение:** доставка событий внешним подписчикам (микросервисы/интеграции).  
**Base path:** `/api/v1/webhooks` (управление подписками)  
**События:** `tournament.finished` (обязательно), опционально `result.submitted`, `report.created`.

#### POST /webhooks/subscriptions

- **Доступ:** superuser (дефолт)
- **Request:**
```json
{
  "url": "https://partner.example.com/webhook",
  "events": ["tournament.finished"],
  "secret": "shared-secret-or-generated",
  "isActive": true
}
```
- **Ответ 201:**
```json
{
  "id": "uuidSub",
  "url": "https://partner.example.com/webhook",
  "events": ["tournament.finished"],
  "isActive": true,
  "createdAt": "2026-02-27T18:00:00Z"
}
```

#### GET /webhooks/subscriptions

- **Доступ:** superuser
- **Ответ 200:** список

#### PATCH /webhooks/subscriptions/{subscriptionId}

- **Доступ:** superuser
- **Ответ 200**

#### DELETE /webhooks/subscriptions/{subscriptionId}

- **Доступ:** superuser
- **Ответ 204**

**Доставка webhook (пуш от backend к подписчику):**
- HTTP POST на `subscription.url`
- Заголовки:
  - `X-Event-Id: uuid`
  - `X-Event-Type: tournament.finished`
  - `X-Event-Timestamp: 2026-03-01T18:05:00Z`
  - `X-Signature: hmac_sha256(secret, body)`

Payload `tournament.finished`:
```json
{
  "eventId": "uuidEvt",
  "type": "tournament.finished",
  "occurredAt": "2026-03-01T18:05:00Z",
  "data": {
    "tournamentId": "uuidT",
    "winnerTeamId": "uuidA",
    "scoringMethod": "SUM",
    "score": {
      "teamA": { "sum": 230, "avg": 19.2 },
      "teamB": { "sum": 210, "avg": 17.5 }
    },
    "achievements": {
      "teamCupAwarded": true,
      "top3": [
        { "userId": "uuidU1", "finalRepetitions": 30 },
        { "userId": "uuidU2", "finalRepetitions": 28 },
        { "userId": "uuidU3", "finalRepetitions": 27 }
      ]
    }
  }
}
```

**Outbox (для надёжной доставки):**
- `outbox_events`: `id`, `type`, `payload_json`, `status`, `created_at`, `available_at`, `attempts`, `last_error`
  - индексы: `(status, available_at)`, `(created_at)`

## Диаграммы и сравнительные таблицы

### Сравнение похожих эндпоинтов

| Сценарий | Пользовательский эндпоинт | Админский эндпоинт | Отличия доступа и инвариантов |
|---|---|---|---|
| Просмотр турниров | `GET /tournaments` | `GET /admin/tournaments` (опционально) | Админ может видеть удалённые/черновики, расширенные поля |
| Управление турниром | — | `POST/PATCH/DELETE /tournaments...` | Только admin/superuser; контроль переходов статусов |
| Вступление в турнир | `POST /tournaments/{id}/participations` | — | Проверка статуса регистрации, уникальность |
| Отправка результата | `POST /tournaments/{id}/results` | — | Окно сдачи, неизменяемость repetitions |
| Коррекция результата | — | `POST /admin/results/{id}/adjust` | Снижение finalRepetitions, обязателен reason, аудит |
| Жалоба | `POST /results/{id}/reports` | `POST /admin/reports/{id}/review` | Админ закрывает жалобу и может применить санкции |
| Права/бан | — | `PATCH /admin/users/{id}/role`, `POST /admin/users/{id}/ban` | Только superuser (роль), admin (бан), аудит |

### Sequence diagram: отправка результата

```mermaid
sequenceDiagram
  autonumber
  participant U as Client(User)
  participant API as API
  participant DB as DB
  participant OB as Outbox

  U->>API: POST /tournaments/{tId}/results (Idempotency-Key)
  API->>DB: BEGIN TX + lock tournament/participation
  API->>DB: validate: active, window open, participation exists, no result
  API->>DB: INSERT result (repetitions, finalRepetitions)
  API->>DB: INSERT audit_log (result.submit)
  API->>OB: INSERT outbox event (result.submitted) [optional]
  API->>DB: COMMIT
  API-->>U: 201 Created (Result DTO)
```

### Sequence diagram: завершение турнира

```mermaid
sequenceDiagram
  autonumber
  participant S as Scheduler/Admin
  participant API as API
  participant DB as DB
  participant OB as Outbox
  participant W as WebhookWorker
  participant P as PartnerEndpoint

  S->>API: POST /tournaments/{tId}/finish (Idempotency-Key)
  API->>DB: BEGIN TX + lock tournament
  API->>DB: validate: status=active, endAt reached (or force)
  API->>DB: compute scores from results.finalRepetitions
  API->>DB: set winnerTeamId, status=finished, finishedAt
  API->>DB: INSERT achievements
  API->>OB: INSERT outbox event tournament.finished
  API->>DB: COMMIT
  API-->>S: 200 OK (summary)

  W->>OB: poll pending outbox
  W->>P: POST webhook (signed) tournament.finished
  P-->>W: 2xx OK
  W->>OB: mark delivered
```

## Приложения

### Каталог кодов ошибок (рекомендуемые)

- `VALIDATION_ERROR` (400)
- `UNAUTHORIZED` (401)
- `FORBIDDEN` (403)
- `NOT_FOUND` (404)
- `CONFLICT` (409)
- `RATE_LIMITED` (429)
- `INTERNAL_ERROR` (500)

Домен-специфичные (пример):
- `TOURNAMENT_NOT_FOUND` (404)
- `TEAM_NOT_FOUND` (404)
- `EXERCISE_NOT_FOUND` (404)
- `NOT_PARTICIPATING` (404)
- `ALREADY_PARTICIPATING` (409)
- `TOURNAMENT_NOT_OPEN` (409)
- `START_TIME_NOT_REACHED` (409)
- `END_TIME_NOT_REACHED` (409)
- `SUBMISSION_WINDOW_CLOSED` (409)
- `RESULT_ALREADY_SUBMITTED` (409)
- `CANNOT_VOTE_OWN_RESULT` (409)
- `REPORT_ALREADY_EXISTS` (409)
- `TOURNAMENT_IMMUTABLE` (409)
- `TOURNAMENT_FINISHED_IMMUTABLE` (409)

### Общие DTO (сокращённо)

User DTO:
```json
{
  "id": "uuid",
  "displayName": "string",
  "avatarUrl": "string|null",
  "role": "user|admin|superuser",
  "status": "active|banned|deleted",
  "rating": 1200
}
```

Tournament DTO (ядро):
```json
{
  "id": "uuid",
  "title": "string",
  "status": "draft|registration_open|registration_closed|active|finished",
  "exerciseId": "uuid",
  "scoringMethod": "SUM|AVERAGE",
  "startAt": "date-time",
  "endAt": "date-time"
}
```

### Замечания по приватности и публикации данных

Если UI предполагает публичность:
- Турниры/лидерборды — public
- Видео URL — **не обязательно** public; можно возвращать только provider+externalId
- Персональные данные (email, provider ids) — никогда не возвращать через public API

### Минимальные требования к логированию

Рекомендуется журналировать:
- `auth.login`, `auth.logout`, `auth.refresh`
- `tournament.create/update/status_transition/start/finish`
- `participation.join/leave/switch`
- `result.submit/video_update/adjust`
- `vote.set/remove`
- `report.create/review`
- `user.ban/unban/role_change/soft_delete`
с `traceId`, `ip`, `userAgent`, `actorUserId`.