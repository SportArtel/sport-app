package org.duckdns.sportapp

import org.duckdns.sportapp.upload.VideoLadder
import org.duckdns.sportapp.upload.VideoQuality
import org.duckdns.sportapp.upload.formatSize
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Лесенка качества обязана совпадать с сайтом (videoCompressCore.ts): ролик с телефона и из
 * браузера должны весить одинаково. Числа ниже посчитаны тем же кодом на сайте.
 */
class VideoLadderTest {

    @Test
    fun recommendedQualityFollowsClipLength() {
        assertEquals(VideoQuality.Q480, VideoLadder.recommended(60.0))
        assertEquals(VideoQuality.Q480, VideoLadder.recommended(180.0))
        assertEquals(VideoQuality.Q360, VideoLadder.recommended(181.0))
        assertEquals(VideoQuality.Q360, VideoLadder.recommended(480.0))
        assertEquals(VideoQuality.Q240, VideoLadder.recommended(481.0))
        assertEquals(VideoQuality.Q480, VideoLadder.recommended(0.0))
        assertEquals(VideoQuality.Q480, VideoLadder.recommended(Double.NaN))
    }

    @Test
    fun choiceIsOfferedOnlyForLongClips() {
        assertFalse(VideoLadder.needsChoice(180.0))
        assertTrue(VideoLadder.needsChoice(181.0))
        assertFalse(VideoLadder.needsChoice(Double.POSITIVE_INFINITY))
    }

    @Test
    fun bitrateIsCappedBySizeAndFloored() {
        // Минута — потолок качества: 120 МБ на ролик здесь далеко.
        assertEquals(2_000_000, VideoLadder.bitrateFor(VideoQuality.Q480, 60.0))
        // Десять минут в 480p упираются в 120 МБ: 1 006 632 960 бит / 600 с.
        assertEquals(1_677_722, VideoLadder.bitrateFor(VideoQuality.Q480, 600.0))
        // Час в 240p — уже ниже пола, и пол побеждает.
        assertEquals(500_000, VideoLadder.bitrateFor(VideoQuality.Q240, 3600.0))
        assertEquals(1_200_000, VideoLadder.bitrateFor(VideoQuality.Q360, 0.0))
    }

    @Test
    fun alreadyLightClipIsNotRecompressed() {
        // 1080p с телефона — жмём.
        assertFalse(VideoLadder.alreadyLight(displayHeight = 1920, sizeBytes = 150L * 1024 * 1024, durationMs = 60_000, quality = VideoQuality.Q480))
        // 480p на 1.5 Мбит/с, как после телеграма, — оставляем.
        assertTrue(VideoLadder.alreadyLight(displayHeight = 480, sizeBytes = 11_250_000, durationMs = 60_000, quality = VideoQuality.Q480))
        // 480p, но на 8 Мбит/с — жмём: разрешение то, а вес нет.
        assertFalse(VideoLadder.alreadyLight(displayHeight = 480, sizeBytes = 60_000_000, durationMs = 60_000, quality = VideoQuality.Q480))
        // Не знаем длительности — не гадаем.
        assertFalse(VideoLadder.alreadyLight(displayHeight = 480, sizeBytes = 1_000, durationMs = 0, quality = VideoQuality.Q480))
    }

    @Test
    fun sizesReadLikeOnTheSite() {
        assertEquals("12.3 МБ", formatSize((12.3 * 1024 * 1024).toLong()))
        assertEquals("640 КБ", formatSize(640L * 1024))
        assertEquals("1 КБ", formatSize(10))
    }
}
