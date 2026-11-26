import { createInterface } from 'node:readline/promises'
import { stdin, stdout } from 'node:process'
import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { fitWeight } from './weight.mjs'

const [port = 'COM5', mass] = process.argv.slice(2)
const grams = Number(mass)
if (!/^COM[1-9][0-9]*$/i.test(port) || !Number.isFinite(grams) || grams <= 0) {
  console.error('Usage: npm.cmd run serial:weight-setup -- COM5 30 (use the measured mass in grams)')
  process.exit(1)
}
const bench = fileURLToPath(new URL('./bench.mjs', import.meta.url))
const terminal = createInterface({ input: stdin, output: stdout })
function capture(file) {
  return new Promise((resolveCapture, reject) => {
    const child = spawn(process.execPath, [bench, port, '10', file], { stdio: 'inherit', windowsHide: true })
    child.on('error', reject)
    child.on('exit', code => code === 0 ? resolveCapture() : reject(Error('Recording failed. Close Serial Monitor and check the messages above. Run setup again; existing files are preserved.')))
  })
}
try {
  mkdirSync('.tools', { recursive: true })
  const folder = mkdtempSync(resolve('.tools/weight-setup-'))
  const empty = resolve(folder, 'empty.json'), loaded = resolve(folder, 'loaded.json'), output = resolve(folder, 'weight.json')
  console.log(`Calibrating bench display using ${grams} g. Close Arduino Serial Monitor first.`)
  await terminal.question('1. REMOVE everything from the platform. Wait until settled, then press Enter: ')
  await capture(empty)
  await terminal.question(`2. PLACE the known ${grams} g object on the platform. Wait until settled, then press Enter: `)
  await capture(loaded)
  const value = fitWeight(JSON.parse(readFileSync(empty, 'utf8')), JSON.parse(readFileSync(loaded, 'utf8')), grams)
  writeFileSync(output, JSON.stringify(value, null, 2) + '\n', { flag: 'wx' })
  console.log(`\nCalibration saved. Test grams with:\nnpm.cmd run serial:bench -- ${port} 30 --weight "${output}"`)
  console.log('Verify empty is near 0 g, then check a different known mass. This calibration is for bench display only.')
} catch (error) {
  console.error(`\nSetup stopped: ${error.message}`)
  process.exitCode = 1
} finally {
  terminal.close()
}
