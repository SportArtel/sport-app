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
  INVALID_REDIRECT_URI:  (r: FastifyReply) => sendError(r, 400, 'INVALID_REDIRECT_URI', 'Invalid redirect_uri'),
  OAUTH_CODE_INVALID:    (r: FastifyReply) => sendError(r, 400, 'OAUTH_CODE_INVALID', 'OAuth code is missing or invalid'),
  OAUTH_EXCHANGE_FAILED: (r: FastifyReply) => sendError(r, 401, 'OAUTH_EXCHANGE_FAILED', 'Failed to exchange OAuth code'),
  USER_BANNED:           (r: FastifyReply) => sendError(r, 403, 'USER_BANNED', 'User account is banned'),
  USER_DELETED:          (r: FastifyReply) => sendError(r, 409, 'USER_DELETED', 'User account has been deleted'),
  REFRESH_INVALID:       (r: FastifyReply) => sendError(r, 401, 'REFRESH_INVALID', 'Refresh token is invalid or expired'),
  UNAUTHORIZED:          (r: FastifyReply) => sendError(r, 401, 'UNAUTHORIZED', 'Authentication required'),
  FORBIDDEN:             (r: FastifyReply) => sendError(r, 403, 'FORBIDDEN', 'Insufficient permissions'),
  TELEGRAM_SIG_INVALID:  (r: FastifyReply) => sendError(r, 400, 'TELEGRAM_SIG_INVALID', 'Telegram auth data signature is invalid'),
}
