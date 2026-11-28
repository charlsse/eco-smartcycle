import { spawn, spawnSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync, mkdirSync, unlinkSync, openSync, closeSync } from 'node:fs'
import { resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import { createConnection } from 'node:net'
import { request as httpRequest } from 'node:http'
import { request as httpsRequest } from 'node:https'
import { Resolver } from 'node:dns/promises'
import { createResidentEntry } from './resident-entry.mjs'
import { quickTunnelOrigin } from './cloudflare-url.mjs'

// Scoped fallback for networks whose default DNS rejects new Quick Tunnel names.
// HTTPS still verifies the original hostname and certificate.
const tunnelAddresses = new Map()
async function tunnelFetch(url, options) {
  try { return await fetch(url, options) } catch (error) {
    const target = new URL(url)
    if (error.cause?.code !== 'ENOTFOUND' || target.protocol !== 'https:' || !target.hostname.endsWith('.trycloudflare.com')) throw error
    let address = tunnelAddresses.get(target.hostname)
    if (!address) {
      const resolver = new Resolver(); resolver.setServers(['1.1.1.1', '1.0.0.1'])
      ;[address] = await resolver.resolve4(target.hostname)
      tunnelAddresses.set(target.hostname, address)
    }
    return new Promise((done, reject) => {
      const request = httpsRequest(target, { signal: options?.signal, lookup: (_host, config, callback) => config.all ? callback(null, [{ address, family: 4 }]) : callback(null, address, 4) }, response => {
        const chunks = [], headers = new Headers()
        for (let i=0;i<response.rawHeaders.length;i+=2) headers.append(response.rawHeaders[i], response.rawHeaders[i+1])
        response.on('data', chunk => chunks.push(chunk)); response.on('error', reject)
        response.on('end', () => done(new Response(Buffer.concat(chunks), { status: response.statusCode, headers })))
      })
      request.on('error', reject); request.end()
    })
  }
}

const root = process.cwd(), shared = resolve('.tools/resident-tunnel'), run = resolve('.tools/resident-cloudflare', randomUUID())
mkdirSync(shared, { recursive: true }); mkdirSync(run, { recursive: true })
const lock = resolve(shared, 'launcher.lock'), statusFile = resolve(shared, 'status.json'), stopFile = resolve(shared, 'stop-request.json')
try { closeSync(openSync(lock, 'wx')) } catch { throw Error('A tunnel launcher lock exists. Stop the current tunnel first; do not start two public tunnels. See cloudflare-testing.md for stale-lock recovery.') }
writeFileSync(lock, String(process.pid))
const controlId = randomUUID(), children = [], edits = []
let entry, monitor, stopped = false, origin = null
const php = process.env.SMARTCYCLE_PHP || resolve('.tools/php/php.exe')
const manifest = () => ({ provider: 'cloudflare', active: !stopped, origin, entry: 'http://127.0.0.1:8085', backend: 'http://127.0.0.1:8003', sms: 'textbee', supervisedSmsEnabled: false, pid: process.pid, controlId, managedStop: true, recoveryDirectory: run })
function saveStatus() { writeFileSync(statusFile, JSON.stringify(manifest(), null, 2)) }
function occupied(port) { return new Promise(done => { const s = createConnection({ host: '127.0.0.1', port }); s.once('connect', () => { s.destroy(); done(true) }); s.once('error', () => done(false)) }) }
function start(command, args, options = {}) {
  const p = spawn(command, args, { windowsHide: true, stdio: 'ignore', ...options }); children.push(p)
  p.on('error', () => console.error('A required child process could not start. No credentials were printed.'))
  return p
}
function edit(file, values) {
  const before = existsSync(file) ? readFileSync(file, 'utf8') : null
  let after = before ?? ''
  for (const [key, value] of Object.entries(values)) {
    const regex = new RegExp(`^${key}=.*$`, 'm'), line = `${key}=${value}`
    after = regex.test(after) ? after.replace(regex, line) : after + '\n' + line + '\n'
  }
  writeFileSync(resolve(run, `backup-${edits.length}.env`), before ?? '')
  edits.push({ file, before, after, values }); writeFileSync(file, after)
}
function stop() {
  if (stopped) return; stopped = true; clearInterval(monitor); entry?.close()
  for (const p of children.reverse()) if (p.pid && p.exitCode === null) {
    if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(p.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }); else p.kill()
  }
  for (const { file, before, after } of edits.reverse()) {
    if (readFileSync(file, 'utf8') !== after) { console.error('Environment edited during the run; retained it. Restore only tunnel settings from private backups in ' + run); continue }
    if (before === null) unlinkSync(file); else writeFileSync(file, before)
  }
  saveStatus()
  if (existsSync(lock) && readFileSync(lock, 'utf8') === String(process.pid)) unlinkSync(lock)
  if (existsSync(stopFile)) unlinkSync(stopFile)
  console.log('Cloudflare tunnel stopped; owned services stopped; unchanged environment files restored.')
}
process.on('SIGINT', () => { stop(); process.exit() }); process.on('SIGTERM', () => { stop(); process.exit() })
function entryCheck(path, host = '127.0.0.1:8085') {
  return new Promise((yes, no) => {
    const r = httpRequest({ hostname: '127.0.0.1', port: 8085, path, headers: { Host: host }, timeout: 3000 }, response => {
      const chunks = []; response.on('data', c => chunks.push(c)); response.on('end', () => yes({ status: response.statusCode, body: Buffer.concat(chunks).toString() }))
    }); r.on('error', no); r.on('timeout', () => r.destroy(Error('Entry timeout'))); r.end()
  })
}
async function wait(url, child, accept = r => r.ok) {
  let lastFailure = 'no response'
  for (let i = 0; i < 80; i++) {
    if (child && child.exitCode !== null) throw Error('Required service exited before readiness')
    try { const r = await tunnelFetch(url, { signal: AbortSignal.timeout(5000) }); if (accept(r)) return r; lastFailure = `HTTP ${r.status}`; await r.body?.cancel() } catch (error) { lastFailure = error.cause?.code || error.message }
    await new Promise(r => setTimeout(r, 250))
  }
  throw Error('Service readiness failed: ' + url + ' (' + lastFailure + ')')
}
try {
  saveStatus()
  if (process.platform === 'win32') {
    const found = spawnSync('powershell', ['-NoProfile', '-Command', "@(Get-Process -Name cloudflared -ErrorAction SilentlyContinue).Count"], { encoding: 'utf8', windowsHide: true })
    if (found.status !== 0 || Number(found.stdout.trim()) > 0) throw Error('An existing cloudflared process must be reviewed and stopped first; no duplicate tunnel was launched.')
  }
  for (const port of [8085, 8003, 20246]) if (await occupied(port)) throw Error(`Port ${port} is occupied. No existing process was stopped.`)
  let cloudflared = process.env.SMARTCYCLE_CLOUDFLARED || 'cloudflared'
  if (process.platform === 'win32' && !process.env.SMARTCYCLE_CLOUDFLARED && existsSync('C:/Program Files (x86)/cloudflared/cloudflared.exe')) cloudflared = 'C:/Program Files (x86)/cloudflared/cloudflared.exe'
  const version = spawnSync(cloudflared, ['--version'], { encoding: 'utf8', windowsHide: true })
  if (version.status !== 0) throw Error('Install the official cloudflared CLI or set SMARTCYCLE_CLOUDFLARED')
  if (['config.yml', 'config.yaml'].some(name => existsSync(resolve(process.env.USERPROFILE || process.env.HOME || '.', '.cloudflared', name)))) throw Error('Existing Cloudflare config detected; Quick Tunnel requires review. No configuration was changed.')
  if (!existsSync(resolve('apps/resident-portal/dist/index.html'))) throw Error('Build the Resident Portal first: npm.cmd run build:resident')
  const smsEnv = { ...process.env, RESIDENT_SMS_DRIVER: 'textbee', RESIDENT_SMS_REAL_ENABLED: 'true', RESIDENT_SMS_REQUIRE_REAL: 'true' }
  const smsCheck = spawnSync(php, ['artisan', 'resident:sms-config'], { cwd: resolve('apps/central-api'), env: smsEnv, encoding: 'utf8', windowsHide: true })
  if (smsCheck.status !== 0) throw Error('TextBee configuration is missing, invalid, or cached incorrectly. Run resident:sms-config with the real SMS environment. No tunnel was opened.')
  entry = createResidentEntry({})
  await new Promise((yes, no) => { entry.once('error', no); entry.listen(8085, '127.0.0.1', yes) })
  const bootstrap = await entryCheck('/__resident-entry-ready')
  if (bootstrap.status !== 200 || !JSON.parse(bootstrap.body).entryReady || (await entryCheck('/resident-api/session')).status !== 503) throw Error('Closed resident entry readiness failed')
  console.log('Resident entry ready on 127.0.0.1:8085; public routes remain closed until the actual HTTPS origin is verified.')
  const agent = start(cloudflared, ['tunnel', '--protocol', 'http2', '--url', 'http://127.0.0.1:8085', '--no-autoupdate', '--metrics', '127.0.0.1:20246', '--management-diagnostics=false'], { stdio: ['ignore', 'pipe', 'pipe'] })
  // Capture only the Quick Tunnel hostname, never raw headers, query strings or debug output.
  let logTail = ''
  const capture = chunk => { logTail = (logTail + chunk.toString()).slice(-32768) }
  agent.stdout.on('data', capture); agent.stderr.on('data', capture)
  for (let i = 0; i < 160 && !origin; i++) {
    if (agent.exitCode !== null) throw Error('cloudflared exited before Quick Tunnel creation')
    origin = quickTunnelOrigin(logTail)
    if (!origin) await new Promise(r => setTimeout(r, 250))
  }
  if (!origin) throw Error('Cloudflare did not return a Quick Tunnel HTTPS hostname')
  const discovered = await (await wait('http://127.0.0.1:20246/quicktunnel', agent)).json()
  if ('https://' + discovered.hostname !== origin) throw Error('Quick Tunnel hostname does not match the agent status')
  await wait('http://127.0.0.1:20246/ready', agent)
  const env = { ...process.env, APP_ENV: 'local', APP_DEBUG: 'false', APP_URL: origin, RESIDENT_ORIGIN: origin, RESIDENT_ALLOW_LOOPBACK_LINKS: 'false', RESIDENT_REMOTE_DEVICE_API: 'true', RESIDENT_LINK_NOT_BEFORE: String(Math.floor(Date.now()/1000)), RESIDENT_MOCK_CONFIRMATION: 'pending', RESIDENT_SMS_DRIVER: 'textbee', RESIDENT_SMS_REAL_ENABLED: 'true', RESIDENT_SMS_REQUIRE_REAL: 'true', RESIDENT_SUPERVISED_SMS_ENABLED: 'false', SESSION_COOKIE: 'smartcycle_resident_tunnel', SESSION_SECURE_COOKIE: 'true', SESSION_HTTP_ONLY: 'true', SESSION_SAME_SITE: 'lax', SESSION_DOMAIN: '' }
  const backend = start(php, ['-S', '127.0.0.1:8003', '-t', resolve('apps/central-api/public'), resolve('apps/central-api/public/index.php')], { cwd: resolve('apps/central-api'), env })
  await wait('http://127.0.0.1:8003/resident-api/session', backend)
  entry.activateOrigin(origin)
  const host = new URL(origin).host
  if ((await entryCheck('/resident-api/session', host)).status !== 200 || (await entryCheck('/', host)).status !== 200) throw Error('Resident API/frontend readiness failed')
  const blocked = ['/admin', '/admin-api/maintenance', '/device-api/readiness', '/local-api', '/api/v1/events', '/gateway', '/.env', '/@vite/client', '/src/main.tsx', '/mobile-schema.sql', '/metrics', '/__resident-entry-ready']
  for (const path of blocked) if ((await entryCheck(path, host)).status !== 404) throw Error('Private route boundary failed: ' + path)
  const session = await wait(origin + '/resident-api/session', agent)
  if (!('csrfToken' in await session.json()) || !session.headers.getSetCookie().some(c => c.startsWith('smartcycle_resident_tunnel=') && /secure/i.test(c) && /httponly/i.test(c))) throw Error('Public session security check failed')
  for (const path of blocked) {
    const r = await tunnelFetch(origin + path, { signal: AbortSignal.timeout(10000) }); if (r.status !== 404) throw Error('Public restriction failed: ' + path)
  }
  edit(resolve('apps/local-api/.env'), { CENTRAL_SYNC_ENABLED: 'true', CENTRAL_DRIVER: 'resident-loopback', CENTRAL_RESIDENT_LOOPBACK_ENABLED: 'true', CENTRAL_API_URL: 'http://127.0.0.1:8003/device-api', KIOSK_REGISTRATION_ENABLED: 'true' })
  edit(resolve('apps/kiosk/.env.local'), { VITE_RESIDENT_PORTAL_URL: origin })
  start(process.execPath, [resolve('scripts/dev-local.mjs')], { cwd: root, env: { ...process.env, SMARTCYCLE_LOCAL_API_PORT: process.env.SMARTCYCLE_LOCAL_API_PORT || '8001' }, stdio: 'inherit' })
  saveStatus()
  console.log(`Cloudflare Resident Portal: ${origin}\nPrivate entry: 127.0.0.1:8085; central API: 127.0.0.1:8003\nSMS: TextBee real OTP; device readiness, recipient restrictions and budgets enforced; no automatic sends or retries. Existing accounts and ledger preserved.\nRefresh the kiosk and request a new QR after each tunnel change. Old-origin/old-session QR claims are rejected.\nStop: npm.cmd run stop:resident:tunnel (or Ctrl+C). Real smartphone testing remains required.`)
  monitor = setInterval(() => {
    if (existsSync(stopFile)) { try { const request = JSON.parse(readFileSync(stopFile, 'utf8')); if (request.pid === process.pid && request.controlId === controlId) { stop(); return } } catch {} }
    if (agent.exitCode !== null || backend.exitCode !== null) { console.error('Cloudflare/backend stopped; closing the resident entry.'); stop(); process.exitCode = 1 }
  }, 500)
} catch (e) { console.error(e.message); stop(); process.exitCode = 1 }
