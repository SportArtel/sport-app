import type { FastifyRequest, FastifyReply, FastifyInstance } from 'fastify'
import { sendOk } from '../../common/http/reply.js'
import { setMarks } from '../../services/setMarks.service.js'
import { weekKey, weekLabel, weekOpenForSets } from '../../services/week.service.js'

/**
 * Общая лента подходов.
 *
 * Год группа выкладывала видео в телеграм-канал, и именно это удерживало людей: видно, что
 * остальные занимаются. Соревнование само по себе такого не даёт — таблица показывает итог,
 * но не показывает, что человек делает прямо сейчас.
 *
 * Поэтому лента — события, а не сводка: время, кто, что и с каким результатом, и видео,
 * которое можно открыть. Пометка «лучший за неделю» отвечает на главный вопрос читателя:
 * этот подход что-то изменил в зачёте или это просто ещё одна тренировка.
 */

type Query = { cursor?: string; limit?: string; exerciseId?: string; userId?: string }

// GET /api/v1/feed?cursor=&limit=&exerciseId=&userId=
export async function listFeed(this: FastifyInstance, request: FastifyRequest<{ Querystring: Query }>, reply: FastifyReply) {
  const me = (request.user as { sub: number }).sub
  const limit  = Math.min(Math.max(parseInt(request.query.limit ?? '20', 10) || 20, 1), 50)
  const cursor = request.query.cursor ? parseInt(request.query.cursor, 10) : undefined
  const exerciseId = request.query.exerciseId ? parseInt(request.query.exerciseId, 10) : undefined
  // Подходы одного человека — для его страницы. Карточки те же, что в общей ленте: отметки
  // «лучший за неделю» и «рекорд» значат одно и то же, где бы их ни показали.
  const userId = request.query.userId ? parseInt(request.query.userId, 10) : undefined

  // Курсор по id, а не по дате: подходы за один день неразличимы по времени тренировки,
  // и постраничный обход по дате терял бы записи.
  const rows = await this.prisma.workoutSet.findMany({
    where: {
      ...(exerciseId && !isNaN(exerciseId) ? { exerciseId } : {}),
      ...(userId && !isNaN(userId) ? { userId } : {}),
      ...(cursor && !isNaN(cursor) ? { id: { lt: cursor } } : {}),
      user:      { deletedAt: null },
      deletedAt: null,
    },
    orderBy: { id: 'desc' },
    take:    limit + 1,
    select: {
      id: true, userId: true, exerciseId: true, performedOn: true, repetitions: true,
      note: true, freeName: true, freeResult: true, mediaKind: true, photoUrls: true,
      videoUrl: true, videoDeletedAt: true, videoDurationSec: true, createdAt: true,
      user:     { select: { id: true, fullName: true, avatarUrl: true } },
      exercise: { select: { id: true, name: true, measurement: true } },
    },
  })

  const hasMore = rows.length > limit
  const page    = hasMore ? rows.slice(0, limit) : rows

  if (page.length === 0) {
    return sendOk(reply, { items: [], page: { limit, nextCursor: null } })
  }

  // Отметки — тем же кодом, что и подпись поста в телеграм-группе.
  const marks = await setMarks(this.prisma, page)

  // Реакции и комментарии — двумя запросами на всю страницу, а не по одному на карточку.
  const ids = page.map((r) => r.id)
  const [reactionRows, commentRows, myReactions] = await Promise.all([
    this.prisma.setReaction.groupBy({ by: ['setId', 'type'], where: { setId: { in: ids } }, _count: { _all: true } }),
    this.prisma.setComment.groupBy({ by: ['setId'], where: { setId: { in: ids }, deletedAt: null }, _count: { _all: true } }),
    this.prisma.setReaction.findMany({
      where: { setId: { in: ids }, userId: me }, select: { setId: true, type: true },
    }),
  ])
  const likes = new Map<number, number>()
  const weak  = new Map<number, number>()
  for (const r of reactionRows) {
    (r.type === 'LIKE' ? likes : weak).set(r.setId, r._count._all)
  }
  const comments = new Map(commentRows.map((c) => [c.setId, c._count._all]))
  const mine = new Map(myReactions.map((r) => [r.setId, r.type]))

  const items = page.map((r) => {
    const m = marks.get(r.id)!

    return {
      id:          r.id,
      createdAt:   r.createdAt.toISOString(),
      performedOn: r.performedOn.toISOString().slice(0, 10),
      user:     { id: r.user.id, displayName: r.user.fullName, avatarUrl: r.user.avatarUrl },
      exercise: { id: r.exercise.id, name: r.exercise.name, measurement: r.exercise.measurement },
      repetitions: r.repetitions,
      note:        r.note,
      /** «Разное»: что за упражнение и результат словами. У зачётных упражнений — null. */
      freeName:    r.freeName,
      freeResult:  r.freeResult,
      /** `photo` — к подходу из «Разного» приложены фото: videoUrl тогда ведёт на первое. */
      mediaKind:   r.mediaKind,
      photoUrls:   r.videoDeletedAt ? [] : r.photoUrls,
      videoUrl:      r.videoDeletedAt ? null : r.videoUrl,
      videoExpired:  r.videoDeletedAt !== null,
      videoDurationSec: r.videoDurationSec,
      week:      { key: weekKey(r.performedOn), label: weekLabel(r.performedOn) },
      // Что значит каждая отметка — см. SetMarks.
      weekBest:  m.weekBest,
      record:    m.record,
      gain:      m.gain,
      level:     m.level,
      likes:      likes.get(r.id) ?? 0,
      weak:       weak.get(r.id) ?? 0,
      myReaction: mine.get(r.id) ?? null,
      comments:   comments.get(r.id) ?? 0,
      /** Свой подход: на него нельзя пожаловаться, и это видно сразу. */
      isMine:     r.userId === me,
      /** Свой подход открытой недели: его ещё можно удалить или перенести. */
      editable:   r.userId === me && weekOpenForSets(r.performedOn),
      setsThatDay: m.setsThatDay,
    }
  })

  return sendOk(reply, {
    items,
    page: { limit, nextCursor: hasMore ? String(page[page.length - 1].id) : null },
  })
}
