/**
 * Сжатие видео в браузере до отправки.
 *
 * Сервер и так приводит всё к 480p, но делает это ПОСЛЕ загрузки: телефон успевает отдать
 * оригинал целиком. Минута съёмки с телефона весит 130–190 МБ, а зарядка на четверть часа —
 * два-три гигабайта, которые не пролезут вообще: человек платит за трафик, который мы тут же
 * выбрасываем.
 *
 * Путей два, и выбираются они сами:
 *
 *   • быстрый (videoCompressFast) — WebCodecs, кодирует со скоростью процессора;
 *   • запасной (здесь) — проигрывает ролик и пишет с канвы в реальном времени.
 *
 * Запасной оставлен для браузеров без WebCodecs и для случаев, когда быстрый почему-то не
 * справился. Он работает ровно столько, сколько длится ролик, и потому обвешан защитой от
 * всего, что может прервать воспроизведение на телефоне.
 *
 * Любой сбой — не ошибка: возвращаем оригинал и грузим как раньше. Человек не должен остаться
 * без возможности записать подход из-за того, что его браузер чего-то не умеет.
 */

import {
  AUDIO_BITRATE,
  bitrateFor,
  CANCELLED,
  evenSize,
  QUALITY_LADDER,
  type CompressOptions,
  type CompressResult,
  type VideoQuality,
} from './videoCompressCore'
import { canCompressFast, compressFast } from './videoCompressFast'

export {
  bitrateFor,
  CANCELLED,
  formatSize,
  needsQualityChoice,
  probeVideoFile,
  QUALITY_LADDER,
  recommendedQuality,
} from './videoCompressCore'
export type {
  CompressOptions,
  CompressResult,
  CompressStartInfo,
  VideoQuality,
  VideoProbe,
} from './videoCompressCore'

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

/** Умеет ли браузер сжимать хоть каким-нибудь способом. */
export function canCompressVideo(): boolean {
  return canCompressFast() || canCompressRealtime()
}

function canCompressRealtime(): boolean {
  return (
    typeof MediaRecorder !== 'undefined' &&
    typeof HTMLCanvasElement !== 'undefined' &&
    typeof HTMLCanvasElement.prototype.captureStream === 'function'
  )
}

/**
 * Точка входа: сначала пробуем быстро, при неудаче — медленно, но верно.
 *
 * Провал быстрого пути не должен стоить человеку возможности записать подход, поэтому он не
 * ошибка, а повод перейти на запасной. Отмену отличаем отдельно — там переходить некуда.
 */
export async function compressVideo(
  file: File,
  options: CompressOptions = {},
): Promise<CompressResult> {
  const quality = options.quality ?? '480p'

  if (canCompressFast()) {
    try {
      return await compressFast(file, quality, options)
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'не удалось сжать'
      if (reason === CANCELLED || options.signal?.aborted) {
        return { file, compressed: false, originalSize: file.size, reason: CANCELLED, pausedMs: 0, path: 'fast' }
      }
      options.onFallback?.(reason)
    }
  }

  if (!canCompressRealtime()) {
    return {
      file, compressed: false, originalSize: file.size,
      reason: 'браузер не поддерживает сжатие', pausedMs: 0, path: 'realtime',
    }
  }
  return compressRealtime(file, quality, options)
}

/**
 * Контейнер выбираем по тому, что умеет браузер: Safari отдаёт mp4, остальные — webm.
 *
 * Порядок здесь — про нагрузку на телефон, а не про качество. Сначала h264: у Chrome на
 * Android и у Safari за ним аппаратный кодировщик, процессор почти не участвует. Дальше идут
 * только программные, и VP8 стоит раньше VP9 намеренно — Firefox mp4 записывать не умеет и
 * без этого уходил в VP9, который на телефоне кодируется в разы дороже и роняет вкладку.
 * Запаса битрейта на 480p хватает обоим одинаково, так что терять тут нечего.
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

/** Запасной путь: проигрываем ролик и пишем то, что нарисовали. Идёт в реальном времени. */
async function compressRealtime(
  file: File,
  quality: VideoQuality,
  options: CompressOptions = {},
): Promise<CompressResult> {
  const { onProgress, onStart, signal } = options
  let pausedMs = 0

  const fallback = (reason: string): CompressResult =>
    ({ file, compressed: false, originalSize: file.size, reason, pausedMs, path: 'realtime' })

  if (signal?.aborted) return fallback(CANCELLED)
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

    const bitrate = bitrateFor(quality, video.duration)
    onStart?.({
      durationSec: Math.round(video.duration),
      width:       video.videoWidth,
      height:      video.videoHeight,
      codec:       mimeType,
      bitrate,
      path:        'realtime',
    })

    const { w, h } = evenSize(video.videoWidth, video.videoHeight, QUALITY_LADDER[quality].height)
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
      videoBitsPerSecond: bitrate,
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
    return { file: out, compressed: true, originalSize: file.size, pausedMs, path: 'realtime' }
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
