import { expect, test } from './fixtures'
async function ready(page: import('@playwright/test').Page) {
  await page.goto('/#qr')
  await page.getByLabel('Resident QR code').fill('DEMO-001')
  await page.getByRole('button', { name: 'Continue', exact: true }).click()
  await page.getByRole('button', { name: 'Continue to recycling' }).click()
  await expect(page.getByTestId('bottle-status')).toHaveText('Ready to recycle')
}
async function press(page: import('@playwright/test').Page, name: string) { await page.getByRole('button', { name, exact: true }).click() }
async function gate(page: import('@playwright/test').Page) {
  for (const name of ['Detect bottle', 'Send measurement', 'Eligible bottle', 'Acknowledge gate command', 'Confirm gate open']) await press(page, name)
}
async function recover(page: import('@playwright/test').Page) {
  await press(page, 'Request safe recovery'); await press(page, 'Confirm safe reset')
}
async function fits(page: import('@playwright/test').Page) {
  expect(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight && document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  for (const button of await page.locator('button:visible,input:visible').all()) {
    const box = await button.boundingBox(); expect(box!.height).toBeGreaterThanOrEqual(56)
    expect(box!.y + box!.height).toBeLessThanOrEqual(page.viewportSize()!.height)
  }
}
test('accepted path requires explicit deposit; second operation counts once; one opening; bilingual layout', async ({ page }) => {
  await ready(page); await fits(page)
  await expect(page.getByTestId('shared-opening')).toHaveCount(1)
  await gate(page); await expect(page.getByTestId('bottle-count')).toHaveText('0')
  await expect(page.getByText('Bottle Accepted!', { exact: true })).toHaveCount(0)
  await press(page, 'Confirm physical deposit')
  await expect(page.getByTestId('bottle-status')).toHaveText('Bottle Accepted!')
  await expect(page.getByTestId('bottle-count')).toHaveText('1')
  await expect(page.getByRole('button', { name: 'Confirm physical deposit', exact: true })).toBeDisabled()
  await recover(page); await gate(page); await press(page, 'Confirm physical deposit')
  await expect(page.getByTestId('bottle-count')).toHaveText('2')
  await press(page, 'Filipino'); await fits(page)
  await expect(page.getByTestId('transaction-summary')).toContainText('Hinihintay ang sentral na kumpirmasyon')
})
test('rejected bottle remains at same opening until removal and safe reset', async ({ page }) => {
  await ready(page); await press(page, 'Detect bottle'); await press(page, 'Reject bottle')
  await expect(page.getByTestId('bottle-status')).toHaveText('Bottle Not Accepted')
  await expect(page.getByRole('status')).toContainText('SAME opening')
  await press(page, 'Show removal guide')
  await expect(page.getByRole('button', { name: 'Detect bottle', exact: true })).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Request safe recovery', exact: true })).toBeDisabled()
  await press(page, 'Confirm bottle removal'); await recover(page)
  await expect(page.getByTestId('bottle-status')).toHaveText('Ready to recycle')
  await expect(page.getByTestId('bottle-count')).toHaveText('0')
})
test('missing deposit times out without success, disconnect requires recovery', async ({ page }) => {
  await ready(page); await gate(page)
  await expect(page.getByTestId('bottle-status')).toHaveText('Processing stopped safely', { timeout: 45_000 })
  await expect(page.getByTestId('bottle-count')).toHaveText('0')
  await press(page, 'Disconnect device'); await press(page, 'Reconnect device')
  await expect(page.getByTestId('bottle-status')).toHaveText('Processing stopped safely')
  await recover(page); await expect(page.getByTestId('bottle-status')).toHaveText('Ready to recycle')
})
test('cancel and hash navigation cannot reset an occupied machine', async ({ page }) => {
  await ready(page); await press(page, 'Detect bottle'); await press(page, 'End session')
  await expect(page.getByRole('alert')).toContainText('Finishing your session safely')
  await fits(page)
  await page.evaluate(() => { window.location.hash = 'idle' })
  await expect(page).toHaveURL(/#ready$/)
  await recover(page); await expect(page).toHaveURL(/#idle$/)
  await expect(page.getByRole('button', { name: /Touch to start/ })).toBeVisible()
})
test('bin full and device failure stop processing; inactivity cannot silently reset', async ({ page }) => {
  await page.clock.install(); await ready(page); await press(page, 'Bin full')
  await expect(page.getByRole('status')).toContainText('bin is full')
  await recover(page); await press(page, 'Detect bottle'); await press(page, 'Device failure')
  await expect(page.getByRole('status')).toContainText('Device reported a failure')
  await page.clock.fastForward(121_000)
  await page.clock.setSystemTime(new Date())
  await expect(page.getByRole('alert')).toContainText('Finishing your session safely')
  await expect(page).toHaveURL(/#ready$/)
  await recover(page); await expect(page).toHaveURL(/#idle$/)
})
