import { spawn, spawnSync } from 'node:child_process'
import { resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import { createServer } from 'node:net'

// Own the preview process directly so Windows cleanup does not depend on a nested npm shell.
const socket = createServer()
await new Promise(r => socket.listen(0, '127.0.0.1', r))
const port = socket.address().port
await new Promise(r => socket.close(r))
const output = resolve('.tools', 'production-'+randomUUID())
const env = {...process.env, VITE_RESIDENT_LINKING:'false', VITE_QR_SCANNER:'simulated', VITE_HARDWARE_ADAPTER:'mock'}
const build = spawnSync(process.execPath, [resolve('node_modules/vite/bin/vite.js'), 'build', 'apps/kiosk', '--outDir', output], {env,windowsHide:true,stdio:'inherit'})
if (build.status !== 0) process.exit(build.status ?? 1)
const url = `http://127.0.0.1:${port}`
const preview = spawn(process.execPath, [resolve('node_modules/vite/bin/vite.js'), 'preview', 'apps/kiosk', '--outDir', output, '--host', '127.0.0.1', '--port', String(port), '--strictPort'], { env, stdio: 'ignore', windowsHide: true })
try {
  let ready = false
  for (let attempt = 0; attempt < 100; attempt++) {
    if (preview.exitCode !== null) throw new Error('Isolated production preview exited')
    try { ready = (await fetch(url)).ok } catch { /* starting */ }
    if (ready) break
    await new Promise(resolve => setTimeout(resolve, 200))
  }
  if (!ready) throw new Error('Isolated production preview unavailable')
  process.exitCode = await new Promise((resolveCode, reject) => {
    const test = spawn(process.execPath, [resolve('node_modules/@playwright/test/cli.js'), 'test', '--config', 'playwright.production.config.ts', '--workers', '1'], { env: { ...env, PRODUCTION_BROWSER_URL: url }, stdio: 'inherit', windowsHide: true })
    test.on('error', reject)
    test.on('exit', code => resolveCode(code ?? 1))
  })
} finally {
  preview.kill()
}
