// Uses the supplied hardware sketch's signed scale factor with a fresh empty tare.
import { createInterface } from 'node:readline/promises'
import { spawn } from 'node:child_process'
import { readFileSync, writeFileSync, existsSync, mkdirSync, mkdtempSync } from 'node:fs'
import { resolve } from 'node:path'
import { randomBytes, randomUUID } from 'node:crypto'
import { calibration } from '../apps/serial-bridge/src/protocol.mjs'

const port = process.argv[2] || 'COM5'
if (!/^COM[1-9][0-9]*$/i.test(port)) throw Error('Choose an explicit COM port')
const terminal = createInterface({ input: process.stdin, output: process.stdout })
function setEnv(file, values) {
  let content = existsSync(file) ? readFileSync(file, 'utf8') : ''
  for (const [key, value] of Object.entries(values)) {
    const line = `${key}=${value}`
    const pattern = new RegExp(`^${key}=.*$`, 'm')
    content = pattern.test(content) ? content.replace(pattern, () => line) : content.trimEnd() + '\n' + line + '\n'
  }
  writeFileSync(file, content)
}
try {
  console.log('Upload firmware/esp32-usb/esp32-usb.ino first. Close Serial Monitor and the USB bridge. Keep actuator power disconnected.')
  const answer = await terminal.question('Confirm the scale is EMPTY, IR is CLEAR, and ultrasonic path is CLEAR. Type EMPTY to capture: ')
  if (answer.trim() !== 'EMPTY') throw Error('No calibration or configuration was changed.')
  mkdirSync('.tools', { recursive: true })
  const folder = mkdtempSync(resolve('.tools/tested-hardware-'))
  const capture = resolve(folder, 'empty.json')
  await new Promise((done, reject) => {
    const child = spawn(process.execPath, ['apps/serial-bridge/src/bench.mjs', port, '10', capture], { stdio: 'inherit', windowsHide: true })
    child.on('error', reject)
    child.on('exit', code => code === 0 ? done() : reject(Error('Capture failed; configuration unchanged. Check firmware/port and retry.')))
  })
  const data = JSON.parse(readFileSync(capture, 'utf8'))
  if (data.clearSamples !== data.sampleCount || data.rawCount < 20 || data.distanceCount < 20) throw Error('Expected a clear IR, valid load cell, and valid ultrasonic background throughout capture.')
  if ((data.rawRange.max - data.rawRange.min) / 417 > 1) throw Error('Empty scale is unstable by more than 1 g. Check mounting and retry.')
  const background = data.distanceRange.mean
  if (background < 16 || data.distanceRange.max - data.distanceRange.min > 4) throw Error('Ultrasonic background must be stable and at least 16 cm away.')
  const config = calibration({ id: randomUUID(), reviewed: true, tareRaw: data.rawRange.mean, countsPerGram: -417, maxSpreadGrams: 1, minGrams: 5, maxGrams: 1000, passageBlockedCm: background - 12, passageClearCm: background - 4 })
  const file = resolve(folder, 'calibration.json').replaceAll('\\', '/')
  writeFileSync(file, JSON.stringify(config, null, 2) + '\n', { flag: 'wx' })
  writeFileSync(resolve(folder, 'provenance.json'), JSON.stringify({ source: 'User-supplied tested sketch', factor: -417, note: 'Source describes factor as estimated from coin test. Verify grams with independent known mass. No reward or material approval.', backgroundCm: background, capturedAt: data.testedAt }, null, 2))
  const token = resolve('.tools/serial-bridge-token').replaceAll('\\', '/')
  if (!existsSync(token)) writeFileSync(token, randomBytes(32).toString('hex'), { flag: 'wx' })
  if (!existsSync('apps/serial-bridge/.env')) writeFileSync('apps/serial-bridge/.env', readFileSync('apps/serial-bridge/.env.example'))
  setEnv('apps/serial-bridge/.env', { SMARTCYCLE_SERIAL_PORT: port, SMARTCYCLE_CALIBRATION_FILE: file, SMARTCYCLE_SERIAL_SENSOR_EVENTS: 'true', SMARTCYCLE_GATEWAY_TOKEN_FILE: token })
  setEnv('apps/local-api/.env', { GATEWAY_ENABLED: 'true', GATEWAY_DRIVER: 'usb-serial', GATEWAY_CALIBRATION_FILE: file, GATEWAY_TOKEN_FILE: token, GATEWAY_URL: 'http://127.0.0.1:8765', KIOSK_SIMULATION_ENABLED: 'false' })
  console.log('\nConfigured Node and Laravel with the SAME calibration. Restart the Local API and kiosk if already running.')
  console.log('Start everything: npm.cmd run dev:hardware')
  console.log('Verify the kiosk shows near 0 g empty and the known reference mass when loaded. Gate and rewards remain disabled.')
} catch (error) {
  console.error(error.message); process.exitCode = 1
} finally { terminal.close() }
