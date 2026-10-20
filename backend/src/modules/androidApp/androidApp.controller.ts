import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify'
import { createReadStream } from 'node:fs'
import { readFile, stat } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { Errors } from '../../common/http/errors.js'
import { sendOk } from '../../common/http/reply.js'
import { env } from '../../config/env.js'

/**
 * Android-приложение раздаётся с сайта APK-файлом, а не через магазин.
 *
 * Обновлять его само по себе никто не будет, поэтому приложение при запуске спрашивает здесь,
 * какая версия свежая и какая слишком старая, чтобы отправлять подходы.
 *
 * Сборка лежит рядом с загрузками, в `app/`, и выкладывается отдельным шагом
 * (AndroidApp/publish.sh): двоичным файлам не место в git, а deploy.sh ходит через git.
 * Там же лежит android.json — что сейчас выложено:
 *
 *   { "versionCode": 2, "versionName": "1.1", "minVersionCode": 1, "file": "sportapp-1.1.apk" }
 *
 * Читается на каждый запрос: файл крошечный, а перезапуск сервера ради новой версии не нужен.
 */

const BASE_UPLOADS = process.env.UPLOADS_DIR || '/opt/sport/uploads/videos'
export const APP_RELEASES_DIR = join(BASE_UPLOADS, '..', 'app')

type Release = { versionCode: number; versionName: string; minVersionCode: number; file: string }

async function currentRelease(): Promise<(Release & { path: string; sizeBytes: number }) | null> {
  let raw: unknown
  try {
    raw = JSON.parse(await readFile(join(APP_RELEASES_DIR, 'android.json'), 'utf8'))
  } catch {
    return null
  }
  const r = raw as Partial<Release>
  if (!Number.isInteger(r.versionCode) || typeof r.file !== 'string' || !r.file) return null

  // Имя файла — только имя: android.json не должен уметь отдать что-то за пределами каталога.
  const path = join(APP_RELEASES_DIR, basename(r.file))
  const info = await stat(path).catch(() => null)
  if (!info?.isFile()) return null

  return {
    versionCode:    r.versionCode!,
    versionName:    typeof r.versionName === 'string' ? r.versionName : String(r.versionCode),
    minVersionCode: Number.isInteger(r.minVersionCode) ? r.minVersionCode! : 0,
    file:           basename(r.file),
    path,
    sizeBytes:      info.size,
  }
}

// GET /api/v1/app/android
export async function getAndroidRelease(this: FastifyInstance, _request: FastifyRequest, reply: FastifyReply) {
  const release = await currentRelease()
  if (!release) return Errors.APP_NOT_PUBLISHED(reply)

  reply.header('Cache-Control', 'no-cache')
  return sendOk(reply, {
    versionCode:    release.versionCode,
    versionName:    release.versionName,
    // Ниже этой версии приложение не отправляет подходы, пока его не обновят: так меняется
    // API, на который смотрят уже установленные копии.
    minVersionCode: release.minVersionCode,
    apkUrl:         `${env.FRONTEND_URL}/api/v1/app/android/apk`,
    sizeBytes:      release.sizeBytes,
  })
}

// GET /api/v1/app/android/apk
export async function downloadAndroidApk(this: FastifyInstance, _request: FastifyRequest, reply: FastifyReply) {
  const release = await currentRelease()
  if (!release) return Errors.APP_NOT_PUBLISHED(reply)

  // Адрес у файла постоянный, а содержимое меняется с каждой версией — кешировать нельзя.
  return reply
    .header('Content-Type', 'application/vnd.android.package-archive')
    .header('Content-Disposition', `attachment; filename="${release.file}"`)
    .header('Content-Length', release.sizeBytes)
    .header('Cache-Control', 'no-cache')
    .send(createReadStream(release.path))
}
