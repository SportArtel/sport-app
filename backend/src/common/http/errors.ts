import type { FastifyReply } from 'fastify'

export function sendError(
  reply: FastifyReply,
  status: number,
  code: string,
  detail: string,
) {
  return reply.status(status).send({ status, code, detail })
}

export const Errors = {
  INVALID_PROVIDER:      (r: FastifyReply) => sendError(r, 400, 'INVALID_PROVIDER', 'Unsupported OAuth provider'),
  OAUTH_PROVIDER_NOT_CONFIGURED: (r: FastifyReply) => sendError(r, 503, 'OAUTH_PROVIDER_NOT_CONFIGURED', 'OAuth provider is not configured'),
  INVALID_REDIRECT_URI:  (r: FastifyReply) => sendError(r, 400, 'INVALID_REDIRECT_URI', 'Invalid redirect_uri'),
  OAUTH_CODE_INVALID:    (r: FastifyReply) => sendError(r, 400, 'OAUTH_CODE_INVALID', 'OAuth code is missing or invalid'),
  OAUTH_EXCHANGE_FAILED: (r: FastifyReply) => sendError(r, 401, 'OAUTH_EXCHANGE_FAILED', 'Failed to exchange OAuth code'),
  USER_BANNED:           (r: FastifyReply) => sendError(r, 403, 'USER_BANNED', 'User account is banned'),
  USER_DELETED:          (r: FastifyReply) => sendError(r, 409, 'USER_DELETED', 'User account has been deleted'),
  REFRESH_INVALID:       (r: FastifyReply) => sendError(r, 401, 'REFRESH_INVALID', 'Refresh token is invalid or expired'),
  HANDOFF_INVALID:       (r: FastifyReply) => sendError(r, 400, 'HANDOFF_INVALID', 'Код входа недействителен или истёк — войдите ещё раз'),
  APP_NOT_PUBLISHED:     (r: FastifyReply) => sendError(r, 404, 'APP_NOT_PUBLISHED', 'Приложение ещё не выложено'),
  UNAUTHORIZED:          (r: FastifyReply) => sendError(r, 401, 'UNAUTHORIZED', 'Authentication required'),
  FORBIDDEN:             (r: FastifyReply) => sendError(r, 403, 'FORBIDDEN', 'Insufficient permissions'),
  TELEGRAM_SIG_INVALID:  (r: FastifyReply) => sendError(r, 400, 'TELEGRAM_SIG_INVALID', 'Telegram auth data signature is invalid'),
  USER_NOT_FOUND:            (r: FastifyReply) => sendError(r, 404, 'USER_NOT_FOUND', 'User not found'),
  VALIDATION_ERROR:          (r: FastifyReply, detail: string) => sendError(r, 400, 'VALIDATION_ERROR', detail),
  // Exercises
  EXERCISE_NOT_FOUND:        (r: FastifyReply) => sendError(r, 404, 'EXERCISE_NOT_FOUND', 'Exercise not found'),
  WORKOUT_NOT_FOUND:         (r: FastifyReply) => sendError(r, 404, 'WORKOUT_NOT_FOUND', 'Подход не найден'),
  WEEK_CLOSED:               (r: FastifyReply, detail: string) => sendError(r, 409, 'WEEK_CLOSED', detail),
  VIDEO_REQUIRED:            (r: FastifyReply) => sendError(r, 400, 'VIDEO_REQUIRED', 'К каждому подходу нужно приложить видео'),
  EXERCISE_NAME_TAKEN:       (r: FastifyReply) => sendError(r, 409, 'EXERCISE_NAME_TAKEN', 'Exercise name already exists'),
  // Tournaments
  TOURNAMENT_NOT_FOUND:      (r: FastifyReply) => sendError(r, 404, 'TOURNAMENT_NOT_FOUND', 'Tournament not found'),
  TOURNAMENT_IMMUTABLE:      (r: FastifyReply) => sendError(r, 409, 'TOURNAMENT_IMMUTABLE', 'Tournament cannot be modified in its current status'),
  TOURNAMENT_NOT_DRAFT:      (r: FastifyReply) => sendError(r, 409, 'TOURNAMENT_NOT_DRAFT', 'Only draft tournaments can be deleted'),
  INVALID_STATUS_TRANSITION: (r: FastifyReply) => sendError(r, 409, 'INVALID_STATUS_TRANSITION', 'Invalid tournament status transition'),
  START_TIME_NOT_REACHED:    (r: FastifyReply) => sendError(r, 409, 'START_TIME_NOT_REACHED', 'Tournament start time has not been reached'),
  END_TIME_NOT_REACHED:      (r: FastifyReply) => sendError(r, 409, 'END_TIME_NOT_REACHED', 'Tournament end time has not been reached'),
  TEAM_NOT_FOUND:            (r: FastifyReply) => sendError(r, 404, 'TEAM_NOT_FOUND', 'Team not found'),
  CLUB_NOT_FOUND:            (r: FastifyReply) => sendError(r, 404, 'CLUB_NOT_FOUND', 'Клуб не найден'),
  CLUB_NAME_TAKEN:           (r: FastifyReply) => sendError(r, 409, 'CLUB_NAME_TAKEN', 'Клуб с таким названием уже есть'),
  CLUB_CLOSED:               (r: FastifyReply) => sendError(r, 409, 'CLUB_CLOSED', 'Клуб закрыт для вступления'),
  SCHEDULE_NOT_FOUND:        (r: FastifyReply) => sendError(r, 404, 'SCHEDULE_NOT_FOUND', 'Tournament schedule not found'),
  TEAM_IMMUTABLE:            (r: FastifyReply) => sendError(r, 409, 'TEAM_IMMUTABLE_AFTER_START', 'Team cannot be modified after tournament starts'),
  // Participations
  TOURNAMENT_NOT_OPEN:       (r: FastifyReply) => sendError(r, 409, 'TOURNAMENT_NOT_OPEN', 'Tournament is not open for registration'),
  ALREADY_PARTICIPATING:     (r: FastifyReply) => sendError(r, 409, 'ALREADY_PARTICIPATING', 'Already participating in this tournament'),
  NOT_PARTICIPATING:         (r: FastifyReply) => sendError(r, 404, 'NOT_PARTICIPATING', 'Not participating in this tournament'),
  PARTICIPATION_NOT_FOUND:   (r: FastifyReply) => sendError(r, 404, 'PARTICIPATION_NOT_FOUND', 'Participation not found'),
  CANNOT_LEAVE:              (r: FastifyReply) => sendError(r, 409, 'CANNOT_LEAVE_AFTER_START', 'Cannot leave after tournament has started'),
  CANNOT_SWITCH:             (r: FastifyReply) => sendError(r, 409, 'CANNOT_SWITCH_AFTER_START', 'Cannot switch team after tournament has started'),
  REGISTRATION_NOT_REQUIRED: (r: FastifyReply) => sendError(r, 409, 'REGISTRATION_NOT_REQUIRED', 'Tournaments no longer require registration: submit a result and a team is assigned automatically'),
  PARTICIPATION_IMMUTABLE:   (r: FastifyReply) => sendError(r, 409, 'PARTICIPATION_IMMUTABLE', 'Team assignment is final: it cannot be changed or withdrawn'),
  TOURNAMENT_NOT_ACTIVE:     (r: FastifyReply) => sendError(r, 409, 'TOURNAMENT_NOT_ACTIVE', 'Tournament is not accepting results right now'),
  // Results
  TOURNAMENTS_RETIRED:       (r: FastifyReply) => sendError(r, 410, 'TOURNAMENTS_RETIRED', 'Турниры больше не проводятся: записывайте подходы, соревнование недели считается автоматически'),
  RESULT_NOT_FOUND:          (r: FastifyReply) => sendError(r, 404, 'RESULT_NOT_FOUND', 'Result not found'),
  RESULT_ALREADY_SUBMITTED:  (r: FastifyReply) => sendError(r, 409, 'RESULT_ALREADY_SUBMITTED', 'Result already submitted'),
  NOT_AN_IMPROVEMENT:        (r: FastifyReply, current: number) => sendError(r, 409, 'NOT_AN_IMPROVEMENT', `Результат можно только улучшить: сейчас засчитано ${current}`),
  RESULT_ADJUSTED:           (r: FastifyReply) => sendError(r, 409, 'RESULT_ADJUSTED', 'Результат исправлен администратором, изменить его может только он'),
  SUBMISSION_WINDOW_CLOSED:  (r: FastifyReply) => sendError(r, 409, 'SUBMISSION_WINDOW_CLOSED', 'Submission window is closed'),
  FINAL_EXCEEDS_ORIGINAL:    (r: FastifyReply) => sendError(r, 400, 'FINAL_EXCEEDS_ORIGINAL', 'finalRepetitions cannot exceed repetitions'),
  TOURNAMENT_FINISHED:       (r: FastifyReply) => sendError(r, 409, 'TOURNAMENT_FINISHED_IMMUTABLE', 'Tournament is finished and immutable'),
  // Votes
  CANNOT_VOTE_OWN:           (r: FastifyReply) => sendError(r, 409, 'CANNOT_VOTE_OWN_RESULT', 'Cannot vote on your own result'),
  // Reports
  REPORT_NOT_FOUND:          (r: FastifyReply) => sendError(r, 404, 'REPORT_NOT_FOUND', 'Report not found'),
  COMMENT_NOT_FOUND:         (r: FastifyReply) => sendError(r, 404, 'COMMENT_NOT_FOUND', 'Комментарий не найден'),
  CLUB_REQUEST_NOT_FOUND:    (r: FastifyReply) => sendError(r, 404, 'CLUB_REQUEST_NOT_FOUND', 'Заявка не найдена'),
  CLUB_REQUEST_EXISTS:       (r: FastifyReply) => sendError(r, 409, 'CLUB_REQUEST_EXISTS', 'У вас уже есть заявка на рассмотрении'),
  REPORT_ALREADY_EXISTS:     (r: FastifyReply) => sendError(r, 409, 'REPORT_ALREADY_EXISTS', 'Active report already exists'),
  REPORT_ALREADY_REVIEWED:   (r: FastifyReply) => sendError(r, 409, 'REPORT_ALREADY_REVIEWED', 'Report has already been reviewed'),
}
