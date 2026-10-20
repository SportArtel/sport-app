/**
 * Вход в приложении.
 *
 * Внутри WebView вход через Google не работает и работать не будет: Google отвечает
 * встроенным браузерам `disallowed_useragent`. Поэтому приложение открывает ту же самую
 * страницу входа в Chrome поверх себя, а сервер, закончив вход, возвращает человека обратно
 * по ссылке `org.duckdns.sportapp://auth?code=…`.
 *
 * Разовый код из этой ссылки WebView обменивает на сессию сам — и дальше всё идёт как в
 * браузере: та же cookie, то же обновление токена, тот же код страниц.
 */

import { registerPlugin } from '@capacitor/core'

type NativeAuthPlugin = {
  login(options: { url: string }): Promise<void>
}

const NativeAuth = registerPlugin<NativeAuthPlugin>('NativeAuth')

/**
 * Открывает вход.
 *
 * `client=app` — метка для страницы входа в браузере: с ней она попросит сервер вернуть
 * человека в приложение, а не оставить его в Chrome со свежей сессией, которой там некому
 * пользоваться.
 */
export function startNativeLogin(): Promise<void> {
  return NativeAuth.login({ url: `${window.location.origin}/auth?client=app` })
}
