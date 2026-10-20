-- Публикация подходов в телеграм-канал группы.
--
-- Ник нужен для подписи под видео: пост в канале выходит от бота, и без ника не видно,
-- чей это подход.
ALTER TABLE "users" ADD COLUMN "telegram_username" VARCHAR(32);

-- Куда ушёл пост подхода и чем: по этому его правят при переносе и удаляют вместе с подходом.
ALTER TABLE "workout_sets" ADD COLUMN "telegram_chat_id" VARCHAR(64);
ALTER TABLE "workout_sets" ADD COLUMN "telegram_message_id" INTEGER;
ALTER TABLE "workout_sets" ADD COLUMN "telegram_post_kind" VARCHAR(8);
