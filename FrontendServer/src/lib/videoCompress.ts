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
const CAPTURE_FPS = 30
/** Как часто проверяем, что обработка вообще движется. */
const STALL_TICK_MS = 500
/** Сколько ждём, прежде чем признать её застрявшей и отдать оригинал. */
const STALL_LIMIT_MS = 15_000

export type CompressResult = {
  /** Что отправлять. При неудаче — исходный файл. */
  file: File
  /** Сжали или вернули оригинал. */
  compressed: boolean
  originalSize: number
  /** Почему не сжали — для подписи в интерфейсе. */
  reason?: string
}

export function canCompressVideo(): boolean {
  return (
    typeof MediaRecorder !== 'undefined' &&
    typeof HTMLCanvasElement !== 'undefined' &&
    typeof HTMLCanvasElement.prototype.captureStream === 'function'
  )
}

/** Контейнер выбираем по тому, что умеет браузер: Safari отдаёт mp4, остальные — webm. */
function pickMimeType(): string | null {
  const candidates = [
    'video/mp4;codecs=avc1',
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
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

export async function compressVideo(
  file: File,
  onProgress?: (percent: number) => void,
): Promise<CompressResult> {
  const fallback = (reason: string): CompressResult =>
    ({ file, compressed: false, originalSize: file.size, reason })

  if (!canCompressVideo()) return fallback('браузер не поддерживает сжатие')
  const mimeType = pickMimeType()
  if (!mimeType) return fallback('нет подходящего кодека')

  const url = URL.createObjectURL(file)
  const video = document.createElement('video')
  video.src = url
  video.playsInline = true
  video.preload = 'auto'

  let audioCtx: AudioContext | null = null

  try {
    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => resolve()
      video.onerror = () => reject(new Error('не удалось прочитать файл'))
    })

    if (!video.videoWidth || !video.videoHeight) return fallback('не удалось прочитать размер кадра')
    if (!isFinite(video.duration) || video.duration <= 0) return fallback('не удалось прочитать длительность')

    const { w, h } = evenSize(video.videoWidth, video.videoHeight)
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) return fallback('canvas недоступен')

    // Кадры подаём вручную: captureStream(fps) опрашивает канву сам и склеивает кадры —
    // на замере из 180 кадров источника в запись попадало 92, то есть ролик получался вдвое
    // дёрганее оригинала. С captureStream(0) записывается ровно то, что мы нарисовали.
    let stream = canvas.captureStream(0)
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

    const recorder = new MediaRecorder(stream, {
      mimeType,
      videoBitsPerSecond: VIDEO_BITRATE,
      audioBitsPerSecond: AUDIO_BITRATE,
    })
    const chunks: BlobPart[] = []
    recorder.ondataavailable = (e) => { if (e.data.size > 0) chunks.push(e.data) }
    const recorded = new Promise<void>((resolve) => { recorder.onstop = () => resolve() })

    recorder.start(1000)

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
        recorder.stop()
        return fallback('браузер не дал воспроизвести файл')
      }
    }

    // Кадры рисуем по мере их появления. requestVideoFrameCallback даёт настоящие кадры
    // видео; где его нет — идём по кадрам отрисовки, этого достаточно.
    const withFrameCallback = video as HTMLVideoElement & {
      requestVideoFrameCallback?: (cb: () => void) => number
    }
    // Когда браузер умеет requestVideoFrameCallback, он зовёт нас ровно на кадрах источника —
    // ограничивать частоту тут нельзя: интервалы гуляют около 33 мс, и любой порог выбрасывает
    // каждый второй кадр. Именно так ролик и получался вдвое дёрганее оригинала.
    const perSourceFrame = typeof withFrameCallback.requestVideoFrameCallback === 'function'
    const minFrameGap = perSourceFrame ? 0 : 1000 / CAPTURE_FPS

    let stopped = false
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

    // Ждём конца ролика, но с двумя страховками.
    //
    // Событие ended приходит не всегда, поэтому дублируем проверкой позиции. И главное:
    // если человек свернёт браузер, воспроизведение встанет — а ожидание нет. Без датчика
    // застоя обработка висела бы вечно, и записать подход стало бы невозможно вовсе.
    await new Promise<void>((resolve, reject) => {
      let seenTime = -1
      let stalledFor = 0
      const finish = () => { clearInterval(guard); resolve() }
      video.onended = finish
      const guard = setInterval(() => {
        if (video.ended || video.currentTime >= video.duration - 0.05) return finish()
        if (video.currentTime > seenTime) { seenTime = video.currentTime; stalledFor = 0; return }
        stalledFor += STALL_TICK_MS
        if (stalledFor >= STALL_LIMIT_MS) {
          clearInterval(guard)
          reject(new Error('обработка остановилась'))
        }
      }, STALL_TICK_MS)
    })

    stopped = true
    recorder.stop()
    await recorded

    const blob = new Blob(chunks, { type: mimeType.split(';')[0] })
    if (blob.size === 0) return fallback('сжатие не дало результата')
    // Короткие ролики с телефона иногда и так меньше нашего битрейта — тогда оригинал лучше.
    if (blob.size >= file.size) return fallback('оригинал уже компактный')

    onProgress?.(100)
    const base = file.name.replace(/\.[^.]+$/, '')
    const out = new File([blob], `${base}.${extensionFor(mimeType)}`, { type: blob.type })
    return { file: out, compressed: true, originalSize: file.size }
  } catch (err) {
    return fallback(err instanceof Error ? err.message : 'не удалось сжать')
  } finally {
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
