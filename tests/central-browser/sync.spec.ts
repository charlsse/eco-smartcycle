import { test, expect } from '../browser/fixtures'
import { mkdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
function sync(mode: string) {
  return execFileSync(process.env.SMARTCYCLE_PHP ?? resolve('.tools/php/php.exe'), ['artisan','smartcycle:sync','isolated-browser-test'], { cwd:resolve('apps/local-api'), env:{...process.env,MOCK_AUTHORITY_MODE:mode},windowsHide:true,encoding:'utf8' })
}
test('durable offline transaction becomes mock confirmed after safe synchronization, never double credits', async ({ page }, info) => {
  sync('confirm')
  await page.goto('/#qr')
  await page.getByLabel('Resident QR code').fill('DEMO-001')
  await page.getByRole('button',{name:'Continue',exact:true}).click()
  await expect(page.locator('.mock-balance strong')).toBeVisible()
  const startingBalance = Number(await page.locator('.mock-balance strong').textContent())
  await page.getByRole('button',{name:'Continue to recycling'}).click()
  for (const name of ['Detect bottle','Send measurement','Eligible bottle','Acknowledge gate command','Confirm gate open','Confirm physical deposit']) await page.getByRole('button',{name,exact:true}).click()
  await expect(page.getByTestId('transaction-summary')).toContainText('Pending central confirmation')
  sync('lost_ack')
  await expect(page.getByTestId('central-status')).toContainText('Offline')
  await expect(page.getByTestId('transaction-summary')).toContainText('retry scheduled')
  await expect(page.getByTestId('transaction-summary')).toContainText('Confirmed: —')
  expect(await page.evaluate(()=>document.documentElement.scrollHeight <= innerHeight)).toBe(true)
  const folder = resolve('.tools/test-captures/ui-redesign/screenshots', info.project.name)
  mkdirSync(folder, { recursive: true })
  await page.screenshot({ path: resolve(folder, 'central-offline.png'), animations: 'disabled' })
  await expect.poll(()=>sync('confirm'),{timeout:20_000}).toContain('reconciled: 1')
  await expect(page.getByTestId('transaction-summary')).toContainText('Proposed: 2 · Confirmed: 7')
  expect(sync('confirm')).toContain('reconciled: 0')
  await expect(page.getByTestId('bottle-count')).toHaveText('1')
  await expect(page.getByTestId('central-status')).toContainText('Online')
  await page.getByRole('button',{name:'Filipino',exact:true}).click()
  expect(await page.evaluate(()=>document.documentElement.scrollHeight <= innerHeight)).toBe(true)
  await page.getByRole('button',{name:'English',exact:true}).click()
  await page.reload()
  await page.getByLabel('Resident QR code').fill('DEMO-001')
  await page.getByRole('button',{name:'Continue',exact:true}).click()
  await expect(page.locator('.mock-balance strong')).toHaveText(String(startingBalance + 7))
})
