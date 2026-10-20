/**
 * Съёмка, сжатие и отправка средствами приложения.
 *
 * Тот же самый сайт открывается и в браузере, и внутри android-приложения. В браузере всё
 * остаётся как было — [videoCompress.ts](./videoCompress.ts) со всеми его обходными путями.
 * В приложении за ролик отвечает нативная часть, и разница не в скорости, а в том, что
 * переживает работу:
 *
 *   • кодирует аппаратный кодировщик телефона — минута съёмки укладывается в секунды;
 *   • оригинал не попадает в память страницы вообще: сюда приходит только ссылка и цифры;
 *   • отправка живёт в системной работе с уведомлением, а не во вкладке, которую Android
 *     убивает, стоит человеку свернуть телефон.
 *
 * Всё, что здесь есть, работает только когда страница открыта в приложении. Снаружи
 * `isNativeApp()` отвечает `false`, и ни одна функция отсюда не зовётся.
 */

import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core'

export type NativePick = {
  cancelled: boolean
  uri: string
  size: number
  durationMs: number
  width: number
  height: number
  /** Высота так, как её увидит зритель: вертикальный ролик лежит в файле повёрнутым. */
  displayHeight: number
  rotation: number
  hasAudio: boolean
}

export type NativeCompressed = {
  /** Сжатие прервали: человек выбрал другой ролик или решил отправить как есть. */
  cancelled?: boolean
  uri: string
  /** Жали или отдали как есть: лёгкий ролик второй раз не перекодируется. */
  compressed: boolean
  reason?: string
  size: number
  originalSize: number
  width: number
  height: number
  durationMs: number
  hasAudio: boolean
  elapsedMs: number
}

type UploadHandle = { id: string; size: number }

type NativeVideoPlugin = {
  pick(options: { source: 'camera' | 'library' }): Promise<NativePick>
  compress(options: { uri: string; height: number; bitrate: number }): Promise<NativeCompressed>
  cancelCompress(): Promise<void>
  upload(options: {
    uri: string
    url: string
    token: string
    filename: string
    fields: Record<string, string>
  }): Promise<UploadHandle>
  discard(options: { uri: string }): Promise<void>
  addListener(
    event: 'compressProgress',
    cb: (data: { percent: number }) => void,
  ): Promise<PluginListenerHandle>
  addListener(
    event: 'uploadProgress',
    cb: (data: { id: string; percent: number; sent: number; total: number }) => void,
  ): Promise<PluginListenerHandle>
  addListener(
    event: 'uploadDone',
    cb: (data: { id: string; ok: boolean; status: number; body: string; error: string }) => void,
  ): Promise<PluginListenerHandle>
}

const NativeVideo = registerPlugin<NativeVideoPlugin>('NativeVideo')

/**
 * Открыта ли страница внутри приложения.
 *
 * Проверяется отдельно от наличия плагина: в браузере `registerPlugin` вернёт заглушку, которая
 * молча существует и падает только в момент вызова.
 */
export function isNativeApp(): boolean {
  return Capacitor.isNativePlatform()
}

export function pickNativeVideo(source: 'camera' | 'library'): Promise<NativePick> {
  return NativeVideo.pick({ source })
}

/**
 * Сжимает ролик и зовёт `onProgress` по ходу.
 *
 * Подписка снимается в любом исходе: слушатели живут в мосте, и забытый обработчик будет
 * дёргать состояние экрана, с которого человек давно ушёл.
 */
export async function compressNativeVideo(
  uri: string,
  opts: { height: number; bitrate: number; onProgress?: (percent: number) => void },
): Promise<NativeCompressed> {
  const handle = opts.onProgress
    ? await NativeVideo.addListener('compressProgress', ({ percent }) => opts.onProgress!(percent))
    : null
  try {
    return await NativeVideo.compress({ uri, height: opts.height, bitrate: opts.bitrate })
  } finally {
    await handle?.remove()
  }
}

export function cancelNativeCompress(): Promise<void> {
  return NativeVideo.cancelCompress()
}

export type NativeUploadResult = {
  ok: boolean
  status: number
  body: string
  error: string
}

/**
 * Отправляет подход и ждёт исхода.
 *
 * Ожидание тут — вежливость к экрану, а не необходимость: работа уже поставлена в очередь
 * системе и доедет, даже если человек свернёт приложение или экран размонтируется. Поэтому
 * промис ждёт не «пока дойдут байты», а «пока придёт событие о конце».
 */
export async function uploadNativeVideo(opts: {
  uri: string
  url: string
  token: string
  filename: string
  fields: Record<string, string>
  onProgress?: (percent: number, sent: number, total: number) => void
}): Promise<NativeUploadResult> {
  const { onProgress, ...args } = opts

  /**
   * Номер работы приходит ответом на `upload`, а события сыплются от системы независимо —
   * и первое из них может обогнать ответ. Поэтому события не отбрасываются, пока номер
   * неизвестен, а придерживаются: обогнавшее «отправка кончилась» иначе пропало бы совсем,
   * и обещание здесь висело бы вечно.
   */
  let id: string | null = null
  const early: Array<{ id: string; ok: boolean; status: number; body: string; error: string }> = []

  // Присваивается синхронно внутри конструктора Promise — до первого возможного события.
  let settle!: (r: NativeUploadResult) => void
  const finished = new Promise<NativeUploadResult>((resolve) => { settle = resolve })

  const done = await NativeVideo.addListener('uploadDone', (e) => {
    if (id === null) { early.push(e); return }
    if (e.id !== id) return
    settle({ ok: e.ok, status: e.status, body: e.body, error: e.error })
  })

  const progress = onProgress
    ? await NativeVideo.addListener('uploadProgress', (e) => {
        if (id !== null && e.id === id) onProgress(e.percent, e.sent, e.total)
      })
    : null

  try {
    const started = await NativeVideo.upload(args)
    id = started.id
    const missed = early.find((e) => e.id === id)
    if (missed) settle({ ok: missed.ok, status: missed.status, body: missed.body, error: missed.error })
    return await finished
  } finally {
    await done.remove()
    await progress?.remove()
  }
}

/** Убирает сжатую копию из кеша — звать после того, как сервер ответил успехом. */
export function discardNativeVideo(uri: string): Promise<void> {
  return NativeVideo.discard({ uri }).catch(() => undefined)
}
