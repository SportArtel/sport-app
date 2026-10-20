-- Фото к подходу из «Разного». У всех прежних подходов — видео.
ALTER TABLE "workout_sets" ADD COLUMN "media_kind" VARCHAR(8) NOT NULL DEFAULT 'video';
