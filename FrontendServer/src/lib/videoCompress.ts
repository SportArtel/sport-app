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
  hasPicture,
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
 * Что умеет браузер, из которого прямо сейчас отправляют.
 *
 * Пишется в лог до начала сжатия, и это не «на всякий случай». Разбирая подход №31, мы вывели
 * отсутствие WebCodecs косвенно — по тому, какого события в логе НЕ было. Вывод оказался верным,
 * но так узнавать про чужой телефон нельзя: следующая догадка будет неверной, а отличить её от
 * верной будет нечем. Здесь всё то же самое сказано прямо, и марку телефона знать не нужно.
 */
export function describeVideoSupport(): Record<string, string | boolean> {
  let requestFrame = false
  try {
    const canvas = document.createElement('canvas')
    canvas.width = 2
    canvas.height = 2
    const probe = canvas.captureStream(0)
    const track = probe.getVideoTracks()[0] as (MediaStreamTrack & { requestFrame?: () => void }) | undefined
    requestFrame = typeof track?.requestFrame === 'function'
    for (const t of probe.getTracks()) t.stop()
  } catch {
    // Не поддерживается — так и запишем.
  }

  return {
    webCodecsEncoder: typeof VideoEncoder !== 'undefined',
    webCodecsDecoder: typeof VideoDecoder !== 'undefined',
    mediaRecorder:    typeof MediaRecorder !== 'undefined',
    captureStream:    canCompressRealtime(),
    // Метод есть — ещё не значит, что кадры дойдут: у Firefox на Android он есть и не работает.
    // Отвечает на это разведка перед сжатием, а здесь видно, с чего она начинала.
    requestFrame,
    frameCallback:    typeof HTMLVideoElement !== 'undefined'
                      && 'requestVideoFrameCallback' in HTMLVideoElement.prototype,
    wakeLock:         'wakeLock' in navigator,
    mime:             pickMimeType() ?? 'нет',
    willTake:         canCompressFast() ? 'fast' : canCompressRealtime() ? 'realtime' : 'без сжатия',
  }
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

/** Кадров на разведку и пауза между ними: хватает, чтобы кодировщик выдал первый кадр. */
const PROBE_FRAMES = 4
const PROBE_FRAME_GAP_MS = 40

/**
 * Доходят ли до записи кадры, поданные вручную.
 *
 * Наличие `requestFrame` у дорожки ничего не гарантирует. В Firefox на Android метод есть,
 * вызывается без ошибок и не отдаёт в запись ни одного кадра: подход №31 уехал на сервер
 * файлом в 246 КБ, где 29 секунд звука и пустая дорожка vp8. Проверка «есть ли метод» это
 * пропустила, потому что метод был.
 *
 * Поэтому не спрашиваем, а пробуем: пишем несколько кадров на выброс и смотрим, появилась ли
 * в них картинка. Четверть секунды на разведку окупается — иначе цена ошибки равна длине
 * ролика, и узнаётся она только в конце.
 */
async function manualFrameFeedingWorks(mimeType: string): Promise<boolean> {
  // В свёрнутой вкладке разведке верить нельзя: кадра там можно не дождаться и от браузера,
  // у которого с ручной подачей всё в порядке. Тогда берём опрос по таймеру — он медленнее
  // и дёрганее, но не зависит от того, дошёл ли наш requestFrame().
  if (document.hidden) return false

  try {
    const canvas = document.createElement('canvas')
    canvas.width = 64
    canvas.height = 64
    const ctx = canvas.getContext('2d')
    if (!ctx) return false

    const stream = canvas.captureStream(0)
    const track = stream.getVideoTracks()[0] as MediaStreamTrack & { requestFrame?: () => void }
    if (typeof track?.requestFrame !== 'function') return false

    // Звука в разведке нет, поэтому и звуковой кодек из типа убираем: иначе браузер вправе
    // отказать в записи, которой нечем заполнить объявленную дорожку.
    const probeMime = mimeType.replace(/,\s*opus/, '')
    if (!MediaRecorder.isTypeSupported?.(probeMime)) return false

    const rec = new MediaRecorder(stream, { mimeType: probeMime })
    const chunks: BlobPart[] = []
    rec.ondataavailable = (e) => { if (e.data.size > 0) chunks.push(e.data) }
    const stopped = new Promise<void>((resolve) => { rec.onstop = () => resolve() })
    rec.start()

    for (let i = 0; i < PROBE_FRAMES; i++) {
      // Каждый кадр должен отличаться от предыдущего: на одинаковых кодировщик вправе не
      // выдать ничего, и разведка соврёт про исправный браузер.
      ctx.fillStyle = i % 2 ? '#fff' : '#000'
      ctx.fillRect(0, 0, 64, 64)
      track.requestFrame()
      await new Promise((resolve) => setTimeout(resolve, PROBE_FRAME_GAP_MS))
    }

    rec.stop()
    await stopped
    for (const t of stream.getTracks()) t.stop()

    return await hasPicture(new Blob(chunks, { type: probeMime.split(';')[0] }))
  } catch {
    // Разведка сама по себе сломалась — значит, ручной подаче доверять нечего.
    return false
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

/** Запасной путь: проигрываем ролик и пишем то, что нарисовали. Идёт в реальном времени. */
async function compressRealtime(
  file: File,
  quality: VideoQuality,
  options: CompressOptions = {},
): Promise<CompressResult> {
  const { onProgress, onStart, onStage, signal } = options
  let pausedMs = 0

  // Отметки хвоста меряем от конца воспроизведения, а не от начала сжатия: сжатие идёт
  // столько же, сколько длится ролик, и на его фоне доли секунды между шагами не видны.
  let tailStartedAt = 0
  const stage = (name: string, info: Record<string, unknown> = {}) => {
    onStage?.(name, { sinceTailMs: tailStartedAt ? Date.now() - tailStartedAt : 0, ...info })
  }

  const fallback = (reason: string): CompressResult =>
    ({ file, compressed: false, originalSize: file.size, reason, pausedMs, path: 'realtime' })

  if (signal?.aborted) return fallback(CANCELLED)
  const mimeType = pickMimeType()
  if (!mimeType) return fallback('нет подходящего кодека')

  // Разведку запускаем сразу, не дожидаясь метаданных: она независима, и к моменту, когда
  // ответ понадобится, он уже готов. Так проверка ничего не стоит по времени — а главное,
  // не растягивает паузу перед play(), где остывающий жест человека стоит нам звука.
  const manualFeeding = manualFrameFeedingWorks(mimeType)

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
  let released = false

  /**
   * Отпустить всё, что держит исходный ролик.
   *
   * Зовётся дважды — сразу после записи и на выходе из функции, — поэтому обязана быть
   * безвредной при повторе. Порядок внутри не случайный: сначала останавливаем то, что
   * тянет кадры, и только потом отбираем сам файл.
   *
   * `load()` после снятия src — не перестраховка: без него Firefox оставляет декодер и его
   * буферы при живом элементе, а именно они здесь и весят.
   */
  const releaseSource = () => {
    if (released) return
    released = true
    stopped = true
    try { video.pause() } catch { /* уже не играет */ }
    if (stream) for (const t of stream.getTracks()) t.stop()
    audioCtx?.close().catch(() => {})
    URL.revokeObjectURL(url)
    video.removeAttribute('src')
    try { video.load() } catch { /* элемент уже мёртв — и хорошо */ }
  }

  try {
    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => resolve()
      video.onerror = () => reject(new Error('не удалось прочитать файл'))
      signal?.addEventListener('abort', () => reject(new Error(CANCELLED)), { once: true })
    })

    if (!video.videoWidth || !video.videoHeight) return fallback('не удалось прочитать размер кадра')
    if (!isFinite(video.duration) || video.duration <= 0) return fallback('не удалось прочитать длительность')

    const bitrate = bitrateFor(quality, video.duration)
    const capture = (await manualFeeding) ? 'manual' : 'auto'
    onStart?.({
      durationSec: Math.round(video.duration),
      width:       video.videoWidth,
      height:      video.videoHeight,
      codec:       mimeType,
      bitrate,
      path:        'realtime',
      capture,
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
    //
    // Но только там, где ручная подача проверена разведкой. Где не проверена — опрос по
    // таймеру: дёрганый ролик всё же лучше, чем ролик без изображения.
    stream = canvas.captureStream(capture === 'manual' ? 0 : CAPTURE_FPS)
    const frameTrack = stream.getVideoTracks()[0] as MediaStreamTrack & { requestFrame?: () => void }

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
    // Считаем на лету: после смерти вкладки спросить будет не у кого, а вопрос «сколько
    // весили накопленные куски» — один из шести подозреваемых по памяти.
    let chunkBytes = 0
    rec.ondataavailable = (e) => { if (e.data.size > 0) { chunks.push(e.data); chunkBytes += e.data.size } }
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
        // В режиме опроса кадр браузер заберёт сам; лишний requestFrame() только задвоил бы его.
        if (capture === 'manual') frameTrack?.requestFrame?.()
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

    // Отсюда и до возврата — тот самый хвост, на котором у Алексея умирала вкладка. На экране
    // всё это время висит 99%: проценты считаются по currentTime, а он уже упёрся в конец.
    tailStartedAt = Date.now()
    stage('playback_ended', {
      // Что к этому моменту накоплено и что ещё живо — по одному подозреваемому на поле.
      chunks: chunks.length, chunkBytes,
      sourceWidth: video.videoWidth, sourceHeight: video.videoHeight,
      audioGraph: !!audioCtx, capture, codec: mimeType,
    })

    // Из паузы stop() отдаёт последний кусок не во всех браузерах — снимаем её сами.
    resumeRecording()
    rec.stop()
    await recorded
    stage('recorder_stopped', { chunks: chunks.length, chunkBytes })

    // Исходник дальше не нужен ни одной строчке — и держит он больше всего в этой функции:
    // декодер на полном разрешении съёмки (1080×1920 — это восемь мегабайт на кадр, и кадров
    // у него в очереди не один), канву с её потоком, звуковой граф. Раньше всё это жило до
    // самого конца, в finally, и умирало вместе со вкладкой ровно здесь: на 99%, когда поверх
    // ещё живого декодера hasPicture заводил второй, для проверки результата.
    //
    // Так и выглядела запись экрана: 99%, следом пустая страница, следом стартовый экран
    // браузера. Пик потребления приходился на точку, где исходник уже отработал, а мы всё
    // ещё держали его целиком.
    releaseSource()
    stage('source_released')

    const blob = new Blob(chunks, { type: mimeType.split(';')[0] })
    stage('blob_ready', { bytes: blob.size })
    if (blob.size === 0) return fallback('сжатие не дало результата')
    // Последний заслон: разведка могла ошибиться, а опрос по таймеру — встать. Ролик без
    // картинки отправлять нельзя ни в каком виде, лучше отдать оригинал целиком.
    // Проверяем до сравнения размеров: файл из одного звука лёгкий и это сравнение проходит.
    //
    // Это единственный шаг, который заводит второй декодер. Если после освобождения исходника
    // вкладка всё равно умирает — умирать она будет между этими двумя отметками, и тогда
    // проверку надо не чинить, а убирать: точно такая же стоит на сервере.
    stage('picture_check_started')
    const pictured = await hasPicture(blob)
    stage('picture_check_done', { pictured })
    if (!pictured) return fallback('сжатие потеряло картинку')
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
    // Обычно уже освобождён — сразу после записи. Здесь он на случай выхода по ошибке или
    // отмене, до того места.
    releaseSource()
    wakeLock?.release().catch(() => {})
  }
}
