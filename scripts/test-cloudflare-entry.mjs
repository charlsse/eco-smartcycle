import { test } from 'node:test'
import assert from 'node:assert/strict'
import { request } from 'node:http'
import { randomUUID } from 'node:crypto'
import { createResidentEntry } from './resident-entry.mjs'
import { quickTunnelOrigin } from './cloudflare-url.mjs'

test('accepts only an actual HTTPS Quick Tunnel origin from agent output', () => {
  const origin = `https://${randomUUID()}.trycloudflare.com`
  assert.equal(quickTunnelOrigin(`Tunnel URL: ${origin}\n`), origin)
  for (const value of ['http://test.trycloudflare.com', 'https://test.trycloudflare.com.attacker.org', 'https://test.trycloudflare.com:444', 'https://test.trycloudflare.com/path', 'https://user:pass@test.trycloudflare.com']) assert.equal(quickTunnelOrigin(value), null)
})

test('entry stays closed before discovery, fixes one exact origin, and preserves private boundaries', async () => {
  const entry = createResidentEntry({ apiPort: 9 })
  await new Promise(r => entry.listen(0, '127.0.0.1', r))
  const port = entry.address().port, origin = `https://${randomUUID()}.trycloudflare.com`, host = new URL(origin).host
  function call(path, hostHeader, headers = {}, method = 'GET') {
    return new Promise((yes, no) => {
      const req = request({ hostname: '127.0.0.1', port, path, method, headers: { Host: hostHeader, ...headers } }, res => { res.resume(); res.on('end', () => yes(res.statusCode)) }); req.on('error', no); req.end()
    })
  }
  try {
    assert.equal(await call('/__resident-entry-ready', `127.0.0.1:${port}`), 200)
    assert.equal(await call('/__resident-entry-ready', host), 503)
    assert.equal(await call('/__resident-entry-ready', `127.0.0.1:${port}`, { 'x-forwarded-proto': 'https' }), 503)
    assert.equal(await call('/resident-api/session', host), 503)
    assert.equal(await call('/', host), 503)
    assert.throws(() => entry.activateOrigin('http://unsafe.example.org'))
    entry.activateOrigin(origin)
    assert.throws(() => entry.activateOrigin('https://other.example.org'))
    assert.equal(await call('/login', host), 200)
    assert.equal(await call('/login', 'old-origin.example.org'), 421)
    assert.equal(await call('/login', host, { 'x-forwarded-proto': 'http' }), 403)
    assert.equal(await call('/resident-api/logout', host, { Origin: 'https://evil.example.org' }, 'POST'), 403)
    for (const path of ['/__resident-entry-ready', '/device-api/readiness', '/local-api', '/api/v1/events', '/.env', '/metrics', '/gateway', '/src/main.tsx']) assert.equal(await call(path, host), 404)
  } finally { await new Promise(r => entry.close(r)) }
})
