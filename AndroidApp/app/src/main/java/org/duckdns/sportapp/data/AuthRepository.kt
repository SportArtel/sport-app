package org.duckdns.sportapp.data

import android.net.Uri
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import okio.ByteString.Companion.encodeUtf8
import okio.ByteString.Companion.toByteString
import retrofit2.HttpException
import java.io.IOException
import java.security.SecureRandom

/**
 * Вход и сессия.
 *
 * Вход один для всех и идёт через сайт: кнопка открывает его страницу входа в браузере поверх
 * приложения, а сервер, закончив вход, возвращает человека ссылкой
 * `org.duckdns.sportapp://auth?code=…`. Других путей нет: Google не пускает во встроенный
 * браузер (`disallowed_useragent`), выбор аккаунта средствами телефона требует сервисов Google,
 * которых на Huawei нет, а у Telegram такого способа нет вовсе.
 */
class AuthRepository(
    private val store: TokenStore,
    private val tokens: Tokens,
    private val api: SportApi,
    private val publicApi: PublicApi,
    private val siteUrl: String,
    private val scope: CoroutineScope,
) {
    sealed interface State {
        data object Loading : State
        data class LoggedOut(val message: String? = null, val busy: Boolean = false) : State
        /** Вход есть, но профиль не загрузить, а с прошлого раза его не осталось. */
        data class Offline(val message: String) : State
        /** `hint` — имя из аккаунта Google или Telegram, подсказка для анкеты нового участника. */
        data class LoggedIn(val user: UserProfile, val hint: String = "") : State
    }

    private val _state = MutableStateFlow<State>(State.Loading)
    val state: StateFlow<State> = _state.asStateFlow()

    /** Кто вошёл — для журнала событий. */
    var onUser: (UserProfile?) -> Unit = {}

    init {
        tokens.onRejected = {
            scope.launch {
                store.clear()
                setState(State.LoggedOut("Сессия истекла — войдите заново."))
            }
        }
    }

    suspend fun restore() {
        val refresh = store.refreshToken()
        if (refresh == null) {
            setState(State.LoggedOut())
            return
        }
        tokens.start(refresh)
        try {
            val me = api.me()
            store.saveProfile(me)
            setState(State.LoggedIn(me))
        } catch (e: HttpException) {
            if (e.code() == 401) setState(State.LoggedOut("Сессия истекла — войдите заново.")) else offline(e)
        } catch (e: IOException) {
            offline(e)
        }
    }

    private suspend fun offline(e: Exception) {
        val cached = store.cachedProfile()
        setState(if (cached != null && cached.displayName.isNotBlank()) State.LoggedIn(cached) else State.Offline(e.humanMessage()))
    }

    /**
     * Адрес страницы входа. Секрет остаётся в приложении, наружу уходит только его отпечаток:
     * перехвативший ссылку возврата получит код, но обменять его без секрета не сможет.
     *
     * `provider` — какую кнопку человек нажал здесь: страница сразу пойдёт этим путём, и
     * выбирать второй раз то же самое ему не придётся.
     */
    suspend fun beginLogin(provider: String): Uri {
        val verifier = Pkce.newVerifier()
        store.saveLoginVerifier(verifier)
        return Uri.parse("$siteUrl/auth").buildUpon()
            .appendQueryParameter("client", "app")
            .appendQueryParameter("challenge", Pkce.challengeOf(verifier))
            .appendQueryParameter("provider", provider)
            .build()
    }

    /** Ссылка возврата из браузера: `?code=…` после входа или `?error=…` после отказа. */
    fun completeLogin(uri: Uri) {
        scope.launch {
            val code = uri.getQueryParameter("code")
            if (code.isNullOrBlank()) {
                setState(State.LoggedOut(loginErrorText(uri.getQueryParameter("error"))))
                return@launch
            }
            val verifier = store.loginVerifier()
            if (verifier == null) {
                setState(State.LoggedOut("Вход не завершился. Нажмите «Войти» ещё раз."))
                return@launch
            }
            setState(State.LoggedOut(busy = true))
            try {
                val session = publicApi.handoff(HandoffRequest(code, verifier))
                store.saveLoginVerifier(null)
                store.saveRefreshToken(session.refreshToken)
                tokens.start(session.refreshToken, session.accessToken, session.expiresInSec)
                val me = api.me()
                store.saveProfile(me)
                setState(State.LoggedIn(me, hint = session.hint))
            } catch (e: Exception) {
                setState(State.LoggedOut(e.humanMessage("Не получилось войти. Попробуйте ещё раз.")))
            }
        }
    }

    /**
     * Свежий профиль: бота группы подключают в Telegram, на сайте или с другого телефона, а
     * приложение помнит профиль с запуска. null — без связи; тогда остаётся прежний.
     */
    suspend fun refreshProfile(): UserProfile? {
        if (_state.value !is State.LoggedIn) return null
        val me = runCatching { api.me() }.getOrNull() ?: return null
        store.saveProfile(me)
        (_state.value as? State.LoggedIn)?.let { setState(it.copy(user = me)) }
        return me
    }

    /** Анкета нового участника — то же, что PATCH /me на сайте. */
    suspend fun saveProfile(name: String, city: String?, age: Int?) {
        val me = api.patchMe(PatchMeRequest(displayName = name, city = city, age = age))
        store.saveProfile(me)
        setState(State.LoggedIn(me))
    }

    suspend fun logout() {
        tokens.refresh?.let { refresh -> runCatching { api.logout(RefreshRequest(refresh)) } }
        tokens.clear()
        store.clear()
        setState(State.LoggedOut())
    }

    private fun setState(state: State) {
        _state.value = state
        onUser((state as? State.LoggedIn)?.user)
    }

    private fun loginErrorText(error: String?) = when (error) {
        "deleted" -> "Аккаунт удалён."
        null -> "Вход не завершился. Попробуйте ещё раз."
        else -> "Ошибка авторизации. Попробуйте снова."
    }
}

/** PKCE (RFC 7636): секрет на 32 случайных байта и его SHA-256 в base64url без `=`. */
object Pkce {
    private val random = SecureRandom()

    fun newVerifier(): String = ByteArray(32).also(random::nextBytes).toByteString().base64Url().trimEnd('=')

    fun challengeOf(verifier: String): String = verifier.encodeUtf8().sha256().base64Url().trimEnd('=')
}
