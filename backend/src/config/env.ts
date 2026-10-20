const required = (key: string): string => {
  const val = process.env[key]
  if (!val) throw new Error(`Missing required env var: ${key}`)
  return val
}

const optional = (key: string, fallback: string): string =>
  process.env[key] ?? fallback

export const env = {
  NODE_ENV: optional('NODE_ENV', 'development'),
  PORT: parseInt(optional('PORT', '3001'), 10),

  DATABASE_URL: required('DATABASE_URL'),

  JWT_SECRET: optional('JWT_SECRET', 'change-me-in-production'),
  JWT_ACCESS_TTL_SEC: parseInt(optional('JWT_ACCESS_TTL_SEC', '900'), 10),
  JWT_REFRESH_TTL_SEC: parseInt(optional('JWT_REFRESH_TTL_SEC', String(60 * 60 * 24 * 30)), 10),

  GOOGLE_CLIENT_ID: optional('GOOGLE_CLIENT_ID', ''),
  GOOGLE_CLIENT_SECRET: optional('GOOGLE_CLIENT_SECRET', ''),
  GOOGLE_REDIRECT_URI: optional('GOOGLE_REDIRECT_URI', 'http://localhost:3000/api/v1/auth/oauth/google/callback'),

  TELEGRAM_BOT_TOKEN: optional('TELEGRAM_BOT_TOKEN', ''),
  TELEGRAM_BOT_USERNAME: optional('TELEGRAM_BOT_USERNAME', ''),
  // Телеграм-канал для подходов и его бот — отдельный от бота входа: тот ведёт другой
  // человек. Как завести бота и что куда вписать — docs/telegram-channel.md.
  // Канал — @имя публичного канала или числовой id закрытого. Пусто — публикация выключена.
  TELEGRAM_CHANNEL_BOT_TOKEN: optional('TELEGRAM_CHANNEL_BOT_TOKEN', ''),
  TELEGRAM_CHANNEL_ID: optional('TELEGRAM_CHANNEL_ID', ''),

  FRONTEND_URL: optional('FRONTEND_URL', 'http://localhost:3000'),

  /**
   * Куда возвращать человека, если вход начался в android-приложении.
   *
   * Собственная схема, а не адрес сайта: по ней браузер отдаёт управление обратно приложению,
   * и для этого ничего не надо подтверждать на домене. Совпадает с applicationId приложения.
   */
  APP_DEEP_LINK: optional('APP_DEEP_LINK', 'org.duckdns.sportapp://auth'),
}
