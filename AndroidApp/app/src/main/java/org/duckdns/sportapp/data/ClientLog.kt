package org.duckdns.sportapp.data

import android.app.ActivityManager
import android.content.Context
import android.content.res.Resources
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonObject
import okhttp3.Call
import okhttp3.Callback
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import java.io.IOException
import java.time.Instant

/**
 * События с телефона в журнал сервера — те же, что шлёт сайт, с теми же полями и в тот же
 * `POST /api/v1/client-logs`. Иначе сбой в приложении пришлось бы разбирать вслепую: в логах
 * сервера от оборванной отправки не остаётся ни строки.
 *
 * Модель телефона и версия приложения уходят в User-Agent — сервер пишет его рядом с событием.
 *
 * Это диагностика, а не функциональность: любая ошибка здесь проглатывается.
 */
class ClientLog(private val context: Context, private val client: OkHttpClient, private val apiBase: String) {

    @Volatile var userId: Int? = null

    fun report(event: String, data: Map<String, Any?> = emptyMap()) {
        try {
            val body = buildJsonObject {
                put("event", event)
                putJsonObject("data") {
                    // Сервер берёт двадцать полей и обрезает строки до двухсот знаков — так же и здесь.
                    for ((key, value) in data.entries.take(20)) when (value) {
                        null -> Unit
                        is Boolean -> put(key.take(40), value)
                        is Number -> put(key.take(40), value)
                        else -> put(key.take(40), value.toString().take(200))
                    }
                }
                userId?.let { put("userId", it) }
                putJsonObject("network") { network()?.let { (type, mbit) -> put("type", type); if (mbit != null) put("downlinkMbit", mbit) } }
                val metrics = Resources.getSystem().displayMetrics
                put("screen", "${metrics.widthPixels}x${metrics.heightPixels}")
                memoryGb()?.let { put("memoryGb", it) }
                put("at", Instant.now().toString())
            }
            val request = Request.Builder()
                .url("${apiBase}client-logs")
                .post(body.toString().toRequestBody("application/json".toMediaType()))
                .build()
            client.newCall(request).enqueue(object : Callback {
                override fun onFailure(call: Call, e: IOException) = Unit
                override fun onResponse(call: Call, response: Response) = response.close()
            })
        } catch (_: Exception) {
            // Диагностика не имеет права ломать отправку подхода.
        }
    }

    /**
     * Какая связь была в момент события. Половина обрывов отправки — это мобильная сеть, и без
     * этого «связь прервалась» не отличить от «отправили заведомо неподъёмный файл».
     */
    private fun network(): Pair<String, Double?>? = runCatching {
        val manager = context.getSystemService(ConnectivityManager::class.java)
        val caps = manager.getNetworkCapabilities(manager.activeNetwork) ?: return@runCatching "none" to null
        val type = when {
            caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) -> "wifi"
            caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) -> "cellular"
            caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET) -> "ethernet"
            else -> "other"
        }
        type to caps.linkDownstreamBandwidthKbps.takeIf { it > 0 }?.let { it / 1000.0 }
    }.getOrNull()

    private fun memoryGb(): Double? = runCatching {
        val info = ActivityManager.MemoryInfo()
        context.getSystemService(ActivityManager::class.java).getMemoryInfo(info)
        Math.round(info.totalMem / 1e8) / 10.0
    }.getOrNull()
}
