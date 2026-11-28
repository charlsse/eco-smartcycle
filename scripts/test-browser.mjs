import { createServer } from 'node:net'
import { spawn, spawnSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { randomBytes, randomUUID } from 'node:crypto'
async function port() { const server=createServer(); await new Promise(r=>server.listen(0,'127.0.0.1',r)); const value=server.address().port; await new Promise(r=>server.close(r)); return value }
const [apiPort,uiPort,gatewayPort]=await Promise.all([port(),port(),port()])
const root = process.cwd(), run = resolve('.tools', `browser-${randomUUID()}`)
const gatewayMode = process.argv.includes('--gateway')
const centralMode = process.argv.includes('--central')
mkdirSync(run, { recursive: true }); writeFileSync(resolve(run, 'database.sqlite'), '')
const php = process.env.SMARTCYCLE_PHP ?? resolve('.tools/php/php.exe')
const env = { ...process.env, VITE_KIOSK_DIAGNOSTICS: 'true', VITE_RESIDENT_LINKING: 'false', VITE_QR_SCANNER: 'simulated', VITE_HARDWARE_ADAPTER: gatewayMode ? 'gateway-mock' : 'mock', APP_ENV: 'local', APP_KEY: `base64:${randomBytes(32).toString('base64')}`, DB_CONNECTION: 'sqlite', DB_DATABASE: resolve(run, 'database.sqlite'), KIOSK_SIMULATION_ENABLED: 'true', DEMO_POINTS_PER_BOTTLE: '2', MOCK_CENTRAL_MODE: 'pending', LOCAL_API_DEVICE_TOKEN_FILE: resolve(run, 'device-token'), LOCAL_API_PROXY_TARGET: `http://127.0.0.1:${apiPort}`, BROWSER_BASE_URL: `http://127.0.0.1:${uiPort}`, SMARTCYCLE_ISOLATED_BROWSER: '1' }
const api = resolve('apps/local-api')
env.GATEWAY_DRIVER = 'mock'
env.GATEWAY_MANUAL_PASSAGE_ENABLED = 'false'
env.RESIDENT_SMS_DRIVER = 'mock'
env.RESIDENT_SMS_REAL_ENABLED = 'false'
env.TEXTBEE_OPERATOR_CONFIRMED = 'false'
env.GATEWAY_ENABLED = gatewayMode ? 'true' : 'false'
env.CENTRAL_SYNC_ENABLED = centralMode ? 'true' : 'false'
if (centralMode) Object.assign(env, { CENTRAL_DRIVER: 'mock', CENTRAL_DEVICE_TOKEN_FILE: resolve(run,'central-token'), MOCK_AUTHORITY_DATABASE: resolve(run,'mock-central.sqlite'), MOCK_AUTHORITY_MODE: 'confirm', MOCK_AUTHORITY_POINTS_PER_BOTTLE: '7' })
if (gatewayMode) {
  const tokenFile = resolve(run, 'gateway-token')
  writeFileSync(tokenFile, randomBytes(32).toString('hex'), { flag: 'wx' })
  Object.assign(env, { GATEWAY_TOKEN_FILE: tokenFile, GATEWAY_URL: `http://127.0.0.1:${gatewayPort}`, VITE_HARDWARE_ADAPTER: 'gateway-mock', SMARTCYCLE_GATEWAY_TOKEN_FILE: tokenFile, SMARTCYCLE_GATEWAY_STATE_FILE: resolve(run,'gateway.sqlite'), SMARTCYCLE_GATEWAY_PORT: String(gatewayPort), SMARTCYCLE_MOCK_INJECTION: 'true' })
}
env.KIOSK_ORIGIN = env.BROWSER_BASE_URL
env.VITE_LOCAL_API_URL = `http://127.0.0.1:${apiPort}`
for (const args of [['artisan', 'migrate', '--force'], ['artisan', 'smartcycle:provision', 'isolated-browser-test', `--token-file=${env.LOCAL_API_DEVICE_TOKEN_FILE}`]]) {
  const result = spawnSync(php, args, { cwd: api, env, stdio: 'inherit', windowsHide: true })
  if (result.status !== 0) process.exit(result.status ?? 1)
}
const children = []
if (centralMode) {
  const registration = spawnSync(php, ['artisan','smartcycle:central-register','isolated-browser-test',`--token-file=${env.CENTRAL_DEVICE_TOKEN_FILE}`], { cwd:api,env,encoding:'utf8',windowsHide:true })
  const id = registration.stdout?.match(/[0-9a-f]{8}-[0-9a-f-]{27}/i)?.[0]
  if (registration.status !== 0 || !id) throw new Error('Isolated mock authority registration failed')
  env.CENTRAL_DEVICE_ID = id
}
function start(command, args, cwd) { const child = spawn(command, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true }); children.push(child); child.stdout.on('data', () => {}); child.stderr.on('data', () => {}); return child }
async function waitFor(url, child) {
  for (let i = 0; i < 100; i++) {
    if (child.exitCode !== null) throw new Error(`Test server exited: ${url}`)
    try { if ((await fetch(url)).ok) return } catch { /* starting */ }
    await new Promise(resolve => setTimeout(resolve, 200))
  }
  throw new Error(`Test server unavailable: ${url}`)
}
try {
  if (gatewayMode) {
    start(process.env.SMARTCYCLE_PYTHON ?? resolve('apps/hardware-gateway/.venv/Scripts/python.exe'), ['-m','smartcycle_gateway','--serve'], root)
  }
  const backend = start(php, ['-S', `127.0.0.1:${apiPort}`, resolve(api, 'vendor/laravel/framework/src/Illuminate/Foundation/resources/server.php')], resolve(api, 'public'))
  const frontend = start(process.execPath, [resolve('node_modules/vite/bin/vite.js'), '--port', String(uiPort)], resolve('apps/kiosk'))
  await Promise.all([waitFor(`http://127.0.0.1:${apiPort}/api/health`, backend), waitFor(env.BROWSER_BASE_URL, frontend)])
  if (gatewayMode) start(php, ['artisan','smartcycle:gateway-poll','isolated-browser-test','--watch'],api)
  const code = await new Promise((resolveCode, reject) => {
    const args = process.argv.slice(2).filter(arg => !['--gateway','--central'].includes(arg))
    const child = spawn(process.execPath, [resolve('node_modules/@playwright/test/cli.js'), 'test', ...(gatewayMode ? ['--config','playwright.gateway.config.ts'] : centralMode ? ['--config','playwright.central.config.ts'] : []), ...args], { cwd: root, env, stdio: 'inherit', windowsHide: true })
    child.on('error', reject); child.on('exit', resolveCode)
  })
  process.exitCode = code ?? 1
} finally {
  for (const child of children) child.kill()
  console.log(`Isolated SQLite and credentials retained privately in ${run}`)
}
