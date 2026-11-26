import { readFileSync, writeFileSync, copyFileSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'

const url = new URL(process.argv[2] || 'invalid:')
if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || url.pathname !== '/' || !url.hostname.endsWith('.onrender.com')) throw Error('Usage: node scripts/connect-render.mjs https://YOUR-SERVICE.onrender.com')
const parse = text => Object.fromEntries(text.split(/\r?\n/).filter(line => /^[A-Z_]+=/.test(line)).map(line => { const at = line.indexOf('='); return [line.slice(0, at), line.slice(at + 1).replace(/^["']|["']$/g, '')] }))
const path = resolve('apps/local-api/.env'), text = readFileSync(path, 'utf8'), env = parse(text)
const token = readFileSync(env.CENTRAL_DEVICE_TOKEN_FILE, 'utf8').trim()
const health = await fetch(url.origin + '/resident-api/session', { redirect: 'error', signal: AbortSignal.timeout(15000) })
if (!health.ok || !(await health.json()).csrfToken) throw Error('Hosted resident health check failed; local settings unchanged')
const ready = await fetch(url.origin + '/device-api/readiness', { headers: { 'X-Device-Id': env.CENTRAL_DEVICE_ID, Authorization: 'Bearer ' + token, Accept: 'application/json' }, redirect: 'error', signal: AbortSignal.timeout(15000) })
if (!ready.ok || !(await ready.json()).ready) throw Error('Hosted device authentication failed; local settings unchanged')
function update(path, text, values) {
  if (existsSync(path)) copyFileSync(path, path + '.before-render-' + Date.now())
  for (const [key, value] of Object.entries(values)) {
    const expression = new RegExp('^' + key + '=.*$', 'm')
    text = expression.test(text) ? text.replace(expression, key + '=' + value) : text.trimEnd() + '\n' + key + '=' + value + '\n'
  }
  writeFileSync(path, text, { mode: 0o600 })
}
update(path, text, { CENTRAL_DRIVER: 'resident-https-mock', CENTRAL_API_URL: url.origin + '/device-api', CENTRAL_SYNC_ENABLED: 'true' })
const kiosk = resolve('apps/kiosk/.env.local')
update(kiosk, existsSync(kiosk) ? readFileSync(kiosk, 'utf8') : '', { VITE_RESIDENT_PORTAL_URL: url.origin })
console.log('Hosted health and device authentication passed. URLs updated; credentials, calibration, firmware and databases preserved.')
console.log('Finish any active bottle operation safely, restart npm.cmd run dev:hardware, then open http://127.0.0.1:5173/official/')
