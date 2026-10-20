export const ExerciseResponseSchema = {
  type: 'object',
  properties: {
    id:          { type: 'number' },
    name:        { type: 'string' },
    description: { type: ['string', 'null'] },
    rules:       { type: ['string', 'null'] },
    isActive:    { type: 'boolean' },
    // Fastify отдаёт наружу только объявленное здесь: без этой строки поле молча
    // пропадает из ответа, каким бы оно ни было в базе.
    measurement: { type: 'string', enum: ['REPS', 'MINUTES', 'FREE'] },
    createdAt:   { type: 'string' },
  },
} as const

export const ExercisesListResponseSchema = {
  type: 'object',
  properties: {
    items: { type: 'array', items: ExerciseResponseSchema },
    page:  { type: 'object', properties: { limit: { type: 'number' }, nextCursor: { type: ['string', 'null'] } } },
  },
} as const

export const CreateExerciseBodySchema = {
  type: 'object',
  required: ['name'],
  properties: {
    name:        { type: 'string', minLength: 1, maxLength: 128 },
    description: { type: 'string' },
    rules:       { type: 'string' },
    isActive:    { type: 'boolean' },
    measurement: { type: 'string', enum: ['REPS', 'MINUTES', 'FREE'] },
  },
  additionalProperties: false,
} as const

export const PatchExerciseBodySchema = {
  type: 'object',
  properties: {
    name:        { type: 'string', minLength: 1, maxLength: 128 },
    description: { type: 'string' },
    rules:       { type: 'string' },
    isActive:    { type: 'boolean' },
    measurement: { type: 'string', enum: ['REPS', 'MINUTES', 'FREE'] },
  },
  additionalProperties: false,
} as const
