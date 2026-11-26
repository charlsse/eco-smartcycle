import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export function weightCalibration(value) {
  if (value?.type !== 'bench-weight-1' || !Number.isFinite(value.tareRaw) || !Number.isFinite(value.countsPerGram) || Math.abs(value.countsPerGram) < 0.000001) throw Error('Invalid bench weight calibration')
  return value
}

export function fitWeight(empty, loaded, grams) {
  const readings = capture => {
    if (capture.faults?.length || capture.transportError || !capture.helloAcks) throw Error('Capture must have a successful handshake and no communication faults. Repeat the capture.')
    const rows = capture.raw
    if (!Array.isArray(rows) || rows.length < 10 || !rows.every(n => Number.isInteger(n) && n > -8388608 && n < 8388607)) throw Error('Capture needs at least 10 valid raw readings')
    return rows
  }
  if (!Number.isFinite(grams) || grams <= 0) throw Error('Enter the actual known mass in grams, greater than zero')
  const a = readings(empty), b = readings(loaded)
  const mean = rows => rows.reduce((sum, n) => sum + n, 0) / rows.length
  const tareRaw = mean(a), shift = mean(b) - tareRaw
  if (Math.abs(shift) <= 5 * Math.max(1, Math.max(...a) - Math.min(...a), Math.max(...b) - Math.min(...b))) throw Error('Weight change is too small or readings are unstable. Use a steady known load and repeat.')
  return weightCalibration({ type: 'bench-weight-1', tareRaw, countsPerGram: shift / grams, referenceGrams: grams })
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [empty, loaded, grams, output] = process.argv.slice(2)
  if (!output) throw Error('Usage: node apps/serial-bridge/src/weight.mjs empty.json loaded.json known-grams new-weight.json')
  const value = fitWeight(JSON.parse(readFileSync(empty, 'utf8')), JSON.parse(readFileSync(loaded, 'utf8')), Number(grams))
  writeFileSync(output, JSON.stringify(value, null, 2) + '\n', { flag: 'wx' })
  console.log('Bench calibration saved. Verify with a different known mass. This file is for diagnostic display only; kiosk calibration still requires the reviewed multi-mass procedure.')
}
