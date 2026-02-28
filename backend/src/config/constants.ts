export const COOKIE_REFRESH_TOKEN = 'refresh_token'
export const COOKIE_OAUTH_STATE   = 'oauth_state'

export const OAUTH_STATE_TTL_SEC  = 600   // 10 min

export const ROLES = {
  USER:      'user',
  ADMIN:     'admin',
  SUPERUSER: 'superuser',
} as const

export type RoleName = (typeof ROLES)[keyof typeof ROLES]
