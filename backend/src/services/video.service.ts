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

/** Кодек и высота входного файла — по ним решаем, можно ли обойтись без перекодирования. */
async function probeVideo(path: string): Promise<{ codec: string; height: number }> {
  try {
    const { stdout } = await execFileAsync('ffprobe', [
      '-v', 'error',
      '-select_streams', 'v:0',
      '-show_entries', 'stream=codec_name,height',
      '-of', 'default=noprint_wrappers=1:nokey=1',
      path,
    ])
    const [codec = '', height = ''] = stdout.trim().split('\n')
    return { codec: codec.trim(), height: parseInt(height, 10) || 0 }
  } catch {
    // Не смогли определить — перекодируем, это всегда безопасный путь.
    return { codec: '', height: 0 }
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
    /** Был ли звук в присланном файле. Немой ролик — повод посмотреть на сжатие в браузере. */
    hasAudio: boolean
    receiveMs: number
    ffmpegMs: number
  }
}

export async function saveAndConvertVideo(file: MultipartFile, resultId: number): Promise<SavedVideo> {
  await ensureUploadsDir()

  const uuid = randomUUID()
  const tmpPath = join(UPLOADS_DIR, `tmp_${uuid}.mp4`)
  const outPath = join(UPLOADS_DIR, `${resultId}_${uuid}.mp4`)

  // Save uploaded file to disk
  const receiveStartedAt = Date.now()
  await pipeline(file.file, createWriteStream(tmpPath))
  const receiveMs = Date.now() - receiveStartedAt

  // Check if file was truncated (exceeded size limit)
  if (file.file.truncated) {
    await unlink(tmpPath).catch(() => {})
    throw new Error('FILE_TOO_LARGE')
  }

  try {
    const inputBytes = (await stat(tmpPath)).size

    // Браузер уже мог сжать видео перед отправкой. Перекодировать его второй раз — значит
    // терять качество на ровном месте: именно от этого движение рассыпалось на квадраты.
    // Готовому h264 не выше 720p меняем только контейнер и звук.
    const [incoming, withAudio] = await Promise.all([probeVideo(tmpPath), hasAudioStream(tmpPath)])
    const canCopy = incoming.codec === 'h264' && incoming.height > 0 && incoming.height <= MAX_HEIGHT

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
          '-vf', `scale=-2:'min(${MAX_HEIGHT},ih)'`,
          '-c:v', 'libx264',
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

    const fileName = `${resultId}_${uuid}.mp4`
    return {
      fileName,
      durationSec,
      stats: {
        inputBytes,
        inputCodec:  incoming.codec,
        inputHeight: incoming.height,
        copied:      canCopy,
        hasAudio:    withAudio,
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

export async function deleteVideo(fileName: string): Promise<void> {
  const filePath = join(UPLOADS_DIR, fileName)
  await unlink(filePath).catch(() => {})
}

export function getVideoUrl(fileName: string): string {
  return `/uploads/videos/${fileName}`
}
