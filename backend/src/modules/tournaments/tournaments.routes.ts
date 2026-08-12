import type { FastifyInstance, RouteHandlerMethod } from 'fastify'
import { listTournaments, getTournament, getLeaderboard, getTeams } from './tournaments.controller.js'

/**
 * Турниры — только чтение: это архив.
 *
 * Турниры заменены недельным соревнованием (v3). Все семнадцать существующих завершены,
 * новых не бывает, поэтому ручки создания, публикации, старта, завершения и правки команд
 * убраны: они не могли произвести ничего, кроме турнира, который никто не увидит, — зато
 * оставались доступными и требовали внимания при каждой правке соседнего кода.
 *
 * Само прошлое остаётся: люди ходят в архив смотреть свои турниры, из результатов считаются
 * уровни и личные рекорды, а медали за турниры висят в профилях.
 */
export default async function tournamentsRoutes(app: FastifyInstance) {
  const pre = '/api/v1'

  app.get(`${pre}/tournaments`,                           { schema: { tags: ['tournaments'] }, handler: listTournaments.bind(app) as RouteHandlerMethod })
  app.get(`${pre}/tournaments/:tournamentId`,             { schema: { tags: ['tournaments'] }, handler: getTournament.bind(app) as RouteHandlerMethod })
  app.get(`${pre}/tournaments/:tournamentId/leaderboard`, { schema: { tags: ['tournaments'] }, handler: getLeaderboard.bind(app) as RouteHandlerMethod })
  app.get(`${pre}/tournaments/:tournamentId/teams`,       { schema: { tags: ['tournaments'] }, handler: getTeams.bind(app) as RouteHandlerMethod })
}
