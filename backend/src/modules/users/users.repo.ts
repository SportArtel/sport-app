import type { PrismaClient } from '@prisma/client'

export type UserRow = {
  id:          number
  fullName:    string
  avatarUrl:   string | null
  telegramUsername: string | null
  telegramNotifyChatId: string | null
  city:        string | null
  age:         number | null
  rating:      number | null
  status:      string
  bannedAt:    Date | null
  banReason:   string | null
  createdAt:   Date
  deletedAt:   Date | null
  roles:       { role: { name: string } }[]
}

// ---------------------------------------------------------------------------
// Lookups
// ---------------------------------------------------------------------------

export async function findUserById(
  prisma: PrismaClient,
  id: number,
): Promise<UserRow | null> {
  return prisma.user.findUnique({
    where: { id },
    include: { roles: { include: { role: true } } },
  }) as Promise<UserRow | null>
}

// ---------------------------------------------------------------------------
// Self-profile update (PATCH /me)
// ---------------------------------------------------------------------------

export async function updateUser(
  prisma: PrismaClient,
  id: number,
  data: { fullName?: string; avatarUrl?: string; city?: string | null; age?: number | null; telegramUsername?: string | null },
): Promise<UserRow> {
  return prisma.user.update({
    where: { id },
    data,
    include: { roles: { include: { role: true } } },
  }) as Promise<UserRow>
}

// ---------------------------------------------------------------------------
// Self soft-delete (DELETE /me)
// ---------------------------------------------------------------------------

export async function softDeleteUser(
  prisma: PrismaClient,
  id: number,
): Promise<void> {
  await prisma.user.update({
    where: { id },
    data:  { deletedAt: new Date(), status: 'deleted' },
  })
}
