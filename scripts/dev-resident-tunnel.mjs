import { spawn, spawnSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync, mkdirSync, unlinkSync, openSync, closeSync } from 'node:fs'
import { resolve } from 'node:path'
import { createConnection } from 'node:net'
import { request as httpRequest } from 'node:http'
import { createResidentEntry } from './resident-entry.mjs'
import { randomUUID } from 'node:crypto'

const approvedOrigin = 'https://skid-porridge-snoring.ngrok-free.dev'
const root = process.cwd(), run = resolve('.tools/resident-tunnel'), children = [], edits = []
mkdirSync(run, { recursive: true })
const lock = resolve(run, 'launcher.lock')
try { closeSync(openSync(lock, 'wx')) } catch { throw Error('Tunnel launcher lock exists. Stop the previous launcher; see docs/deployment/ngrok-testing.md for stale-lock recovery.') }
writeFileSync(lock, String(process.pid))
const php = process.env.SMARTCYCLE_PHP || resolve('.tools/php/php.exe')
const controlId = randomUUID(), stopFile = resolve(run, 'stop-request.json')
function entryCheck(path) {
  return new Promise((yes, no) => {
    const req = httpRequest({ hostname: '127.0.0.1', port: 8085, path, headers: { Host: new URL(approvedOrigin).host }, timeout: 3000 }, res => {
      const chunks = []; res.on('data', chunk => chunks.push(chunk)); res.on('end', () => yes({ status: res.statusCode, body: Buffer.concat(chunks).toString() }))
    })
    req.on('error', no); req.on('timeout', () => req.destroy(Error('Resident entry timeout'))); req.end()
  })
}
let entry, monitor, stopped = false
const occupied = port => new Promise(done => { const s = createConnection({ host: '127.0.0.1', port }); s.once('connect', () => { s.destroy(); done(true) }); s.once('error', () => done(false)) })
function start(command, args, options = {}) {
  const p = spawn(command, args, { windowsHide: true, stdio: 'ignore', ...options }); children.push(p)
  p.on('error', () => console.error('A required service could not start. Check installation/configuration.'))
  return p
}
function edit(file, values) {
  const before = existsSync(file) ? readFileSync(file, 'utf8') : null
  let after = before ?? ''
  for (const [key, value] of Object.entries(values)) {
    const line = `${key}=${value}`
    after = new RegExp(`^${key}=.*$`, 'm').test(after) ? after.replace(new RegExp(`^${key}=.*$`, 'm'), line) : after + '\n' + line + '\n'
  }
  writeFileSync(resolve(run, `backup-${edits.length}.env`), before ?? '')
  edits.push({ file, before, after }); writeFileSync(file, after)
}
function stop() {
  if (stopped) return; stopped = true
  clearInterval(monitor)
  entry?.close()
  for (const p of children.reverse()) if (p.pid && p.exitCode === null) {
    if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(p.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }); else p.kill()
  }
  for (const { file, before, after } of edits.reverse()) {
    if (readFileSync(file, 'utf8') !== after) { console.error('Config changed during testing; restore manually using private backups: ' + run); continue }
    if (before === null) unlinkSync(file); else writeFileSync(file, before)
  }
  unlinkSync(lock)
  if (existsSync(stopFile)) unlinkSync(stopFile)
  writeFileSync(resolve(run, 'status.json'), JSON.stringify({ provider: 'ngrok', active: false, pid: process.pid, controlId, managedStop: true }, null, 2))
}
process.on('SIGINT', () => { stop(); process.exit() }); process.on('SIGTERM', () => { stop(); process.exit() })
async function wait(url, options = {}, child) {
  for (let i = 0; i < 80; i++) {
    if (child && child.exitCode !== null) throw Error('Required process exited; verify ngrok authentication and account availability.')
    try { const r = await fetch(url, { signal: AbortSignal.timeout(1000), ...options }); if (r.ok) return r } catch {}
    await new Promise(r => setTimeout(r, 250))
  }
  throw Error('Service did not become ready: ' + url)
}
try {
  let ngrok = process.env.SMARTCYCLE_NGROK || 'ngrok'
  if (process.platform === 'win32' && !process.env.SMARTCYCLE_NGROK) {
    const result = spawnSync('powershell', ['-NoProfile', '-Command', "(Get-AppxPackage ngrok.ngrok).InstallLocation"], { encoding: 'utf8', windowsHide: true })
    const folder = result.stdout?.trim(); if (folder) ngrok = resolve(folder, 'ngrok.exe')
  }
  const checked = spawnSync(ngrok, ['config', 'check'], { encoding: 'utf8', windowsHide: true })
  if (checked.status !== 0) throw Error('ngrok has no valid configuration. Authenticate locally with the official ngrok setup instructions; never paste the token into chat or this repository.')
  if (process.platform === 'win32') {
    const running = spawnSync('powershell', ['-NoProfile', '-Command', "@(Get-Process -Name ngrok -ErrorAction SilentlyContinue).Count"], { encoding: 'utf8', windowsHide: true })
    if (running.status !== 0 || Number(running.stdout.trim()) > 0) throw Error('An ngrok process is already running or its status cannot be checked. No duplicate agent was started.')
  }
  if (await occupied(4040)) throw Error('An ngrok agent or other service already occupies 4040. No duplicate tunnel was started. Stop/review it first.')
  for (const port of [8003, 8085]) if (await occupied(port)) throw Error(`Port ${port} is already occupied; no existing service was stopped.`)
  const build = spawnSync(process.execPath, [resolve('node_modules/vite/bin/vite.js'), 'build'], { cwd: resolve('apps/resident-portal'), windowsHide: true, stdio: 'inherit' })
  if (build.status !== 0) throw Error('Resident build failed')
  const origin = approvedOrigin
  const env = { ...process.env, APP_ENV: 'local', APP_DEBUG: 'false', APP_URL: origin, RESIDENT_ORIGIN: origin, RESIDENT_ALLOW_LOOPBACK_LINKS: 'false', RESIDENT_REMOTE_DEVICE_API: 'true', RESIDENT_MOCK_CONFIRMATION: 'pending', SESSION_SECURE_COOKIE: 'true', SESSION_HTTP_ONLY: 'true', SESSION_SAME_SITE: 'lax', SESSION_DOMAIN: '', SESSION_COOKIE: 'smartcycle_resident_tunnel', RESIDENT_SMS_DRIVER: 'mock', RESIDENT_SMS_REAL_ENABLED: 'false', TEXTBEE_OPERATOR_CONFIRMED: 'false' }
  const backend = start(php, ['-S', '127.0.0.1:8003', '-t', resolve('apps/central-api/public'), resolve('apps/central-api/public/index.php')], { cwd: resolve('apps/central-api'), env })
  await wait('http://127.0.0.1:8003/resident-api/session', {}, backend)
  entry = createResidentEntry({ origin }); await new Promise((yes, no) => { entry.once('error', no); entry.listen(8085, '127.0.0.1', yes) })
  const ready = await entryCheck('/resident-api/session')
  if (ready.status !== 200 || !('csrfToken' in JSON.parse(ready.body))) throw Error('Resident entry readiness failed')
  if ((await entryCheck('/')).status !== 200) throw Error('Resident frontend readiness failed')
  for (const path of ['/device-api/readiness', '/api/v1/health', '/local-api', '/.env', '/@vite/client', '/src/main.tsx']) {
    const r = await entryCheck(path); if (r.status !== 404) throw Error('Boundary check failed: ' + path)
  }
  console.log('Resident-only entry ready at http://127.0.0.1:8085; starting ngrok automatic development domain.')
  const args = ['http', 'http://127.0.0.1:8085', '--inspect=false', '--log=stdout', '--log-format=json']
  const agent = start(ngrok, args, { stdio: ['ignore', 'pipe', 'pipe'] })
  let agentError = ''
  const capture = chunk => {
    const text = chunk.toString()
    const codes = text.match(/ERR_NGROK_[0-9]+/g)
    if (codes) agentError = [...new Set(codes)].join(', ')
  }
  agent.stdout.on('data', capture); agent.stderr.on('data', capture)
  const status = await (await wait('http://127.0.0.1:4040/api/tunnels', {}, agent)).json()
  let tunnel = status.tunnels?.find(t => t.proto === 'https' && t.config?.addr === 'http://127.0.0.1:8085')
  for (let i = 0; !tunnel && i < 40; i++) {
    await new Promise(r => setTimeout(r, 250))
    if (agent.exitCode !== null) throw Error('ngrok could not start the assigned domain. ' + agentError)
    try {
      const value = await (await fetch('http://127.0.0.1:4040/api/tunnels')).json()
      tunnel = value.tunnels?.find(t => t.proto === 'https' && t.config?.addr === 'http://127.0.0.1:8085')
    } catch { /* Agent API may briefly restart during initialization. */ }
  }
  if (!tunnel || tunnel.public_url !== 'https://' + new URL(approvedOrigin).hostname) throw Error('No verified ngrok HTTPS endpoint available for the approved domain')
  const publicHeaders = { 'ngrok-skip-browser-warning': 'smartcycle-supervised-test' }
  const session = await wait(origin + '/resident-api/session', { headers: publicHeaders })
  if (!('csrfToken' in await session.json()) || !session.headers.getSetCookie().some(c => /secure/i.test(c) && /httponly/i.test(c))) throw Error('Public session/cookie check failed')
  for (const path of ['/device-api/readiness', '/local-api', '/.env']) {
    const response = await fetch(origin + path, { headers: publicHeaders, signal: AbortSignal.timeout(5000) })
    if (response.status !== 404) throw Error('Public route restriction failed: ' + path)
  }
  edit(resolve('apps/local-api/.env'), { CENTRAL_SYNC_ENABLED: 'true', CENTRAL_DRIVER: 'resident-loopback', CENTRAL_RESIDENT_LOOPBACK_ENABLED: 'true', CENTRAL_API_URL: 'http://127.0.0.1:8003/device-api', KIOSK_REGISTRATION_ENABLED: 'true' })
  edit(resolve('apps/kiosk/.env.local'), { VITE_RESIDENT_PORTAL_URL: origin })
  start(process.execPath, [resolve('scripts/dev-local.mjs')], { cwd: root, stdio: 'inherit' })
  writeFileSync(resolve(run, 'status.json'), JSON.stringify({ provider: 'ngrok', active: true, origin, entry: 'http://127.0.0.1:8085', backend: 'http://127.0.0.1:8003', sms: 'mock', pid: process.pid, controlId, managedStop: true }, null, 2))
  console.log(`Resident HTTPS URL: ${origin}\nEntry: 127.0.0.1:8085; private resident API: 127.0.0.1:8003\nSMS: MOCK ONLY. No physical hardware commands are generated by this launcher.\nCtrl+C stops this tunnel and its owned services and restores unchanged configuration files.\nIf the kiosk was already running, refresh it after Vite reloads its environment. Smartphone testing is still required.`)
  monitor = setInterval(() => {
    if (existsSync(stopFile)) { try { const request = JSON.parse(readFileSync(stopFile, 'utf8')); if (request.pid === process.pid && request.controlId === controlId) { stop(); return } } catch {} }
    if (agent.exitCode !== null || backend.exitCode !== null) { console.error('Tunnel/backend stopped; closing test workflow.'); stop(); process.exitCode = 1 }
  }, 500)
} catch (e) { console.error(e.message); stop(); process.exitCode = 1 }
