package org.duckdns.sportapp.data

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.intPreferencesKey
import androidx.datastore.preferences.core.longPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

private val Context.sessionStore by preferencesDataStore(name = "session")
private val Context.settingsStore by preferencesDataStore(name = "settings")

/**
 * Что приложение помнит о входе между запусками.
 *
 * Refresh-токен — ключ от аккаунта на 30 дней, поэтому лежит зашифрованным ключом из Android
 * Keystore: сам ключ из телефона не достаётся, и копия файла без него бесполезна. Access-токен
 * живёт 15 минут и на диск не попадает вовсе — после запуска он берётся заново.
 *
 * Резервная копия у приложения выключена (allowBackup): восстановленный на другом телефоне
 * файл без ключа не расшифровать, а человек увидел бы вход, который молча не работает.
 */
class TokenStore(private val context: Context) {

    private val refreshKey = stringPreferencesKey("refresh")
    private val profileKey = stringPreferencesKey("profile")
    private val verifierKey = stringPreferencesKey("login_verifier")

    suspend fun refreshToken(): String? =
        context.sessionStore.data.first()[refreshKey]?.let(TokenCipher::decrypt)

    suspend fun saveRefreshToken(token: String) {
        val sealed = TokenCipher.encrypt(token)
        context.sessionStore.edit { it[refreshKey] = sealed }
    }

    /**
     * Профиль с прошлого запуска. Нужен, чтобы без связи открыть приложение сразу на дневнике,
     * а не на экране «нет сети»: в зале связь бывает плохой, а отправки и так ждут её сами.
     */
    suspend fun cachedProfile(): UserProfile? =
        context.sessionStore.data.first()[profileKey]?.let { runCatching { AppJson.decodeFromString<UserProfile>(it) }.getOrNull() }

    suspend fun saveProfile(profile: UserProfile) {
        context.sessionStore.edit { it[profileKey] = AppJson.encodeToString(UserProfile.serializer(), profile) }
    }

    /**
     * Секрет входа (PKCE) на время, пока человек в браузере.
     *
     * Пока он подтверждает вход в телеграме, Android может выгрузить приложение из памяти, и
     * вернётся человек уже в новый процесс. Секрет нужен ровно на эти минуты и без кода из
     * ссылки возврата ничего не открывает.
     */
    suspend fun loginVerifier(): String? = context.sessionStore.data.first()[verifierKey]

    suspend fun saveLoginVerifier(verifier: String?) {
        context.sessionStore.edit { if (verifier == null) it.remove(verifierKey) else it[verifierKey] = verifier }
    }

    suspend fun clear() {
        context.sessionStore.edit { it.clear() }
    }
}

/** Настройки, которые не секрет: последнее упражнение, подсказка про бота. */
class Settings(private val context: Context) {
    private val lastExerciseKey = intPreferencesKey("last_exercise")
    private val botHintTimesKey = intPreferencesKey("bot_hint_times")
    private val botHintAtKey = longPreferencesKey("bot_hint_at")

    val lastExerciseId = context.settingsStore.data.map { it[lastExerciseKey] }

    suspend fun setLastExercise(id: Int) {
        context.settingsStore.edit { it[lastExerciseKey] = id }
    }

    /** Сколько раз подсказывали подключить бота и когда в последний раз — см. [BotHint]. */
    suspend fun botHint(): Pair<Int, Long> =
        context.settingsStore.data.first().let { (it[botHintTimesKey] ?: 0) to (it[botHintAtKey] ?: 0L) }

    suspend fun markBotHint(at: Long) {
        context.settingsStore.edit {
            it[botHintTimesKey] = (it[botHintTimesKey] ?: 0) + 1
            it[botHintAtKey] = at
        }
    }

    /** Выход из аккаунта: «последнее упражнение» и подсказки — его, а не телефона. */
    suspend fun clear() {
        context.settingsStore.edit { it.clear() }
    }

    /** Упражнение убрали с сайта — открываться на нём при запуске больше незачем. */
    suspend fun forgetLastExercise(id: Int) {
        context.settingsStore.edit { if (it[lastExerciseKey] == id) it.remove(lastExerciseKey) }
    }
}

/** AES-GCM ключом из Android Keystore. Не расшифровалось — значит, входа нет. */
private object TokenCipher {
    private const val ALIAS = "sportapp.session"
    private const val TRANSFORMATION = "AES/GCM/NoPadding"
    private const val IV_BYTES = 12

    private fun key(): SecretKey {
        val keyStore = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (keyStore.getEntry(ALIAS, null) as? KeyStore.SecretKeyEntry)?.let { return it.secretKey }
        val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        generator.init(
            KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build(),
        )
        return generator.generateKey()
    }

    fun encrypt(plain: String): String {
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.ENCRYPT_MODE, key())
        return Base64.encodeToString(cipher.iv + cipher.doFinal(plain.toByteArray()), Base64.NO_WRAP)
    }

    fun decrypt(sealed: String): String? = runCatching {
        val raw = Base64.decode(sealed, Base64.NO_WRAP)
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, raw, 0, IV_BYTES))
        String(cipher.doFinal(raw, IV_BYTES, raw.size - IV_BYTES))
    }.getOrNull()
}
