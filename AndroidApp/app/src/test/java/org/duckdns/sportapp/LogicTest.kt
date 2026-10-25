package org.duckdns.sportapp

import org.duckdns.sportapp.data.AndroidRelease
import org.duckdns.sportapp.data.AppJson
import org.duckdns.sportapp.data.BotHint
import org.duckdns.sportapp.data.Measurement
import org.duckdns.sportapp.data.Pkce
import org.duckdns.sportapp.data.Reaction
import org.duckdns.sportapp.data.ReleaseChecker
import org.duckdns.sportapp.data.UserProfile
import org.duckdns.sportapp.data.WorkoutLog
import org.duckdns.sportapp.ui.Format
import org.duckdns.sportapp.ui.Validation
import org.duckdns.sportapp.ui.lastPostChoice
import org.duckdns.sportapp.upload.PendingMedia
import org.duckdns.sportapp.upload.PendingSet
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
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
    fun feedTimesReadLikeSite() {
        val now = java.time.Instant.parse("2026-10-21T12:00:00Z")
        assertEquals("только что", Format.ago("2026-10-21T11:59:40.000Z", now = now))
        assertEquals("5 мин. назад", Format.ago("2026-10-21T11:55:00.000Z", now = now))
        assertEquals("3 ч. назад", Format.ago("2026-10-21T09:00:00Z", now = now))
        assertEquals("вчера", Format.ago("2026-10-20T10:00:00Z", now = now))
        assertEquals("4 дн. назад", Format.ago("2026-10-17T10:00:00Z", now = now))
        // В комментариях — без «назад», а старше суток — сразу дата.
        assertEquals("5 мин.", Format.ago("2026-10-21T11:55:00Z", compact = true, now = now))
        assertTrue(Format.ago("2026-10-20T10:00:00Z", compact = true, now = now).endsWith("окт."))
        assertEquals("", Format.ago("не время", now = now))

        assertEquals("сегодня", Format.feedDay(Format.todayUtc().toString()))
        assertEquals("вчера", Format.feedDay(Format.todayUtc().minusDays(1).toString()))
        assertEquals("5 октября", Format.feedDay("2025-10-05"))
    }

    @Test
    fun numbersReadLikeSite() {
        // Отметка в ленте — как число в JS: «+3 к уровню 15», «-0.5 к уровню 12.33».
        assertEquals("+3", Format.signed(3.0))
        assertEquals("-0.5", Format.signed(-0.5))
        assertEquals("0", Format.signed(0.0))
        assertEquals("12.33", Format.number(12.33))
        assertEquals("0", Format.number(-0.001))
        // Таблица недели — всегда две цифры после точки.
        assertEquals("+1.50", Format.fixed2(1.5, sign = true))
        assertEquals("-0.25", Format.fixed2(-0.25, sign = true))
        assertEquals("12.00", Format.fixed2(12.0))
        // Табло команд — целое как есть, дробное с двумя знаками.
        assertEquals("+2", Format.score(2.0))
        assertEquals("+1.50", Format.score(1.5))
        assertEquals("-0.33", Format.score(-0.33))
        assertEquals("0", Format.score(0.0))

        assertEquals("0:45", Format.duration(45.0))
        assertEquals("2:05", Format.duration(125.4))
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

/** Галочка «выложить в канал» открывается так, как её оставили в прошлый раз. */
class PostChoiceTest {
    private fun set(createdAt: Long, post: Boolean?, userId: Int = 7) = PendingSet(
        id = "s$createdAt", userId = userId, exerciseId = 1, exerciseName = "Подтягивания", measurement = Measurement.REPS,
        performedOn = "2026-10-22", repetitions = 10, postToTelegram = post,
        media = listOf(PendingMedia("file:///x.mp4", "video/mp4", "x.mp4", 1)), createdAt = createdAt,
    )

    @Test
    fun newestQueuedSetWins() {
        // Всё доехало — верно то, что помнит сервер.
        assertNull(lastPostChoice(emptyList(), userId = 7))
        // Решает последний записанный, в каком бы порядке подходы ни лежали в очереди.
        assertEquals(false, lastPostChoice(listOf(set(2, false), set(1, true)), userId = 7))
        assertEquals(true, lastPostChoice(listOf(set(1, false), set(2, true)), userId = 7))
    }

    @Test
    fun skipsSetsWithoutChoiceAndOtherAccounts() {
        // Записан без связи: галочки на экране не было, выбора в нём нет.
        assertEquals(false, lastPostChoice(listOf(set(1, false), set(2, null)), userId = 7))
        // Подход другого аккаунта — не выбор этого человека.
        assertNull(lastPostChoice(listOf(set(1, false, userId = 8)), userId = 7))
    }
}

/** Подсказка про бота — не чаще раза в неделю и всего три раза. */
class BotHintTest {
    private val day = 24 * 60 * 60 * 1000L
    private val now = 1_000 * day

    @Test
    fun firstTimeRightAway() {
        assertTrue(BotHint.due(times = 0, lastAt = 0, now = now))
    }

    @Test
    fun weekBetweenHints() {
        assertFalse(BotHint.due(times = 1, lastAt = now - 6 * day, now = now))
        assertTrue(BotHint.due(times = 1, lastAt = now - 7 * day, now = now))
    }

    @Test
    fun stopsAfterThreeTimes() {
        assertTrue(BotHint.due(times = 2, lastAt = now - 30 * day, now = now))
        assertFalse(BotHint.due(times = 3, lastAt = now - 300 * day, now = now))
    }
}

class ReactionTest {
    private val item = AppJson.decodeFromString(
        org.duckdns.sportapp.data.FeedItem.serializer(),
        """{"id":1,"user":{"id":2},"exercise":{"id":3},"likes":3,"weak":1,"myReaction":null}""",
    )

    /** До ответа сервера счётчики меняются так же, как он их пересчитает (social.controller.ts). */
    @Test
    fun optimisticReactionMatchesServer() {
        val liked = item.withReaction(Reaction.LIKE)
        assertEquals(4 to 1, liked.likes to liked.weak)
        assertEquals(Reaction.LIKE, liked.myReaction)

        // Передумал: «хорошо» снимается, «слабовато» ставится.
        val weak = liked.withReaction(Reaction.WEAK)
        assertEquals(3 to 2, weak.likes to weak.weak)

        // Повторное нажатие снимает реакцию.
        val none = weak.withReaction(null)
        assertEquals(3 to 1, none.likes to none.weak)
        assertNull(none.myReaction)
    }

    @Test
    fun countersNeverGoNegative() {
        // Лента могла устареть: своя реакция есть, а счётчик уже ноль.
        val stale = item.copy(likes = 0, myReaction = Reaction.LIKE)
        assertEquals(0, stale.withReaction(null).likes)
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

    /** Галочка канала — как её оставили в прошлый раз; сервер, который этого не присылает, — выкладывать. */
    @Test
    fun parsesRememberedTelegramChoice() {
        val week = """"currentWeek":{"from":"2026-10-19","to":"2026-10-25","endsAt":"2026-10-25T23:59:59.999Z","openFrom":"2026-10-19"}"""
        val remembered = AppJson.decodeFromString(WorkoutLog.serializer(), """{$week,"telegramChannel":{"url":null,"postToTelegram":false}}""")
        assertEquals(false, remembered.telegramChannel?.postToTelegram)
        val older = AppJson.decodeFromString(WorkoutLog.serializer(), """{$week,"telegramChannel":{"url":"https://t.me/x"}}""")
        assertEquals(true, older.telegramChannel?.postToTelegram)
    }

    /** Бот группы в `GET /me` (users.service.ts); профиль, сохранённый версией 1.2, этого поля не знает. */
    @Test
    fun parsesBotStatusInProfile() {
        val off = AppJson.decodeFromString(
            UserProfile.serializer(),
            """{"id":5,"displayName":"Анатолий","telegramNotify":{"connected":false,"connectUrl":"https://t.me/sport_846_bot?start=5_abc"}}""",
        )
        assertEquals(false, off.telegramNotify?.connected)
        assertEquals("https://t.me/sport_846_bot?start=5_abc", off.telegramNotify?.connectUrl)
        val noLinkYet = AppJson.decodeFromString(UserProfile.serializer(), """{"id":5,"telegramNotify":{"connected":true,"connectUrl":null}}""")
        assertEquals(true, noLinkYet.telegramNotify?.connected)
        assertNull(noLinkYet.telegramNotify?.connectUrl)
        assertNull(AppJson.decodeFromString(UserProfile.serializer(), """{"id":5,"telegramNotify":null}""").telegramNotify)
        assertNull(AppJson.decodeFromString(UserProfile.serializer(), """{"id":5,"displayName":"Анатолий"}""").telegramNotify)
    }

    /** Ответ `GET /feed` в том виде, в каком его отдаёт сервер (feed.controller.ts). */
    @Test
    fun parsesFeedResponse() {
        val json = """
            {"items":[
              {"id":42,"createdAt":"2026-10-21T08:15:00.000Z","performedOn":"2026-10-21",
               "user":{"id":7,"displayName":"Алексей","avatarUrl":null},
               "exercise":{"id":2,"name":"Подтягивания","measurement":"REPS"},
               "repetitions":18,"note":"после бега","freeName":null,"freeResult":null,"mediaKind":"video","photoUrls":[],
               "videoUrl":"/uploads/videos/42_a.mp4","videoExpired":false,"videoDurationSec":45,
               "week":{"key":"2026-W43","label":"19–25 октября"},"weekBest":true,"record":"new","gain":2.67,"level":15.33,
               "likes":3,"weak":0,"myReaction":"LIKE","comments":2,"isMine":false,"editable":false,"setsThatDay":2,"brandNew":true},
              {"id":41,"createdAt":"2026-10-20T19:00:00.000Z","performedOn":"2026-10-20",
               "user":{"id":3,"displayName":"Мария","avatarUrl":"/uploads/avatars/3.png"},
               "exercise":{"id":9,"name":"Разное","measurement":"FREE"},
               "repetitions":0,"note":null,"freeName":"планка","freeResult":"3 по 1 минуте","mediaKind":"photo",
               "photoUrls":["/uploads/videos/41_a.jpg","/uploads/videos/41_b.jpg"],"videoUrl":"/uploads/videos/41_a.jpg",
               "videoExpired":false,"videoDurationSec":null,"week":{"key":"2026-W43","label":"19–25 октября"},
               "weekBest":false,"record":null,"gain":null,"level":null,
               "likes":0,"weak":1,"myReaction":"FIRE","comments":0,"isMine":true,"editable":true,"setsThatDay":1}
            ],"page":{"limit":20,"nextCursor":"41"}}
        """.trimIndent()
        val page = AppJson.decodeFromString(org.duckdns.sportapp.data.FeedPage.serializer(), json)
        assertEquals("41", page.page.nextCursor)
        val (video, photos) = page.items
        assertEquals(45.0, video.videoDurationSec!!, 0.0)
        assertEquals(2.67, video.gain!!, 0.0)
        assertEquals(Reaction.LIKE, video.myReaction)
        assertEquals("new", video.record)
        assertEquals(Measurement.FREE, photos.exercise.measurement)
        assertEquals(2, photos.photoUrls.size)
        // Реакцию, которой приложение не знает, оно не показывает, а не падает на всей ленте.
        assertNull(photos.myReaction)
    }

    /** Ответ `GET /stats/weekly` (weeklyStandings.service.ts) — с полями, которые приложение не читает. */
    @Test
    fun parsesWeeklyStandings() {
        val json = """
            {"exercise":{"id":2,"name":"Подтягивания","measurement":"REPS"},
             "week":{"key":"2026-W43","label":"19–25 октября","from":"2026-10-19","to":"2026-10-25",
                     "endsAt":"2026-10-25T23:59:59.999Z","isCurrent":true},
             "absolute":[{"userId":7,"displayName":"Алексей","avatarUrl":null,"best":18,"sets":4,"volume":60,"level":15.33,
                          "levelAfter":16.2,"gain":2.67,"weeksCounted":3,"team":0,"videoUrl":"/uploads/videos/42_a.mp4"}],
             "progress":[{"userId":7,"displayName":"Алексей","avatarUrl":null,"best":18,"sets":4,"volume":60,"level":15.33,
                          "levelAfter":16.2,"gain":2.67,"weeksCounted":3,"team":0,"videoUrl":null}],
             "teams":[{"team":0,"name":"Синие","members":3,"total":50,"avgGain":1.5},
                      {"team":1,"name":"Красные","members":3,"total":47,"avgGain":-0.25}],
             "minTeamParticipants":4,
             "assignment":[{"userId":7,"displayName":"Алексей","level":15.33,"sumBefore":[0,0],"countBefore":[0,0],"team":0,"reason":"count"}],
             "clubs":[]}
        """.trimIndent()
        val s = AppJson.decodeFromString(org.duckdns.sportapp.data.WeeklyStandings.serializer(), json)
        assertTrue(s.week.isCurrent)
        assertEquals(18, s.absolute.single().best)
        assertEquals(2.67, s.progress.single().gain, 0.0)
        assertEquals(0, s.progress.single().team)
        assertEquals(-0.25, s.teams[1].avgGain, 0.0)
        assertEquals(4, s.minTeamParticipants)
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
