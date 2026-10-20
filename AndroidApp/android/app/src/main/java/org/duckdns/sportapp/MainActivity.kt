package org.duckdns.sportapp

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import com.getcapacitor.BridgeActivity
import org.duckdns.sportapp.auth.NativeAuthPlugin
import org.duckdns.sportapp.video.NativeVideoPlugin

class MainActivity : BridgeActivity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        // Регистрация обязана случиться до super: мост поднимает WebView прямо в onCreate,
        // и плагин, зарегистрированный после, странице уже не виден.
        registerPlugin(NativeVideoPlugin::class.java)
        registerPlugin(NativeAuthPlugin::class.java)
        super.onCreate(savedInstanceState)
        handleAuthReturn(intent)
    }

    /**
     * Приложение уже было открыто, и вход вернул человека в него.
     *
     * Обычный случай: активность у нас singleTask, так что вместо второго экрана приходит
     * сюда новое намерение.
     */
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleAuthReturn(intent)
    }

    /**
     * Возврат со входа: обмениваем разовый код на сессию.
     *
     * Адрес открывает именно WebView, а не нативный код, и это не случайность. Cookie с
     * refresh-токеном сервер ставит тому, кто сделал запрос, — значит, запрос должна сделать
     * страница. Иначе ключ от сессии осел бы в нативном хранилище, и обновлять токен пришлось
     * бы вторым, отдельным механизмом, живущим по своим правилам.
     */
    private fun handleAuthReturn(intent: Intent?) {
        val data = intent?.data ?: return
        if (!data.scheme.equals(AUTH_SCHEME, ignoreCase = true)) return

        val site = bridge.config.serverUrl?.trimEnd('/') ?: return
        val code = data.getQueryParameter("code")
        val target = if (code.isNullOrBlank()) {
            // Провайдер отказал или код потерялся: отправляем на страницу входа с той же
            // ошибкой, какую увидел бы человек в браузере.
            "$site/auth?error=${data.getQueryParameter("error") ?: "oauth"}"
        } else {
            "$site/api/v1/auth/handoff?code=${Uri.encode(code)}"
        }

        bridge.webView.post { bridge.webView.loadUrl(target) }
    }

    private companion object {
        const val AUTH_SCHEME = "org.duckdns.sportapp"
    }
}
