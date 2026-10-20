package org.duckdns.sportapp

import org.duckdns.sportapp.data.AndroidRelease
import org.duckdns.sportapp.data.AppJson
import org.duckdns.sportapp.data.Measurement
import org.duckdns.sportapp.data.Pkce
import org.duckdns.sportapp.data.ReleaseChecker
import org.duckdns.sportapp.data.WorkoutLog
import org.duckdns.sportapp.ui.Format
import org.duckdns.sportapp.ui.Validation
import org.duckdns.sportapp.upload.PendingMedia
import org.duckdns.sportapp.upload.PendingSet
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class PkceTest {
    /** Пример из RFC 7636, приложение B: сервер считает отпечаток так же (auth.service.ts). */
    @Test
    fun challengeMatchesRfcExample() {
        assertEquals("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM", Pkce.challengeOf("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"))
    }

    /** Сервер принимает отпечаток ровно в 43 знака base64url — и секрет того же вида. */
    @Test
    fun verifierLooksLikeServerExpects() {
        repeat(20) {
            val verifier = Pkce.newVerifier()
            assertTrue(verifier, Regex("^[A-Za-z0-9_-]{43}$").matches(verifier))
            assertTrue(Regex("^[A-Za-z0-9_-]{43}$").matches(Pkce.challengeOf(verifier)))
        }
    }
}

class ReleaseVerdictTest {
    private val release = AndroidRelease(versionCode = 5, versionName = "1.4", minVersionCode = 3, apkUrl = "https://x/apk")

    @Test
    fun verdictComparesInstalledVersion() {
        assertEquals(ReleaseChecker.State.Required(release), ReleaseChecker.verdict(release, installed = 2))
        assertEquals(ReleaseChecker.State.Available(release), ReleaseChecker.verdict(release, installed = 3))
        assertEquals(ReleaseChecker.State.Current, ReleaseChecker.verdict(release, installed = 5))
        assertEquals(ReleaseChecker.State.Current, ReleaseChecker.verdict(release, installed = 6))
    }
}

class FormatTest {
    @Test
    fun russianPlurals() {
        assertEquals("1 подход", Format.sets(1))
        assertEquals("3 подхода", Format.sets(3))
        assertEquals("5 подходов", Format.sets(5))
        assertEquals("11 подходов", Format.sets(11))
        assertEquals("21 подход", Format.sets(21))
        assertEquals("112 подходов", Format.sets(112))
    }

    @Test
    fun relativeDays() {
        assertEquals("Сегодня", Format.day(Format.todayUtc().toString()))
        assertEquals("Вчера", Format.day(Format.todayUtc().minusDays(1).toString()))
        assertEquals("не дата", Format.day("не дата"))
        // Месяцы — в родительном падеже и с сокращениями сайта, а не «26 октябрь».
        assertEquals("Пн, 3 мар.", Format.day("2025-03-03"))
        assertEquals("20 окт.", Format.shortDay(java.time.LocalDate.of(2026, 10, 20)))
        val deadline = Format.weekDeadline("2026-10-25T12:00:00Z")!!
        assertTrue(deadline, deadline.contains("25 октября,"))
    }

    @Test
    fun pendingSetResultReadsLikeDiary() {
        fun set(m: Measurement, reps: Int? = null, name: String? = null, result: String? = null) = PendingSet(
            id = "x", exerciseId = 1, exerciseName = "Подтягивания", measurement = m, performedOn = "2026-10-20",
            repetitions = reps, freeName = name, freeResult = result,
            media = listOf(PendingMedia("file:///x.mp4", "video/mp4", "x.mp4", 1)), createdAt = 0,
        )
        assertEquals("15 повт.", set(Measurement.REPS, reps = 15).result)
        assertEquals("20 мин.", set(Measurement.MINUTES, reps = 20).result)
        assertEquals("планка — 3 подхода по 20", set(Measurement.FREE, name = "планка", result = "3 подхода по 20").result)
        assertEquals("планка", set(Measurement.FREE, name = "планка", result = " ").result)
    }
}

class ValidationTest {
    @Test
    fun nameFollowsServerRules() {
        assertEquals(Validation.NAME_REQUIRED, Validation.displayName("   "))
        assertNull(Validation.displayName("Анатолий"))
        assertEquals("Без знаков < > & \" '", Validation.displayName("<b>Толя</b>"))
        assertEquals("Не длиннее 64 знаков", Validation.displayName("я".repeat(65)))
    }

    @Test
    fun ageIsOptionalButBounded() {
        assertNull(Validation.age(""))
        assertNull(Validation.age("25"))
        assertEquals("От 5 до 120", Validation.age("4"))
        assertEquals("От 5 до 120", Validation.age("121"))
    }
}

/** Приложение должно пережить то, что сервер отдаёт сейчас, — в том числе поля, которых оно не знает. */
class ApiCompatibilityTest {
    @Test
    fun parsesDiaryResponseWithUnknownFields() {
        val json = """
            {"days":[{"date":"2026-10-20","best":15,"volume":27,"sets":[
              {"id":31,"exerciseId":2,"performedOn":"2026-10-20","repetitions":15,"note":null,"freeName":null,
               "freeResult":null,"mediaKind":"video","photoUrls":[],"videoUrl":"/uploads/videos/31_a.mp4",
               "videoExpired":false,"removed":false,"removedReason":null,"editable":true,"somethingNew":1}]}],
             "totals":{"sets":1,"trainings":1,"best":15,"volume":27},
             "currentWeek":{"key":"2026-W43","from":"2026-10-19","to":"2026-10-25","endsAt":"2026-10-25T23:59:59.999Z",
               "openFrom":"2026-10-19","best":15,"sets":1},
             "telegramChannel":null}
        """.trimIndent()
        val log = AppJson.decodeFromString(WorkoutLog.serializer(), json)
        assertEquals(31, log.days.single().sets.single().id)
        assertEquals("2026-10-19", log.currentWeek.openFrom)
        assertNull(log.telegramChannel)
    }

    @Test
    fun unknownMeasurementFallsBackToReps() {
        val exercise = AppJson.decodeFromString(
            org.duckdns.sportapp.data.Exercise.serializer(),
            """{"id":1,"name":"Новое","isActive":true,"measurement":"METERS"}""",
        )
        assertEquals(Measurement.REPS, exercise.measurement)
    }
}
