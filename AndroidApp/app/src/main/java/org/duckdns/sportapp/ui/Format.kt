package org.duckdns.sportapp.ui

import org.duckdns.sportapp.data.Measurement
import org.duckdns.sportapp.data.WorkoutSet
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import java.util.Locale

/**
 * Даты и подписи — теми же словами, что на сайте.
 *
 * День подхода — дата по Гринвичу: так её считает сервер, так её ставит и сайт. В Москве
 * после полуночи местное «сегодня» уже завтра по Гринвичу, и подход «сегодняшним днём»
 * сервер отклонил бы как записанный в будущее.
 */
object Format {
    private val ru = Locale.forLanguageTag("ru")
    private val time = DateTimeFormatter.ofPattern("HH:mm", ru)

    // Названия — свои, а не из java.time: на части Android он отдаёт месяц в именительном
    // падеже, и выходит «26 октябрь». Сокращения — как у сайта (toLocaleDateString ru-RU).
    private val monthsGenitive = listOf(
        "января", "февраля", "марта", "апреля", "мая", "июня",
        "июля", "августа", "сентября", "октября", "ноября", "декабря",
    )
    private val monthsShort = listOf("янв.", "февр.", "мар.", "апр.", "мая", "июн.", "июл.", "авг.", "сент.", "окт.", "нояб.", "дек.")
    private val weekdays = listOf("понедельник", "вторник", "среда", "четверг", "пятница", "суббота", "воскресенье")
    private val weekdaysShort = listOf("Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс")

    fun todayUtc(): LocalDate = LocalDate.now(ZoneOffset.UTC)

    /** «Сегодня», «Вчера», «Пн, 13 окт.». */
    fun day(iso: String): String {
        val date = runCatching { LocalDate.parse(iso) }.getOrNull() ?: return iso
        val today = todayUtc()
        return when (date) {
            today -> "Сегодня"
            today.minusDays(1) -> "Вчера"
            else -> "${weekdaysShort[date.dayOfWeek.value - 1]}, ${shortDay(date)}"
        }
    }

    /** «20 окт.» — для подписей, где день недели лишний. */
    fun shortDay(date: LocalDate): String = "${date.dayOfMonth} ${monthsShort[date.monthValue - 1]}"

    /** «Сегодня, 20 окт.» — для выбора дня подхода. */
    fun pickedDay(date: LocalDate): String {
        val today = todayUtc()
        val prefix = when (date) {
            today -> "Сегодня, "
            today.minusDays(1) -> "Вчера, "
            else -> ""
        }
        return prefix + shortDay(date)
    }

    /**
     * Когда закроется неделя — в местном времени. Неделя считается по Гринвичу, но показывать
     * человеку UTC нельзя: в Москве она закрывается в понедельник 02:59, в Нью-Йорке — в
     * воскресенье 19:59, и без перевода граница становится ловушкой.
     */
    fun weekDeadline(endsAt: String): String? = runCatching {
        val local = Instant.parse(endsAt).atZone(ZoneId.systemDefault())
        "${weekdays[local.dayOfWeek.value - 1]}, ${local.dayOfMonth} ${monthsGenitive[local.monthValue - 1]}, ${local.format(time)}"
    }.getOrNull()

    /** «осталось 2 дн. 5 ч.» — как в плитке на сайте. */
    fun weekTimeLeft(endsAt: String): String {
        val ms = (runCatching { Instant.parse(endsAt).toEpochMilli() }.getOrNull() ?: return "") - System.currentTimeMillis()
        if (ms <= 0) return "неделя закрыта"
        val hours = ms / 3_600_000
        val days = hours / 24
        return if (days > 0) "осталось $days дн. ${hours % 24} ч." else "осталось $hours ч."
    }

    fun unit(measurement: Measurement, long: Boolean = false): String = when (measurement) {
        Measurement.FREE -> ""
        Measurement.MINUTES -> if (long) "минут" else "мин."
        Measurement.REPS -> if (long) "повторений" else "повт."
    }

    /** «планка — 3 подхода по 20». */
    fun freeResult(set: WorkoutSet): String = listOfNotNull(set.freeName, set.freeResult?.takeIf { it.isNotBlank() }).joinToString(" — ")

    /** «3 подхода», «1 подход», «5 подходов». */
    fun sets(n: Int): String = "$n ${plural(n, "подход", "подхода", "подходов")}"

    fun plural(n: Int, one: String, few: String, many: String): String {
        val mod100 = n % 100
        val mod10 = n % 10
        return when {
            mod100 in 11..14 -> many
            mod10 == 1 -> one
            mod10 in 2..4 -> few
            else -> many
        }
    }
}
