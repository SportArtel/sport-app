package org.duckdns.sportapp

import android.app.Application
import android.os.Build
import coil3.ImageLoader
import coil3.PlatformContext
import coil3.SingletonImageLoader
import coil3.network.okhttp.OkHttpNetworkFetcherFactory
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.launch
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import org.duckdns.sportapp.data.AppJson
import org.duckdns.sportapp.data.AuthInterceptor
import org.duckdns.sportapp.data.AuthRepository
import org.duckdns.sportapp.data.BotHint
import org.duckdns.sportapp.data.ClientLog
import org.duckdns.sportapp.data.ExercisesRepository
import org.duckdns.sportapp.data.PublicApi
import org.duckdns.sportapp.data.ReleaseChecker
import org.duckdns.sportapp.data.Settings
import org.duckdns.sportapp.data.SportApi
import org.duckdns.sportapp.data.TokenAuthenticator
import org.duckdns.sportapp.data.TokenStore
import org.duckdns.sportapp.data.Tokens
import org.duckdns.sportapp.upload.UploadQueue
import org.duckdns.sportapp.upload.Uploads
import retrofit2.Retrofit
import retrofit2.converter.kotlinx.serialization.asConverterFactory
import retrofit2.create
import java.util.concurrent.TimeUnit

class SportApp : Application(), SingletonImageLoader.Factory {

    lateinit var container: AppContainer
        private set

    override fun onCreate() {
        super.onCreate()
        container = AppContainer(this)
        container.start()
    }

    override fun newImageLoader(context: PlatformContext): ImageLoader =
        ImageLoader.Builder(context)
            .components { add(OkHttpNetworkFetcherFactory(callFactory = { container.http.plain })) }
            .build()
}

/**
 * Зависимости приложения, собранные руками: на пять экранов Hilt не нужен.
 *
 * Живёт столько же, сколько процесс. Фоновая отправка берёт отсюда то же самое, что и экраны:
 * WorkManager поднимает её в этом же процессе, а если процесс уже умер — в новом, с новым
 * контейнером, который всё нужное читает с диска.
 */
class AppContainer(val app: SportApp) {
    val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)

    val siteUrl = BuildConfig.SITE_URL
    private val apiBase = "$siteUrl/api/v1/"

    val http = HttpClients()
    val tokenStore = TokenStore(app)
    val tokens = Tokens(http.plain, apiBase)
    val settings = Settings(app)

    val api: SportApi = retrofit(http.api).create()
    private val publicApi: PublicApi = retrofit(http.plain).create()

    val clientLog = ClientLog(app, http.plain, apiBase)
    val auth = AuthRepository(tokenStore, tokens, api, publicApi, siteUrl, scope)
    val botHint = BotHint(settings, auth)
    val exercises = ExercisesRepository(api, java.io.File(app.filesDir, "exercises.json"))
    val releases = ReleaseChecker(publicApi)

    val uploadQueue = UploadQueue(app)
    val uploads = Uploads(app, uploadQueue)

    /**
     * Подход удалён. Удаляют его на одном экране, а виден он ещё и в ленте, дневнике и таблице
     * недели — они перечитывают себя по этому сигналу, иначе удалённое стояло бы там до
     * обновления руками.
     */
    val setRemoved = MutableSharedFlow<RemovedSet>(extraBufferCapacity = 8)

    fun start() {
        auth.onUser = { clientLog.userId = it?.id }
        scope.launch { auth.restore() }
        scope.launch { releases.check() }
    }

    /**
     * Выход из аккаунта. Недоехавшие подходы принадлежат ему — отправлять их от другого нельзя,
     * поэтому они удаляются вместе с файлами; последнее упражнение тоже его, а не телефона.
     */
    suspend fun logout() {
        uploads.discardAll()
        settings.clear()
        auth.logout()
    }

    /** Адрес с сайта целиком: аватары и видео сервер отдаёт путём от корня (`/uploads/…`). */
    fun absoluteUrl(url: String?): String? = when {
        url.isNullOrBlank() -> null
        url.startsWith("/") -> siteUrl + url
        else -> url
    }

    data class RemovedSet(val setId: Int, val exerciseId: Int)

    private fun retrofit(client: OkHttpClient): Retrofit = Retrofit.Builder()
        .baseUrl(apiBase)
        .client(client)
        .addConverterFactory(AppJson.asConverterFactory("application/json".toMediaType()))
        .build()

    inner class HttpClients {
        /** Модель телефона и версия — в каждом запросе: сервер пишет их в журнал рядом с событием. */
        val userAgent = "SportApp-Android/${BuildConfig.VERSION_NAME} (${BuildConfig.VERSION_CODE}; " +
            "Android ${Build.VERSION.RELEASE}; ${Build.MANUFACTURER} ${Build.MODEL})"

        /** Без авторизации: вход, обновление токена, журнал, версия, картинки. */
        val plain: OkHttpClient = OkHttpClient.Builder()
            .addInterceptor { chain -> chain.proceed(chain.request().newBuilder().header("User-Agent", userAgent).build()) }
            .connectTimeout(20, TimeUnit.SECONDS)
            .readTimeout(30, TimeUnit.SECONDS)
            .build()

        val api: OkHttpClient by lazy {
            plain.newBuilder()
                .addInterceptor(AuthInterceptor(tokens))
                .authenticator(TokenAuthenticator(tokens))
                .build()
        }

        /**
         * Отправка подхода. Запись не ограничена: по мобильной сети ролик едет сколько едет, и
         * обрывать его по таймеру — значит терять подход на ровном месте. Чтение — шесть минут:
         * после последнего байта сервер ещё обрабатывает видео, не отвечая, а nginx ждёт его пять.
         */
        val upload: OkHttpClient by lazy {
            api.newBuilder()
                .writeTimeout(0, TimeUnit.SECONDS)
                .readTimeout(6, TimeUnit.MINUTES)
                .build()
        }
    }
}
