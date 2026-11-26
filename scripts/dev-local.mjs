import { spawn } from 'node:child_process'
import { resolve } from 'node:path'
import { createConnection } from 'node:net'
import { readFileSync } from 'node:fs'
const root = process.cwd(), children = []
const kioskApiPort = Number(process.env.SMARTCYCLE_LOCAL_API_PORT || 8000)
if (!Number.isInteger(kioskApiPort) || kioskApiPort < 1024 || kioskApiPort > 65535) throw Error('Invalid Local API port')
const php = process.env.SMARTCYCLE_PHP || resolve('.tools/php/php.exe')
const localEnvironment = readFileSync(resolve('apps/local-api/.env'), 'utf8')
const accountUrl = process.env.CENTRAL_API_URL || localEnvironment.match(/^CENTRAL_API_URL\s*=\s*["']?([^\s"']+)/m)?.[1] || ''
const accountPort = /^http:\/\/127\.0\.0\.1:\d+\/device-api$/.test(accountUrl) ? Number(new URL(accountUrl).port) : null
const services = [
  { name: 'Resident API', port: 8002, path: '/resident-api/session', valid: t => { try { return 'csrfToken' in JSON.parse(t) } catch { return false } }, cwd: 'apps/central-api', command: php, args: ['artisan', 'serve', '--host=127.0.0.1', '--port=8002', '--tries=1'] },
  ...(accountPort && accountPort !== 8002 ? [{ name: 'Machine account API', port: accountPort, path: '/resident-api/session', valid: t => { try { return 'csrfToken' in JSON.parse(t) } catch { return false } }, cwd: 'apps/central-api', command: php, args: ['artisan', 'serve', '--host=127.0.0.1', `--port=${accountPort}`, '--tries=1'] }] : []),
  { name: 'Kiosk API', port: kioskApiPort, path: '/api/health', valid: t => t.includes('local-api'), cwd: 'apps/local-api', command: php, args: ['artisan', 'serve', '--host=127.0.0.1', `--port=${kioskApiPort}`, '--tries=1'] },
  { name: 'Resident Portal', port: 5174, path: '/', valid: t => t.includes('Resident'), cwd: 'apps/resident-portal' },
  { name: 'Kiosk', port: 5173, path: '/', valid: t => t.includes('SmartCycle') && !t.includes('Resident Portal'), cwd: 'apps/kiosk' },
]
async function healthy(s) { try { const r = await fetch(`http://127.0.0.1:${s.port}${s.path}`, { signal: AbortSignal.timeout(2000) }); return r.ok && s.valid(await r.text()) } catch { return false } }
function occupied(port) { return new Promise(r => { const c = createConnection({ host: '127.0.0.1', port }); c.once('connect', () => { c.destroy(); r(true) }); c.once('error', () => r(false)) }) }
function stop() { for (const p of children) { if (process.platform === 'win32') spawn('taskkill', ['/pid', String(p.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }); else p.kill() } }
process.on('SIGINT', () => { stop(); process.exit() }); process.on('SIGTERM', () => { stop(); process.exit() })
try {
  for (const s of services) {
    if (await healthy(s)) { console.log(`Reusing ${s.name}: http://127.0.0.1:${s.port}`); continue }
    if (await occupied(s.port)) throw Error(`${s.name}: port ${s.port} is occupied but its expected endpoint is unhealthy. No process was stopped.`)
    const p = spawn(s.command || process.execPath, s.args || [resolve('node_modules/vite/bin/vite.js')], { cwd: resolve(root, s.cwd), env: {...process.env, LOCAL_API_PROXY_TARGET: `http://127.0.0.1:${kioskApiPort}`}, windowsHide: true, stdio: 'inherit' }); children.push(p)
    p.on('error', e => console.error(e.message))
    let ready = false
    for (let i = 0; i < 60 && p.exitCode === null; i++) { if (await healthy(s)) { ready = true; break } await new Promise(r => setTimeout(r, 500)) }
    if (!ready) throw Error(`${s.name} did not become healthy. Check its environment and logs.`)
    console.log(`Ready ${s.name}: http://127.0.0.1:${s.port}`)
  }
  console.log('All services healthy. Ctrl+C stops only services started by this launcher.')
  if (process.argv.includes('--official')) {
    console.log('Official SMS-connected kiosk: http://127.0.0.1:5173/official/')
    console.log('Phone-free demo: http://127.0.0.1:5173/')
  }
  if (children.length) setInterval(() => {}, 60000)
} catch (e) { console.error(e.message); stop(); process.exitCode = 1 }
