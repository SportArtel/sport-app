-- До десяти фото на подход из «Разного» и альбом из них в телеграм-группе.
ALTER TABLE "workout_sets" ADD COLUMN     "photo_urls" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "telegram_album_ids" INTEGER[] DEFAULT ARRAY[]::INTEGER[];

-- Подходы с одним фото, записанные до списка: их фото — в video_url.
UPDATE "workout_sets" SET "photo_urls" = ARRAY["video_url"] WHERE "media_kind" = 'photo';
