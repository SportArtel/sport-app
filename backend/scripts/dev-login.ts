/**
 * Выдаёт refresh-токен для локального входа под существующим пользователем.
 *
 * Вход в приложение только через Google и Telegram, а локально провайдеры не настроены —
 * без этого на копии базы не под кем зайти. Скрипт делает ровно то же, что делает боевой
 * OAuth-колбэк после успешной авторизации: кладёт в базу хеш токена, а сырой токен
 * отдаёт для установки в cookie.
 *
 *   npx tsx --env-file=.env scripts/dev-login.ts --list
 *   npx tsx --env-file=.env scripts/dev-login.ts --user 5
 *
 * Отказывается работать при NODE_ENV=production.
 */
import crypto from 'node:crypto'
import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

const COOKIE_NAME = 'refresh_token'
const COOKIE_PATH = '/api/v1/auth'
const TTL_SEC = 60 * 60 * 24 * 30

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`)
  return i === -1 ? undefined : process.argv[i + 1]
}

async function main() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('dev-login нельзя запускать в production')
  }

  if (process.argv.includes('--list')) {
    const users = await prisma.user.findMany({
      where:   { status: 'active' },
      select:  { id: true, fullName: true, roles: { select: { role: { select: { name: true } } } } },
      orderBy: { id: 'asc' },
    })
    for (const u of users) {
      const roles = u.roles.map((r) => r.role.name).join(',') || 'user'
      console.log(`  #${String(u.id).padStart(3)}  ${u.fullName.padEnd(24)} ${roles}`)
    }
    return
  }

  const userId = Number(arg('user'))
  if (!Number.isInteger(userId)) throw new Error('Укажите --user <id> или --list')

  const user = await prisma.user.findUnique({ where: { id: userId } })
  if (!user) throw new Error(`Пользователь ${userId} не найден`)

  const raw = crypto.randomBytes(40).toString('hex')
  await prisma.refreshToken.create({
    data: {
      userId,
      tokenHash: crypto.createHash('sha256').update(raw).digest('hex'),
      expiresAt: new Date(Date.now() + TTL_SEC * 1000),
      userAgent: 'dev-login',
      ip:        null,
    },
  })

  console.log(`\nВход под: #${user.id} ${user.fullName}\n`)
  console.log('Откройте http://localhost:3000, затем в консоли браузера (F12) выполните:\n')
  // Уводим на /tournaments, а не reload: страница /auth не проверяет авторизацию
  // и всегда рисует кнопки провайдеров, из-за чего успешный вход выглядит как неудачный.
  console.log(`document.cookie = "${COOKIE_NAME}=${raw}; path=${COOKIE_PATH}; max-age=${TTL_SEC}"; location.href = "/tournaments"`)
  console.log()
  console.log('Firefox при первой вставке в консоль требует набрать руками: allow pasting')
  console.log()
}

main()
  .catch((e) => {
    console.error(`\n${e instanceof Error ? e.message : e}`)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
