// JSON Schema definitions for Fastify route validation & Swagger docs

export const PatchMeBodySchema = {
  type: 'object',
  properties: {
    displayName: { type: 'string', minLength: 1, maxLength: 64 },
    avatarUrl:   { type: 'string', maxLength: 2048 },
    city:        { type: 'string', maxLength: 128 },
    age:         { type: 'number', minimum: 5, maximum: 120 },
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
    rating:      { type: ['number', 'null'] },
    createdAt:   { type: 'string' },
  },
} as const

export const PublicUserProfileResponseSchema = {
  type: 'object',
  properties: {
    id:          { type: 'number' },
    displayName: { type: 'string' },
    avatarUrl:   { type: ['string', 'null'] },
    rating:      { type: ['number', 'null'] },
  },
} as const

export const DeleteMeResponseSchema = {
  type: 'object',
  properties: {
    status: { type: 'string' },
  },
} as const
