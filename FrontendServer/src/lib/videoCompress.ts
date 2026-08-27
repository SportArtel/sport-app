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
  encoderSize,
  hasPicture,
  QUALITY_LADDER,
  type CaptureMode,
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
  CaptureMode,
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
 * Через сколько тиков сторожа просим кодировщик отдать накопленное.
 *
 * Раз в две секунды: чаще — лишние мелкие куски, реже — заметный запас внутри кодировщика,
 * а именно от него мы тут и уходим.
 */
const DRAIN_EVERY_TICKS = 4

/**
 * Сколько ждём первых байтов записи, прежде чем признать её бесполезной.
 *
 * Шесть секунд — это три просьбы отдать данные плюс запас на неспешный телефон. Если и после
 * них не пришло ничего, не придёт и через минуту: 17 августа ровно так и было — ноль байтов
 * за 59 секунд. Ждать полный ролик, чтобы вернуть человеку пустоту, мы больше не будем.
 */
const EMPTY_RECORDING_LIMIT_MS = 6_000

/**
 * Причина, по которой имеет смысл переспросить телефон без звука.
 *
 * Сверяется сравнением строки, поэтому живёт константой, а не литералом в двух местах.
 */
const EMPTY_RECORDING = 'запись не отдала ни одного кадра'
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

  const first = await compressRealtime(file, quality, options)
  // Запись молчала — переспрашиваем тот же телефон без звуковой дорожки.
  //
  // Версию «виноват звук» этот повтор уже проверил на живом аппарате 26 августа и отверг:
  // без звука вышло то же молчание. Повтор оставлен не ради неё. Он стоит шесть секунд, ловит
  // целый класс бед со звуковой дорожкой и — теперь, когда тип записи наконец соответствует
  // составу дорожек, — задаёт вопрос честно, чего в тот раз не делал.
  //
  // Переспрашиваем только на молчании. Все прочие отказы означают, что запись шла, и звук
  // тут ни при чём.
  if (first.reason !== EMPTY_RECORDING) return first

  options.onFallback?.(`${EMPTY_RECORDING}, пробуем без звука`)
  const second = await compressRealtime(file, quality, options, false)
  // Немой ролик отдаём как есть: доказательство подхода — картинка. Но в причине это
  // называем, иначе человек решит, что звук потерялся сам собой.
  if (second.compressed) return { ...second, reason: 'звук пришлось выключить' }
  return second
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
 * Сколько рисуем в разведке автозахвата.
 *
 * Тут кадры забирает браузер по своему таймеру, а не мы, поэтому четырёх подач с паузой в
 * 40 мс мало: надо просто продержаться дольше его интервала опроса с запасом.
 */
const PROBE_AUTO_MS = 600

/**
 * Записать несколько кадров на выброс и посмотреть, появилась ли в них картинка.
 *
 * Наличие метода или поддержка типа ничего не гарантируют. В Firefox на Android
 * `requestFrame` есть, вызывается без ошибок и не отдаёт в запись ни одного кадра: подход №31
 * уехал на сервер файлом в 246 КБ, где 29 секунд звука и пустая дорожка vp8. Проверка «есть ли
 * метод» это пропустила, потому что метод был.
 *
 * Поэтому не спрашиваем, а пробуем. Доли секунды на разведку окупаются: иначе цена ошибки
 * равна длине ролика, и узнаётся она только в конце — минута ожидания ради пустого файла.
 */
/**
 * Настройки записи, которые мы умеем пробовать.
 *
 * Разведка на телефоне Алексея проходит, а настоящая запись на том же размере и том же кодеке
 * не отдаёт ни байта. После того как размер, кодек и звук исключены проверками на живом
 * аппарате, отличий осталось ровно два: заданный битрейт и нарезка по времени. Перебрать их
 * дешевле, чем угадывать: каждая догадка стоит суток и ещё одной просьбы к человеку снять
 * экран, а весь перебор — трёх секунд его ожидания.
 *
 * Порядок — от желаемого к терпимому. Битрейт держит вес готового ролика в рамках, нарезка
 * не даёт кодировщику копить всё до самого stop(). Отказываемся от них только по одному и
 * только тогда, когда телефон иначе не отвечает вовсе.
 */
type RecorderSetup = { name: string; bitrate: boolean; timeslice: boolean }

const RECORDER_SETUPS: RecorderSetup[] = [
  { name: 'битрейт+нарезка', bitrate: true,  timeslice: true  },
  { name: 'битрейт',         bitrate: true,  timeslice: false },
  { name: 'нарезка',         bitrate: false, timeslice: true  },
  { name: 'без настроек',    bitrate: false, timeslice: false },
]

/** Самая терпимая из настроек: ей проверяем сам способ захвата, до разговора о битрейтах. */
const PLAINEST_SETUP = RECORDER_SETUPS[RECORDER_SETUPS.length - 1]

/** Собрать настройки записи. Одна функция на разведку и на работу — иначе они разъедутся. */
function recorderOptions(
  mimeType: string,
  setup: RecorderSetup,
  bitrate: number,
  withAudio: boolean,
): MediaRecorderOptions {
  return {
    mimeType,
    ...(setup.bitrate ? { videoBitsPerSecond: bitrate } : {}),
    // Битрейт звука объявляем только когда звук есть. Раньше он уходил всегда — в том числе
    // во вторую попытку, где ни дорожки, ни opus в типе уже не было. Просить кодировщик
    // готовиться к тому, чего не будет, — ровно тот случай, из-за которого запись вправе
    // промолчать, и проверка «без звука» из-за этого была не совсем без звука.
    ...(setup.bitrate && withAudio ? { audioBitsPerSecond: AUDIO_BITRATE } : {}),
  }
}

async function canvasRecordingWorks(
  mimeType: string,
  mode: 'manual' | 'auto',
  size: { w: number; h: number },
  setup: RecorderSetup,
  bitrate: number,
): Promise<boolean> {
  try {
    const canvas = document.createElement('canvas')
    canvas.width = size.w
    canvas.height = size.h
    const ctx = canvas.getContext('2d')
    if (!ctx) return false

    const stream = canvas.captureStream(mode === 'manual' ? 0 : CAPTURE_FPS)
    const track = stream.getVideoTracks()[0] as MediaStreamTrack & { requestFrame?: () => void }
    if (mode === 'manual' && typeof track?.requestFrame !== 'function') return false

    // Звука в разведке нет, поэтому и звуковой кодек из типа убираем: иначе браузер вправе
    // отказать в записи, которой нечем заполнить объявленную дорожку.
    const probeMime = mimeType.replace(/,\s*opus/, '')
    if (!MediaRecorder.isTypeSupported?.(probeMime)) return false

    // Звука в разведке нет никогда, поэтому и битрейт звука в неё не уходит.
    const rec = new MediaRecorder(stream, recorderOptions(probeMime, setup, bitrate, false))
    const chunks: BlobPart[] = []
    rec.ondataavailable = (e) => { if (e.data.size > 0) chunks.push(e.data) }
    const stopped = new Promise<void>((resolve) => { rec.onstop = () => resolve() })
    if (setup.timeslice) rec.start(1000)
    else rec.start()

    const frames = mode === 'manual' ? PROBE_FRAMES : Math.ceil(PROBE_AUTO_MS / PROBE_FRAME_GAP_MS)
    for (let i = 0; i < frames; i++) {
      // Каждый кадр должен отличаться от предыдущего: на одинаковых кодировщик вправе не
      // выдать ничего, и разведка соврёт про исправный браузер.
      ctx.fillStyle = i % 2 ? '#fff' : '#000'
      ctx.fillRect(0, 0, size.w, size.h)
      // В режиме опроса кадр браузер заберёт сам; лишний requestFrame() только задвоил бы его.
      if (mode === 'manual') track.requestFrame!()
      await new Promise((resolve) => setTimeout(resolve, PROBE_FRAME_GAP_MS))
    }

    rec.stop()
    await stopped
    for (const t of stream.getTracks()) t.stop()

    return await hasPicture(new Blob(chunks, { type: probeMime.split(';')[0] }))
  } catch {
    // Разведка сама по себе сломалась — значит, этому способу доверять нечего.
    return false
  }
}

/**
 * Что из захвата работает — и работает ли вообще хоть что-то.
 *
 * Второй вопрос новый и он важнее первого. Раньше при неудаче ручной подачи мы молча брали
 * опрос по таймеру, считая его худшим, но рабочим. У Алексея он не рабочий: 17 августа ролик
 * отыграл все 59 секунд, а `MediaRecorder` не отдал ни одного байта — телефон честно
 * потратил минуту его жизни, чтобы вернуть пустоту. Такой ответ надо получать за полсекунды
 * до начала, а не за минуту после.
 *
 * Порядок проб не случаен: автозахват проверяем только там, где отказала ручная подача.
 * Разведка отнимает время у ещё «горячего» жеста человека, а без свежего жеста браузер вправе
 * не дать воспроизведение со звуком — значит, платить этим временем можно только по делу.
 */
async function probeCaptureMode(
  mimeType: string,
  size: { w: number; h: number },
  bitrate: number,
): Promise<{ capture: CaptureMode; setup: RecorderSetup }> {
  // В свёрнутой вкладке разведке верить нельзя: кадра там можно не дождаться и от совершенно
  // исправного браузера. Это «не знаю», а не «не умеет», и записывать телефон в безнадёжные
  // по такому ответу нельзя — берём опрос по таймеру и проверяем результат в конце, как раньше.
  if (document.hidden) return { capture: 'auto', setup: RECORDER_SETUPS[0] }

  // Сначала способ захвата — на самых терпимых настройках, чтобы вопрос был об одном.
  let capture: CaptureMode = 'none'
  for (const mode of ['manual', 'auto'] as const) {
    if (await canvasRecordingWorks(mimeType, mode, size, PLAINEST_SETUP, bitrate)) {
      capture = mode
      break
    }
  }
  if (capture === 'none') return { capture, setup: PLAINEST_SETUP }

  // Способ найден — теперь берём лучшие настройки из тех, что этот телефон переваривает.
  // Ровно здесь и должен решиться вопрос, на который уходила неделя: у Алексея разведка на
  // терпимых настройках проходит, а работа на желаемых молчит, и разделяют их только эти два
  // переключателя. Перебор назовёт виновного сам, а заодно и починит — путь возьмёт то, что
  // прошло, вместо того что нам хотелось.
  for (const setup of RECORDER_SETUPS) {
    if (setup === PLAINEST_SETUP) break
    if (await canvasRecordingWorks(mimeType, capture, size, setup, bitrate)) {
      return { capture, setup }
    }
  }
  return { capture, setup: PLAINEST_SETUP }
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
  /**
   * Писать ли звук. Вторая попытка идёт без него — см. compressVideo.
   *
   * Немой ролик хуже озвученного, но неизмеримо лучше отсутствующего: доказательство подхода
   * — это картинка, а не звук.
   */
  withAudio = true,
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
  const picked = pickMimeType()
  if (!picked) return fallback('нет подходящего кодека')
  // Без звука убираем и звуковой кодек из типа: объявить дорожку и не дать её — это ровно тот
  // случай, когда браузер вправе не отдать ничего, и первая же попытка без звука вышла бы не
  // проверкой, а второй разновидностью той же беды. В разведке это учтено с самого начала.
  const mimeType = withAudio ? picked : picked.replace(/,\s*opus/, '')

  // Разведку запускаем сразу, не дожидаясь метаданных: она независима, и к моменту, когда
  // ответ понадобится, он уже готов. Так проверка ничего не стоит по времени — а главное,
  // не растягивает паузу перед play(), где остывающий жест человека стоит нам звука.
  //
  // Размер берём тот, на котором будем писать, а не игрушечные 64×64. Разведка на квадратике
  // отвечала «всё хорошо» и на телефоне, который потом не отдавал ни байта: 64 делится на 16,
  // а настоящая канва 270×480 — нет. Проверка обязана спрашивать то же самое, что делает
  // работа, иначе она отвечает не про неё. Метаданных здесь ещё нет, поэтому берём обычную
  // съёмку телефона в портрете — после приведения к качеству это ровно тот кадр, что и будет.
  const probeSize = encoderSize(1080, 1920, QUALITY_LADDER[quality].height)
  // Битрейт для разведки берём с лесенки: точный зависит от длины ролика, а её мы здесь ещё
  // не знаем. Разведке нужен порядок величины, а не точное число.
  const captureProbe = probeCaptureMode(mimeType, probeSize, QUALITY_LADDER[quality].bitrate)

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
    const { capture, setup } = await captureProbe
    // Размер кадра считаем до отчёта о начале, а не после: именно о него, судя по всему, и
    // спотыкался кодировщик, а в логе до сих пор были видны только размеры исходника.
    const { w, h } = encoderSize(video.videoWidth, video.videoHeight, QUALITY_LADDER[quality].height)
    // Сообщаем о начале даже когда начинать нечего: иначе про телефон, который не умеет
    // писать картинку, в логах не останется ни строчки — а знать, сколько таких людей и на
    // чём именно они сидят, нужно не меньше, чем починить одного.
    onStart?.({
      durationSec:  Math.round(video.duration),
      width:        video.videoWidth,
      height:       video.videoHeight,
      codec:        mimeType,
      canvasWidth:  w,
      canvasHeight: h,
      bitrate,
      path:         'realtime',
      capture,
      setup:        setup.name,
    })

    // Ни один способ захвата не отдал картинку. Дальше идти незачем: минута обработки
    // вернула бы либо пустой файл, либо один звук, и это уже случалось дважды.
    //
    // Причина пишется словами для человека, а точный диагноз уходит в лог полем capture:
    // 'none' в событии о начале — и по нему видно, сколько таких телефонов вообще есть.
    if (capture === 'none') return fallback('этот браузер не умеет сжимать видео')

    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) return fallback('canvas недоступен')

    // Кадры подаём вручную: captureStream(fps) опрашивает канву сам и склеивает кадры —
    // на замере из 180 кадров источника в запись попадало 92, то есть ролик получался вдвое
    // дёрганее оригинала. С captureStream(0) записывается ровно то, что мы нарисовали.
    //
    // Но только там, где ручную подачу подтвердила разведка. Где она отказала, а опрос по
    // таймеру прошёл, — берём опрос: дёрганый ролик лучше, чем никакого. Случай «не прошло
    // ни то, ни другое» сюда уже не доходит, он отсечён выше.
    const canvasStream = canvas.captureStream(capture === 'manual' ? 0 : CAPTURE_FPS)
    const frameTrack = canvasStream.getVideoTracks()[0] as MediaStreamTrack & { requestFrame?: () => void }

    // Звук проводим через Web Audio: createMediaElementSource уводит его из динамиков в граф,
    // поэтому обработка идёт беззвучно для человека, а дорожка при этом не теряется.
    //
    // На второй попытке звука нет вовсе — и это не экономия, а проверка: если запись оживёт
    // без звуковой дорожки, значит дело было в ней, и телефон сказал нам это сам.
    const audioTracks: MediaStreamTrack[] = []
    if (withAudio) {
      try {
        const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
        if (Ctor) {
          audioCtx = new Ctor()
          const source = audioCtx.createMediaElementSource(video)
          const dest = audioCtx.createMediaStreamDestination()
          source.connect(dest)
          audioTracks.push(...dest.stream.getAudioTracks())
        }
      } catch {
        // Без звука сжатие всё равно полезнее, чем отправка оригинала.
      }
    }

    // Дорожки сводим конструктором, а НЕ через canvasStream.addTrack(). Разница не
    // косметическая: в Firefox добавленная таким образом звуковая дорожка заставляет
    // MediaRecorder считать соединение прямым и игнорировать приходящий звук. Звуковой
    // кодировщик тогда не инициализируется, а вместе с ним встаёт весь конвейер — сырые
    // кадры копятся в памяти, наружу не выходит ни одного байта, и кончается это тем, что
    // систему просят освободить память, а она забирает вкладку целиком. Mozilla описала это
    // в bug 1376134 и там же назвала обход: собрать MediaStream из дорожек.
    //
    // Всё, что мы видели у Алексея, складывается именно так: ноль кусков за 59 секунд при
    // исправно растущих процентах, смерть вкладки на stop() и — главное — разведка, которая
    // проходит. Она проходит потому, что звуковой дорожки в ней нет, а значит нет и addTrack.
    stream = new MediaStream([...canvasStream.getVideoTracks(), ...audioTracks])

    const rec = new MediaRecorder(stream, recorderOptions(mimeType, setup, bitrate, audioTracks.length > 0))
    recorder = rec
    const chunks: BlobPart[] = []
    // Считаем на лету: после смерти вкладки спросить будет не у кого, а вопрос «сколько
    // весили накопленные куски» — один из подозреваемых по памяти.
    let chunkBytes = 0
    // Отдельно от кусков считаем сами вызовы, включая пустые. Это разные диагнозы: ноль
    // вызовов означает, что кодировщик копит внутри себя и отдаст всё разом на stop() —
    // тогда там и будет выброс по памяти. Вызовы с нулевым размером означают обратное:
    // кодировщик исправно отчитывается, но кодировать ему нечего. По одному лишь весу
    // кусков эти два случая неразличимы, а лечатся они противоположно.
    let chunkEvents = 0
    rec.ondataavailable = (e) => {
      chunkEvents += 1
      if (e.data.size > 0) { chunks.push(e.data); chunkBytes += e.data.size }
    }
    // Своей ошибки у записи раньше никто не слушал: она падала молча, а мы продолжали
    // рисовать кадры в мёртвый поток до самого конца ролика.
    let recorderError = ''
    rec.onerror = (e: Event) => {
      const err = (e as Event & { error?: { name?: string; message?: string } }).error
      recorderError = err?.name || err?.message || 'unknown'
    }
    const recorded = new Promise<void>((resolve) => { rec.onstop = () => resolve() })

    // Нарезку включаем только если телефон её принял: без неё кодировщик копит всё до stop(),
    // но слив по таймеру ниже это вытягивает, а молчащая запись не вытягивается ничем.
    if (setup.timeslice) rec.start(1000)
    else rec.start()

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

      const startedAt = Date.now()
      let ticks = 0

      guard = setInterval(() => {
        ticks += 1

        // Просим кодировщик отдать накопленное, вместо того чтобы верить нарезке по времени.
        // `start(1000)` обещает кусок раз в секунду, и 17 августа Firefox под Android это
        // обещание не выполнил ни разу за 59 секунд: ноль кусков, а потом смерть вкладки на
        // stop(), где всё накопленное выталкивается разом. Слив по таймеру держит расход
        // ровным и заодно превращает молчание кодировщика в измеримый факт.
        if (ticks % DRAIN_EVERY_TICKS === 0 && rec.state === 'recording') {
          try { rec.requestData() } catch { /* не умеет — узнаем по нулевым счётчикам */ }
        }

        // Ничего не пришло даже после нескольких просьб — записывать нечего и не будет.
        // Раньше это выяснялось на последней секунде ролика, то есть ценой минуты ожидания;
        // теперь ценой шести секунд. Оригинал уедет как есть, а человек узнает об этом сразу.
        //
        // Простой из срока вычитаем, а свёрнутую вкладку не судим вовсе: там запись стоит на
        // паузе и молчит совершенно законно. Без этого мы записали бы в безнадёжные телефон,
        // у которого человек просто свернул браузер на седьмой секунде.
        if (!document.hidden && !chunkBytes
            && Date.now() - startedAt - pausedMs >= EMPTY_RECORDING_LIMIT_MS) {
          return fail(new Error(recorderError
            ? `запись сорвалась: ${recorderError}`
            : EMPTY_RECORDING))
        }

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
      chunks: chunks.length, chunkBytes, chunkEvents,
      sourceWidth: video.videoWidth, sourceHeight: video.videoHeight,
      audioGraph: !!audioCtx, capture, codec: mimeType,
      recorderState: rec.state, recorderError,
    })

    // Из паузы stop() отдаёт последний кусок не во всех браузерах — снимаем её сами.
    resumeRecording()
    rec.stop()
    await recorded
    // Насколько вырос вес на самом stop() — это и есть мера того, сколько кодировщик держал
    // в себе, не отдавая. Если слив по таймеру работает, разница будет невелика.
    stage('recorder_stopped', { chunks: chunks.length, chunkBytes, chunkEvents, recorderError })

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
