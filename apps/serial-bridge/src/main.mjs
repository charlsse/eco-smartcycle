import { SerialPort } from 'serialport'
import { readFileSync, mkdirSync, openSync, closeSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { calibration, strictJson } from './protocol.mjs'
import { Journal, SerialGateway } from './gateway.mjs'
import { UsbTransport } from './transport.mjs'
import { createControlServer } from './server.mjs'

if (process.argv.includes('--list')) {
  console.log(JSON.stringify(await SerialPort.list(), null, 2))
} else {
  const env = process.env, boardId = env.SMARTCYCLE_SERIAL_BOARD_ID
  if (!/^[A-Za-z0-9_-]{1,48}$/.test(boardId ?? '')) throw Error('Set SMARTCYCLE_SERIAL_BOARD_ID to the firmware boardId')
  const port = env.SMARTCYCLE_SERIAL_PORT ?? '', serialNumber = env.SMARTCYCLE_SERIAL_NUMBER
  if (process.platform === 'win32' && !/^COM[1-9][0-9]*$/i.test(port)) throw Error('Set an explicit Windows COM port')
  if (serialNumber && (!env.SMARTCYCLE_SERIAL_VENDOR_ID || !env.SMARTCYCLE_SERIAL_PRODUCT_ID)) throw Error('USB identity requires serial number, vendor ID and product ID together')
  const token = readFileSync(env.SMARTCYCLE_GATEWAY_TOKEN_FILE, 'utf8').trim()
  if (token.length < 32 || /\s/.test(token)) throw Error('Private gateway token must contain at least 32 non-whitespace characters')
  const file = resolve(env.SMARTCYCLE_SERIAL_JOURNAL ?? '.tools/serial-bridge/gateway.sqlite')
  const listenPort = Number(env.SMARTCYCLE_GATEWAY_PORT ?? 8765)
  if (!Number.isInteger(listenPort) || listenPort < 1024 || listenPort > 65535) throw Error('Invalid loopback port')
  const config = env.SMARTCYCLE_CALIBRATION_FILE ? calibration(strictJson(readFileSync(env.SMARTCYCLE_CALIBRATION_FILE, 'utf8'))) : null
  mkdirSync(dirname(file), { recursive: true })
  const lock = file + '.lock'
  let lease
  try { lease = openSync(lock, 'wx') } catch (error) {
    if (error.code !== 'EEXIST') throw error
    const previous = JSON.parse(readFileSync(lock, 'utf8'))
    if (previous.journal !== file || !Number.isSafeInteger(previous.pid) || previous.pid < 1) throw Error('Review the invalid bridge lock; journal preserved')
    try { process.kill(previous.pid, 0); throw Error('The USB bridge is already running') }
    catch (owner) { if (owner.code !== 'ESRCH') throw owner }
    unlinkSync(lock); lease = openSync(lock, 'wx')
  }
  writeFileSync(lease, JSON.stringify({ pid: process.pid, journal: file })); closeSync(lease)
  const journal = new Journal(file)
  let transport
  const gateway = new SerialGateway({ journal, boardId, calibration: config, write: bytes => transport.write(bytes) })
  if (env.SMARTCYCLE_SERIAL_SENSOR_EVENTS !== 'true') {
    const command = gateway.command.bind(gateway)
    gateway.command = body => { if (body.action === 'begin_operation') throw Error('diagnostics_only'); return command(body) }
  }
  transport = new UsbTransport(gateway, { port, serialNumber, vendorId: env.SMARTCYCLE_SERIAL_VENDOR_ID, productId: env.SMARTCYCLE_SERIAL_PRODUCT_ID })
  const server = createControlServer(gateway, token)
  server.requestTimeout = 3000; server.headersTimeout = 3000
  let closing = false
  const stop = () => {
    if (closing) return; closing = true; transport.stop(); server.close(); journal.close(); unlinkSync(lock)
  }
  process.on('SIGINT', () => { stop(); process.exit() }); process.on('SIGTERM', () => { stop(); process.exit() })
  server.on('error', () => { stop(); console.error('Private gateway port unavailable. No other service was stopped.'); process.exitCode = 1 })
  server.listen(listenPort, '127.0.0.1', () => {
    console.log(`USB Serial gateway: 127.0.0.1:${listenPort}; baud 115200; ${env.SMARTCYCLE_SERIAL_SENSOR_EVENTS === 'true' ? 'sensor observations' : 'diagnostics only'}; servo and rewards DISABLED`)
    transport.start()
  })
}
