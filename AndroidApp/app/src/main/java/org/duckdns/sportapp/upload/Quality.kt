package org.duckdns.sportapp.upload

import kotlinx.serialization.Serializable
import java.util.Locale
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.roundToLong

/**
 * Лесенка качества — та же, что на сайте (`QUALITY_LADDER`, `recommendedQuality`,
 * `needsQualityChoice`, `bitrateFor` в FrontendServer/src/lib/videoCompressCore.ts).
 *
 * Расходиться им нельзя: ролик с телефона и ролик из браузера должны выглядеть одинаково
 * и весить одинаково. Меняется здесь — меняется и там.
 *
 * 480p при 2 Мбит/с — на подходе видно и хват, и подбородок над перекладиной. Ниже спускаемся
 * только ради длины: зарядку меряют минутами, и постоянный битрейт превращает её в сотни
 * мегабайт, которые человек отдаёт по мобильной сети.
 */
@Serializable
enum class VideoQuality(val label: String, val height: Int, val bitrate: Int, val hint: String) {
    Q480("480p", 480, 2_000_000, "как раньше — лучше видно детали"),
    Q360("360p", 360, 1_200_000, "вдвое легче, движение и счёт видны"),
    Q240("240p", 240, 600_000, "для самых длинных роликов"),
}

object VideoLadder {
    /** Дольше этого сжимать в 480p уже расточительно — и по времени, и по размеру. */
    private const val LONG_CLIP_SEC = 3 * 60
    private const val VERY_LONG_CLIP_SEC = 8 * 60

    /** Потолок готового ролика: даже на выбранном качестве длинный ролик не разрастается. */
    private const val TARGET_MAX_BYTES = 120L * 1024 * 1024
    /** Ниже не опускаемся: там уже каша вместо движения. */
    private const val MIN_VIDEO_BITRATE = 500_000

    fun recommended(durationSec: Double): VideoQuality = when {
        !durationSec.isFinite() || durationSec <= 0 -> VideoQuality.Q480
        durationSec > VERY_LONG_CLIP_SEC -> VideoQuality.Q240
        durationSec > LONG_CLIP_SEC -> VideoQuality.Q360
        else -> VideoQuality.Q480
    }

    /** Спрашивать ли человека про качество, или ролик короткий и выбор не нужен. */
    fun needsChoice(durationSec: Double): Boolean = durationSec.isFinite() && durationSec > LONG_CLIP_SEC

    fun bitrateFor(quality: VideoQuality, durationSec: Double): Int {
        val base = quality.bitrate
        if (!durationSec.isFinite() || durationSec <= 0) return base
        val fitted = TARGET_MAX_BYTES * 8 / durationSec
        return min(base.toDouble(), max(MIN_VIDEO_BITRATE.toDouble(), fitted)).roundToInt()
    }

    /** Примерный вес готового ролика — для подсказки рядом с выбором качества. */
    fun estimatedBytes(quality: VideoQuality, durationSec: Double): Long =
        (bitrateFor(quality, durationSec).toDouble() * durationSec / 8).roundToLong()

    /**
     * Ролик уже лёгкий, и второй раз его жать незачем: перекодирование только испортит
     * картинку, а веса не снимет. Так приходят ролики, уже пережатые телеграмом.
     */
    fun alreadyLight(displayHeight: Int, sizeBytes: Long, durationMs: Long, quality: VideoQuality): Boolean {
        if (displayHeight <= 0 || durationMs <= 0) return false
        val currentBitrate = sizeBytes * 8000 / durationMs
        return displayHeight <= quality.height && currentBitrate <= quality.bitrate * 13L / 10
    }
}

/** Пределы — те же, что у сервера и у формы на сайте. */
object UploadLimits {
    /** Столько принимают nginx и сервер. */
    const val MAX_UPLOAD_BYTES = 500L * 1024 * 1024

    /**
     * Потолок для НЕсжатого ролика. Серверный предел — про то, что мы согласны принять, а этот —
     * про то, что реально доедет с телефона: мобильная сеть не успевает передать больше за
     * пятиминутное ожидание nginx.
     */
    const val MAX_UNCOMPRESSED_BYTES = 150L * 1024 * 1024

    const val MAX_PHOTO_BYTES = 30L * 1024 * 1024
    /** Фото на подход из «Разного» — столько же Telegram кладёт в один альбом. */
    const val MAX_PHOTOS = 10
    const val MAX_REPS = 10_000
    const val MAX_NOTE = 200
    const val MAX_FREE_TEXT = 80
}

/** «12.3 МБ», «640 КБ» — как на сайте. */
fun formatSize(bytes: Long): String =
    if (bytes >= 1024 * 1024) String.format(Locale.US, "%.1f МБ", bytes / 1024.0 / 1024.0)
    else "${max(1L, (bytes / 1024.0).roundToLong())} КБ"

/** «2 мин», «40 сек» — ожидание называется словами, а не процентами. */
fun humanDuration(sec: Double): String = if (sec < 90) "${sec.roundToInt()} сек" else "${(sec / 60).roundToInt()} мин"
