package org.duckdns.sportapp.data

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.withContext
import kotlinx.serialization.builtins.ListSerializer
import org.duckdns.sportapp.BuildConfig
import retrofit2.HttpException
import java.io.File

/**
 * Упражнения. Список общий для экрана выбора и дневника и лежит копией на диске: в зале связь
 * бывает плохой, а записать подход без неё можно — отправка дождётся сети сама. Без копии
 * пропали бы название упражнения и кнопка записи.
 */
class ExercisesRepository(private val api: SportApi, private val cache: File) {
    private val serializer = ListSerializer(Exercise.serializer())
    private val _items = MutableStateFlow(readCache())
    val items: StateFlow<List<Exercise>?> = _items.asStateFlow()

    suspend fun load(): List<Exercise> =
        api.exercises().items.filter { it.isActive }.also {
            _items.value = it
            withContext(Dispatchers.IO) { runCatching { cache.writeText(AppJson.encodeToString(serializer, it)) } }
        }

    /** Из копии, а нет там — с сервера: упражнение могли завести после прошлой загрузки. */
    suspend fun get(id: Int): Exercise? =
        _items.value?.firstOrNull { it.id == id } ?: load().firstOrNull { it.id == id }

    private fun readCache(): List<Exercise>? =
        runCatching { AppJson.decodeFromString(serializer, cache.readText()) }.getOrNull()
}

/**
 * Свежая ли у человека версия.
 *
 * APK ставится не из магазина, и обновлять его никто не будет. Поэтому при запуске приложение
 * спрашивает сервер: вышла новая — предлагает скачать, а слишком старую просит обновить, прежде
 * чем отправлять подходы, — так меняется API, на который смотрят уже установленные копии.
 */
class ReleaseChecker(private val api: PublicApi) {
    sealed interface State {
        data object Unknown : State
        data object Current : State
        data class Available(val release: AndroidRelease) : State
        data class Required(val release: AndroidRelease) : State
    }

    private val _state = MutableStateFlow<State>(State.Unknown)
    val state: StateFlow<State> = _state.asStateFlow()

    suspend fun check() {
        try {
            _state.value = verdict(api.androidRelease(), BuildConfig.VERSION_CODE)
        } catch (e: HttpException) {
            // 404 — на сервере ещё ничего не выложено: значит, и обновляться не на что.
            if (e.code() == 404) _state.value = State.Current
        } catch (_: Exception) {
            // Нет связи — спросим при следующем запуске; отправки от этого не зависят.
        }
    }

    companion object {
        fun verdict(release: AndroidRelease, installed: Int): State = when {
            installed < release.minVersionCode -> State.Required(release)
            installed < release.versionCode -> State.Available(release)
            else -> State.Current
        }
    }
}
