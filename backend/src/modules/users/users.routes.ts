import type { FastifyInstance, RouteHandlerMethod } from 'fastify'
import { requireAuth } from '../../common/auth/guards.js'
import {
  PatchMeBodySchema,
  UserProfileResponseSchema,
  PublicUserProfileResponseSchema,
  DeleteMeResponseSchema,
} from './users.schemas.js'
import {
  getMe,
  patchMe,
  uploadAvatar,
  deleteMe,
  getTopUsers,
  getUserById,
} from './users.controller.js'

export default async function usersRoutes(app: FastifyInstance) {
  const prefix = '/api/v1'

  // GET /me  (own full profile)
  app.get(`${prefix}/me`, {
    schema: {
      tags:     ['users'],
      security: [{ bearerAuth: [] }],
      response: { 200: UserProfileResponseSchema },
    },
    preHandler: requireAuth,
    handler:    getMe.bind(app),
  })

  // PATCH /me  (update own profile)
  app.patch(`${prefix}/me`, {
    schema: {
      tags:     ['users'],
      security: [{ bearerAuth: [] }],
      body:     PatchMeBodySchema,
      response: { 200: UserProfileResponseSchema },
    },
    preHandler: requireAuth,
    handler:    patchMe.bind(app) as RouteHandlerMethod,
  })

  // POST /me/avatar  (upload avatar image)
  app.post(`${prefix}/me/avatar`, {
    schema: {
      tags:     ['users'],
      security: [{ bearerAuth: [] }],
    },
    preHandler: requireAuth,
    handler:    uploadAvatar.bind(app),
  })

  // DELETE /me  (soft-delete own account)
  app.delete(`${prefix}/me`, {
    schema: {
      tags:     ['users'],
      security: [{ bearerAuth: [] }],
      response: { 202: DeleteMeResponseSchema },
    },
    preHandler: requireAuth,
    handler:    deleteMe.bind(app),
  })

  // GET /users/top  (global leaderboard by achievements)
  app.get(`${prefix}/users/top`, {
    schema: { tags: ['users'] },
    handler: getTopUsers.bind(app) as RouteHandlerMethod,
  })

  // GET /users/:userId  (public profile)
  app.get(`${prefix}/users/:userId`, {
    schema: {
      tags:     ['users'],
      security: [{ bearerAuth: [] }],
      params:   {
        type:       'object',
        properties: { userId: { type: 'string' } },
        required:   ['userId'],
      },
      response: { 200: PublicUserProfileResponseSchema },
    },
    preHandler: requireAuth,
    handler:    getUserById.bind(app) as RouteHandlerMethod,
  })
}
