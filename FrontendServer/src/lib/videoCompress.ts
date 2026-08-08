/**
 * Сжатие видео в браузере до отправки.
 *
 * Сервер и так приводит всё к 480p, но делает это ПОСЛЕ загрузки: телефон успевает отдать
 * оригинал целиком. На диске у нас в среднем 3.7 МБ на ролик, а минута съёмки с телефона
 * весит 40–100 МБ — человек платит за трафик, который мы тут же выбрасываем.
 *
 * Кадры перерисовываются в canvas в 480p, MediaRecorder пишет поток с ограниченным битрейтом.
 * Никаких сторонних библиотек: ffmpeg.wasm тянет ~25 МБ вебсборки при первом заходе, работает
 * на телефонах медленнее реального времени и падает по памяти в iOS Safari — экономия трафика,
 * которая начинается с загрузки 25 МБ, себя не окупает.
 *
 * Плата за это — реальное время: сорокасекундный ролик обрабатывается сорок секунд. Всё равно
 * быстрее, чем отдавать 80 МБ по мобильной сети.
 *
 * Любой сбой — не ошибка: возвращаем оригинал и грузим как раньше. Человек не должен остаться
 * без возможности записать подход из-за того, что его браузер чего-то не умеет.
 */

/**
 * 480p при 2 Мбит/с.
 *
 * Квадраты шли не от разрешения, а от нехватки битрейта на смену кадра — и от того, что
 * сервер добивал результат вторым проходом. Поэтому разрешения хватает прежнего, а запас
 * идёт в битрейт: 2 Мбит/с на 480p — это с большим запасом, движение не рассыпается.
 * Сервер готовое видео больше не перекодирует (см. video.service), так что до человека
 * доходит ровно то, что закодировано здесь.
 */
const TARGET_HEIGHT = 480
const VIDEO_BITRATE = 2_000_000
const AUDIO_BITRATE = 64_000

/**
 * Потолок размера готового ролика.
 *
 * Подход — это полминуты, но зарядку меряют минутами, и на длинных роликах постоянный битрейт
 * растёт линейно: четверть часа при 2 Мбит/с — это 215 МБ, которые телефон отдаёт по мобильной
 * сети и которые потом кто-то будет смотреть. Поэтому длинным роликам битрейт понижаем, целясь
 * в этот размер.
 */
const TARGET_MAX_BYTES = 120 * 1024 * 1024
/** Ниже не опускаемся даже на очень длинном ролике: там уже начинается каша вместо движения. */
const MIN_VIDEO_BITRATE = 800_000

/**
 * Битрейт под длительность.
 *
 * Короткие ролики (а это все подходы) не трогаем вовсе — им достаётся прежние 2 Мбит/с, до
 * потолка размера они всё равно не дотягивают. Ограничение включается только там, где иначе
 * получился бы файл, неподъёмный для мобильной сети.
 */
function bitrateFor(durationSec: number): number {
  if (!isFinite(durationSec) || durationSec <= 0) return VIDEO_BITRATE
  const fitted = (TARGET_MAX_BYTES * 8) / durationSec
  return Math.round(Math.min(VIDEO_BITRATE, Math.max(MIN_VIDEO_BITRATE, fitted)))
}
const CAPTURE_FPS = 30
/**
 * Допуск к интервалу между кадрами.
 *
 * Ограничивать частоту «в лоб» нельзя: интервалы между кадрами гуляют около 33 мс, и точный
 * порог выбрасывает каждый второй кадр — именно так ролик когда-то получился вдвое дёрганее
 * оригинала. Но и не ограничивать нельзя: съёмка на 60 к/с раньше уходила в кодировщик целиком
 * и роняла вкладки на телефонах без аппаратного h264.
 *
 * Допуск в 20% разводит эти два случая. Источник на 30 к/с проходит целиком (33 мс > 26.6 мс),
 * источник на 60 к/с прореживается ровно вдвое — до тех же 30 к/с, которых для подтягиваний
 * с запасом хватает.
 */
const FRAME_GAP_TOLERANCE = 0.8
/** Как часто проверяем, что обработка вообще движется. */
const STALL_TICK_MS = 500
/**
 * Сколько ждём при ОТКРЫТОЙ вкладке, прежде чем признать обработку застрявшей.
 * Свёрнутую вкладку ждём сколько угодно: там простой ожидаем и умеем его пережить.
 */
const STALL_LIMIT_MS = 15_000

/** Причина в CompressResult, когда человек выбрал другой файл, не дождавшись первого. */
export const CANCELLED = 'отменено'

export type CompressResult = {
  /** Что отправлять. При неудаче — исходный файл. */
  file: File
  /** Сжали или вернули оригинал. */
  compressed: boolean
  originalSize: number
  /** Почему не сжали — для подписи в интерфейсе. */
  reason?: string
  /** Сколько обработка простояла: свёрнутая вкладка, затык декодера. Для диагностики. */
  pausedMs: number
}

export type CompressStartInfo = {
  durationSec: number
  width: number
  height: number
  /** Во что кодируем. Программный VP8/VP9 — совсем другая нагрузка, чем аппаратный h264. */
  mimeType: string
  /** С каким битрейтом пишем: на длинных роликах он ниже потолка. */
  bitrate: number
}

export type CompressOptions = {
  onProgress?: (percent: number) => void
  /**
   * Зовётся, когда параметры ролика уже известны и кодирование вот-вот начнётся.
   *
   * Нужен для диагностики: если вкладку убьёт нехваткой памяти, никакого события «упало» не
   * придёт — процесс браузера умирает молча. Зато видно отметку о начале без отметки о конце,
   * а вместе с ней и то, на чём именно телефон споткнулся.
   */
  onStart?: (info: CompressStartInfo) => void
  /** Отмена: человек выбрал другой файл, пока шло сжатие предыдущего. */
  signal?: AbortSignal
}

export function canCompressVideo(): boolean {
  return (
    typeof MediaRecorder !== 'undefined' &&
    typeof HTMLCanvasElement !== 'undefined' &&
    typeof HTMLCanvasElement.prototype.captureStream === 'function'
  )
}

/**
 * Контейнер выбираем по тому, что умеет браузер: Safari отдаёт mp4, остальные — webm.
 *
 * Порядок здесь — про нагрузку на телефон, а не про качество. Сначала h264: у Chrome на
 * Android и у Safari за ним аппаратный кодировщик, процессор почти не участвует. Дальше идут
 * только программные, и VP8 стоит раньше VP9 намеренно — Firefox mp4 записывать не умеет и
 * без этого уходил в VP9, который на телефоне кодируется в разы дороже и роняет вкладку.
 * Запаса в 2 Мбит/с на 480p хватает обоим одинаково, так что терять тут нечего.
 */
function pickMimeType(): string | null {
  const candidates = [
    'video/mp4;codecs=avc1',
    'video/webm;codecs=vp8,opus',
    'video/webm;codecs=vp9,opus',
    'video/webm',
  ]
  return candidates.find((t) => MediaRecorder.isTypeSupported?.(t)) ?? null
}

function extensionFor(mimeType: string): string {
  return mimeType.startsWith('video/mp4') ? 'mp4' : 'webm'
}

/** Ширина и высота должны быть чётными: нечётные ломают кодировщики с субдискретизацией 4:2:0. */
function evenSize(width: number, height: number): { w: number; h: number } {
  const scale = Math.min(1, TARGET_HEIGHT / height)
  return {
    w: Math.max(2, Math.round((width * scale) / 2) * 2),
    h: Math.max(2, Math.round((height * scale) / 2) * 2),
  }
}

type WakeLockLike = { release: () => Promise<void> }

/**
 * Держим экран включённым: обработка идёт в реальном времени, а телефон гасит экран через
 * полминуты бездействия — и вместе с экраном встаёт вся отрисовка.
 */
async function requestWakeLock(): Promise<WakeLockLike | null> {
  try {
    const nav = navigator as Navigator & {
      wakeLock?: { request: (type: 'screen') => Promise<WakeLockLike> }
    }
    return (await nav.wakeLock?.request('screen')) ?? null
  } catch {
    return null
  }
}

export async function compressVideo(
  file: File,
  options: CompressOptions = {},
): Promise<CompressResult> {
  const { onProgress, onStart, signal } = options
  let pausedMs = 0

  const fallback = (reason: string): CompressResult =>
    ({ file, compressed: false, originalSize: file.size, reason, pausedMs })

  if (signal?.aborted) return fallback(CANCELLED)
  if (!canCompressVideo()) return fallback('браузер не поддерживает сжатие')
  const mimeType = pickMimeType()
  if (!mimeType) return fallback('нет подходящего кодека')

  const url = URL.createObjectURL(file)
  const video = document.createElement('video')
  video.src = url
  video.playsInline = true
  video.preload = 'auto'

  let audioCtx: AudioContext | null = null
  let stream: MediaStream | null = null
  let recorder: MediaRecorder | null = null
  let wakeLock: WakeLockLike | null = null
  let onVisibility: (() => void) | null = null
  // Цикл отрисовки вызывает сам себя, поэтому останавливать его надо снаружи — в том числе
  // когда обработку отменили: иначе он продолжит крутиться на файле, у которого уже нет src,
  // и будет дёргать onProgress поверх следующего выбранного ролика.
  let stopped = false

  try {
    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => resolve()
      video.onerror = () => reject(new Error('не удалось прочитать файл'))
      signal?.addEventListener('abort', () => reject(new Error(CANCELLED)), { once: true })
    })

    if (!video.videoWidth || !video.videoHeight) return fallback('не удалось прочитать размер кадра')
    if (!isFinite(video.duration) || video.duration <= 0) return fallback('не удалось прочитать длительность')

    onStart?.({
      durationSec: Math.round(video.duration),
      width:       video.videoWidth,
      height:      video.videoHeight,
      mimeType,
      bitrate:     bitrateFor(video.duration),
    })

    const { w, h } = evenSize(video.videoWidth, video.videoHeight)
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) return fallback('canvas недоступен')

    // Кадры подаём вручную: captureStream(fps) опрашивает канву сам и склеивает кадры —
    // на замере из 180 кадров источника в запись попадало 92, то есть ролик получался вдвое
    // дёрганее оригинала. С captureStream(0) записывается ровно то, что мы нарисовали.
    stream = canvas.captureStream(0)
    let frameTrack = stream.getVideoTracks()[0] as MediaStreamTrack & { requestFrame?: () => void }
    if (typeof frameTrack?.requestFrame !== 'function') {
      // Браузер не умеет ручную подачу — возвращаемся к опросу по таймеру.
      for (const t of stream.getTracks()) t.stop()
      stream = canvas.captureStream(CAPTURE_FPS)
      frameTrack = stream.getVideoTracks()[0]
    }

    // Звук проводим через Web Audio: createMediaElementSource уводит его из динамиков в граф,
    // поэтому обработка идёт беззвучно для человека, а дорожка при этом не теряется.
    try {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (Ctor) {
        audioCtx = new Ctor()
        const source = audioCtx.createMediaElementSource(video)
        const dest = audioCtx.createMediaStreamDestination()
        source.connect(dest)
        for (const track of dest.stream.getAudioTracks()) stream.addTrack(track)
      }
    } catch {
      // Без звука сжатие всё равно полезнее, чем отправка оригинала.
    }

    const rec = new MediaRecorder(stream, {
      mimeType,
      videoBitsPerSecond: bitrateFor(video.duration),
      audioBitsPerSecond: AUDIO_BITRATE,
    })
    recorder = rec
    const chunks: BlobPart[] = []
    rec.ondataavailable = (e) => { if (e.data.size > 0) chunks.push(e.data) }
    const recorded = new Promise<void>((resolve) => { rec.onstop = () => resolve() })

    rec.start(1000)

    try {
      await video.play()
    } catch {
      // Автовоспроизведение со звуком может быть запрещено, если жест пользователя уже «остыл».
      // Тогда играем без звука: дорожку убираем, чтобы не писать тишину.
      video.muted = true
      for (const track of stream.getAudioTracks()) {
        stream.removeTrack(track)
        track.stop()
      }
      try {
        await video.play()
      } catch {
        rec.stop()
        return fallback('браузер не дал воспроизвести файл')
      }
    }

    wakeLock = await requestWakeLock()

    // Кадры рисуем по мере их появления. requestVideoFrameCallback даёт настоящие кадры
    // видео; где его нет — идём по кадрам отрисовки, этого достаточно.
    const withFrameCallback = video as HTMLVideoElement & {
      requestVideoFrameCallback?: (cb: () => void) => number
    }
    const perSourceFrame = typeof withFrameCallback.requestVideoFrameCallback === 'function'

    const minFrameGap = (1000 / CAPTURE_FPS) * FRAME_GAP_TOLERANCE

    let lastFrameAt = -Infinity
    const draw = () => {
      if (stopped) return
      const now = performance.now()
      if (now - lastFrameAt >= minFrameGap) {
        ctx.drawImage(video, 0, 0, w, h)
        frameTrack?.requestFrame?.()
        lastFrameAt = now
      }
      onProgress?.(Math.min(99, Math.round((video.currentTime / video.duration) * 100)))
      if (perSourceFrame) withFrameCallback.requestVideoFrameCallback!(draw)
      else requestAnimationFrame(draw)
    }
    draw()

    // MediaRecorder пишет по стенным часам, а кадры ему подаём мы. Стоит подаче встать —
    // свёрнутая вкладка, погасший экран, затык декодера — и в файл вклеивается застывший
    // кадр ровно на длину простоя. Ровно так в присланных роликах появлялись «мёртвые»
    // секунды в середине. Лечится только паузой самой записи: на паузе её часы стоят.
    const pauseRecording = () => {
      if (rec.state === 'recording') { try { rec.pause() } catch { /* не умеет — переживём */ } }
    }
    const resumeRecording = () => {
      if (rec.state === 'paused') { try { rec.resume() } catch { /* см. выше */ } }
    }

    onVisibility = () => {
      // Сворачивание ловим сразу, не дожидаясь тика сторожа: так в запись не попадёт
      // даже полсекунды застывшей картинки.
      if (document.hidden) { pauseRecording(); return }
      // Системная блокировка экрана снимается при сворачивании — берём её заново.
      requestWakeLock().then((w) => { if (w) wakeLock = w })
      // Звуковой граф телефон усыпляет вместе со вкладкой, и сам он не просыпается:
      // без этого дорожка после возврата останется пустой.
      if (audioCtx?.state === 'suspended') audioCtx.resume().catch(() => {})
      if (video.paused && !video.ended) video.play().catch(() => {})
    }
    document.addEventListener('visibilitychange', onVisibility)

    // Ждём конца ролика. Единственный надёжный признак живой обработки — растущий
    // currentTime: событие ended приходит не всегда, а свернуть браузер, погасить экран
    // или принять звонок человек может как угодно.
    await new Promise<void>((resolve, reject) => {
      let seenTime = -1
      let stalledFor = 0
      let guard: ReturnType<typeof setInterval> | null = null

      function onAbort() { fail(new Error(CANCELLED)) }
      const cleanup = () => {
        if (guard) clearInterval(guard)
        video.onended = null
        signal?.removeEventListener('abort', onAbort)
      }
      function fail(e: Error) { cleanup(); reject(e) }
      const finish = () => { cleanup(); resolve() }

      signal?.addEventListener('abort', onAbort, { once: true })
      video.onended = finish

      guard = setInterval(() => {
        if (video.ended || video.currentTime >= video.duration - 0.05) return finish()

        if (video.currentTime > seenTime + 0.001) {
          seenTime = video.currentTime
          stalledFor = 0
          resumeRecording()
          return
        }

        // Картинка стоит. Запись ставим на паузу в любом случае — это и есть защита от
        // замирания в готовом ролике.
        pauseRecording()
        pausedMs += STALL_TICK_MS

        // Свёрнутую вкладку ждём сколько угодно: человек вернётся, и обработка продолжится
        // с того же места. Раньше пятнадцати секунд в фоне хватало, чтобы сжатие сдалось и
        // на сервер уехал стомегабайтный оригинал — то есть ровно то, от чего мы уходим.
        if (document.hidden) return

        if (video.paused && !video.ended) video.play().catch(() => {})
        stalledFor += STALL_TICK_MS
        if (stalledFor >= STALL_LIMIT_MS) fail(new Error('обработка остановилась'))
      }, STALL_TICK_MS)
    })

    stopped = true
    // Из паузы stop() отдаёт последний кусок не во всех браузерах — снимаем её сами.
    resumeRecording()
    rec.stop()
    await recorded

    const blob = new Blob(chunks, { type: mimeType.split(';')[0] })
    if (blob.size === 0) return fallback('сжатие не дало результата')
    // Короткие ролики с телефона иногда и так меньше нашего битрейта — тогда оригинал лучше.
    if (blob.size >= file.size) return fallback('оригинал уже компактный')

    onProgress?.(100)
    const base = file.name.replace(/\.[^.]+$/, '')
    const out = new File([blob], `${base}.${extensionFor(mimeType)}`, { type: blob.type })
    return { file: out, compressed: true, originalSize: file.size, pausedMs }
  } catch (err) {
    return fallback(err instanceof Error ? err.message : 'не удалось сжать')
  } finally {
    stopped = true
    if (onVisibility) document.removeEventListener('visibilitychange', onVisibility)
    if (recorder && recorder.state !== 'inactive') { try { recorder.stop() } catch { /* уже мёртв */ } }
    if (stream) for (const t of stream.getTracks()) t.stop()
    wakeLock?.release().catch(() => {})
    URL.revokeObjectURL(url)
    video.removeAttribute('src')
    audioCtx?.close().catch(() => {})
  }
}

export function formatSize(bytes: number): string {
  return bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)} МБ`
    : `${Math.max(1, Math.round(bytes / 1024))} КБ`
}
