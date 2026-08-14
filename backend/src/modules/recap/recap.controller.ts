import type { FastifyRequest, FastifyReply, FastifyInstance } from 'fastify'
import { Errors } from '../../common/http/errors.js'
import { sendOk } from '../../common/http/reply.js'
import { weekFromKey, weekLabel } from '../../services/week.service.js'
import { getWeekRecap, latestRecapWeek, myAwardsForWeek } from '../../services/weeklyRecap.service.js'

/**
 * Разбор недели.
 *
 * Адрес — по ключу недели, а не по смещению от сегодняшнего дня: разбор это документ,
 * к которому возвращаются, и ссылка на него не должна через неделю означать другое.
 */

/**
 * Первая неделя, закрытие которой сопровождается вручением.
 *
 * Порог нужен только на время выката: без него в момент раскатки все разом получили бы
 * объявление о наградах, которые лежат в профилях невесть сколько, — это рассылка, а не
 * праздник. Дальше он ни на что не влияет: неделя закрывается, вручение уходит само.
 *
 * Разбора порог не касается вовсе: итоги прошлых недель в ленте показываются за всю историю,
 * потому что они не оповещение, а история на своём месте.
 */
const FIRST_CEREMONY_WEEK = '2026-W32'

// GET /api/v1/recap/latest
//
// Кого награждать в этот заход. Отвечает дёшево — двумя запросами, — потому что уходит
// при каждом открытии ленты, в отличие от самого разбора, который читают по ссылке.
export async function getLatestRecap(this: FastifyInstance, request: FastifyRequest, reply: FastifyReply) {
  const me = (request.user as { sub: number }).sub

  const week = await latestRecapWeek(this.prisma)
  if (!week) return sendOk(reply, { week: null, awards: [] })

  // Ключи недель вида `2026-W32` сравниваются как строки: год впереди, номер дополнен нулём.
  const awards = week < FIRST_CEREMONY_WEEK ? [] : await myAwardsForWeek(this.prisma, me, week)

  const when = weekFromKey(week)
  return sendOk(reply, { week: { key: week, label: when ? weekLabel(when) : week }, awards })
}

// GET /api/v1/recap/:week
export async function getRecap(this: FastifyInstance, request: FastifyRequest<{ Params: { week: string } }>, reply: FastifyReply) {
  const me = (request.user as { sub: number }).sub

  const recap = await getWeekRecap(this.prisma, request.params.week, me)
  // Несуществующая неделя и неделя без единого подхода — разные вещи, но для читателя
  // одинаковые: разбирать нечего. Пустой разбор честнее выдуманного.
  if (!recap) return Errors.VALIDATION_ERROR(reply, 'Неделя должна быть вида 2026-W32')
  return sendOk(reply, recap)
}
