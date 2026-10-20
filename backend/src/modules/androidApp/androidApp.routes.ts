import type { FastifyInstance, RouteHandlerMethod } from 'fastify'
import { getAndroidRelease, downloadAndroidApk } from './androidApp.controller.js'

// Поля читает уже установленное приложение: не переименовывать и не удалять (docs/android.md).
const AndroidReleaseResponseSchema = {
  type: 'object',
  properties: {
    versionCode:    { type: 'number' },
    versionName:    { type: 'string' },
    minVersionCode: { type: 'number' },
    apkUrl:         { type: 'string' },
    sizeBytes:      { type: 'number' },
  },
} as const

export default async function androidAppRoutes(app: FastifyInstance) {
  // Без авторизации: версию спрашивают до входа, а скачивают — с сайта, где входить незачем.
  app.get('/api/v1/app/android', {
    schema:  { tags: ['app'], response: { 200: AndroidReleaseResponseSchema } },
    handler: getAndroidRelease.bind(app) as RouteHandlerMethod,
  })

  app.get('/api/v1/app/android/apk', {
    schema:  { tags: ['app'] },
    handler: downloadAndroidApk.bind(app) as RouteHandlerMethod,
  })
}
