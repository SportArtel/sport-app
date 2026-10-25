package org.duckdns.sportapp.data

import java.util.concurrent.atomic.AtomicBoolean

/**
 * Подсказка «подключите бота» после подхода, который ушёл в группу.
 *
 * Без бота о реакциях и комментариях под постом человек не узнает: Telegram сообщает о них
 * автору поста, то есть боту. Но и навязываться незачем, поэтому подсказка редкая — не чаще
 * раза в неделю и всего [TIMES] раза. Кто не подключил с трёх раз, не подключит и с десятого;
 * дальше о боте напоминает только карточка в профиле.
 */
class BotHint(private val settings: Settings, private val auth: AuthRepository) {
    private val armed = AtomicBoolean(false)

    /** Подход ушёл в группу — дневник, открывшись после записи, решит, подсказывать ли. */
    fun arm() = armed.set(true)

    /** Ссылка подключения, если подсказать пора; null — не сейчас. */
    suspend fun take(now: Long = System.currentTimeMillis()): String? {
        if (!armed.getAndSet(false)) return null
        val (times, lastAt) = settings.botHint()
        if (!due(times, lastAt, now)) return null
        val url = auth.refreshProfile()?.telegramNotify?.takeIf { !it.connected }?.connectUrl ?: return null
        settings.markBotHint(now)
        return url
    }

    companion object {
        const val TIMES = 3
        const val GAP_MS = 7 * 24 * 60 * 60 * 1000L

        fun due(times: Int, lastAt: Long, now: Long): Boolean = times < TIMES && now - lastAt >= GAP_MS
    }
}
