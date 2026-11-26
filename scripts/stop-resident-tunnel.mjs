import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const folder = resolve('.tools/resident-tunnel'), file = resolve(folder, 'status.json')
if (!existsSync(file)) throw Error('No managed resident tunnel status exists')
const status = JSON.parse(readFileSync(file, 'utf8'))
if (!status.active && status.managedStop) { console.log('Resident tunnel is already stopped.'); process.exit(0) }
if (!status.managedStop || !Number.isInteger(status.pid) || !status.controlId) throw Error('This older launcher does not support managed stop; review its PID and use its original terminal. No process was killed.')
try { process.kill(status.pid, 0) } catch { throw Error('Launcher is absent or inaccessible. Review stale-lock recovery; no process was killed.') }
writeFileSync(resolve(folder, 'stop-request.json'), JSON.stringify({ pid: status.pid, controlId: status.controlId }))
for (let i = 0; i < 80; i++) {
  await new Promise(r => setTimeout(r, 250))
  if (!existsSync(resolve(folder, 'launcher.lock'))) { console.log('Resident tunnel stopped cleanly.'); process.exit(0) }
}
throw Error('Launcher has not confirmed shutdown. No unrelated processes were killed.')
