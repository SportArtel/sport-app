import type { FastifyRequest, FastifyReply, FastifyInstance } from 'fastify'
import type { ReactionType } from '@prisma/client'
import { Errors } from '../../common/http/errors.js'
import { sendOk, sendCreated, sendNoContent } from '../../common/http/reply.js'

/**
 * Реакции, комментарии и жалобы на подходы.
 *
 * Реакция и жалоба намеренно разделены. «Слабовато» — это оценка усилия внутри своей
 * компании, а жалоба — обращение к администратору о том, что подход нельзя засчитать.
 * Слей их в одну кнопку, и получится, что каждый спор о технике выглядит доносом, а
 * настоящий донос теряется среди обычных оценок.
 */

const MAX_COMMENT = 500
const REASONS = ['technique', 'not_full_range', 'wrong_person', 'edited_video', 'other'] as const

// Снятый подход для реакций, комментариев и жалоб не существует: обсуждать нечего, а новая
// жалоба на уже снятое только засоряла бы очередь администратора.
async function findSet(app: FastifyInstance, setId: number) {
  if (isNaN(setId)) return null
  return app.prisma.workoutSet.findFirst({
    where:  { id: setId, deletedAt: null },
    select: { id: true, userId: true },
  })
}

// PUT /api/v1/sets/:setId/reaction  { type: 'LIKE' | 'WEAK' | null }
export async function setReaction(
  this: FastifyInstance,
  request: FastifyRequest<{ Params: { setId: string }; Body: { type: ReactionType | null } }>,
  reply: FastifyReply,
) {
  const payload = request.user as { sub: number }
  const setId = parseInt(request.params.setId, 10)
  const set = await findSet(this, setId)
  if (!set) return Errors.WORKOUT_NOT_FOUND(reply)

  const type = request.body?.type ?? null
  if (type !== null && type !== 'LIKE' && type !== 'WEAK') {
    return Errors.VALIDATION_ERROR(reply, 'Неизвестная реакция')
  }

  // Повторное нажатие той же кнопки снимает реакцию — это ожидаемое поведение везде,
  // где такие кнопки встречаются.
  if (type === null) {
    await this.prisma.setReaction.deleteMany({ where: { setId, userId: payload.sub } })
  } else {
    await this.prisma.setReaction.upsert({
      where:  { setId_userId: { setId, userId: payload.sub } },
      create: { setId, userId: payload.sub, type },
      update: { type },
    })
  }

  return sendOk(reply, await reactionSummary(this, setId, payload.sub))
}

async function reactionSummary(app: FastifyInstance, setId: number, userId: number) {
  const [rows, mine] = await Promise.all([
    app.prisma.setReaction.groupBy({ by: ['type'], where: { setId }, _count: { _all: true } }),
    app.prisma.setReaction.findUnique({ where: { setId_userId: { setId, userId } }, select: { type: true } }),
  ])
  const count = (t: ReactionType) => rows.find((r) => r.type === t)?._count._all ?? 0
  return { setId, likes: count('LIKE'), weak: count('WEAK'), myReaction: mine?.type ?? null }
}

// GET /api/v1/sets/:setId/comments
export async function listComments(
  this: FastifyInstance,
  request: FastifyRequest<{ Params: { setId: string } }>,
  reply: FastifyReply,
) {
  const setId = parseInt(request.params.setId, 10)
  const set = await findSet(this, setId)
  if (!set) return Errors.WORKOUT_NOT_FOUND(reply)

  const rows = await this.prisma.setComment.findMany({
    where:   { setId, deletedAt: null },
    orderBy: { createdAt: 'asc' },
    select:  {
      id: true, text: true, createdAt: true, userId: true,
      user: { select: { fullName: true, avatarUrl: true } },
    },
  })

  return sendOk(reply, {
    items: rows.map((c) => ({
      id: c.id,
      text: c.text,
      createdAt: c.createdAt.toISOString(),
      user: { id: c.userId, displayName: c.user.fullName, avatarUrl: c.user.avatarUrl },
    })),
  })
}

// POST /api/v1/sets/:setId/comments  { text }
export async function addComment(
  this: FastifyInstance,
  request: FastifyRequest<{ Params: { setId: string }; Body: { text?: string } }>,
  reply: FastifyReply,
) {
  const payload = request.user as { sub: number }
  const setId = parseInt(request.params.setId, 10)
  const set = await findSet(this, setId)
  if (!set) return Errors.WORKOUT_NOT_FOUND(reply)

  const text = request.body?.text?.trim()
  if (!text) return Errors.VALIDATION_ERROR(reply, 'Комментарий пустой')
  if (text.length > MAX_COMMENT) return Errors.VALIDATION_ERROR(reply, `Не длиннее ${MAX_COMMENT} символов`)

  const created = await this.prisma.setComment.create({
    data: { setId, userId: payload.sub, text },
    select: { id: true, text: true, createdAt: true, user: { select: { fullName: true, avatarUrl: true } } },
  })

  return sendCreated(reply, {
    id: created.id,
    text: created.text,
    createdAt: created.createdAt.toISOString(),
    user: { id: payload.sub, displayName: created.user.fullName, avatarUrl: created.user.avatarUrl },
  })
}

// DELETE /api/v1/comments/:commentId
export async function deleteComment(
  this: FastifyInstance,
  request: FastifyRequest<{ Params: { commentId: string } }>,
  reply: FastifyReply,
) {
  const payload = request.user as { sub: number; role: string }
  const id = parseInt(request.params.commentId, 10)
  if (isNaN(id)) return Errors.COMMENT_NOT_FOUND(reply)

  const comment = await this.prisma.setComment.findFirst({ where: { id, deletedAt: null } })
  if (!comment) return Errors.COMMENT_NOT_FOUND(reply)

  const isAdmin = payload.role === 'admin' || payload.role === 'superuser'
  if (comment.userId !== payload.sub && !isAdmin) return Errors.FORBIDDEN(reply)

  // Мягко: переписка остаётся связной, если из середины убрать реплику насовсем.
  await this.prisma.setComment.update({ where: { id }, data: { deletedAt: new Date() } })
  return sendNoContent(reply)
}

// POST /api/v1/sets/:setId/report  { reasonCode, comment }
export async function reportSet(
  this: FastifyInstance,
  request: FastifyRequest<{ Params: { setId: string }; Body: { reasonCode?: string; comment?: string } }>,
  reply: FastifyReply,
) {
  const payload = request.user as { sub: number }
  const setId = parseInt(request.params.setId, 10)
  const set = await findSet(this, setId)
  if (!set) return Errors.WORKOUT_NOT_FOUND(reply)
  if (set.userId === payload.sub) return Errors.VALIDATION_ERROR(reply, 'Нельзя пожаловаться на свой подход')

  const reasonCode = request.body?.reasonCode ?? 'other'
  if (!REASONS.includes(reasonCode as (typeof REASONS)[number])) {
    return Errors.VALIDATION_ERROR(reply, 'Неизвестная причина')
  }

  // Одна жалоба от человека на подход: повторная перезаписывает прежнюю, а не плодит
  // очередь из одинаковых обращений.
  await this.prisma.setReport.upsert({
    where:  { setId_reporterId: { setId, reporterId: payload.sub } },
    create: { setId, reporterId: payload.sub, reasonCode, comment: request.body?.comment?.slice(0, 1000) || null },
    update: { reasonCode, comment: request.body?.comment?.slice(0, 1000) || null, status: 'pending' },
  })

  return sendCreated(reply, { ok: true })
}
