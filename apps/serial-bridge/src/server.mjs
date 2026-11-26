import { createServer } from 'node:http'
import { createHash, timingSafeEqual } from 'node:crypto'
import { strictJson } from './protocol.mjs'

export function createControlServer(gateway, token) {
  if (typeof token !== 'string' || token.length < 32 || /\s/.test(token)) throw Error('private_gateway_token_required')
  const expected = createHash('sha256').update('Bearer ' + token).digest()
  return createServer(async (req, res) => {
    const reply = (status, value) => { res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(value)) }
    if (req.headers.host !== `127.0.0.1:${res.socket.localPort}` || req.headers.origin || req.headers['sec-fetch-site'] === 'cross-site') return reply(403, { error: 'private_loopback_only' })
    if (!timingSafeEqual(expected, createHash('sha256').update(req.headers.authorization ?? '').digest())) return reply(401, { error: 'unauthorized' })
    req.setTimeout(2000, () => req.destroy())
    try {
      gateway.tick()
      if (req.method === 'GET' && req.url === '/v1/status') return reply(200, gateway.status())
      const match = req.url?.match(/^\/v1\/events\?after=(0|[1-9][0-9]{0,12})$/)
      if (req.method === 'GET' && match) {
        const after = Number(match[1]); if (after > gateway.journal.cursor()) return reply(409, { error: 'journal_cursor_ahead' })
        return reply(200, { events: gateway.journal.events(after) })
      }
      if (req.method !== 'POST' || req.url !== '/v1/commands') return reply(404, { error: 'not_found' })
      if (req.headers['content-type'] !== 'application/json' || req.headers['transfer-encoding']) return reply(415, { error: 'json_required' })
      let size = 0; const chunks = []
      for await (const chunk of req) { size += chunk.length; if (size > 4096) return reply(413, { error: 'body_limit' }); chunks.push(chunk) }
      return reply(200, gateway.command(strictJson(Buffer.concat(chunks).toString('utf8'))))
    } catch { if (!res.destroyed && !res.headersSent) reply(422, { error: 'invalid_or_inhibited_operation' }) }
  })
}
