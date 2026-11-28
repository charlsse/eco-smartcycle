import { chromium, expect } from '@playwright/test'
import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { resolve } from 'node:path'
import { randomUUID } from 'node:crypto'

const socket = createServer(); await new Promise(r => socket.listen(0, '127.0.0.1', r)); const port = socket.address().port; await new Promise(r => socket.close(r))
const origin = `http://127.0.0.1:${port}`
const frontend = spawn(process.execPath, [resolve('node_modules/vite/bin/vite.js'), '--port', String(port)], { cwd: resolve('apps/resident-portal'), env: { ...process.env, RESIDENT_API_TARGET: 'http://127.0.0.1:9' }, windowsHide: true, stdio: 'ignore' })
let browser
try {
  for (let i = 0; i < 80; i++) { try { if ((await fetch(origin)).ok) break } catch {} await new Promise(r => setTimeout(r, 100)) }
  browser = await chromium.launch({ channel: 'chrome' })
  let checks = 0
  for (const [delivery, expected] of [
    [{ mode: 'mock', status: 'development_only' }, 'SMS delivery is unavailable'],
    [{ mode: 'sms', status: 'queued' }, 'Your verification code has been requested'],
    [{ mode: 'sms', status: 'submitted' }, 'Your verification code has been requested'],
    [{ mode: 'sms', status: 'sent' }, 'Enter the verification code sent'],
    [{ mode: 'sms', status: 'delivered' }, 'Enter the verification code sent'],
  ]) {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
    let requests = 0
    await page.route('**/resident-api/**', async route => {
      const path = new URL(route.request().url()).pathname
      if (path.endsWith('/session')) return route.fulfill({ json: { resident: null, csrfToken: 'isolated-mock-csrf' } })
      if (path.endsWith('/otp/request')) {
        expect(route.request().postDataJSON().purpose).toBe('register'); requests++
        return route.fulfill({ json: { challengeId: randomUUID(), expiresIn: 300, resendAfter: 60, delivery } })
      }
      return route.fulfill({ status: 404, json: {} })
    })
    await page.goto(origin + '/register')
    await page.getByLabel('Full name').fill('Synthetic Delivery Resident')
    await page.getByLabel('Mobile number', { exact: true }).fill('09170000001')
    await page.getByLabel('Password',{exact:true}).fill('Isolated delivery phrase 83')
    await page.getByLabel('Confirm password').fill('Isolated delivery phrase 83')
    await page.getByRole('button', { name: 'Send Verification Code', exact: true }).click()
    if (delivery.mode === 'mock') {
      await expect(page.getByRole('alert')).toContainText(expected)
      await expect(page.getByLabel('Six-digit verification code')).toHaveCount(0)
      expect(requests).toBe(1); checks++; await page.close(); continue
    }
    await expect(page.getByRole('status')).toContainText(expected)
    await expect(page.getByText('Verification for', {exact:false})).toContainText('•••• 0001')
    await expect(page.getByLabel('Six-digit verification code')).toBeVisible()
    expect(requests).toBe(1)
    expect(await page.locator('body').innerText()).not.toContain('09170000001')
    checks++; await page.close()
  }
  console.log(`${checks} mobile registration delivery-state scenarios passed; API intercepted; no database, SMS or live throttle access.`)
} finally { await browser?.close(); frontend.kill() }
