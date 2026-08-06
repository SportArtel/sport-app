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

export async function ensureUploadsDir(): Promise<void> {
  await mkdir(UPLOADS_DIR, { recursive: true })
}

export async function saveAndConvertVideo(file: MultipartFile, resultId: number): Promise<string> {
  await ensureUploadsDir()

  const uuid = randomUUID()
  const tmpPath = join(UPLOADS_DIR, `tmp_${uuid}.mp4`)
  const outPath = join(UPLOADS_DIR, `${resultId}_${uuid}.mp4`)

  // Save uploaded file to disk
  await pipeline(file.file, createWriteStream(tmpPath))

  // Check if file was truncated (exceeded size limit)
  if (file.file.truncated) {
    await unlink(tmpPath).catch(() => {})
    throw new Error('FILE_TOO_LARGE')
  }

  try {
    // Браузер уже мог сжать видео перед отправкой. Перекодировать его второй раз — значит
    // терять качество на ровном месте: именно от этого движение рассыпалось на квадраты.
    // Готовому h264 не выше 720p меняем только контейнер и звук.
    const incoming = await probeVideo(tmpPath)
    const canCopy = incoming.codec === 'h264' && incoming.height > 0 && incoming.height <= MAX_HEIGHT

    await execFileAsync('ffmpeg', canCopy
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
        ], { timeout: 300_000 }) // 5 min timeout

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
    return JSON.stringify({ fileName, durationSec })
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
