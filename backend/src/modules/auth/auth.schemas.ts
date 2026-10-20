// JSON Schema definitions for Fastify route validation & Swagger docs

export const OAuthStartQuerySchema = {
  type: 'object',
  properties: {
    redirect_uri: { type: 'string' },
    state:        { type: 'string' },
    // 'app' — вход начат в android-приложении, и возвращать человека надо туда же.
    client:       { type: 'string' },
    // Отпечаток секрета приложения (PKCE): по нему отдаётся код входа.
    challenge:    { type: 'string' },
  },
} as const

export const OAuthCallbackQuerySchema = {
  type: 'object',
  properties: {
    code:  { type: 'string' },
    state: { type: 'string' },
  },
} as const

// Telegram Login Widget sends these query params on callback
export const TelegramCallbackQuerySchema = {
  type: 'object',
  required: ['id', 'hash'],
  properties: {
    id:         { type: 'string' },
    first_name: { type: 'string' },
    last_name:  { type: 'string' },
    username:   { type: 'string' },
    photo_url:  { type: 'string' },
    auth_date:  { type: 'string' },
    hash:       { type: 'string' },
  },
} as const

export const AuthTokenResponseSchema = {
  type: 'object',
  properties: {
    accessToken:  { type: 'string' },
    expiresInSec: { type: 'number' },
    user: {
      type: 'object',
      properties: {
        id:          { type: 'number' },
        role:        { type: 'string' },
        deletedAt:   { type: ['string', 'null'] },
        displayName: { type: 'string' },
        avatarUrl:   { type: ['string', 'null'] },
      },
    },
  },
} as const

export const RefreshResponseSchema = {
  type: 'object',
  properties: {
    accessToken:  { type: 'string' },
    expiresInSec: { type: 'number' },
  },
} as const

export const HandoffBodySchema = {
  type: 'object',
  required: ['code', 'verifier'],
  properties: {
    code:     { type: 'string', minLength: 1, maxLength: 128 },
    verifier: { type: 'string', minLength: 43, maxLength: 128 },
  },
} as const

// Поля читает android-приложение: не переименовывать и не удалять (см. docs/android.md).
export const HandoffResponseSchema = {
  type: 'object',
  properties: {
    accessToken:  { type: 'string' },
    refreshToken: { type: 'string' },
    expiresInSec: { type: 'number' },
    hint:         { type: 'string' },
  },
} as const
