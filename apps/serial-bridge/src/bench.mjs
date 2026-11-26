// Physical sensor diagnostics only. Uses the production framer and handshake;
// never binds an operation, beeps, actuates, submits events or awards points.
import { SerialPort } from 'serialport'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { weightCalibration } from './weight.mjs'
import { Framer } from './protocol.mjs'
import { Journal, SerialGateway } from './gateway.mjs'

const args = process.argv.slice(2)
const calibrationIndex = args.indexOf('--weight')
let weightConfig = null
if (calibrationIndex >= 0) {
  const file = args[calibrationIndex + 1]
  if (!file) throw Error('--weight requires a bench calibration JSON file')
  if (!existsSync(file)) {
    console.error('Weight calibration file is missing. Create it first: npm.cmd run serial:weight-setup -- COM5 30 (replace 30 with the measured mass in grams)')
    process.exit(1)
  }
  weightConfig = weightCalibration(JSON.parse(readFileSync(file, 'utf8')))
  args.splice(calibrationIndex, 2)
}
const [portName = 'COM5', duration = '15', output] = args
if (output && existsSync(output)) {
  console.error(`Recording already exists: ${output}. Choose a new filename, or use npm.cmd run serial:weight-setup -- ${portName} 30 for guided calibration.`)
  process.exit(1)
}
const gramsFor = raw => raw === null || !weightConfig ? null : (raw - weightConfig.tareRaw) / weightConfig.countsPerGram
const seconds = Number(duration)
if (!/^COM[1-9][0-9]*$/i.test(portName) || !Number.isInteger(seconds) || seconds < 3 || seconds > 120) throw Error('Usage: node apps/serial-bridge/src/bench.mjs COM5 seconds[3..120] [new-output.json]')
const matches = (await SerialPort.list()).filter(p => p.path.toLowerCase() === portName.toLowerCase() && p.vendorId?.toLowerCase() === '10c4' && p.productId?.toLowerCase() === 'ea60' && p.serialNumber === '0001')
if (matches.length !== 1) throw Error('Expected reviewed CP210x USB identity 0001 / 10C4 / EA60 not found. Recheck port inventory.')
const journal = new Journal(), port = new SerialPort({ path: portName, baudRate: 115200, autoOpen: false })
const gateway = new SerialGateway({ journal, boardId: 'smartcycle-esp32-001', write: bytes => port.write(bytes, error => { if (error) gateway.fault('write_failed') }) })
const samples = [], faults = []; let helloAcks = 0, lastPrinted = 0, transportError = null
const framer = new Framer(frame => {
  const previous = gateway.head
  gateway.receive(frame)
  if (frame.boardId !== gateway.boardId || gateway.faultReason) return
  if (previous?.bootId === frame.bootId && frame.sequence <= previous.sequence) return
  if (frame.type === 'ack') { if (frame.payload.action === 'hello' && frame.payload.accepted) helloAcks++; return }
  samples.push({ sequence: frame.sequence, uptimeMs: frame.uptimeMs, ...frame.payload, weightGrams: gramsFor(frame.payload.raw) })
  if (Date.now() - lastPrinted >= 500) {
    lastPrinted = Date.now()
    const weight = gramsFor(frame.payload.raw)
    const presence = frame.payload.presence === null ? 'unavailable' : frame.payload.presence ? 'blocked' : 'clear'
    console.log(`IR: ${presence} | Weight: ${!weightConfig ? 'not calibrated' : weight === null ? 'unavailable' : weight.toFixed(2) + ' g'} | Distance: ${frame.payload.distanceCm === null ? 'unavailable' : frame.payload.distanceCm.toFixed(2) + ' cm'} | Raw: ${frame.payload.raw ?? 'unavailable'} counts`)
  }
}, reason => { faults.push(reason); gateway.fault(reason) })
port.on('data', bytes => framer.push(bytes))
port.on('error', error => { transportError = error.message; gateway.disconnected() })
port.on('close', () => gateway.disconnected())
let timer
try {
  await new Promise((resolve, reject) => port.open(error => error ? reject(error) : resolve()))
  gateway.opened()
  timer = setInterval(() => { framer.tick(); gateway.tick() }, 200)
  await new Promise(resolve => setTimeout(resolve, seconds * 1000))
  const raws = samples.flatMap(s => s.raw === null ? [] : [s.raw])
  const distances = samples.flatMap(s => s.distanceCm === null ? [] : [s.distanceCm])
  const range = rows => rows.length ? { min: Math.min(...rows), max: Math.max(...rows), mean: rows.reduce((a,b) => a+b,0)/rows.length } : null
  const result = { testedAt: new Date().toISOString(), port: portName, seconds, helloAcks, faults, transportError, status: gateway.status(), sampleCount: samples.length, blockedSamples: samples.filter(s=>s.presence===true).length, clearSamples: samples.filter(s=>s.presence===false).length, rawCount: raws.length, rawRange: range(raws), distanceCount: distances.length, distanceRange: range(distances), raw: raws, samples }
  if (output) writeFileSync(output, JSON.stringify(result,null,2)+'\n', { flag: 'wx' })
  console.log(JSON.stringify({ ...result, raw: undefined, samples: undefined },null,2))
  if (!samples.length || !helloAcks || faults.length || transportError || result.status.connection !== 'connected' || result.status.diagnostics.fault) process.exitCode = 1
} finally {
  clearInterval(timer)
  if (port.isOpen) await new Promise(resolve => port.close(resolve))
  journal.close()
}
