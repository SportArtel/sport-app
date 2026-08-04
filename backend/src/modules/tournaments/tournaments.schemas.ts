export const TournamentSummarySchema = {
  type: 'object',
  properties: {
    id:           { type: 'number' },
    title:        { type: 'string' },
    status:       { type: 'string' },
    exerciseId:   { type: 'number' },
    scoringMethod:{ type: 'string' },
    startAt:      { type: 'string' },
    endAt:        { type: 'string' },
  },
} as const

export const TeamSchema = {
  type: 'object',
  properties: {
    id:           { type: 'number' },
    name:         { type: 'string' },
    ordinal:      { type: 'number' },
    membersCount: { type: 'number' },
  },
} as const

export const TournamentDetailSchema = {
  type: 'object',
  properties: {
    id:                { type: 'number' },
    title:             { type: 'string' },
    description:       { type: ['string', 'null'] },
    status:            { type: 'string' },
    exercise:          { type: 'object', properties: { id: { type: 'number' }, name: { type: 'string' } } },
    scoringMethod:     { type: 'string' },
    startAt:           { type: 'string' },
    endAt:             { type: 'string' },
    submissionOpenAt:  { type: 'string' },
    submissionCloseAt: { type: 'string' },
    teams:             { type: 'array', items: TeamSchema },
  },
} as const

export const CreateTournamentBodySchema = {
  type: 'object',
  required: ['title', 'exerciseId', 'startAt', 'endAt', 'submissionOpenAt', 'submissionCloseAt', 'teams'],
  properties: {
    title:             { type: 'string', minLength: 1, maxLength: 200 },
    description:       { type: 'string' },
    exerciseId:        { type: 'number' },
    startAt:           { type: 'string', format: 'date-time' },
    endAt:             { type: 'string', format: 'date-time' },
    submissionOpenAt:  { type: 'string', format: 'date-time' },
    submissionCloseAt: { type: 'string', format: 'date-time' },
    scoringMethod:     { type: 'string', enum: ['DEVIATION_SUM', 'DEVIATION_AVG', 'SUM', 'AVERAGE'] },
    teams: {
      type: 'array',
      minItems: 2,
      maxItems: 2,
      items: { type: 'object', required: ['name'], properties: { name: { type: 'string', minLength: 1, maxLength: 64 } } },
    },
  },
  additionalProperties: false,
} as const

export const PatchTournamentBodySchema = {
  type: 'object',
  properties: {
    title:             { type: 'string', minLength: 1, maxLength: 200 },
    description:       { type: 'string' },
    exerciseId:        { type: 'number' },
    startAt:           { type: 'string', format: 'date-time' },
    endAt:             { type: 'string', format: 'date-time' },
    submissionOpenAt:  { type: 'string', format: 'date-time' },
    submissionCloseAt: { type: 'string', format: 'date-time' },
    scoringMethod:     { type: 'string', enum: ['DEVIATION_SUM', 'DEVIATION_AVG', 'SUM', 'AVERAGE'] },
    status:            { type: 'string', enum: ['draft', 'upcoming', 'active', 'finished'] },
  },
  additionalProperties: false,
} as const

export const PatchTeamBodySchema = {
  type: 'object',
  required: ['name'],
  properties: {
    name: { type: 'string', minLength: 1, maxLength: 64 },
  },
  additionalProperties: false,
} as const

export const LeaderboardItemSchema = {
  type: 'object',
  properties: {
    user:             { type: 'object', properties: { id: { type: 'number' }, displayName: { type: 'string' } } },
    teamId:           { type: 'number' },
    repetitions:      { type: 'number' },
    finalRepetitions: { type: 'number' },
    resultId:         { type: 'number' },
  },
} as const
