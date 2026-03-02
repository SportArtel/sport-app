const required = (key: string): string => {
  const val = process.env[key]
  if (!val) throw new Error(`Missing required env var: ${key}`)
  return val
}

const optional = (key: string, fallback: string): string =>
  process.env[key] ?? fallback

export const env = {
  NODE_ENV: optional('NODE_ENV', 'development'),
  PORT: parseInt(optional('PORT', '3000'), 10),

  DATABASE_URL: required('DATABASE_URL'),

  JWT_SECRET: optional('JWT_SECRET', 'change-me-in-production'),
  JWT_ACCESS_TTL_SEC: parseInt(optional('JWT_ACCESS_TTL_SEC', '900'), 10),
  JWT_REFRESH_TTL_SEC: parseInt(optional('JWT_REFRESH_TTL_SEC', String(60 * 60 * 24 * 30)), 10),

  GOOGLE_CLIENT_ID: optional('GOOGLE_CLIENT_ID', '636277233614-j9b0tjd056ah4a9h66palfs7h2i92kn8.apps.googleusercontent.com'),
  GOOGLE_CLIENT_SECRET: optional('GOOGLE_CLIENT_SECRET', '***REMOVED***'),
  GOOGLE_REDIRECT_URI: optional('GOOGLE_REDIRECT_URI', 'http://localhost:3000/api/v1/auth/oauth/google/callback'),

  TELEGRAM_BOT_TOKEN: optional('TELEGRAM_BOT_TOKEN', ''),
  TELEGRAM_BOT_USERNAME: optional('TELEGRAM_BOT_USERNAME', ''),

  FRONTEND_URL: optional('FRONTEND_URL', 'http://localhost:5173'),
}
