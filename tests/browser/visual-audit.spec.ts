import { test, expect } from './fixtures'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

test('Rendered screen audit and screenshots', async ({ page }, info) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const folder = resolve('.tools/test-captures/ui-redesign/screenshots', info.project.name)
  mkdirSync(folder, { recursive: true })
  const press = (name: string) => page.getByRole('button', { name, exact: true }).click()
  async function capture(name: string) {
    await expect(page.locator('h1')).toBeVisible()
    await page.screenshot({ path: resolve(folder, `${name}.png`), animations: 'disabled' })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.documentElement.scrollHeight <= innerHeight), name).toBe(true)
    for (const control of await page.locator('button:visible,input:visible').all()) {
      const b = await control.boundingBox()
      expect(b!.height, name).toBeGreaterThanOrEqual(56)
      expect(b!.y + b!.height, name).toBeLessThanOrEqual(page.viewportSize()!.height)
    }
  }
  await page.goto('/'); await capture('idle')
  await press('Filipino'); await capture('idle-fil'); await press('English')
  await page.getByRole('button', { name: /Touch to start/ }).click(); await capture('qr')
  await page.getByLabel('Resident QR code').fill('DEMO-001'); await press('Continue')
  await expect(page.getByRole('button', { name: 'Continue to recycling' })).toBeVisible(); await capture('welcome')
  await press('Continue to recycling'); await capture('insertion')
  await press('Detect bottle'); await press('Send measurement'); await expect(page.getByTestId('bottle-status')).toHaveText('Inspecting bottle'); await capture('inspection')
  await press('Eligible bottle'); await press('Acknowledge gate command'); await press('Confirm gate open')
  await expect(page.getByRole('status')).toContainText('Gate open confirmed'); await capture('gate-pending')
  await press('Confirm physical deposit'); await expect(page.getByTestId('bottle-status')).toHaveText('Bottle Accepted!'); await capture('accepted')
  await press('Request safe recovery'); await press('Confirm safe reset')
  await press('Detect bottle'); await press('Reject bottle'); await expect(page.getByTestId('bottle-status')).toHaveText('Bottle Not Accepted'); await capture('rejected')
  await press('Confirm bottle removal'); await press('Request safe recovery'); await press('Confirm safe reset')
  await page.route('**/local-api/sessions/*', route => route.abort())
  await expect(page.getByRole('alert')).toContainText('Unable to confirm your transaction'); await capture('local-offline')
  await page.unroute('**/local-api/sessions/*'); await press('Retry / refresh')
  await expect(page.getByRole('alert')).toHaveCount(0)
  await press('End session'); await expect(page).toHaveURL(/#idle$/)
  for (const screen of ['summary', 'maintenance']) {
    await page.goto(`/#${screen}`); await capture(`${screen}-preview`)
    await press('Filipino'); await capture(`${screen}-preview-fil`)
  }
})
