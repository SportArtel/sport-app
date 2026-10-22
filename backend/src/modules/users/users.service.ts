import type { FastifyRequest } from 'fastify'
import type { PrismaClient } from '@prisma/client'
import { randomUUID } from 'crypto'
import { mkdir, unlink } from 'fs/promises'
import { join, extname } from 'path'
import { pipeline } from 'stream/promises'
import { createWriteStream } from 'fs'
import { telegramNotifyStatus } from '../../services/telegramFeedback.service.js'
import * as repo from './users.repo.js'
import type { UserRow } from './users.repo.js'

const BASE_UPLOADS = process.env.UPLOADS_DIR || '/opt/sport/uploads/videos'
export const AVATARS_DIR = join(BASE_UPLOADS, '..', 'avatars')

// ---------------------------------------------------------------------------
// DTOs
// ---------------------------------------------------------------------------

/**
 * Рейтинг приходит аргументом, а не берётся из user.rating.
 *
 * Колонка rating в базе осталась от старой схемы и никогда не заполнялась — из-за этого
 * в профиле стоял ноль, пока на странице «Топ» у того же человека были десятки очков.
 * Считаем рейтинг там же, где и для «Топа», чтобы две страницы не могли разойтись.
 */
export function toOwnProfileDto(user: UserRow, role: string, rating: number) {
  return {
    id:          user.id,
    role,
    status:      user.status as string,
    displayName: user.fullName,
    avatarUrl:   user.avatarUrl,
    city:        user.city,
    age:         user.age,
    telegramUsername: user.telegramUsername,
    telegramNotify:   telegramNotifyStatus(user),
    rating,
    createdAt:   user.createdAt.toISOString(),
  }
}

export function toPublicProfileDto(user: UserRow, rating: number, awards: AwardCounts) {
  if (user.deletedAt) {
    return {
      id:          user.id,
      displayName: 'Удалённый пользователь',
      avatarUrl:   null,
      rating:      null,
      telegramUsername: null,
      awards:      null,
    }
  }

  return {
    id:          user.id,
    displayName: user.fullName,
    avatarUrl:   user.avatarUrl,
    rating,
    // Ник и так стоит под каждым его видео в телеграм-группе — прятать его на сайте незачем.
    telegramUsername: user.telegramUsername,
    awards,
  }
}

export type AwardCounts = {
  absolute: { gold: number; silver: number; bronze: number }
  progress: { gold: number; silver: number; bronze: number }
  teamCup: number
  teamCupProgress: number
  clubCup: number
}

/**
 * Награды человека — в тех же разрезах, что в своём профиле: золото за силу и золото за
 * прогресс — разные достижения, и кубков два, за «Абсолют» и за «Прогресс».
 */
export async function awardCounts(prisma: PrismaClient, userId: number): Promise<AwardCounts> {
  const rows = await prisma.achievement.groupBy({
    by:     ['type', 'category'],
    where:  { userId },
    _count: { _all: true },
  })
  const counts: AwardCounts = {
    absolute: { gold: 0, silver: 0, bronze: 0 },
    progress: { gold: 0, silver: 0, bronze: 0 },
    teamCup: 0, teamCupProgress: 0, clubCup: 0,
  }
  const medal = { GOLD: 'gold', SILVER: 'silver', BRONZE: 'bronze' } as const
  for (const r of rows) {
    const n = r._count._all
    if (r.type === 'GOLD' || r.type === 'SILVER' || r.type === 'BRONZE') {
      (r.category === 'PROGRESS' ? counts.progress : counts.absolute)[medal[r.type]] += n
    } else if (r.type === 'TEAM_CUP') {
      if (r.category === 'TEAM_PROGRESS') counts.teamCupProgress += n
      else counts.teamCup += n
    } else if (r.type === 'CLUB_CUP') {
      counts.clubCup += n
    }
  }
  return counts
}

// ---------------------------------------------------------------------------
// Input validation
// ---------------------------------------------------------------------------

const DISPLAY_NAME_RE = /^[^<>&"']+$/

export function validateDisplayName(value: string): string | null {
  if (value.length < 1 || value.length > 64) {
    return 'displayName must be between 1 and 64 characters'
  }
  if (!DISPLAY_NAME_RE.test(value)) {
    return 'displayName must not contain HTML characters'
  }
  return null
}

/** 4–32 знака: латиница, цифры и «_», с буквы, без «_» в конце. Четыре знака — у ников с Fragment. */
const TELEGRAM_USERNAME_RE = /^[A-Za-z][A-Za-z0-9_]{2,30}[A-Za-z0-9]$/

/**
 * Ник в Telegram из того, что человек вписал: «@solo», «solo» и «https://t.me/solo» — один
 * и тот же ник, и требовать какую-то одну запись незачем. Пустая строка стирает ник.
 */
export function parseTelegramUsername(raw: string): { username: string | null } | { error: string } {
  const value = raw.trim().replace(/^(https?:\/\/)?(t|telegram)\.me\//i, '').replace(/^@/, '')
  if (!value) return { username: null }
  if (!TELEGRAM_USERNAME_RE.test(value)) {
    return { error: 'Ник в Telegram — от 4 до 32 латинских букв, цифр и «_», начинается с буквы' }
  }
  return { username: value }
}

// ---------------------------------------------------------------------------
// Avatar upload (shared by /me/avatar and admin endpoint)
// ---------------------------------------------------------------------------

export async function storeAvatarUpload(
  prisma: PrismaClient,
  request: FastifyRequest,
  userId: number,
): Promise<{ error: string } | { user: UserRow }> {
  const file = await request.file()
  if (!file || !file.mimetype.startsWith('image/')) {
    return { error: 'Image file is required' }
  }

  await mkdir(AVATARS_DIR, { recursive: true })

  const ext = extname(file.filename) || '.jpg'
  const fileName = `${userId}_${randomUUID()}${ext}`
  const filePath = join(AVATARS_DIR, fileName)

  await pipeline(file.file, createWriteStream(filePath))

  if (file.file.truncated) {
    await unlink(filePath).catch(() => {})
    return { error: 'File too large (max 5 MB)' }
  }

  // Delete old avatar file if it was a local upload
  const oldUser = await repo.findUserById(prisma, userId)
  if (oldUser?.avatarUrl?.startsWith('/uploads/avatars/')) {
    const oldFile = oldUser.avatarUrl.replace('/uploads/avatars/', '')
    await unlink(join(AVATARS_DIR, oldFile)).catch(() => {})
  }

  const user = await repo.updateUser(prisma, userId, { avatarUrl: `/uploads/avatars/${fileName}` })
  return { user }
}

