import type { PrismaClient } from '@prisma/client'

export type UserRow = {
  id: number
  fullName: string
  avatarUrl: string | null
  deletedAt: Date | null
  bannedAt: Date | null
  roles: { role: { name: string } }[]
}

// ---------------------------------------------------------------------------
// OAuth identity
// ---------------------------------------------------------------------------

export async function findOauthIdentity(
  prisma: PrismaClient,
  provider: string,
  providerUserId: string,
) {
  return prisma.oauthIdentity.findUnique({
    where: { provider_providerUserId: { provider, providerUserId } },
    include: {
      user: {
        include: { roles: { include: { role: true } } },
      },
    },
  })
}

export async function upsertUserFromOAuth(
  prisma: PrismaClient,
  opts: {
    provider: string
    providerUserId: string
    email: string | null
    displayName: string
    avatarUrl: string | null
    /** Ник из Telegram. Только у входа через Telegram — там он подтверждён самим Telegram. */
    telegramUsername?: string | null
  },
): Promise<{ user: UserRow; isNew: boolean }> {
  const { provider, providerUserId, email, displayName, avatarUrl, telegramUsername } = opts

  return prisma.$transaction(async (tx) => {
    // Find existing identity
    const existing = await tx.oauthIdentity.findUnique({
      where: { provider_providerUserId: { provider, providerUserId } },
      include: { user: { include: { roles: { include: { role: true } } } } },
    })

    if (existing) {
      // Keep user-uploaded avatar (local path); only update if user has no avatar or still uses provider avatar
      const currentAvatar = existing.user.avatarUrl
      const isLocalUpload = currentAvatar?.startsWith('/uploads/')
      const newAvatar = isLocalUpload ? currentAvatar : (avatarUrl ?? currentAvatar)

      const user = await tx.user.update({
        where: { id: existing.userId },
        data: {
          avatarUrl: newAvatar,
          // Ник, пришедший от Telegram, главнее вписанного руками: этот принадлежит человеку
          // наверняка. Нет ника в Telegram — вписанный не трогаем.
          ...(telegramUsername ? { telegramUsername } : {}),
        },
        include: { roles: { include: { role: true } } },
      })
      return { user, isNew: false }
    }

    // Create new user + default 'user' role + oauth identity
    const defaultRole = await tx.role.findFirst({ where: { name: 'user' } })

    const user = await tx.user.create({
      data: {
        email:        email ?? `${provider}_${providerUserId}@noemail.invalid`,
        passwordHash: '',
        fullName:     '',
        avatarUrl:    avatarUrl ?? null,
        telegramUsername: telegramUsername ?? null,
        ...(defaultRole
          ? { roles: { create: { roleId: defaultRole.id } } }
          : {}),
        oauthIdentities: {
          create: { provider, providerUserId, email },
        },
      },
      include: { roles: { include: { role: true } } },
    })

    return { user, isNew: true }
  })
}

// ---------------------------------------------------------------------------
// Refresh tokens
// ---------------------------------------------------------------------------

export async function createRefreshToken(
  prisma: PrismaClient,
  opts: {
    userId: number
    tokenHash: string
    expiresAt: Date
    userAgent: string | null
    ip: string | null
  },
) {
  return prisma.refreshToken.create({ data: opts })
}

export async function findActiveRefreshToken(
  prisma: PrismaClient,
  tokenHash: string,
) {
  return prisma.refreshToken.findFirst({
    where: {
      tokenHash,
      revokedAt: null,
      expiresAt: { gt: new Date() },
    },
    include: {
      user: { include: { roles: { include: { role: true } } } },
    },
  })
}

export async function extendRefreshToken(
  prisma: PrismaClient,
  id: number,
  expiresAt: Date,
) {
  return prisma.refreshToken.update({ where: { id }, data: { expiresAt } })
}

export async function revokeRefreshToken(
  prisma: PrismaClient,
  tokenHash: string,
) {
  return prisma.refreshToken.updateMany({
    where: { tokenHash },
    data:  { revokedAt: new Date() },
  })
}

export async function revokeAllUserRefreshTokens(
  prisma: PrismaClient,
  userId: number,
) {
  return prisma.refreshToken.updateMany({
    where: { userId, revokedAt: null },
    data:  { revokedAt: new Date() },
  })
}

// ---------------------------------------------------------------------------
// User lookup
// ---------------------------------------------------------------------------

export async function findUserById(
  prisma: PrismaClient,
  id: number,
): Promise<UserRow | null> {
  return prisma.user.findUnique({
    where: { id },
    include: { roles: { include: { role: true } } },
  })
}
