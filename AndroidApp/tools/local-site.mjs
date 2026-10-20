// Локальный «сайт» для проверки приложения на эмуляторе — без Telegram, Google и прода.
//
// Вход в приложении идёт через страницу сайта и виджет Telegram, а виджет с локальным сервером не
// работает. Здесь вместо него — тестовая страница: кнопка ведёт на колбэк телеграма, подписанный
// тестовым токеном бота, ровно как после виджета. Всё остальное проксируется на локальный бэкенд.
//
//   1. Бэкенд — на тестовой базе и с тестовым ботом:
//        DATABASE_URL=… PORT=3101 TELEGRAM_BOT_TOKEN=123456:test-token TELEGRAM_BOT_USERNAME=test_bot \
//        FRONTEND_URL=http://10.0.2.2:3101 npx tsx src/server.ts
//   2. node tools/local-site.mjs              (порт 3102)
//   3. ./gradlew installDebug -Psportapp.siteUrl=http://10.0.2.2:3102
//
// /auth            — страница входа: «Войти как …» проводит настоящий путь входа из приложения;
// /api, /uploads   — прокси на бэкенд;
// остальное        — собранный фронт (FrontendServer/dist), если он есть: так видна, например, /app.
//
// DROP_FLAG=<файл>: пока файл есть, ответ на отправку подхода теряется — бэкенд подход записывает,
// а соединение с телефоном рвётся. Так проверяется, что приложение не заводит дубль.
import http from 'node:http'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const BACKEND_PORT = Number(process.env.BACKEND_PORT ?? 3101)
const PORT = Number(process.env.PORT ?? 3102)
const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN ?? '123456:test-token'
const DROP_FLAG = process.env.DROP_FLAG
const DIST = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../FrontendServer/dist')

async function loginPage(url, res) {
  const challenge = url.searchParams.get('challenge') ?? ''
  const start = await (await fetch(`http://127.0.0.1:${BACKEND_PORT}/api/v1/auth/oauth/telegram/start?client=app&challenge=${challenge}`)).json()
  const tgId = url.searchParams.get('tg') ?? '777000333'
  const data = { id: tgId, first_name: 'Тест', last_name: tgId, username: `test_${tgId}`, auth_date: String(Math.floor(Date.now() / 1000)) }
  const check = Object.keys(data).sort().map((k) => `${k}=${data[k]}`).join('\n')
  const secret = crypto.createHash('sha256').update(BOT_TOKEN).digest()
  const hash = crypto.createHmac('sha256', secret).update(check).digest('hex')
  const href = `/api/v1/auth/oauth/telegram/callback?${new URLSearchParams({ ...data, hash, state: start.state })}`
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
  res.end(`<!doctype html><meta name="viewport" content="width=device-width">
<body style="font-family:sans-serif;padding:24px;background:#fafafa">
<h2>Тестовая страница входа</h2><p>provider=${url.searchParams.get('provider')}</p>
<a href="${href}" style="display:block;padding:18px;background:#0284c7;color:#fff;border-radius:8px;text-align:center;text-decoration:none;font-size:20px">Войти как Тест ${tgId}</a>
</body>`)
}

function staticFile(url, res) {
  const file = path.join(DIST, url.pathname === '/' ? 'index.html' : url.pathname)
  const known = file.startsWith(DIST) && fs.existsSync(file) && fs.statSync(file).isFile()
  const fallback = path.join(DIST, 'index.html')
  if (!known && !fs.existsSync(fallback)) {
    res.writeHead(404)
    res.end('FrontendServer/dist нет — соберите фронт: npm run build')
    return
  }
  const types = { '.js': 'application/javascript', '.css': 'text/css', '.html': 'text/html; charset=utf-8', '.svg': 'image/svg+xml' }
  res.writeHead(200, { 'Content-Type': known ? (types[path.extname(file)] ?? 'application/octet-stream') : 'text/html; charset=utf-8' })
  res.end(fs.readFileSync(known ? file : fallback))
}

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://local')
  if (url.pathname === '/auth') {
    loginPage(url, res).catch((e) => { res.writeHead(500); res.end(String(e)) })
    return
  }
  if (!url.pathname.startsWith('/api/') && !url.pathname.startsWith('/uploads/')) {
    staticFile(url, res)
    return
  }
  const drop = req.method === 'POST' && url.pathname === '/api/v1/me/workouts' && DROP_FLAG && fs.existsSync(DROP_FLAG)
  const upstream = http.request(
    { host: '127.0.0.1', port: BACKEND_PORT, method: req.method, path: req.url, headers: req.headers },
    (up) => {
      if (drop) {
        fs.unlinkSync(DROP_FLAG)
        up.resume()
        up.on('end', () => { console.log(`ответ ${up.statusCode} на отправку подхода потерян`); req.socket.destroy() })
        return
      }
      res.writeHead(up.statusCode ?? 502, up.headers)
      up.pipe(res)
    },
  )
  upstream.on('error', () => res.destroy())
  req.pipe(upstream)
}).listen(PORT, '127.0.0.1', () => console.log(`local site on :${PORT} → backend :${BACKEND_PORT}`))
