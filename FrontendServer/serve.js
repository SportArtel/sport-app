import { createServer } from 'node:http'
import { readFileSync, existsSync } from 'node:fs'
import { join, extname } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = fileURLToPath(new URL('.', import.meta.url))
const DIST = join(__dirname, 'dist')
const PORT = parseInt(process.env.PORT || '3000', 10)

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js':   'application/javascript; charset=utf-8',
  '.css':  'text/css; charset=utf-8',
  '.json': 'application/json',
  '.png':  'image/png',
  '.jpg':  'image/jpeg',
  '.svg':  'image/svg+xml',
  '.ico':  'image/x-icon',
  '.woff': 'font/woff',
  '.woff2':'font/woff2',
}

const indexHtml = readFileSync(join(DIST, 'index.html'))

createServer((req, res) => {
  const url = req.url?.split('?')[0] ?? '/'
  const filePath = join(DIST, url)

  if (url !== '/' && existsSync(filePath) && !filePath.endsWith('/')) {
    const ext = extname(filePath)
    const mime = MIME[ext] ?? 'application/octet-stream'
    const isAsset = url.startsWith('/assets/')
    res.writeHead(200, {
      'Content-Type': mime,
      ...(isAsset ? { 'Cache-Control': 'public, max-age=31536000, immutable' } : {}),
    })
    res.end(readFileSync(filePath))
    return
  }

  // SPA fallback
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
  res.end(indexHtml)
}).listen(PORT, '0.0.0.0', () => {
  console.log(`Frontend serving on :${PORT}`)
})
