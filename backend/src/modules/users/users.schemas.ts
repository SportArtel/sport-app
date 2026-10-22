// JSON Schema definitions for Fastify route validation & Swagger docs

export const PatchMeBodySchema = {
  type: 'object',
  properties: {
    displayName: { type: 'string', minLength: 1, maxLength: 64 },
    avatarUrl:   { type: 'string', maxLength: 2048 },
    city:        { type: 'string', maxLength: 128 },
    age:         { type: 'number', minimum: 5, maximum: 120 },
    // С запасом на ссылку вида https://t.me/…: ник из неё достаёт parseTelegramUsername.
    telegramUsername: { type: 'string', maxLength: 64 },
  },
  additionalProperties: false,
} as const

export const UserProfileResponseSchema = {
  type: 'object',
  properties: {
    id:          { type: 'number' },
    role:        { type: 'string' },
    status:      { type: 'string' },
    displayName: { type: 'string' },
    avatarUrl:   { type: ['string', 'null'] },
    city:        { type: ['string', 'null'] },
    age:         { type: ['number', 'null'] },
    telegramUsername: { type: ['string', 'null'] },
    // Пишет ли бот группы человеку о реакциях и комментариях под его постами. null —
    // публикация в Telegram выключена.
    telegramNotify: {
      type: ['object', 'null'],
      properties: {
        connected:  { type: 'boolean' },
        connectUrl: { type: ['string', 'null'] },
      },
    },
    rating:      { type: ['number', 'null'] },
    createdAt:   { type: 'string' },
  },
} as const

const MedalCountsSchema = {
  type: 'object',
  properties: {
    gold:   { type: 'number' },
    silver: { type: 'number' },
    bronze: { type: 'number' },
  },
} as const

export const PublicUserProfileResponseSchema = {
  type: 'object',
  properties: {
    id:          { type: 'number' },
    displayName: { type: 'string' },
    avatarUrl:   { type: ['string', 'null'] },
    rating:      { type: ['number', 'null'] },
    telegramUsername: { type: ['string', 'null'] },
    // Вложенные поля перечислены целиком: Fastify отдаёт наружу только объявленное.
    awards: {
      type: ['object', 'null'],
      properties: {
        absolute:        MedalCountsSchema,
        progress:        MedalCountsSchema,
        teamCup:         { type: 'number' },
        teamCupProgress: { type: 'number' },
        clubCup:         { type: 'number' },
      },
    },
  },
} as const

export const DeleteMeResponseSchema = {
  type: 'object',
  properties: {
    status: { type: 'string' },
  },
} as const
