import type { FastifyInstance } from 'fastify'
import { call, telegramEnabled } from '../services/telegram.service.js'
import { ALLOWED_UPDATES, botReady, handleUpdate, prepareBot } from '../services/telegramFeedback.service.js'
import type { TgUpdate } from '../services/telegramFeedback.service.js'

/**
 * Приём событий от бота группы: реакции и ответы под постами, команды в личке с ботом
 * (что с ними делается — services/telegramFeedback.service).
 *
 * Длинный опрос (getUpdates), а не вебхук: наружу ничего открывать не нужно, а события, пока
 * сайт лежал, Telegram хранит сутки и отдаёт при следующем запросе. Опрашивать бота может
 * только один процесс: второй — например, локальный запуск с боевым токеном — делил бы с ним
 * события, и часть откликов терялась бы.
 */

/** Сколько Telegram держит запрос открытым, пока событий нет. */
const POLL_SEC = 50

export function startTelegramUpdates(app: FastifyInstance): void {
  // Без публикации нет и постов, под которыми ставят реакции.
  if (!telegramEnabled()) return
  void poll(app)
}

async function poll(app: FastifyInstance): Promise<void> {
  let offset: number | undefined
  let failures = 0
  for (;;) {
    // Имя бота нужно для ссылки подключения в профиле. Не узнали при запуске — пробуем снова.
    if (!botReady()) await prepareBot(app.log).catch((err) => app.log.warn({ err }, 'Telegram bot setup failed'))

    let updates: TgUpdate[]
    try {
      updates = await call<TgUpdate[]>(
        'getUpdates',
        { offset, timeout: POLL_SEC, allowed_updates: ALLOWED_UPDATES },
        (POLL_SEC + 15) * 1000,
      )
      failures = 0
    } catch (err) {
      // Сеть, сбой Telegram или второй процесс, опрашивающий того же бота (409): ждём и
      // пробуем снова — всё реже, но не реже раза в минуту.
      failures++
      app.log.warn({ err, failures }, 'Telegram getUpdates failed')
      await new Promise((resolve) => setTimeout(resolve, Math.min(2 ** failures, 60) * 1000))
      continue
    }

    for (const update of updates) {
      // Сбойное событие пропускаем, а не повторяем: иначе одно оно остановило бы приём всех
      // следующих. Подтверждается оно следующим запросом — по offset.
      offset = update.update_id + 1
      await handleUpdate(app.prisma, app.log, update)
        .catch((err) => app.log.error({ err, updateId: update.update_id }, 'Telegram update failed'))
    }
  }
}
