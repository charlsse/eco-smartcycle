import { expect, test } from '@playwright/test'
test('production build disables simulated scanner and blocks protected screens', async ({ page }) => {
  await page.goto('/#ready')
  await expect(page).toHaveURL(/#qr$/)
  // Production requires the resident authority even if a build environment
  // requests simulation. With no API in this preview, initialization fails closed.
  await expect(page.getByRole('heading', { name: 'The machine is not ready yet' })).toBeVisible()
  await expect(page.getByRole('button', {name:'Retry initialization'})).toBeVisible()
  await expect(page.getByRole('button', { name: 'Continue' })).toHaveCount(0)
  await expect(page.getByLabel('Resident QR code')).toHaveCount(0)
  await expect(page.getByText('120', { exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Detect bottle', exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Confirm physical deposit', exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: 'Cancel session' }).click()
  await expect(page.getByRole('button', { name: /Touch to start/ })).toBeVisible()
})
