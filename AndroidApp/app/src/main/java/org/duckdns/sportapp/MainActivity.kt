package org.duckdns.sportapp

import android.content.Intent
import android.graphics.Color
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.runtime.CompositionLocalProvider
import org.duckdns.sportapp.ui.AppRoot
import org.duckdns.sportapp.ui.LocalContainer
import org.duckdns.sportapp.ui.theme.SportTheme

class MainActivity : ComponentActivity() {

    private val container get() = (application as SportApp).container

    override fun onCreate(savedInstanceState: Bundle?) {
        // Светлые полосы с тёмными значками — как белая шапка сайта.
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.light(Color.WHITE, Color.WHITE),
            navigationBarStyle = SystemBarStyle.light(Color.WHITE, Color.WHITE),
        )
        super.onCreate(savedInstanceState)
        // После поворота экрана намерение то же самое: второй раз один и тот же код не меняем.
        if (savedInstanceState == null) handleAuthReturn(intent)
        setContent {
            CompositionLocalProvider(LocalContainer provides container) {
                SportTheme { AppRoot() }
            }
        }
    }

    /**
     * Вход вернул человека в уже открытое приложение. Активность у нас singleTask: вместо
     * второго экрана приходит сюда новое намерение, а браузер поверх приложения закрывается.
     */
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handleAuthReturn(intent)
    }

    private fun handleAuthReturn(intent: Intent?) {
        val data = intent?.data ?: return
        if (data.scheme != AUTH_SCHEME || data.host != "auth") return
        container.auth.completeLogin(data)
        // Ссылка одноразовая: пересоздание активности не должно отправить код второй раз.
        intent.data = null
    }

    private companion object {
        const val AUTH_SCHEME = "org.duckdns.sportapp"
    }
}
