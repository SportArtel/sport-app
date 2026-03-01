import type { FastifyInstance, RouteHandlerMethod } from 'fastify'
import { requireAuth, requireRole } from '../../common/auth/guards.js'
import { CreateTournamentBodySchema, PatchTournamentBodySchema, PatchTeamBodySchema } from './tournaments.schemas.js'
import {
  listTournaments, getTournament, createTournament, patchTournament, deleteTournament,
  openRegistration, closeRegistration, startTournament, finishTournament,
  getLeaderboard, getTeams, patchTeam,
} from './tournaments.controller.js'

export default async function tournamentsRoutes(app: FastifyInstance) {
  const pre = '/api/v1'

  app.get(`${pre}/tournaments`,                      { schema: { tags: ['tournaments'] }, handler: listTournaments.bind(app) as RouteHandlerMethod })
  app.get(`${pre}/tournaments/:tournamentId`,        { schema: { tags: ['tournaments'] }, handler: getTournament.bind(app) as RouteHandlerMethod })
  app.get(`${pre}/tournaments/:tournamentId/leaderboard`, { schema: { tags: ['tournaments'] }, handler: getLeaderboard.bind(app) as RouteHandlerMethod })
  app.get(`${pre}/tournaments/:tournamentId/teams`,  { schema: { tags: ['tournaments'] }, handler: getTeams.bind(app) as RouteHandlerMethod })

  app.post(`${pre}/tournaments`, {
    schema: { tags: ['tournaments'], security: [{ bearerAuth: [] }], body: CreateTournamentBodySchema },
    preHandler: requireRole('admin', 'superuser'),
    handler:    createTournament.bind(app) as RouteHandlerMethod,
  })

  app.patch(`${pre}/tournaments/:tournamentId`, {
    schema: { tags: ['tournaments'], security: [{ bearerAuth: [] }], body: PatchTournamentBodySchema },
    preHandler: requireRole('admin', 'superuser'),
    handler:    patchTournament.bind(app) as RouteHandlerMethod,
  })

  app.delete(`${pre}/tournaments/:tournamentId`, {
    schema: { tags: ['tournaments'], security: [{ bearerAuth: [] }] },
    preHandler: requireRole('admin', 'superuser'),
    handler:    deleteTournament.bind(app) as RouteHandlerMethod,
  })

  app.post(`${pre}/tournaments/:tournamentId/registration/open`, {
    schema: { tags: ['tournaments'], security: [{ bearerAuth: [] }] },
    preHandler: requireRole('admin', 'superuser'),
    handler:    openRegistration.bind(app) as RouteHandlerMethod,
  })

  app.post(`${pre}/tournaments/:tournamentId/registration/close`, {
    schema: { tags: ['tournaments'], security: [{ bearerAuth: [] }] },
    preHandler: requireRole('admin', 'superuser'),
    handler:    closeRegistration.bind(app) as RouteHandlerMethod,
  })

  app.post(`${pre}/tournaments/:tournamentId/start`, {
    schema: { tags: ['tournaments'], security: [{ bearerAuth: [] }] },
    preHandler: requireRole('admin', 'superuser'),
    handler:    startTournament.bind(app) as RouteHandlerMethod,
  })

  app.post(`${pre}/tournaments/:tournamentId/finish`, {
    schema: { tags: ['tournaments'], security: [{ bearerAuth: [] }] },
    preHandler: requireRole('admin', 'superuser'),
    handler:    finishTournament.bind(app) as RouteHandlerMethod,
  })

  app.patch(`${pre}/tournaments/:tournamentId/teams/:teamId`, {
    schema: { tags: ['tournaments'], security: [{ bearerAuth: [] }], body: PatchTeamBodySchema },
    preHandler: requireRole('admin', 'superuser'),
    handler:    patchTeam.bind(app) as RouteHandlerMethod,
  })
}
