import { spawn } from 'node:child_process'
import { readFileSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { calibration } from '../apps/serial-bridge/src/protocol.mjs'

const children = []
const php = process.env.SMARTCYCLE_PHP || resolve('.tools/php/php.exe')
const envText = readFileSync('apps/local-api/.env', 'utf8')
const localEnv = Object.fromEntries(envText.split(/\r?\n/).filter(line => /^[A-Z_]+=/.test(line)).map(line => { const i=line.indexOf('='); return [line.slice(0,i),line.slice(i+1).replace(/^["']|["']$/g,'')] }))
if (!localEnv.GATEWAY_CALIBRATION_FILE || !existsSync(localEnv.GATEWAY_CALIBRATION_FILE)) throw Error('Run npm.cmd run hardware:setup -- COM5 first')
calibration(JSON.parse(readFileSync(localEnv.GATEWAY_CALIBRATION_FILE, 'utf8')))
const db = new DatabaseSync(localEnv.DB_DATABASE || resolve('apps/local-api/database/database.sqlite'), { readOnly: true })
const devices = db.prepare('SELECT id,name FROM devices WHERE enabled=1').all(); db.close()
const device = process.env.SMARTCYCLE_DEVICE || (devices.length === 1 ? devices[0].id : null)
if (!device || !devices.some(row => row.id === device || row.name === device)) throw Error('Set SMARTCYCLE_DEVICE to your existing enabled kiosk device name or ID')
function start(command, args, cwd = process.cwd(), env = process.env, allowCleanExit = false) {
  const child = spawn(command, args, { cwd, env, stdio: 'inherit', windowsHide: true })
  children.push(child)
  child.on('error', error => { console.error(error.message); stop(); process.exitCode=1 })
  child.on('exit', code => { if (!stopping && !(allowCleanExit && code === 0)) { stop(); process.exitCode=1 } })
}
let stopping = false
function stop() {
  if (stopping) return
  stopping = true
  for (const child of children) {
    if (child.exitCode !== null) continue
    if (process.platform === 'win32') spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' })
    else child.kill()
  }
}
process.on('SIGINT', stop); process.on('SIGTERM', stop)
let reuseBridge = false
try {
  const response = await fetch(localEnv.GATEWAY_URL + '/v1/status', { headers: { Authorization: 'Bearer ' + readFileSync(localEnv.GATEWAY_TOKEN_FILE, 'utf8').trim() }, signal: AbortSignal.timeout(3000) })
  const status = await response.json()
  if (!response.ok || status.mode !== 'usb-serial-1') throw Error('An incompatible gateway occupies the configured port')
  reuseBridge = true
} catch (error) {
  if (error.cause?.code !== 'ECONNREFUSED') throw error
}
if (reuseBridge) console.log('Reusing the authenticated local USB bridge; no second COM5 owner started.')
else start(process.execPath, ['--env-file=apps/serial-bridge/.env', 'apps/serial-bridge/src/main.mjs'])
start(process.execPath, ['scripts/dev-local.mjs', '--official'], process.cwd(), {...process.env, SMARTCYCLE_LOCAL_API_PORT: process.env.SMARTCYCLE_LOCAL_API_PORT || '8001'}, true)
start(php, ['artisan', 'smartcycle:gateway-poll', device, '--watch'], resolve('apps/local-api'))
if (localEnv.CENTRAL_SYNC_ENABLED === 'true') start(php, ['artisan', 'smartcycle:sync', device, '--watch'], resolve('apps/local-api'))
console.log('Hardware test: http://127.0.0.1:5173/official/ — link a resident using the kiosk QR before passage testing.')
console.log('Ctrl+C stops this launcher’s services. Servo stays disabled. Eco-Points require an approved central rate.')
