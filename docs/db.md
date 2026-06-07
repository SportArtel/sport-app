# Проектирование схемы базы данных (PostgreSQL)

## Резюме  
**Контекст.** Предполагается система турниров с пользователями, командами и видео-результатами. Каждый турнир включает две команды, участники загружают видео с показателями (например, количеством повторений), за которые получают оценки и лайки, при необходимости вызывая модерацию или жалобы. У пользователей есть роли (user, moderator, admin), возможна регистрация событий (аудит). Данные должны храниться в PostgreSQL, видео – во внешнем хранилище (S3) с метаданными в БД. Считаем, что удаление следует реализовать как мягкое (soft delete)【12†L85-L90】, так как запись должна оставаться для истории и аналитики.  

**Архитектурные решения.** Схема будет **нормализована** (3NF), минимизируя дублирование и поддерживая консистентность данных. Ключевые сущности: `users`, `roles`, `teams`, `tournaments`, `participants` (участники турниров, связывает пользователей с командами и турнирами), `results` (результаты/видео), а также справочные таблицы `likes`, `reports`, `notifications` и вспомогательные `user_roles` (m2m) и `audit_logs`. Для часто изменяемых атрибутов (статус результата, рейтинг) сохраняем историю/журналы. Для агрегации (рейтинги, лидеры) предусмотрены материализованные представления или специальные таблицы, позволяющие быстро выбирать накопленные данные【8†L51-L58】.  

**Масштабирование и производительность.** Рассчитано на средний — высокий трафик (десятки тысяч пользователей). Предусмотрены индексы на часто запрашиваемые поля (например, комбинация `(tournament_id, score)` для быстрого ранжирования результатов, уникальные индексы на логин/email) и частичные индексы по полю `deleted_at` для soft delete【40†L125-L129】【12†L85-L90】. Для тяжёлых запросов (сводные отчёты и рейтинги) рекомендуем материализованные представления, которые кэшируют результаты запросов и заметно ускоряют выдачу【8†L51-L58】. История изменений (аудит) может вестись триггерами и вспомогательными таблицами (например, расширением PGHist)【21†L51-L59】: оно сохраняет предыдущие значения полей и метаданные транзакций. 

**Политика удалений и связей.** Используем soft delete (`deleted_at TIMESTAMPTZ`), помечая записи вместо физического удаления【12†L85-L90】. При этом уникальные ограничения оформляем через частичные индексы, например `UNIQUE (...) WHERE deleted_at IS NULL`, что игнорирует помеченные записи【40†L125-L129】. Внешние ключи настроены с `ON DELETE CASCADE` в большинстве вспомогательных таблиц (например, `user_roles`, `participants`, `likes`, `reports`), чтобы при удалении (или архивировании) пользователя/турнира автоматически удалялись связанные данные. Основные бизнес-сущности (турнир, результат) можно ставить на `ON DELETE RESTRICT`, запрещая удалять завершённые мероприятия без явного очищения данных (или переводя их в статус «архив»). 

## Нормализованная схема  

### Таблица `users` (пользователи)  
**Назначение:** Учётные записи участников (игроков и модераторов) системы.  
- `id` — `SERIAL` (или `BIGSERIAL`), **NOT NULL**, **PRIMARY KEY**. Уникальный идентификатор пользователя. Генерируется автоматически при создании.  
- `email` — `VARCHAR(255)`, **NOT NULL**, **UNIQUE** (частично, см. ниже). Электронная почта/логин пользователя. Используется для входа, уникальна среди **активных** записей (`WHERE deleted_at IS NULL`).  
- `password_hash` — `VARCHAR(255)`, **NOT NULL**. Хеш пароля пользователя. Требуется для аутентификации.  
- `full_name` — `VARCHAR(255)`, NOT NULL. Имя пользователя (или никнейм). Используется в UI.  
- `created_at` — `TIMESTAMP WITH TIME ZONE`, **NOT NULL**, **DEFAULT now()**. Время создания учётной записи.  
- `updated_at` — `TIMESTAMP WITH TIME ZONE`, **NOT NULL**, **DEFAULT now()**. Время последнего обновления записи. Обновляется триггером или приложением.  
- `deleted_at` — `TIMESTAMP WITH TIME ZONE`, NULLABLE, **DEFAULT NULL**. Метка о мягком удалении (soft delete)【12†L85-L90】. При «удалении» пользователя поле заполняется текущей датой-временем. Записи с `deleted_at IS NOT NULL` по умолчанию не показываются в приложении. Для индексации активных пользователей используется частичный индекс (`WHERE deleted_at IS NULL`)【40†L125-L129】.  
**Ограничения:** PRIMARY KEY (`id`); уникальный индекс на `email` с условием `deleted_at IS NULL` (partial UNIQUE). CHECK-ограничений нет (см. enum-поля).  
**Индексы:** PK `id`; частичный уникальный индекс `(email) WHERE deleted_at IS NULL` для учёта soft delete【40†L125-L129】. Рекомендуется добавить индекс по `(deleted_at)` (для выборок активных записей).  
**Пояснение:** Каждая учётная запись создаётся один раз (`created_at` неизменяемо). Поля `updated_at` и `deleted_at` заполняются при изменении/удалении. Связи: один `user` может иметь несколько записей в `user_roles`, `participants`, `results`, `likes`, `reports` (отношения 1:N).  

### Таблица `roles` (роли)  
**Назначение:** Возможные роли пользователей: `user`, `moderator`, `admin`, и т.п.  
- `id` — `SMALLSERIAL`, **NOT NULL**, **PRIMARY KEY**. Код роли.  
- `name` — `VARCHAR(50)`, **NOT NULL**, **UNIQUE**. Символьное имя роли. Например: `user`, `moderator`, `admin`.  
- `description` — `TEXT`, NULLABLE. Описание роли.  
- `created_at` — `TIMESTAMP WITH TIME ZONE`, **NOT NULL**, **DEFAULT now()**. Дата создания роли. Обычно роли предопределены и не часто меняются.  
**Ограничения:** PRIMARY KEY (`id`), UNIQUE (`name`).  
**Индексы:** PK `id`; UNIQUE `name`.  
**Пояснение:** Роли используются для разграничения доступа. Таблица небольшая и изменения в ней редки. Один `role` может быть присвоен многим `user` (через связную таблицу `user_roles`)【18†L47-L54】. Нет soft delete (роли задаются администратором, логического удаления не требуется).

### Таблица `user_roles` (связка пользователей и ролей)  
**Назначение:** M:N связь между `users` и `roles` для назначения нескольким пользователям различных ролей【18†L47-L54】.  
- `user_id` — `INT`, **NOT NULL**, **FK→users(id)**, часть составного PK.  
- `role_id` — `INT`, **NOT NULL**, **FK→roles(id)**, часть составного PK.  
- `assigned_at` — `TIMESTAMP WITH TIME ZONE`, **NOT NULL**, **DEFAULT now()**. Когда роль была назначена пользователю.  
**Ограничения:** PRIMARY KEY (`user_id`, `role_id`) — композиция. FOREIGN KEY (`user_id`) REFERENCES `users(id)` **ON DELETE CASCADE**, FOREIGN KEY (`role_id`) REFERENCES `roles(id)` **ON DELETE RESTRICT** (удаление роли не допускается, если привязана).  
**Индексы:** PK `(user_id, role_id)`. Дополнительно индекс по `role_id` (нет необходимости при каскаде удаления роли — его может не быть).  
**Пояснение:** При удалении пользователя автоматически удаляются все его роли (ON DELETE CASCADE). При обновлении ролей таблица участвует лишь при назначении/снятии прав. Кардинальность: **один пользователь – многие роли**, **одна роль – много пользователей**.  

### Таблица `teams` (команды)  
**Назначение:** Команды участников турниров (например, «Team A» и «Team B»). Может быть расширено для произвольного количества команд.  
- `id` — `SMALLSERIAL`, **NOT NULL**, **PRIMARY KEY**. Код команды.  
- `name` — `VARCHAR(100)`, **NOT NULL**, **UNIQUE**. Название команды (например, «Команда A»).  
- `created_at` — `TIMESTAMP WITH TIME ZONE`, **NOT NULL**, **DEFAULT now()**. Время создания записи.  
- `deleted_at` — `TIMESTAMP WITH TIME ZONE`, NULLABLE. Мягкое удаление команды (при необходимости снять команду из турниров, не удаляя навсегда).  
**Ограничения:** PRIMARY KEY (`id`), UNIQUE (`name`).  
**Индексы:** PK `id`; UNIQUE `name`. При soft delete аналогично можно использовать partial index для уникальности, если команда может «удаляться».  
**Пояснение:** Сущность команд неизменна на протяжении жизни турнира. Если требуется динамичное создание новых команд, то они просто добавляются в эту таблицу. Одной команде могут соответствовать многие пользователи (через `participants`) и много турниров (если использовать `tournament_teams`).

### Таблица `tournaments` (турниры)  
**Назначение:** Информация о турнирах (событиях соревнования). Каждый турнир связывает две или более команды и пользователей.  
- `id` — `SERIAL`, **NOT NULL**, **PRIMARY KEY**. Идентификатор турнира.  
- `name` — `VARCHAR(200)`, **NOT NULL**. Название турнира.  
- `start_date` — `DATE`, **NOT NULL**. Дата начала турнира (время опционально).  
- `end_date` — `DATE`, NULLABLE. Дата окончания или deadline. Если `NULL`, турнир открыт до закрытия результатов.  
- `status` — `VARCHAR(20)`, **NOT NULL**, **DEFAULT 'pending'**. Статус турнира: `pending` (готовится), `active` (идёт), `finished` (завершён), `archived`. Можно сделать ENUM или справочную таблицу.  
- `created_at` — `TIMESTAMP WITH TIME ZONE`, **NOT NULL**, **DEFAULT now()**. Время создания турнира.  
- `updated_at` — `TIMESTAMP WITH TIME ZONE`, **NOT NULL**, **DEFAULT now()**. Время последнего обновления.  
- `deleted_at` — `TIMESTAMP WITH TIME ZONE`, NULLABLE. Мягкое удаление турнира (используется редко – турнир обычно не удаляется физически).  
**Ограничения:** PRIMARY KEY (`id`). Для `status` можно добавить CHECK (например, ограничение значений в ('pending','active','finished','archived')).  
**Индексы:** PK `id`. Индекс по `(status, start_date)` при выборе активных турниров. Частичный индекс по `(deleted_at)` для фильтрации (опционально).  
**Пояснение:** Один турнир включает записи в `participants` (какая команда с кем) и `results`. Удаление турнира по умолчанию запрещено, либо мягкое — сотрудники админки переводят в `deleted_at`. 

### Таблица `tournament_teams` (команды турнира)  
**Назначение:** Связывает команды и турниры (особенно если количество команд не фиксировано). Можно указать, какие команды участвуют в данном турнире.  
- `tournament_id` — `INT`, **NOT NULL**, **FK→tournaments(id)**, часть PK.  
- `team_id` — `INT`, **NOT NULL**, **FK→teams(id)**, часть PK.  
- `order_num` — `INT`, NOT NULL, **DEFAULT 1**. Порядковый номер/ранг команды в турнирной таблице (опционально; если нужно упорядочить команды).  
**Ограничения:** PRIMARY KEY (`tournament_id`, `team_id`). FOREIGN KEY (`tournament_id`) REFERENCES `tournaments(id)` **ON DELETE CASCADE**, FOREIGN KEY (`team_id`) REFERENCES `teams(id)` **ON DELETE RESTRICT**.  
**Индексы:** PK `(tournament_id, team_id)`. Индекс на `team_id` при частом запросе турнирных игр по команде.  
**Пояснение:** Обычно в одном турнире фиксированно две команды, но для гибкости сделаем связь M:N. Связь M:N (турнир-команда). При удалении турнира удаляются записи. Кардинальность: **один турнир – много команд**, **одна команда – много турниров**.

### Таблица `participants` (участники турнира)  
**Назначение:** Учёт участия пользователей в турнирах и их распределения по командам.  
- `id` — `SERIAL`, **NOT NULL**, **PRIMARY KEY**. Уникальный идентификатор записи.  
- `user_id` — `INT`, **NOT NULL**, **FK→users(id)**. Ссылка на участника.  
- `team_id` — `INT`, **NOT NULL**, **FK→teams(id)**. Ссылка на команду, в которой участник выступает.  
- `tournament_id` — `INT`, **NOT NULL**, **FK→tournaments(id)**. Ссылка на турнир.  
- `joined_at` — `TIMESTAMP WITH TIME ZONE`, **NOT NULL**, **DEFAULT now()**. Дата и время присоединения к турниру.  
- `left_at` — `TIMESTAMP WITH TIME ZONE`, NULLABLE. Время выхода/удаления из турнира (для истории).  
**Ограничения:** FOREIGN KEY (`user_id`) REFERENCES `users(id)` **ON DELETE CASCADE**, FOREIGN KEY (`team_id`) REFERENCES `teams(id)` **ON DELETE RESTRICT**, FOREIGN KEY (`tournament_id`) REFERENCES `tournaments(id)` **ON DELETE CASCADE**. UNIQUE (`user_id`, `tournament_id`) — пользователь не может участвовать в одном турнире несколько раз.  
**Индексы:** PK `id`. Индексы по `(tournament_id)`, `(team_id)`, `(user_id)` для выборок по турниру, команде или пользователю.  
**Пояснение:** Запись создаётся при регистрации пользователя в турнир (выбор команды). При удалении пользователя или турнира запись удаляется (CASCADE). `left_at` используется для soft remove участника из турнира.  

### Таблица `results` (результаты)  
**Назначение:** Загруженные результаты участников турнира (например, видео с количеством повторений).  
- `id` — `SERIAL`, **NOT NULL**, **PRIMARY KEY**. Идентификатор результата.  
- `user_id` — `INT`, **NOT NULL**, **FK→users(id)**. Участник, загрузивший результат.  
- `tournament_id` — `INT`, **NOT NULL**, **FK→tournaments(id)**. Турнир, к которому относится результат.  
- `team_id` — `INT`, **NOT NULL**, **FK→teams(id)**. Команда участника (для ускорения выборок и отчетности).  
- `score` — `INT`, **NOT NULL**. Основной числовой результат (например, число повторений).  
- `video_url` — `TEXT`, **NOT NULL**. Ссылка на видео в S3 (или относительный путь).  
- `status` — `VARCHAR(20)`, **NOT NULL**, **DEFAULT 'pending'**. Статус модерации: `pending`, `approved`, `rejected`. Можно вынести в ENUM.  
- `comment` — `TEXT`, NULLABLE. Комментарий модератора или автора результата.  
- `retries` — `INT`, **NOT NULL**, **DEFAULT 0**. Количество попыток/обновлений результата (увеличивается при пересдаче, если разрешено).  
- `created_at` — `TIMESTAMP WITH TIME ZONE`, **NOT NULL**, **DEFAULT now()**. Время создания результата.  
- `updated_at` — `TIMESTAMP WITH TIME ZONE`, **NOT NULL**, **DEFAULT now()**. Время последнего изменения (например, после модерации).  
- `deleted_at` — `TIMESTAMP WITH TIME ZONE`, NULLABLE. Мягкое удаление результата (например, после жалобы или обмана).  
**Ограничения:** PRIMARY KEY (`id`). FOREIGN KEY (`user_id`) REFERENCES `users(id)` **ON DELETE CASCADE**, FOREIGN KEY (`tournament_id`) REFERENCES `tournaments(id)` **ON DELETE CASCADE**, FOREIGN KEY (`team_id`) REFERENCES `teams(id)` **ON DELETE SET NULL** (или CASCADE, см. бизнес-логику). UNIQUE (`user_id`, `tournament_id`) — пользователь может предоставить результат одного турнира только один раз.  
**Индексы:** PK `id`. Уникальный индекс `(user_id, tournament_id)`. Индекс `(tournament_id, score DESC)` для быстрого получения лучшего результата в турнире. Индекс по `status` (если часто фильтруют по статусу модерации). Частичный индекс по `(deleted_at)` при soft delete для выборок только активных результатов.  
**Пояснение:** Запись создаётся при первой загрузке результата. Поля `updated_at` и `status` обновляются при модерации или админ-правках (возможно, посредством триггеров). Если админ меняет `score` или `status`, старые значения могут сохраняться в `audit_logs`. При удалении пользователя или турнира этот результат удаляется. 

### Таблица `likes` (лайки/голоса)  
**Назначение:** Хранение отметок «лайк» пользователя к чужим результатам.  
- `id` — `SERIAL`, **NOT NULL**, **PRIMARY KEY**.  
- `user_id` — `INT`, **NOT NULL**, **FK→users(id)**. Пользователь, поставивший лайк.  
- `result_id` — `INT`, **NOT NULL**, **FK→results(id)**. Результат, которому поставлен лайк.  
- `created_at` — `TIMESTAMP WITH TIME ZONE`, **NOT NULL**, **DEFAULT now()**. Время выставления лайка.  
**Ограничения:** PRIMARY KEY (`id`). FOREIGN KEY (`user_id`) REFERENCES `users(id)` **ON DELETE CASCADE**, FOREIGN KEY (`result_id`) REFERENCES `results(id)` **ON DELETE CASCADE**. UNIQUE (`user_id`, `result_id`) — пользователь может лайкнуть результат лишь один раз.  
**Индексы:** PK `id`. Индекс `result_id` (для подсчёта лайков конкретного результата).  
**Пояснение:** Кардинальность: один результат может иметь много лайков (от разных пользователей), один пользователь может лайкнуть много результатов. При удалении пользователя или результата соответствующие лайки удаляются.  

### Таблица `reports` (жалобы)  
**Назначение:** Журналы жалоб/репортов на результаты (модерация нежелательного контента или ошибок).  
- `id` — `SERIAL`, **NOT NULL**, **PRIMARY KEY**.  
- `user_id` — `INT`, **NOT NULL**, **FK→users(id)**. Пользователь, подавший жалобу.  
- `result_id` — `INT`, **NOT NULL**, **FK→results(id)**. Результат, на который пожаловались.  
- `reason` — `TEXT`, **NOT NULL**. Причина жалобы (текстовое описание или код причины).  
- `created_at` — `TIMESTAMP WITH TIME ZONE`, **NOT NULL**, **DEFAULT now()**. Время подачи жалобы.  
- `status` — `VARCHAR(20)`, **NOT NULL**, **DEFAULT 'new'**. Статус обработки жалобы: `new`, `resolved`, `rejected`.  
- `moderator_id` — `INT`, NULLABLE, **FK→users(id)**. Модератор, рассмотревший жалобу.  
**Ограничения:** PRIMARY KEY (`id`). FOREIGN KEY (`user_id`) REFERENCES `users(id)` **ON DELETE SET NULL**, FOREIGN KEY (`result_id`) REFERENCES `results(id)` **ON DELETE CASCADE**, FOREIGN KEY (`moderator_id`) REFERENCES `users(id)` **ON DELETE SET NULL**.  
**Индексы:** PK `id`. Индекс по `(result_id)`, по `(status)` (для выборки новых жалоб).  
**Пояснение:** При удалении результата все связанные жалобы удаляются. Удаление пользователя-пользователя оставляет жалобу с `user_id=NULL`. Кардинальность: один результат может получить много жалоб; один пользователь может подать несколько жалоб.  

### Таблица `notifications` (уведомления)  
**Назначение:** Уведомления пользователей о событиях (начало турнира, ответ на жалобу, победа и т.п.).  
- `id` — `SERIAL`, **NOT NULL**, **PRIMARY KEY**.  
- `user_id` — `INT`, **NOT NULL**, **FK→users(id)**. Получатель уведомления.  
- `type` — `VARCHAR(50)`, **NOT NULL**. Тип уведомления (например, `tournament_start`, `complaint_resolved` и т.д.). Может быть ENUM.  
- `entity_id` — `INT`, NULLABLE. Идентификатор связанной сущности (например, `tournament_id` или `result_id`).  
- `message` — `TEXT`, NULLABLE. Сообщение (для удобства передачи текста уведомления).  
- `is_read` — `BOOLEAN`, **NOT NULL**, **DEFAULT FALSE**. Признак прочтения.  
- `created_at` — `TIMESTAMP WITH TIME ZONE`, **NOT NULL**, **DEFAULT now()**. Время создания уведомления.  
**Ограничения:** PRIMARY KEY (`id`). FOREIGN KEY (`user_id`) REFERENCES `users(id)` **ON DELETE CASCADE**.  
**Индексы:** PK `id`. Индекс `user_id`, `(user_id, is_read)` для быстрого выбора непрочитанных.  
**Пояснение:** При удалении пользователя все его уведомления удаляются. 

### Таблица `audit_logs` (журнал аудита)  
**Назначение:** Хранение истории изменений важных таблиц (например, `results`, `tournaments`, `users`). Реализуется через триггеры или специальные расширения【21†L51-L59】.  
- `id` — `SERIAL`, **NOT NULL**, **PRIMARY KEY**.  
- `table_name` — `VARCHAR(50)`, **NOT NULL**. Название изменённой таблицы.  
- `record_id` — `INT`, **NOT NULL**. PK затронутой записи.  
- `operation` — `VARCHAR(10)`, **NOT NULL**. Тип операции: `INSERT`, `UPDATE`, `DELETE`.  
- `data_old` — `JSONB`, NULLABLE. Старая версия строки (для UPDATE/DELETE).  
- `data_new` — `JSONB`, NULLABLE. Новая версия (для INSERT/UPDATE).  
- `changed_by` — `INT`, NULLABLE. Пользователь (или сервис), который сделал изменение.  
- `changed_at` — `TIMESTAMP WITH TIME ZONE`, **NOT NULL**, **DEFAULT now()**. Время изменения.  
**Ограничения:** PRIMARY KEY (`id`). FOREIGN KEY (`changed_by`) REFERENCES `users(id)` **ON DELETE SET NULL**.  
**Индексы:** PK `id`. Индексы `(table_name, record_id)` для выборки истории конкретной записи.  
**Пояснение:** Триггер на каждую из таблиц (INSERT/UPDATE/DELETE) будет записывать строку в `audit_logs`. Такое хранение истории позволяет на любом шаге увидеть изменения полей и вернуть состояние таблицы на прошлый момент【21†L51-L59】.  

### Таблица `rating_snapshots` (снимки рейтинга)  
**Назначение:** Хранение периодических снимков рейтинга пользователей/команд для быстрого анализа (например, рейтинг в конце турнира или еженедельный).  
- `id` — `SERIAL`, **NOT NULL**, **PRIMARY KEY**.  
- `user_id` — `INT`, NULLABLE, **FK→users(id)**. Пользователь (если рейтинг личный).  
- `team_id` — `INT`, NULLABLE, **FK→teams(id)**. Команда (если нужен командный рейтинг).  
- `tournament_id` — `INT`, NULLABLE, **FK→tournaments(id)**. Турнир, к которому относится рейтинг.  
- `score` — `INT`, **NOT NULL**. Итоговое значение рейтинга (напр. сумма баллов).  
- `snapshot_at` — `TIMESTAMP WITH TIME ZONE`, **NOT NULL**, **DEFAULT now()**. Момент снятия рейтинга.  
**Ограничения:** PRIMARY KEY (`id`). FOREIGN KEYS на `user_id`, `team_id`, `tournament_id` (обычно NULLABLE).  
**Индексы:** PK `id`. Индекс `(user_id, snapshot_at)` или `(team_id, snapshot_at)` для поиска последнего снимка.  
**Пояснение:** Снимки могут генерироваться периодически (cron) по результатам турниров или активности. Это позволяет избежать тяжёлых агрегаций «на лету» (см. материализованные представления【8†L51-L58】).

## Альтернативные варианты архитектуры

В таблице ниже сравним **нормализованную схему** с альтернативными подходами (денормализация/JSONB и Event Sourcing) по ключевым параметрам:

|Подход                        |Особенности                                                                  |Преимущества                                                              |Недостатки                                                              |
|------------------------------|-----------------------------------------------------------------------------|--------------------------------------------------------------------------|------------------------------------------------------------------------|
|Нормализованная схема         |Данные разбиты на связанные таблицы (3NF), связи 1-N/M-N.                    |Избежание дублирования, консистентность данных, простота обновления элементов.|Много соединений (JOIN) при выборках, необходимость сложных запросов и индексов для производительности.|
|Денормализованная (с JSONB)   |Хранение целых агрегатов или поддокументов в полях JSONB (например, все параметры результата в одном JSON).|Гибкость структуры, меньше таблиц/кодов в приложении, быстрая разработка MVP【32†L31-L35】, лёгкое добавление полей без миграций.|Дублирование данных, риск рассогласования, сложнее гарантировать целостность (нужны триггеры или код). Увеличение размера данных и сложность запросов к полям JSON.|
|Событийно-ориентированный (Event Sourcing)|Все изменения записываются как события; текущее состояние системы реконструируется последовательной обработкой событий【26†L1-L4】.|Полная история изменений и событий (удобно откатывать или восстанавливать состояние на момент времени), лёгкость аудита【26†L1-L4】.|Сложная структура запросов (обычно требуется CQRS – отдельные «read models»), eventual consistency между сущностями. Большая инфраструктурная стоимость (кофборды сообщений) и высокая сложность реализации.|
 
Каждый подход имеет свои «узкие места». Нормализованная схема гарантирует целостность и ясность, но на этапе прототипа может быть медленнее. Денормализация через JSONB даёт быструю гибкость и упрощает код (минимум JOIN)【32†L31-L35】【32†L37-L40】, но потенциально усложняет масштабирование (при росте объёмов может потребоваться разбиение на нормальные таблицы). Event Sourcing обеспечивает аудит и откат, но требует дополнительного слоя обработки событий и усложняет чтение данных. Выбор зависит от приоритетов (скорость разработки vs сложность запросов vs история изменений).

```mermaid
erDiagram
    USERS {
      int id PK
      varchar email
      varchar name
    }
    ROLES {
      int id PK
      varchar name
    }
    USER_ROLES {
      int user_id FK
      int role_id FK
    }
    TEAMS {
      int id PK
      varchar name
    }
    TOURNAMENTS {
      int id PK
      varchar name
    }
    PARTICIPANTS {
      int id PK
      int user_id FK
      int team_id FK
      int tournament_id FK
    }
    RESULTS {
      int id PK
      int user_id FK
      int tournament_id FK
      int score
    }
    LIKES {
      int id PK
      int user_id FK
      int result_id FK
    }
    REPORTS {
      int id PK
      int user_id FK
      int result_id FK
      varchar reason
    }
    USERS ||--o{ USER_ROLES : "has"
    ROLES ||--o{ USER_ROLES : "assigned_to"
    USERS ||--o{ PARTICIPANTS : "participates_in"
    TEAMS ||--o{ PARTICIPANTS : "has_members"
    TOURNAMENTS ||--o{ PARTICIPANTS : "includes"
    USERS ||--o{ RESULTS : "submits"
    TOURNAMENTS ||--o{ RESULTS : "includes"
    RESULTS ||--o{ LIKES : "receives"
    USERS ||--o{ LIKES : "gives"
    RESULTS ||--o{ REPORTS : "reported"
    USERS ||--o{ REPORTS : "makes"
```

## Индексы и примеры типовых запросов  
- **Получить результаты турнира (ранжирование):**  
  ```sql
  SELECT u.full_name, r.score, r.status 
  FROM results r 
  JOIN users u ON u.id = r.user_id 
  WHERE r.tournament_id = :t_id AND r.deleted_at IS NULL 
  ORDER BY r.score DESC;
  ```  
  **Индекс:** `(tournament_id, score DESC)` ускорит сортировку по баллам. Кроме того, индекс `(tournament_id)` поможет быстро находить нужный турнир. Частичный индекс по `deleted_at IS NULL` обеспечит быстрый отбор нероторированных записей【40†L125-L129】.  

- **Поиск пользователя по email:**  
  ```sql
  SELECT * FROM users WHERE email = :email AND deleted_at IS NULL;
  ```  
  **Индекс:** Частичный уникальный индекс на `email WHERE deleted_at IS NULL` обеспечивает быстрое нахождение по email и разрешает повторную регистрацию удалённого email【12†L85-L90】【40†L125-L129】.  

- **Рейтинг пользователей (последний снимок):**  
  ```sql
  SELECT score FROM rating_snapshots 
  WHERE user_id = :user_id 
  ORDER BY snapshot_at DESC LIMIT 1;
  ```  
  **Индекс:** `(user_id, snapshot_at)` для быстрого доступа к последней записи.  

- **Непрочитанные уведомления:**  
  ```sql
  SELECT * FROM notifications 
  WHERE user_id = :user_id AND is_read = FALSE;
  ```  
  **Индекс:** `(user_id, is_read)` позволит быстро выбрать все новые уведомления пользователя.  

- **Поиск ролей пользователя:**  
  ```sql
  SELECT r.name 
  FROM user_roles ur 
  JOIN roles r ON r.id = ur.role_id 
  WHERE ur.user_id = :user_id;
  ```  
  **Индекс:** `(user_id)` в `user_roles` и PK у `roles` обеспечивают оптимальный JOIN.  

- **Материализованные представления:** для тяжёлых аналитических запросов (например, лидеры по неделям или агрегаты по турнирам) рекомендуется создавать materialized view и периодически их обновлять【8†L51-L58】. Это избавит от повторной агрегации при каждом запросе.  

## Миграция и Prisma  
Схема спроектирована с учётом генерации через Prisma ORM. Главное при миграции: в файле `schema.prisma` нужно задать модели, соответствующие таблицам выше. Например:  

```prisma
model User {
  id         Int      @id @default(autoincrement())
  email      String   @unique
  full_name  String
  password   String
  created_at DateTime @default(now())
  updated_at DateTime @updatedAt
  deleted_at DateTime? @default(null)
  roles      UserRole[]
  results    Result[]
  // ...
}

model Role {
  id   Int    @id @default(autoincrement())
  name String @unique
  users UserRole[]
}

model UserRole {
  user   User @relation(fields: [userId], references: [id], onDelete: Cascade)
  userId Int
  role   Role @relation(fields: [roleId], references: [id])
  roleId Int
  @@id([userId, roleId])
}

model Team {
  id   Int    @id @default(autoincrement())
  name String @unique
  // ...
}

model Tournament {
  id        Int       @id @default(autoincrement())
  name      String
  startDate DateTime
  endDate   DateTime?
  status    String    @default("pending")
  participants Participant[]
  results   Result[]
}

// и так далее для других моделей
```

В Prisma **@relation** описывает связи. Для полей с `ON DELETE CASCADE` используйте атрибут `onDelete: Cascade` (по умолчанию Prisma мимикрирует CASCADE для Postgres)【37†L1-L8】. Поля `deleted_at`, `created_at`, `updated_at` в Prisma маппятся на `DateTime?`, обычно с `@default(now())`. Для ENUM-полей можно использовать Prisma-Enum (например, `enum RoleName { user moderator admin }`). 

При миграции через `prisma migrate` будет создана эквивалентная схема в Postgres. Учтите, что некоторые детали (частичные индексы, сложные CHECK-констрейнты) Prisma автоматически не поддерживает — их нужно добавить вручную через SQL-миграции (`@@index`, `@@unique` не допускают условие). Например, частичный UNIQUE нужно прописать через `@@index([email], map: "users_email_partial_idx", where: "deleted_at IS NULL")`. 

**Замечания:** Построение схемы для Prisma предполагает snake_case имен в БД и camelCase в Prisma-моделях или наоборот (нужно согласовать). Важно, что многие-to-many через явную модель `UserRole` или `Participant` в Prisma задаются явным образом, как в примере выше (Prisma может создать автоматическую промежуточную таблицу, но тогда в ней нельзя хранить дополнительные поля). Для миграций рекомендуется использовать **prisma migrate dev** и проверять корректность DDL; данные в таблицах при миграциях желательно резервировать. 

**Вывод:** Нормализованная схема обеспечивает целостность данных и масштабируемость. Из узких мест возможны тяжёлые агрегаты (решаются материализованными представлениями【8†L51-L58】) и индексы при soft delete (решаются partial-индексами【40†L125-L129】). Альтернативные подходы (денормализация, event sourcing) применимы при особых требованиях (гибкость, история), но требуют компромисса в сложности запросов и разработке. С помощью Prisma реализацию схемы можно генерировать автоматически, не забывая учесть детали (ENUM, каскады, индексы) вручную.  

