import { createServer, request as httpRequest } from 'node:http'
import { readFile, realpath } from 'node:fs/promises'
import { resolve, extname, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const pages = new Set(['/', '/login', '/register', '/link', '/dashboard', '/history', '/points', '/rewards', '/profile'])
export function residentApiRoute(path, method) {
  return (method === 'GET' && (/^\/resident-api\/(session|dashboard)$/.test(path) || /^\/resident-api\/transactions\/[a-zA-Z0-9-]+$/.test(path))) ||
    (method === 'POST' && /^\/resident-api\/(otp\/(request|verify)|login|password|logout|links\/claim|redemptions)$/.test(path)) ||
    (method === 'PATCH' && path === '/resident-api/profile')
}
export function createResidentEntry({ origin = null, apiPort = 8003, dist = resolve('apps/resident-portal/dist') }) {
  function validated(value) {
    const url = new URL(value)
    if (url.protocol !== 'https:' || url.origin !== value || !/^[a-z0-9.-]+$/.test(url.hostname)) throw Error('An exact public HTTPS origin is required')
    return url
  }
  let publicUrl = origin ? validated(origin) : null
  const server = createServer(async (req, res) => {
    const deny = (status = 404) => { res.writeHead(status, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' }); res.end('Unavailable') }
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
    res.setHeader('Strict-Transport-Security', 'max-age=3600')
    if (!publicUrl) {
      // Before Quick Tunnel discovery, no portal/API route is available to public requests.
      if (req.method === 'GET' && req.url === '/__resident-entry-ready' && req.headers.host === `127.0.0.1:${req.socket.localPort}` && !req.headers['x-forwarded-proto'] && !req.headers['cf-connecting-ip']) {
        res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end('{"entryReady":true,"publicRoutesEnabled":false}'); return
      }
      return deny(503)
    }
    if (req.headers.host !== publicUrl.host) return deny(421)
    if (req.headers['x-forwarded-proto'] && req.headers['x-forwarded-proto'] !== 'https') return deny(403)
    const raw = req.url ?? ''
    // No normalization ambiguities, hidden files, encoded separators, traversal or source fallback.
    const path = raw.split('?')[0]
    if (!path.startsWith('/') || /[%\\\x00-\x20]/.test(path) || path.includes('//') || path.split('/').some(p => p === '.' || p === '..' || p.startsWith('.'))) return deny()
    const method = req.method ?? ''
    if (residentApiRoute(path, method)) {
      if (method !== 'GET' && req.headers.origin !== origin) return deny(403)
      if (method !== 'GET' && !/^application\/json(?:;|$)/i.test(req.headers['content-type'] ?? '')) return deny(415)
      const chunks = []; let size = 0
      try { for await (const chunk of req) { size += chunk.length; if (size > 16384) return deny(413); chunks.push(chunk) } } catch { return deny(400) }
      const headers = { host: publicUrl.host, accept: 'application/json', 'x-forwarded-proto': 'https', 'x-forwarded-host': publicUrl.host }
      // Forward only browser auth headers; never forward machine credentials or client-supplied proxy headers.
      for (const key of ['cookie', 'origin', 'content-type', 'x-csrf-token', 'x-xsrf-token']) if (req.headers[key]) headers[key] = req.headers[key]
      headers['content-length'] = size
      const upstream = httpRequest({ hostname: '127.0.0.1', port: apiPort, path, method, headers, timeout: 20000 }, reply => {
        res.statusCode = reply.statusCode ?? 502
        for (const key of ['content-type', 'set-cookie', 'retry-after']) if (reply.headers[key]) res.setHeader(key, reply.headers[key])
        res.setHeader('Cache-Control', 'no-store, private'); reply.pipe(res)
      })
      upstream.on('timeout', () => upstream.destroy())
      upstream.on('error', () => { if (!res.headersSent) deny(502); else res.destroy() })
      upstream.end(Buffer.concat(chunks)); return
    }
    if (!['GET', 'HEAD'].includes(method)) return deny()
    const file = pages.has(path) ? 'index.html' : /^\/assets\/[A-Za-z0-9_-]+\.(js|css|woff2?|png|svg|webp)$/.test(path) ? path.slice(1) : null
    if (!file) return deny()
    try {
      const root = await realpath(dist), target = await realpath(resolve(dist, file))
      if (!target.startsWith(root + sep)) return deny()
      const data = await readFile(target)
      const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.woff': 'font/woff' }
      res.writeHead(200, { 'Content-Type': types[extname(target)], 'Cache-Control': 'no-store' }); res.end(method === 'HEAD' ? undefined : data)
    } catch { deny() }
  })
  server.requestTimeout = 25000; server.headersTimeout = 10000
  server.activateOrigin = value => {
    if (publicUrl) throw Error('Resident origin is already fixed; restart to change it')
    publicUrl = validated(value); origin = value
  }
  return server
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const server = createResidentEntry({ origin: process.env.RESIDENT_TUNNEL_ORIGIN, apiPort: Number(process.env.RESIDENT_TUNNEL_API_PORT ?? 8003) })
  server.listen(8085, '127.0.0.1', () => console.log('Resident-only entry: 127.0.0.1:8085'))
}
