import { spawn } from 'node:child_process'
import { resolve } from 'node:path'

// Own the preview process directly so Windows cleanup does not depend on a nested npm shell.
const url = 'http://127.0.0.1:5176'
const preview = spawn(process.execPath, [resolve('node_modules/vite/bin/vite.js'), 'preview', 'apps/kiosk', '--host', '127.0.0.1', '--port', '5176', '--strictPort'], { stdio: 'ignore', windowsHide: true })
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
    const test = spawn(process.execPath, [resolve('node_modules/@playwright/test/cli.js'), 'test', '--config', 'playwright.production.config.ts'], { env: { ...process.env, PRODUCTION_BROWSER_URL: url }, stdio: 'inherit', windowsHide: true })
    test.on('error', reject)
    test.on('exit', code => resolveCode(code ?? 1))
  })
} finally {
  preview.kill()
}
