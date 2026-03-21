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
    // Convert to 480p with ffmpeg
    await execFileAsync('ffmpeg', [
      '-i', tmpPath,
      '-vf', 'scale=-2:480',
      '-c:v', 'libx264',
      '-preset', 'fast',
      '-crf', '28',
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
