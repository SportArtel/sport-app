import type { FastifyInstance, RouteHandlerMethod } from 'fastify'
import { createClientLog } from './clientLogs.controller.js'

export default async function clientLogsRoutes(app: FastifyInstance) {
  // Без авторизации: событие шлётся через sendBeacon, а тот не умеет ставить заголовок
  // Authorization — и половина ценных случаев как раз про уже умирающую вкладку.
  // Взамен ограничиваем и размер тела, и частоту: писать в чужой лог задаром нельзя.
  //
  // Частота — 90, а не 30. Хвост сжатия шлёт шесть отметок подряд за доли секунды, и вместе
  // с остальными событиями одна попытка отправки стоит около десятка. Человек, у которого не
  // получается, пробует снова и снова — 17 августа вышло два десятка событий за минуту ещё
  // без этих отметок. На старом пороге лишнее резалось бы 429-м, причём резалось бы с конца:
  // ровно те события, ради которых всё и заводилось.
  app.post('/api/v1/client-logs', {
    schema:    { tags: ['diagnostics'] },
    bodyLimit: 4096,
    config:    { rateLimit: { max: 90, timeWindow: '1 minute' } },
    handler:   createClientLog.bind(app) as RouteHandlerMethod,
  })
}
