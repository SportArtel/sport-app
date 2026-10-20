package org.duckdns.sportapp.data

import okhttp3.Authenticator
import okhttp3.Interceptor
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import okhttp3.Route
import java.io.IOException

/**
 * Токены текущей сессии и их обновление.
 *
 * Обновляет токен кто угодно — экран, фоновая отправка, перехватчик 401, — но всегда здесь
 * и всегда по одному: если два запроса разом получили 401, второй дождётся обновления первого
 * и возьмёт готовый токен, а не пойдёт за своим.
 *
 * Отправка подхода может начаться через час после того, как её поставили в очередь, и уже
 * в другом процессе. Поэтому токен она берёт отсюда, а не из того, что знала при постановке.
 */
class Tokens(private val client: OkHttpClient, private val apiBase: String) {

    @Volatile private var access: String? = null
    @Volatile private var accessValidUntil = 0L
    @Volatile var refresh: String? = null
        private set

    /** Сервер отказал в обновлении: сессии больше нет, нужен вход. */
    var onRejected: () -> Unit = {}

    sealed interface Refreshed {
        data class Ok(val token: String) : Refreshed
        data object Rejected : Refreshed
    }

    fun start(refreshToken: String, accessToken: String? = null, expiresInSec: Int = 0) {
        refresh = refreshToken
        if (accessToken != null) remember(accessToken, expiresInSec)
    }

    fun clear() {
        access = null
        accessValidUntil = 0
        refresh = null
    }

    /** Действующий токен с запасом в полминуты, иначе null. */
    fun current(): String? = access?.takeIf { System.currentTimeMillis() < accessValidUntil - 30_000 }

    /**
     * Токен, которого хватит на `minValidityMs` вперёд.
     *
     * Перед отправкой видео: подпись сервер проверяет только после того, как nginx примет тело
     * запроса целиком, и с протухшим токеном телефон отдал бы весь ролик впустую.
     */
    @Throws(IOException::class)
    fun freshBlocking(minValidityMs: Long): Refreshed {
        val token = access
        if (token != null && System.currentTimeMillis() < accessValidUntil - minValidityMs) return Refreshed.Ok(token)
        return refreshBlocking(staleAccess = token, minValidityMs = minValidityMs)
    }

    /**
     * Обновить токен. `staleAccess` — тот, что не устроил: если его уже заменили, пока ждали
     * своей очереди, и замены хватает на `minValidityMs`, новый поход за токеном не нужен.
     */
    @Synchronized
    @Throws(IOException::class)
    fun refreshBlocking(staleAccess: String?, minValidityMs: Long = 30_000): Refreshed {
        val known = access
        if (known != null && known != staleAccess && System.currentTimeMillis() < accessValidUntil - minValidityMs) {
            return Refreshed.Ok(known)
        }
        val token = refresh ?: return Refreshed.Rejected

        val body = AppJson.encodeToString(RefreshRequest.serializer(), RefreshRequest(token))
            .toRequestBody(JSON)
        val request = Request.Builder().url("${apiBase}auth/token/refresh").post(body).build()
        client.newCall(request).execute().use { response ->
            // 401 — токен отозван или истёк его месяц; 409 — аккаунт удалён. Повтор тут не поможет.
            if (response.code == 401 || response.code == 409) {
                clear()
                onRejected()
                return Refreshed.Rejected
            }
            if (!response.isSuccessful) throw IOException("обновление токена: HTTP ${response.code}")
            val parsed = AppJson.decodeFromString(RefreshResponse.serializer(), response.body?.string().orEmpty())
            remember(parsed.accessToken, parsed.expiresInSec)
            return Refreshed.Ok(parsed.accessToken)
        }
    }

    private fun remember(token: String, expiresInSec: Int) {
        access = token
        accessValidUntil = System.currentTimeMillis() + expiresInSec * 1000L
    }

    private companion object {
        val JSON = "application/json".toMediaType()
    }
}

/** Ставит токен в каждый запрос; после запуска приложения сначала берёт его по refresh-токену. */
class AuthInterceptor(private val tokens: Tokens) : Interceptor {
    override fun intercept(chain: Interceptor.Chain): Response {
        var token = tokens.current()
        if (token == null && tokens.refresh != null) {
            token = (tokens.refreshBlocking(staleAccess = null) as? Tokens.Refreshed.Ok)?.token
        }
        val request = chain.request().newBuilder()
            .apply { if (token != null) header("Authorization", "Bearer $token") }
            .build()
        return chain.proceed(request)
    }
}

/** 401 — токен протух посреди работы: обновляем и повторяем запрос один раз. */
class TokenAuthenticator(private val tokens: Tokens) : Authenticator {
    override fun authenticate(route: Route?, response: Response): Request? {
        val sent = response.request.header("Authorization")?.removePrefix("Bearer ") ?: return null
        // Второй 401 подряд обновлением не лечится: дело не в сроке токена.
        if (response.priorResponse != null) return null
        val result = try {
            tokens.refreshBlocking(staleAccess = sent)
        } catch (e: IOException) {
            return null
        }
        val token = (result as? Tokens.Refreshed.Ok)?.token ?: return null
        return response.request.newBuilder().header("Authorization", "Bearer $token").build()
    }
}
