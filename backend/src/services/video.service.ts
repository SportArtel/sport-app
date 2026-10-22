import { randomUUID } from 'crypto'
import { mkdir, unlink, stat } from 'fs/promises'
import { join } from 'path'
import { execFile } from 'child_process'
import { promisify } from 'util'
import { pipeline } from 'stream/promises'
import { createWriteStream } from 'fs'
import type { MultipartFile } from '@fastify/multipart'

const execFileAsync = promisify(execFile)

const UPLOADS_DIR = process.env.UPLOADS_DIR || '/opt/sport/uploads/videos'

/** Потолок разрешения. Выше не храним: подтягивания считаются и в 480p. */
const MAX_HEIGHT = 480

/**
 * HDR-ролик → обычный цвет (SDR, BT.709), 8 бит.
 *
 * Флагманы снимают в HDR (HLG у Samsung и iPhone, PQ у HDR10), а как есть такой ролик правильно
 * покажет не всякий проигрыватель. Браузер переводит его в обычный цвет сам, Telegram — нет: там
 * подходы 275 и 276 с Galaxy S25 Ultra вышли блёклыми и засвеченными. Поэтому переводим один
 * раз, здесь, и дальше у ролика везде один и тот же цвет.
 *
 * Параметры подобраны по образцу — снимку экрана, где галерея того же Galaxy показывает исходный
 * ролик подхода 275. С npl=100 картинка выходила пересвеченной (майка белая вместо серой), с
 * npl=800 средняя яркость и цвет совпадают с образцом, и небо на подходе 276 не выжигается. Так
 * же переводит HDR и Media3 в приложении (см. VideoTranscoder) — ролик не зависит от того, где
 * его переводили.
 */
const HDR_TO_SDR =
  'zscale=t=linear:npl=800,format=gbrpf32le,zscale=p=bt709,tonemap=mobius:desat=0,zscale=t=bt709:m=bt709:r=tv,format=yuv420p'

/** Передаточные функции HDR: HLG и PQ. */
const HDR_TRANSFERS = new Set(['arib-std-b67', 'smpte2084'])

/**
 * Что играют все: 8 бит, 4:2:0. 10-битный h264 (High 10) многие телефоны и браузеры не играют
 * вовсе, поэтому такой ролик перекодируется, даже если он уже h264 и невысокий.
 */
const PLAYABLE_PIX_FMTS = new Set(['yuv420p', 'yuvj420p'])

/**
 * Меньше, чем proxy_read_timeout у nginx (300 с).
 *
 * При равных таймаутах гонку выигрывает как повезёт, и человек получает пустой 504 вместо
 * внятной ошибки. Пусть первым сдаётся ffmpeg — тогда ответ дойдёт до браузера.
 */
const FFMPEG_TIMEOUT_MS = 240_000

/**
 * Перекодирование идёт по одному ролику за раз.
 *
 * libx264 забирает все ядра, а сервер у нас маленький. Две одновременные отправки вставали
 * друг у друга на пути и обе упирались в таймаут — при том, что по очереди успевали обе.
 * Ждать в очереди дешевле, чем не дождаться вовсе.
 */
let ffmpegQueue: Promise<unknown> = Promise.resolve()

function enqueueFfmpeg<T>(task: () => Promise<T>): Promise<T> {
  const run = ffmpegQueue.then(task, task)
  // Хвост очереди не должен наследовать чужую ошибку, иначе следующий в очереди упадёт
  // из-за предыдущего.
  ffmpegQueue = run.catch(() => {})
  return run
}

type VideoProbe = { codec: string; height: number; pixFmt: string; transfer: string }

/** Кодек, высота и цвет входного файла — по ним решаем, можно ли обойтись без перекодирования. */
async function probeVideo(path: string): Promise<VideoProbe> {
  try {
    const { stdout } = await execFileAsync('ffprobe', [
      '-v', 'error',
      '-select_streams', 'v:0',
      '-show_entries', 'stream=codec_name,height,pix_fmt,color_transfer',
      '-of', 'json',
      path,
    ])
    const stream = (JSON.parse(stdout) as {
      streams?: { codec_name?: string; height?: number; pix_fmt?: string; color_transfer?: string }[]
    }).streams?.[0]
    return {
      codec:    stream?.codec_name ?? '',
      height:   stream?.height ?? 0,
      pixFmt:   stream?.pix_fmt ?? '',
      transfer: stream?.color_transfer ?? '',
    }
  } catch {
    // Не смогли определить — перекодируем, это всегда безопасный путь.
    return { codec: '', height: 0, pixFmt: '', transfer: '' }
  }
}

/** Ролик в HDR — такой при записи переводится в обычный цвет (см. HDR_TO_SDR). */
export async function isHdrVideo(path: string): Promise<boolean> {
  return HDR_TRANSFERS.has((await probeVideo(path)).transfer)
}

/**
 * Сколько кадров в видеодорожке файла.
 *
 * Наличие дорожки ни о чём не говорит: её заголовок пишется в момент старта записи, а кадры
 * в неё могут не попасть ни разу. Ровно так приехал подход №31 — webm с объявленной дорожкой
 * vp8, и `probeVideo` честно отвечал «vp8, 480», потому что читал заголовок. Кадров там не
 * было ни одного: 246 КБ на 29 секунд — это ровно вес одной звуковой дорожки.
 *
 * Поэтому считаем пакеты, а не верим заголовку. Файл читается целиком, но зовём мы это только
 * для готового результата — он уже не выше 480p и лежит в кеше страниц после записи.
 */
async function countVideoFrames(path: string): Promise<number> {
  try {
    const { stdout } = await execFileAsync('ffprobe', [
      '-v', 'error',
      '-select_streams', 'v:0',
      '-count_packets',
      '-show_entries', 'stream=nb_read_packets',
      '-of', 'csv=p=0',
      path,
    ])
    return parseInt(stdout.trim(), 10) || 0
  } catch {
    return 0
  }
}

/**
 * Обработка прошла, но картинки в результате нет.
 *
 * Отдельный тип, а не общая ошибка: человеку тут надо сказать не «не удалось обработать», а
 * что именно случилось с его роликом и что теперь делать. Хранить такой файл нельзя — подход
 * без изображения не доказательство, а в ленте он открывается чёрным прямоугольником.
 */
export class VideoTrackLostError extends Error {
  /** Сколько кадров было во входном файле: 0 — потерял браузер, больше — потеряли мы. */
  readonly inputFrames: number

  constructor(inputFrames: number) {
    super('VIDEO_TRACK_LOST')
    this.name = 'VideoTrackLostError'
    this.inputFrames = inputFrames
  }
}

/**
 * Есть ли в присланном файле звук.
 *
 * Само по себе на обработку не влияет — снимать молча никто не запрещает. Нужно в логе:
 * браузерное сжатие однажды уже выбросило звуковую дорожку молча, и узнали мы об этом
 * от человека, открывшего свой ролик, а не из своих же записей.
 */
async function hasAudioStream(path: string): Promise<boolean> {
  try {
    const { stdout } = await execFileAsync('ffprobe', [
      '-v', 'error',
      '-select_streams', 'a',
      '-show_entries', 'stream=codec_name',
      '-of', 'csv=p=0',
      path,
    ])
    return stdout.trim().length > 0
  } catch {
    return false
  }
}

export async function ensureUploadsDir(): Promise<void> {
  await mkdir(UPLOADS_DIR, { recursive: true })
}

export type SavedVideo = {
  fileName: string
  durationSec: number
  /** Как прошла обработка. Нужно, чтобы по логам отличать «медленно» от «сломалось». */
  stats: {
    inputBytes: number
    inputCodec: string
    inputHeight: number
    /** Обошлись сменой контейнера или пришлось перекодировать целиком. */
    copied: boolean
    /** Ролик пришёл в HDR и переведён в обычный цвет (см. HDR_TO_SDR). */
    hdr: boolean
    /** Был ли звук в присланном файле. Немой ролик — повод посмотреть на сжатие в браузере. */
    hasAudio: boolean
    /** Сколько кадров получилось на выходе. Ноль сюда не доходит — такая обработка падает. */
    outputFrames: number
    /** Вес готового ролика. Вместе с inputBytes показывает, что дало сжатие на сервере. */
    outputBytes: number
    /** Длина готового ролика. Расхождение с исходной — признак, что часть кадров потерялась. */
    durationSec: number
    receiveMs: number
    ffmpegMs: number
  }
}

export async function saveAndConvertVideo(file: MultipartFile, resultId: number): Promise<SavedVideo> {
  await ensureUploadsDir()

  const tmpPath = join(UPLOADS_DIR, `tmp_${randomUUID()}.mp4`)

  // Save uploaded file to disk
  const receiveStartedAt = Date.now()
  await pipeline(file.file, createWriteStream(tmpPath))
  const receiveMs = Date.now() - receiveStartedAt

  // Check if file was truncated (exceeded size limit)
  if (file.file.truncated) {
    await unlink(tmpPath).catch(() => {})
    throw new Error('FILE_TOO_LARGE')
  }

  return convertVideo(tmpPath, resultId, receiveMs)
}

/**
 * Куда принимать файлы подхода до обработки: на диск рядом с видео. Не в /tmp: на сервере
 * (Debian 13) он лежит в оперативной памяти, а видео бывает до 500 МБ.
 */
export async function receivingDir(): Promise<string> {
  await ensureUploadsDir()
  return UPLOADS_DIR
}

/** Обработка уже принятого видео. Временный файл в любом исходе удаляется. */
export async function convertVideo(tmpPath: string, resultId: number, receiveMs: number): Promise<SavedVideo> {
  await ensureUploadsDir()

  const uuid = randomUUID()
  const outPath = join(UPLOADS_DIR, `${resultId}_${uuid}.mp4`)

  try {
    const inputBytes = (await stat(tmpPath)).size

    // Браузер уже мог сжать видео перед отправкой. Перекодировать его второй раз — значит
    // терять качество на ровном месте: именно от этого движение рассыпалось на квадраты.
    // Готовому h264 не выше 720p меняем только контейнер и звук. Кроме HDR и 10 бит: такой
    // ролик играет не везде, и его перекодируем всегда.
    const [incoming, withAudio] = await Promise.all([probeVideo(tmpPath), hasAudioStream(tmpPath)])
    const hdr = HDR_TRANSFERS.has(incoming.transfer)
    const canCopy = incoming.codec === 'h264' && incoming.height > 0 && incoming.height <= MAX_HEIGHT
      && PLAYABLE_PIX_FMTS.has(incoming.pixFmt) && !hdr

    const ffmpegStartedAt = Date.now()
    await enqueueFfmpeg(() => execFileAsync('ffmpeg', canCopy
      ? [
          '-i', tmpPath,
          '-c:v', 'copy',
          // Звук всё же приводим к aac: браузер отдаёт opus, а Safari его в mp4 не играет.
          '-c:a', 'aac',
          '-b:a', '128k',
          '-movflags', '+faststart',
          '-y',
          outPath,
        ]
      : [
          '-i', tmpPath,
          // Сначала уменьшаем: переводить цвет в 480p в разы дешевле, чем в 4K.
          '-vf', `scale=-2:'min(${MAX_HEIGHT},ih)'${hdr ? `,${HDR_TO_SDR}` : ''}`,
          '-c:v', 'libx264',
          // 8 бит, даже если прислали 10: см. PLAYABLE_PIX_FMTS.
          '-pix_fmt', 'yuv420p',
          '-preset', 'fast',
          // CRF 21, а не 28: на 28 присланный без сжатия ролик заметно мылился, и это
          // единственное сжатие, которое он проходит.
          '-crf', '21',
          '-c:a', 'aac',
          '-b:a', '128k',
          '-movflags', '+faststart',
          '-y',
          outPath,
        ], { timeout: FFMPEG_TIMEOUT_MS }))
    const ffmpegMs = Date.now() - ffmpegStartedAt

    // ffmpeg молчит, когда декодировать нечего: дорожка без кадров проходит через фильтр
    // впустую, на выходе остаётся один звук, и код возврата при этом нулевой. Так подход №31
    // и стал звуковой дорожкой в ленте — всё «удалось», а смотреть нечего.
    //
    // Вход считаем только здесь, на упавшей ветке: это чтение всего присланного файла, и
    // платить за него на каждой успешной отправке незачем. Зато в логе сразу видно, потерял
    // кадры браузер (0) или потеряли мы (больше нуля).
    const outputFrames = await countVideoFrames(outPath)
    if (outputFrames === 0) throw new VideoTrackLostError(await countVideoFrames(tmpPath))

    // Remove temp file
    await unlink(tmpPath).catch(() => {})

    // Get duration
    const { stdout } = await execFileAsync('ffprobe', [
      '-v', 'error',
      '-show_entries', 'format=duration',
      '-of', 'default=noprint_wrappers=1:nokey=1',
      outPath,
    ])
    const durationSec = Math.round(parseFloat(stdout.trim()) || 0)

    const outputBytes = (await stat(outPath)).size

    const fileName = `${resultId}_${uuid}.mp4`
    return {
      fileName,
      durationSec,
      stats: {
        inputBytes,
        inputCodec:  incoming.codec,
        inputHeight: incoming.height,
        copied:      canCopy,
        hdr,
        hasAudio:    withAudio,
        outputFrames,
        outputBytes,
        durationSec,
        receiveMs,
        ffmpegMs,
      },
    }
  } catch (err) {
    await unlink(tmpPath).catch(() => {})
    await unlink(outPath).catch(() => {})
    throw err
  }
}

/** Длинная сторона фото. Больше ни лента, ни группа не покажут, а вес растёт квадратично. */
const PHOTO_MAX_SIDE = 1600
/** Фото тяжелее этого с телефона не бывает — значит, прислали что-то не то. */
export const PHOTO_MAX_INPUT_BYTES = 30 * 1024 * 1024

/** Присланное не читается как картинка: формат не тот или файл битый. */
export class PhotoUnreadableError extends Error {
  constructor() {
    super('PHOTO_UNREADABLE')
    this.name = 'PhotoUnreadableError'
  }
}

/**
 * Фото к подходу из «Разного»: в JPEG, не больше PHOTO_MAX_SIDE по длинной стороне.
 *
 * Перекодируем всегда, даже готовый JPEG. Телефон пишет в каждый снимок координаты места
 * съёмки, а фото уходит в общую ленту и в телеграм-группу. ffmpeg метаданные в результат не
 * переносит, а пометку «повернуть» применяет к самим пикселям, так что снимок не ложится
 * набок, когда пометка пропадает. Это проверено на той же версии ffmpeg, что стоит на сервере.
 *
 * Мимо общей очереди: одно фото — доли секунды, и ждать за чужим роликом ему незачем.
 */
export async function convertPhoto(tmpPath: string, setId: number): Promise<{
  fileName: string
  stats: { inputBytes: number; outputBytes: number; ffmpegMs: number }
}> {
  await ensureUploadsDir()

  const fileName = `${setId}_${randomUUID()}.jpg`
  const outPath = join(UPLOADS_DIR, fileName)

  try {
    const inputBytes = (await stat(tmpPath)).size
    if (inputBytes > PHOTO_MAX_INPUT_BYTES) throw new Error('FILE_TOO_LARGE')

    const ffmpegStartedAt = Date.now()
    try {
      await execFileAsync('ffmpeg', [
        '-i', tmpPath,
        '-vf', `scale='min(${PHOTO_MAX_SIDE},iw)':'min(${PHOTO_MAX_SIDE},ih)':force_original_aspect_ratio=decrease`,
        '-frames:v', '1',
        '-q:v', '3',
        '-map_metadata', '-1',
        '-y',
        outPath,
      ], { timeout: 60_000 })
    } catch {
      throw new PhotoUnreadableError()
    }
    const ffmpegMs = Date.now() - ffmpegStartedAt

    const outputBytes = (await stat(outPath).catch(() => null))?.size ?? 0
    if (outputBytes === 0) throw new PhotoUnreadableError()

    return { fileName, stats: { inputBytes, outputBytes, ffmpegMs } }
  } catch (err) {
    await unlink(outPath).catch(() => {})
    throw err
  } finally {
    await unlink(tmpPath).catch(() => {})
  }
}

export async function deleteVideo(fileName: string): Promise<void> {
  const filePath = join(UPLOADS_DIR, fileName)
  await unlink(filePath).catch(() => {})
}

export function videoFilePath(fileName: string): string {
  return join(UPLOADS_DIR, fileName)
}

/**
 * Размер кадра так, как ролик видят на экране.
 *
 * Telegram без размеров рисует видео квадратом, пока не загрузит его целиком. Поворот
 * учитываем: при `-c:v copy` ролик с телефона сохраняет пометку «повернуть на 90°», и
 * закодированные 854×480 на экране на самом деле 480×854.
 */
export async function probeVideoDimensions(path: string): Promise<{ width: number; height: number } | null> {
  try {
    const { stdout } = await execFileAsync('ffprobe', [
      '-v', 'error',
      '-select_streams', 'v:0',
      '-show_entries', 'stream=width,height:stream_side_data=rotation',
      '-of', 'json',
      path,
    ])
    const stream = (JSON.parse(stdout) as {
      streams?: { width?: number; height?: number; side_data_list?: { rotation?: number }[] }[]
    }).streams?.[0]
    if (!stream?.width || !stream.height) return null
    const rotation = Math.abs(stream.side_data_list?.find((d) => d.rotation !== undefined)?.rotation ?? 0)
    return rotation % 180 === 90
      ? { width: stream.height, height: stream.width }
      : { width: stream.width, height: stream.height }
  } catch {
    return null
  }
}

/**
 * Облегчённая копия ролика с заданным битрейтом — для мест с пределом на вес файла. Файл
 * удаляет вызывающий.
 *
 * Идёт мимо общей очереди и с наименьшим приоритетом: очередь держит отправки людей, и копия
 * для чужого сервиса не должна заставлять их ждать. Совпадёт по времени с чьей-то отправкой —
 * процессор планировщик отдаст отправке, а копия подождёт.
 */
export async function encodeLightCopy(
  path: string,
  opts: { height: number; videoBps: number; audioBps: number },
): Promise<string> {
  const outPath = join(UPLOADS_DIR, `tmp_${randomUUID()}.mp4`)
  try {
    await execFileAsync('nice', [
      '-n', '19',
      'ffmpeg',
      '-i', path,
      '-vf', `scale=-2:'min(${opts.height},ih)'`,
      '-c:v', 'libx264',
      '-preset', 'veryfast',
      // Средний битрейт — чтобы попасть в вес; потолок — чтобы всплеск на резком движении
      // не съел запас в одну секунду.
      '-b:v', String(opts.videoBps),
      '-maxrate', String(Math.round(opts.videoBps * 1.5)),
      '-bufsize', String(opts.videoBps * 2),
      '-c:a', 'aac',
      '-b:a', String(opts.audioBps),
      '-movflags', '+faststart',
      '-y',
      outPath,
    ], { timeout: 30 * 60_000 })
    return outPath
  } catch (err) {
    await unlink(outPath).catch(() => {})
    throw err
  }
}

/**
 * Один кадр ролика в JPEG — обложка там, где само видео приложить нельзя, или превью к нему.
 * `maxSide` уменьшает кадр по длинной стороне. Файл удаляет вызывающий.
 */
export async function extractFrame(path: string, atSec: number, maxSide?: number): Promise<string> {
  const framePath = join(UPLOADS_DIR, `tmp_${randomUUID()}.jpg`)
  // -ss до -i: перемотка по ключевым кадрам, без декодирования всего, что до нужной секунды.
  await execFileAsync('ffmpeg', [
    '-ss', String(Math.max(0, atSec)),
    '-i', path,
    ...(maxSide
      ? ['-vf', `scale='min(${maxSide},iw)':'min(${maxSide},ih)':force_original_aspect_ratio=decrease`]
      : []),
    '-frames:v', '1',
    '-q:v', '3',
    '-y',
    framePath,
  ], { timeout: 30_000 })
  return framePath
}

export function getVideoUrl(fileName: string): string {
  return `/uploads/videos/${fileName}`
}
