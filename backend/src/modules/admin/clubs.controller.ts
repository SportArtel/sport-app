import type { FastifyRequest, FastifyReply, FastifyInstance } from 'fastify'
import { Errors } from '../../common/http/errors.js'
import { sendOk, sendCreated, sendNoContent } from '../../common/http/reply.js'
import { weekKey } from '../../services/week.service.js'
import { createWriteStream } from 'node:fs'
import { mkdir, unlink } from 'node:fs/promises'
import { join, extname } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { randomUUID } from 'node:crypto'
import { AVATARS_DIR } from '../users/users.service.js'

type Body = {
  name?: string; description?: string | null; city?: string | null
  logoUrl?: string | null; isOpen?: boolean
  links?: { label: string; url: string }[]
}

/** Ссылки приводим к безопасному виду: это пользовательский ввод, который потом рендерится. */
function sanitizeLinks(links: Body['links']): { label: string; url: string }[] {
  if (!Array.isArray(links)) return []
  return links
    .filter((l) => l && typeof l.label === 'string' && typeof l.url === 'string')
    .map((l) => ({ label: l.label.trim().slice(0, 60), url: l.url.trim().slice(0, 500) }))
    // Только http(s): javascript: и data: в ссылке клуба — это готовая дыра.
    .filter((l) => l.label && /^https?:\/\//i.test(l.url))
    .slice(0, 10)
}

export async function adminListClubs(this: FastifyInstance, _request: FastifyRequest, reply: FastifyReply) {
  const clubs = await this.prisma.club.findMany({
    where:   { deletedAt: null },
    orderBy: { name: 'asc' },
  })

  // Участники по действующему решению этой недели, а не по всем записям: иначе в счёт
  // попали бы те, кто уже вышел.
  const week = weekKey(new Date())
  const memberships = await this.prisma.clubMembership.findMany({
    where:   { fromWeek: { lte: week } },
    orderBy: { fromWeek: 'desc' },
    select:  { userId: true, clubId: true },
  })
  const current = new Map<number, number | null>()
  for (const m of memberships) if (!current.has(m.userId)) current.set(m.userId, m.clubId)
  const counts = new Map<number, number>()
  for (const id of current.values()) if (id !== null) counts.set(id, (counts.get(id) ?? 0) + 1)

  // Части клуба: без них редактор частей на этом экране показывал бы пустоту сразу после
  // того, как их завели, — ровно то, из-за чего казалось, что кнопка не сработала.
  const subclubs = await this.prisma.subclub.findMany({
    where:   { deletedAt: null },
    orderBy: { id: 'asc' },
    select:  { id: true, name: true, clubId: true },
  })
  const byClub = new Map<number, { id: number; name: string }[]>()
  for (const s of subclubs) {
    byClub.set(s.clubId, [...(byClub.get(s.clubId) ?? []), { id: s.id, name: s.name }])
  }

  return sendOk(reply, {
    items: clubs.map((c) => ({
      id: c.id, name: c.name, description: c.description, city: c.city,
      logoUrl: c.logoUrl, isOpen: c.isOpen,
      links: Array.isArray(c.linksJson) ? c.linksJson : [],
      members: counts.get(c.id) ?? 0,
      subclubs: byClub.get(c.id) ?? [],
    })),
  })
}

export async function adminCreateClub(this: FastifyInstance, request: FastifyRequest<{ Body: Body }>, reply: FastifyReply) {
  const b = request.body
  const name = b.name?.trim()
  if (!name) return Errors.VALIDATION_ERROR(reply, 'Укажите название клуба')

  const exists = await this.prisma.club.findFirst({ where: { name, deletedAt: null } })
  if (exists) return Errors.CLUB_NAME_TAKEN(reply)

  const payload = request.user as { sub: number }
  const created = await this.prisma.club.create({
    data: {
      name,
      description: b.description?.trim() || null,
      city:        b.city?.trim() || null,
      logoUrl:     b.logoUrl?.trim() || null,
      isOpen:      b.isOpen ?? true,
      linksJson:   sanitizeLinks(b.links),
      createdBy:   payload.sub,
    },
  })
  return sendCreated(reply, { id: created.id, name: created.name })
}

export async function adminPatchClub(this: FastifyInstance, request: FastifyRequest<{ Params: { clubId: string }; Body: Body }>, reply: FastifyReply) {
  const id = parseInt(request.params.clubId, 10)
  const club = await this.prisma.club.findFirst({ where: { id, deletedAt: null } })
  if (!club) return Errors.CLUB_NOT_FOUND(reply)

  const b = request.body
  const data: Record<string, unknown> = {}
  if (b.name !== undefined) {
    const name = b.name.trim()
    if (!name) return Errors.VALIDATION_ERROR(reply, 'Название не может быть пустым')
    const taken = await this.prisma.club.findFirst({ where: { name, deletedAt: null, NOT: { id } } })
    if (taken) return Errors.CLUB_NAME_TAKEN(reply)
    data.name = name
  }
  if (b.description !== undefined) data.description = b.description?.trim() || null
  if (b.city !== undefined)        data.city        = b.city?.trim() || null
  if (b.logoUrl !== undefined)     data.logoUrl     = b.logoUrl?.trim() || null
  if (b.isOpen !== undefined)      data.isOpen      = b.isOpen
  if (b.links !== undefined)       data.linksJson   = sanitizeLinks(b.links)

  const updated = await this.prisma.club.update({ where: { id }, data })
  return sendOk(reply, { id: updated.id, name: updated.name })
}

export async function adminDeleteClub(this: FastifyInstance, request: FastifyRequest<{ Params: { clubId: string } }>, reply: FastifyReply) {
  const id = parseInt(request.params.clubId, 10)
  const club = await this.prisma.club.findFirst({ where: { id, deletedAt: null } })
  if (!club) return Errors.CLUB_NOT_FOUND(reply)

  // Мягкое удаление: членства остаются в истории, а участники автоматически считаются
  // без клуба — clubForWeek пропускает удалённые клубы.
  await this.prisma.club.update({ where: { id }, data: { deletedAt: new Date(), isOpen: false } })
  return sendNoContent(reply)
}

/**
 * Логотип клуба одним файлом.
 *
 * Лежит рядом с аватарками: это такая же маленькая картинка, отдельное хранилище ради неё
 * заводить незачем. Файл именуется по id клуба, поэтому загрузка возможна только
 * для уже созданного клуба.
 */
export async function adminUploadClubLogo(this: FastifyInstance, request: FastifyRequest<{ Params: { clubId: string } }>, reply: FastifyReply) {
  const id = parseInt(request.params.clubId, 10)
  const club = await this.prisma.club.findFirst({ where: { id, deletedAt: null } })
  if (!club) return Errors.CLUB_NOT_FOUND(reply)

  const file = await request.file()
  if (!file || !file.mimetype.startsWith('image/')) {
    return Errors.VALIDATION_ERROR(reply, 'Нужен файл изображения')
  }

  await mkdir(AVATARS_DIR, { recursive: true })
  const fileName = `club_${id}_${randomUUID()}${extname(file.filename) || '.png'}`
  const filePath = join(AVATARS_DIR, fileName)
  await pipeline(file.file, createWriteStream(filePath))

  if (file.file.truncated) {
    await unlink(filePath).catch(() => {})
    return Errors.VALIDATION_ERROR(reply, 'Файл больше 5 МБ')
  }

  // Старый логотип удаляем, только если он наш: на внешнюю ссылку прав у нас нет.
  if (club.logoUrl?.startsWith('/uploads/avatars/')) {
    await unlink(join(AVATARS_DIR, club.logoUrl.replace('/uploads/avatars/', ''))).catch(() => {})
  }

  const updated = await this.prisma.club.update({
    where: { id },
    data:  { logoUrl: `/uploads/avatars/${fileName}` },
  })
  return sendOk(reply, { id: updated.id, logoUrl: updated.logoUrl })
}
