import { createServer } from 'node:net'
import { request } from 'node:http'
import { spawn, spawnSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { randomBytes, randomUUID } from 'node:crypto'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'
import { isolatedLaravelRouter } from './isolated-laravel-router.mjs'
import { createResidentEntry } from './resident-entry.mjs'

const origin = 'https://smartcycle-test.ngrok-free.app', host = new URL(origin).host
const run = resolve('.tools', 'resident-entry-' + randomUUID()); mkdirSync(run, { recursive: true })
const php = process.env.SMARTCYCLE_PHP || resolve('.tools/php/php.exe'), central = resolve('apps/central-api')
const env = { ...process.env, APP_ENV: 'local', APP_DEBUG: 'false', APP_KEY: 'base64:' + randomBytes(32).toString('base64'), RESIDENT_DEVELOPMENT_ENABLED: 'true', RESIDENT_DATABASE: resolve(run, 'resident.sqlite'), RESIDENT_ORIGIN: origin, RESIDENT_SMS_DRIVER: 'mock', RESIDENT_SMS_REAL_ENABLED: 'false', TEXTBEE_OPERATOR_CONFIRMED: 'false', SESSION_DRIVER: 'file', SESSION_COOKIE: 'test_tunnel_' + randomUUID(), SESSION_SECURE_COOKIE: 'true', SESSION_HTTP_ONLY: 'true', SESSION_SAME_SITE: 'lax', SESSION_DOMAIN: '', CACHE_STORE: 'file', CACHE_PREFIX: randomUUID() }
function command(args) { const r = spawnSync(php, ['artisan', ...args], { cwd: central, env, encoding: 'utf8', windowsHide: true }); assert.equal(r.status, 0, r.stderr); return r.stdout.trim() }
async function freePort() { const s = createServer(); await new Promise(r => s.listen(0, '127.0.0.1', r)); const p = s.address().port; await new Promise(r => s.close(r)); return p }
const apiPort = await freePort()
command(['resident:install'])
// FileStore ignores CACHE_PREFIX: keep test route counters and sessions outside the live storage.
for (const path of ['cache', 'locks', 'sessions', 'logs']) mkdirSync(resolve(run, path), { recursive: true })
const phpPath = value => "'" + value.replaceAll('\\', '/').replaceAll("'", "\\'") + "'"
const router = resolve(run, 'unused-router.php')
writeFileSync(router, `<?php
define('LARAVEL_START', microtime(true));
$app = require ${phpPath(resolve(central, 'bootstrap.php'))};
$app->make(\\Illuminate\\Contracts\\Console\\Kernel::class)->bootstrap();
config(['cache.stores.file.path' => ${phpPath(resolve(run, 'cache'))}, 'cache.stores.file.lock_path' => ${phpPath(resolve(run, 'locks'))}, 'session.files' => ${phpPath(resolve(run, 'sessions'))}, 'logging.channels.single.path' => ${phpPath(resolve(run, 'logs/laravel.log'))}]);
$app->handleRequest(\\Illuminate\\Http\\Request::capture());
`)
const backend = spawn(php, ['-S', `127.0.0.1:${apiPort}`, '-t', resolve(central, 'public'), isolatedLaravelRouter(resolve(run,'runtime'),resolve(central,'bootstrap.php'),true)], { cwd: central, env, windowsHide: true, stdio: 'ignore' })
const entry = createResidentEntry({ origin, apiPort })
let port, checks = 0
function call(path, { method = 'GET', headers = {}, body } = {}) {
  return new Promise((yes, no) => {
    const req = request({ hostname: '127.0.0.1', port, path, method, headers: { Host: host, ...headers } }, res => {
      const chunks = []; res.on('data', c => chunks.push(c)); res.on('end', () => yes({ status: res.statusCode, headers: res.headers, text: Buffer.concat(chunks).toString() }))
    }); req.on('error', no); req.end(body === undefined ? undefined : JSON.stringify(body))
  })
}
function check(actual, expected) { assert.equal(actual, expected); checks++ }
try {
  for (let i = 0; i < 80; i++) { try { if ((await fetch(`http://127.0.0.1:${apiPort}/resident-api/session`)).ok) break } catch {} await new Promise(r => setTimeout(r, 100)) }
  await new Promise(r => entry.listen(0, '127.0.0.1', r)); port = entry.address().port
  check((await call('/')).status, 200); check((await call('/link')).status, 200)
  for (const path of ['/portal-entry', '/device-api/readiness', '/device-api/transactions', '/api/v1/events', '/local-api/registration/otp/request', '/gateway', '/.env', '/.tools/x', '/src/main.tsx', '/@vite/client', '/assets/../../.env', '/assets/%2e%2e/.env', '/assets/file.js.map', '/mobile-schema.sql', '/storage/logs/laravel.log']) check((await call(path)).status, 404)
  check((await call('/', { headers: { Host: 'evil.example' } })).status, 421)
  const session = await call('/resident-api/session'); check(session.status, 200)
  const cookies = session.headers['set-cookie']; assert(cookies.some(c => /httponly/i.test(c) && /secure/i.test(c) && /samesite=lax/i.test(c))); checks++
  assert(cookies.every(c => !/domain=/i.test(c))); checks++
  let cookie = cookies.map(c => c.split(';')[0]).join('; ')
  let csrf = JSON.parse(session.text).csrfToken
  const headers = { Origin: origin, 'Content-Type': 'application/json', Cookie: cookie }
  check((await call('/resident-api/logout', { method: 'POST', headers, body: {} })).status, 419)
  check((await call('/resident-api/logout', { method: 'POST', headers: { ...headers, Origin: 'https://evil.example', 'X-CSRF-TOKEN': csrf }, body: {} })).status, 403)
  const issued = await call('/resident-api/otp/request', { method: 'POST', headers: { ...headers, 'X-CSRF-TOKEN': csrf }, body: { purpose: 'register', password:'My private river phrase 83',password_confirmation:'My private river phrase 83',name: 'Tunnel Test Resident', mobile: '09170000001' } }); check(issued.status, 200)
  const challenge = JSON.parse(issued.text).challengeId
  const code = command(['resident:mock-otp', challenge])
  const verified = await call('/resident-api/otp/verify', { method: 'POST', headers: { ...headers, 'X-CSRF-TOKEN': csrf }, body: { challengeId: challenge, code } }); check(verified.status, 200)
  cookie = verified.headers['set-cookie'].map(c => c.split(';')[0]).join('; '); csrf = JSON.parse(verified.text).csrfToken
  check((await call('/resident-api/dashboard', { headers: { Cookie: cookie } })).status, 401)
  const login=await call('/resident-api/login',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',Cookie:cookie,'X-CSRF-TOKEN':csrf},body:{mobile:'09170000001',password:'My private river phrase 83',remember:true}});check(login.status,200)
  cookie=login.headers['set-cookie'].map(c=>c.split(';')[0]).join('; ');csrf=JSON.parse(login.text).csrfToken
  check((await call('/resident-api/dashboard', { headers: { Cookie: cookie } })).status, 200)
  check((await call('/resident-api/dashboard')).status, 401)
  check((await call('/resident-api/transactions/' + randomUUID(), { headers: { Cookie: cookie } })).status, 404)
  const authed = { Origin: origin, 'Content-Type': 'application/json', Cookie: cookie, 'X-CSRF-TOKEN': csrf }
  // Pending residents remain ineligible; malformed tokens never link an account.
  check((await call('/resident-api/links/claim', { method: 'POST', headers: authed, body: { token: 'invalid' } })).status, 422)
  check((await call('/resident-api/logout', { method: 'POST', headers: authed, body: {} })).status, 200)
  check((await call('/resident-api/dashboard', { headers: { Cookie: cookie } })).status, 401)
  // Exercise an existing pending account signing in again; age only this isolated test's cooldown.
  const aged = spawnSync(php, ['-r', "$db=new PDO('sqlite:'.getenv('RESIDENT_DATABASE')); $db->exec('UPDATE otp_challenges SET created_at=created_at-61');"], { cwd: central, env, windowsHide: true })
  check(aged.status, 0)
  const fresh = await call('/resident-api/session')
  const loginHeaders = { Origin: origin, 'Content-Type': 'application/json', Cookie: fresh.headers['set-cookie'].map(c => c.split(';')[0]).join('; '), 'X-CSRF-TOKEN': JSON.parse(fresh.text).csrfToken }
  check((await call('/resident-api/login', {method:'POST',headers:loginHeaders,body:{mobile:'09170000001',password:'wrong'}})).status,422)
  const signedIn=await call('/resident-api/login',{method:'POST',headers:loginHeaders,body:{mobile:'09170000001',password:'My private river phrase 83'}});check(signedIn.status,200)
  check(JSON.parse(signedIn.text).resident.name,'Tunnel Test Resident')
  const loginCookie=signedIn.headers['set-cookie'].map(c=>c.split(';')[0]).join('; ')
  check((await call('/resident-api/dashboard',{headers:{Cookie:loginCookie}})).status,200)
  console.log(`Resident entry: ${checks} checks passed; real Laravel sessions/CSRF, password login and a non-delivering SMS double; no real SMS or hardware.`)
} finally { await new Promise(r => entry.close(r)); backend.kill(); console.log('Isolated artifacts: ' + run) }
