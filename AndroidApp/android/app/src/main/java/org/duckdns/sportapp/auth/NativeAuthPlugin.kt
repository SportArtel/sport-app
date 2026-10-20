package org.duckdns.sportapp.auth

import android.net.Uri
import androidx.browser.customtabs.CustomTabsIntent
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

/**
 * Вход — в браузере, а не внутри приложения.
 *
 * Google вход из WebView запрещает открыто: встроенному браузеру он отвечает
 * `disallowed_useragent` и никакой страницы не показывает. Обходить это не надо — Custom Tabs
 * и есть правильный ответ: это настоящий Chrome, с его паролями и уже открытыми сессиями,
 * но открытый поверх приложения.
 *
 * Возвращает человека обратно не эта вкладка, а сервер: после входа он уводит её на ссылку
 * вида `org.duckdns.sportapp://auth?code=…`, которую Android отдаёт нашему MainActivity.
 */
@CapacitorPlugin(name = "NativeAuth")
class NativeAuthPlugin : Plugin() {

    @PluginMethod
    fun login(call: PluginCall) {
        val url = call.getString("url")
            ?: return call.reject("ERR_ARGS", "не сказано, куда идти")

        activity.runOnUiThread {
            CustomTabsIntent.Builder()
                .setShowTitle(true)
                .build()
                .launchUrl(activity, Uri.parse(url))
        }
        call.resolve()
    }
}
