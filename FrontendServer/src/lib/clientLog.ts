/**
 * Отправка событий с телефона в серверный лог.
 *
 * Загрузка видео ломается там, где мы ничего не видим: вкладку убивает система по памяти,
 * связь рвётся на мобильной сети, сжатие уходит в запасной путь. В логах сервера от этого
 * не остаётся ни строки — запрос просто не приходит, и разбирать нечего.
 *
 * Поэтому шлём короткие пометки через sendBeacon: он переживает закрытие вкладки и уход
 * страницы в фон, в отличие от обычного запроса, который браузер в этот момент отменит.
 *
 * Это диагностика, а не функциональность: любая ошибка тут проглатывается молча, ничего
 * в интерфейсе от неё зависеть не должно.
 */

const ENDPOINT = (import.meta.env.VITE_API_URL ?? '') + '/api/v1/client-logs'

/**
 * Кто прислал событие.
 *
 * Эндпоинт без авторизации — sendBeacon не умеет ставить заголовок Authorization, а самые
 * ценные события приходят как раз от умирающей вкладки. Поэтому id кладётся в тело и на
 * сервере помечается как «со слов клиента»: подделать его можно, но это диагностика, а не
 * доступ к данным. Взамен появляется главное — к кому идти с вопросом «что ты видел».
 */
let currentUserId: number | null = null

export function setClientLogUser(userId: number | null): void {
  currentUserId = userId
}

type NetworkInfo = { type?: string; downlinkMbit?: number; rtt?: number }

/**
 * Какая связь была в момент сбоя.
 *
 * Половина обрывов отправки — это не ошибка кода, а мобильная сеть, и без этих трёх чисел
 * «связь прервалась» невозможно отличить от «мы отправили заведомо неподъёмный файл».
 */
function networkInfo(): NetworkInfo {
  const c = (navigator as Navigator & {
    connection?: { effectiveType?: string; downlink?: number; rtt?: number }
  }).connection
  if (!c) return {}
  return { type: c.effectiveType, downlinkMbit: c.downlink, rtt: c.rtt }
}

/** Значения режем по длине: на той стороне это строка лога, а не хранилище. */
function sanitize(data: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(data).slice(0, 20)) {
    if (value === null || value === undefined) continue
    out[key.slice(0, 40)] = typeof value === 'string' ? value.slice(0, 200) : value
  }
  return out
}

export function reportClientEvent(event: string, data: Record<string, unknown> = {}): void {
  try {
    const body = JSON.stringify({
      event,
      data: sanitize(data),
      userId: currentUserId,
      network: networkInfo(),
      screen: `${window.screen?.width ?? 0}x${window.screen?.height ?? 0}`,
      // Память устройства подсказывает, тянет ли телефон сжатие и заливку вообще.
      memoryGb: (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? null,
      at: new Date().toISOString(),
    })

    if (navigator.sendBeacon) {
      navigator.sendBeacon(ENDPOINT, new Blob([body], { type: 'application/json' }))
      return
    }
    // keepalive — тот же смысл, что у sendBeacon: запрос переживёт закрытие страницы.
    fetch(ENDPOINT, {
      method: 'POST',
      body,
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
    }).catch(() => {})
  } catch {
    // Диагностика не имеет права ломать отправку подхода.
  }
}
