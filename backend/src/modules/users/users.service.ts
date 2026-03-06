import type { UserRow } from './users.repo.js'

// ---------------------------------------------------------------------------
// DTOs
// ---------------------------------------------------------------------------

export function toOwnProfileDto(user: UserRow, role: string) {
  return {
    id:          user.id,
    role,
    status:      user.status as string,
    displayName: user.fullName,
    avatarUrl:   user.avatarUrl,
    city:        user.city,
    age:         user.age,
    rating:      user.rating,
    createdAt:   user.createdAt.toISOString(),
  }
}

export function toPublicProfileDto(user: UserRow) {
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
    rating:      user.rating,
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
// Helpers
// ---------------------------------------------------------------------------

