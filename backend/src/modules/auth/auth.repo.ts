import type { PrismaClient } from '@prisma/client'

export type UserRow = {
  id: number
  fullName: string
  avatarUrl: string | null
  deletedAt: Date | null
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
  },
): Promise<UserRow> {
  const { provider, providerUserId, email, displayName, avatarUrl } = opts

  return prisma.$transaction(async (tx) => {
    // Find existing identity
    const existing = await tx.oauthIdentity.findUnique({
      where: { provider_providerUserId: { provider, providerUserId } },
      include: { user: { include: { roles: { include: { role: true } } } } },
    })

    if (existing) {
      // Update avatar / name if changed
      const user = await tx.user.update({
        where: { id: existing.userId },
        data: {
          fullName:  displayName,
          avatarUrl: avatarUrl ?? existing.user.avatarUrl,
        },
        include: { roles: { include: { role: true } } },
      })
      return user
    }

    // Create new user + default 'user' role + oauth identity
    const defaultRole = await tx.role.findFirst({ where: { name: 'user' } })

    const user = await tx.user.create({
      data: {
        email:        email ?? `${provider}_${providerUserId}@noemail.invalid`,
        passwordHash: '',
        fullName:     displayName,
        avatarUrl:    avatarUrl ?? null,
        ...(defaultRole
          ? { roles: { create: { roleId: defaultRole.id } } }
          : {}),
        oauthIdentities: {
          create: { provider, providerUserId, email },
        },
      },
      include: { roles: { include: { role: true } } },
    })

    return user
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
