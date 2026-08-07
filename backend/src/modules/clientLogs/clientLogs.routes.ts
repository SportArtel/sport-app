import type { FastifyInstance, RouteHandlerMethod } from 'fastify'
import { createClientLog } from './clientLogs.controller.js'

export default async function clientLogsRoutes(app: FastifyInstance) {
  // Без авторизации: событие шлётся через sendBeacon, а тот не умеет ставить заголовок
  // Authorization — и половина ценных случаев как раз про уже умирающую вкладку.
  // Взамен ограничиваем и размер тела, и частоту: писать в чужой лог задаром нельзя.
  app.post('/api/v1/client-logs', {
    schema:    { tags: ['diagnostics'] },
    bodyLimit: 4096,
    config:    { rateLimit: { max: 30, timeWindow: '1 minute' } },
    handler:   createClientLog.bind(app) as RouteHandlerMethod,
  })
}
