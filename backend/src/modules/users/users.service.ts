import type { FastifyRequest } from 'fastify'
import type { PrismaClient } from '@prisma/client'
import { randomUUID } from 'crypto'
import { mkdir, unlink } from 'fs/promises'
import { join, extname } from 'path'
import { pipeline } from 'stream/promises'
import { createWriteStream } from 'fs'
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
    rating,
    createdAt:   user.createdAt.toISOString(),
  }
}

export function toPublicProfileDto(user: UserRow, rating: number) {
  if (user.deletedAt) {
    return {
      id:          user.id,
      displayName: 'Удалённый пользователь',
      avatarUrl:   null,
      rating:      null,
    }
  }

  return {
    id:          user.id,
    displayName: user.fullName,
    avatarUrl:   user.avatarUrl,
    rating,
  }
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

