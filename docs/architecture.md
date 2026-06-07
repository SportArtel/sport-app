Файл для архитектуры приложения

# 1. Технические ограничения и инфраструктура

1.1. Масштаб проекта

На начальном этапе проект рассчитан примерно на 100 пользователей.

Архитектура должна быть простой, без избыточной оптимизации под высокие нагрузки.

При этом структура базы данных должна позволять дальнейшее масштабирование.

1.2. Технологический стек

Основная база данных: PostgreSQL.

ORM: Prisma.

Серверная часть: Node.js.

При проектировании структуры БД необходимо учитывать особенности Prisma:

- ограничения по enum,
- особенности работы связей,
- каскадные удаления,
- составные уникальные индексы,
- ограничения транзакций.

1.3. Хранение видео

Видео-доказательства хранятся на внешнем файловом хостинге.

В базе данных хранятся только метаданные видео:

- URL или путь к файлу;
- технические параметры (опционально: размер, длительность, тип файла);
- флаг изменения видео.

При удалении пользователя видео физически удаляются из файлового хранилища.\
\


# 2. Общее техническое описание

Архитектура приложения построена по принципу разделения ответственности между слоями системы. Backend API, сервер рендеринга и frontend работают независимо и взаимодействуют через HTTP.

2.1 Backend API (бизнес-логика + авторизация)

Backend API является центральным слоем системы и отвечает за:

- Аутентификацию пользователей (JWT: access + refresh)
- Авторизацию и проверку ролей (User, Moderator, Admin)
- Реализацию бизнес-логики турниров
- Проверку статусов турниров
- Обработку отправки результатов
- Начисление наград и расчёт рейтингов
- Модерацию жалоб
- Управление транзакциями
- Валидацию входящих данных
- Взаимодействие с базой данных

Backend API не содержит логики отображения страниц и не зависит от UI.

Используемые технологии:

- Node.js
- Fastify
- PostgreSQL
- Prisma ORM
- JWT

2.2 Сервер рендеринга страниц / Frontend Server

Сервер рендеринга отвечает за:

- Отдачу HTML-страниц пользователю
- Раздачу статических файлов (JS, CSS, изображения)
- Проксирование запросов к Backend API
- Маршрутизацию
- Настройку reverse proxy

Сервер рендеринга не содержит бизнес-логики и не взаимодействует напрямую с базой данных.

Используемые технологии:

- React build (Vite)

2.3 Frontend (клиентская часть)

Frontend выполняется в браузере пользователя и отвечает за:

- Отображение пользовательского интерфейса
- Навигацию между страницами
- Управление состоянием UI
- Отправку HTTP-запросов к Backend API
- Обработку ответов сервера
- Управление access token
- Обновление токена через refresh-механизм

Frontend не содержит бизнес-логики турниров.

Используемые технологии:

- React
- TypeScript
- Tailwind CSS
- React Router
- Fetch API / Axios
- React Query (или аналог)

2.4 Общая схема взаимодействия

1. Браузер получает HTML от Frontend Server.
2. После загрузки страницы frontend выполняет JS-код.
3. Frontend отправляет запросы к Backend API.
4. Backend применяет бизнес-логику и возвращает JSON.
5. Frontend обновляет интерфейс на основе ответа.

Архитектура позволяет в будущем:

- добавить мобильное приложение,
- заменить frontend без изменения backend,
- масштабировать backend независимо от клиентской части.



# 3. Backend API — структура проекта (файлы и папки)

Backend API реализуется как **modular monolith** на Fastify: доменная логика разделена на модули (Auth, Users, Tournaments, Results и т.д.), но деплоится одним сервисом.

В качестве основы доменной модели и набора эндпоинтов используются документы **api.md** и **logics.md**.

## 3.1 Принципы организации кода

- **REST API с версионированием:** `/api/v1/...`
- **Разделение по доменам:** каждый домен API оформляется отдельным модулем.
- **Слои внутри модуля:**
  - `routes` — описание HTTP маршрутов и подключение middleware (auth/roles)
  - `schemas` — валидация входящих данных (DTO) и описания ответов
  - `controllers` — адаптер HTTP → доменный сервис
  - `services` — бизнес-логика (правила из logics.md)
  - `repositories` — работа с БД через Prisma (без бизнес-логики)
- **Единый формат ошибок** и централизованный обработчик.
- **Транзакции Prisma** в сервисах для операций, меняющих состояние турнира/результата.

## 3.2 Рекомендуемая структура папок

```text
backend/
  package.json
  tsconfig.json
  prisma/
    schema.prisma
    migrations/
    seed.ts
  src/
    app.ts                 # сборка Fastify инстанса (plugins + routes)
    server.ts              # запуск сервера, graceful shutdown

    config/
      env.ts               # чтение и валидация ENV
      constants.ts         # константы (лимиты, дефолты)

    plugins/
      prisma.plugin.ts     # PrismaClient + lifecycle
      auth.plugin.ts       # JWT, refresh, cookie/headers (по выбранной стратегии)
      cors.plugin.ts
      rateLimit.plugin.ts
      swagger.plugin.ts    # опционально
      logger.plugin.ts

    common/
      http/
        errors.ts          # AppError + problem details
        reply.ts           # единые helpers для ответа
      auth/
        guards.ts          # requireAuth / requireRole
        jwt.ts             # типы payload, утилиты
      utils/
        time.ts
        pagination.ts
        idempotency.ts

    modules/
      auth/
        auth.routes.ts
        auth.schemas.ts
        auth.controller.ts
        auth.service.ts
        auth.repo.ts
        index.ts

      users/
        users.routes.ts
        users.schemas.ts
        users.controller.ts
        users.service.ts
        users.repo.ts
        index.ts

      tournaments/
        tournaments.routes.ts
        tournaments.schemas.ts
        tournaments.controller.ts
        tournaments.service.ts
        tournaments.repo.ts
        index.ts

      participations/
        participations.routes.ts
        participations.schemas.ts
        participations.controller.ts
        participations.service.ts
        participations.repo.ts
        index.ts

      results/
        results.routes.ts
        results.schemas.ts
        results.controller.ts
        results.service.ts
        results.repo.ts
        index.ts

      votes/
        votes.routes.ts
        votes.schemas.ts
        votes.controller.ts
        votes.service.ts
        votes.repo.ts
        index.ts

      reports/
        reports.routes.ts
        reports.schemas.ts
        reports.controller.ts
        reports.service.ts
        reports.repo.ts
        index.ts

      achievements/
        achievements.routes.ts
        achievements.schemas.ts
        achievements.controller.ts
        achievements.service.ts
        achievements.repo.ts
        index.ts

      exercises/
        exercises.routes.ts
        exercises.schemas.ts
        exercises.controller.ts
        exercises.service.ts
        exercises.repo.ts
        index.ts

      admin/
        admin.routes.ts
        admin.schemas.ts
        admin.controller.ts
        admin.service.ts
        admin.repo.ts
        index.ts

      webhooks/
        webhooks.routes.ts
        webhooks.schemas.ts
        webhooks.controller.ts
        webhooks.service.ts
        webhooks.repo.ts
        index.ts

    jobs/
      tournamentScheduler.ts    # перевод статусов по времени (опционально)
      outboxWorker.ts           # доставка событий / webhooks (если используется outbox)
      userDeletionWorker.ts     # удаление видео из внешнего хранилища при soft delete

    test/
      helpers/
      modules/

  docker/
    Dockerfile
    docker-compose.yml
```

## 3.3 Что лежит в каждом модуле (шаблон)

### index.ts

Точка входа модуля. Экспортирует функцию регистрации (Fastify plugin), подключает `routes` и зависимости.

### \*.routes.ts

- Описывает HTTP маршруты (GET/POST/PATCH/DELETE)
- Подключает `requireAuth`, `requireRole`
- Привязывает handler из `controller`

### \*.schemas.ts

- DTO для `params/query/body`
- Общие схемы ответов
- Валидация (например Zod) и приведение типов

### \*.controller.ts

- Забирает данные из запроса
- Вызывает `service`
- Формирует ответ (без бизнес-логики)

### \*.service.ts

- Основные правила (жизненный цикл турниров, ограничения редактирования результата, начисление наград)
- Использует `prisma.$transaction` для атомарных операций
- При необходимости пишет в outbox/audit

### \*.repo.ts

- Чистые функции чтения/записи через Prisma
- Индексы/where/select/include
- Не содержит проверок статусов и прочих доменных правил

## 3.4 Маппинг модулей на домены API

Список модулей соответствует доменам из **api.md**:

- `auth` — OAuth вход, refresh, logout, `me`
- `users` — профиль `/me`, публичные профили
- `tournaments` — список/карточка турнира, лидерборды, админ-CRUD
- `participations` — вступление/выход/смена команды
- `results` — отправка/редактирование результата и видео-метаданных
- `votes` — лайки/дизлайки
- `reports` — жалобы и модерация жалоб
- `achievements` — награды и выдача очков
- `exercises` — справочник упражнений
- `admin` — управление пользователями/ролями/банами и опасные операции
- `webhooks` — подписки на события (если используем outbox)

## 3.5 Точки, где учитываются правила из logics.md

- Проверка **ролей**: `user/admin/superadmin`
- Проверка **статусов пользователя**: `active/banned/deleted`
- Жизненный цикл турнира: `draft → registration_open → active → review → finished` (если используется стадия review)
- Ограничения участия: одна команда на турнир, смена команды только до `active`
- Правила результата: окно сдачи, возможность редактирования/удаления результата и фиксация после `finished`
- Голосование и жалобы: нельзя голосовать за себя, дизлайк создаёт жалобу и не редактируется пользователем
- Награды и рейтинг: начисление при завершении турнира, очки фиксируются и агрегируются

## 3.6 Где реализуется интеграция с внешним видео-хранилищем

Backend хранит только метаданные видео в БД. Физическое удаление видео при `soft delete` пользователя выполняется в `jobs/userDeletionWorker.ts` (через SDK/HTTP внешнего хостинга) и вызывается из `users.service.ts`.

## 3.7 Swagger / документация

По желанию можно генерировать Swagger/OpenAPI на основе схем из `*.schemas.ts` (например через `@fastify/swagger`). Это помогает держать контракт API синхронным и удобным для мобильного клиента.

