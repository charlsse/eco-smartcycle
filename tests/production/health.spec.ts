import { expect, test } from '@playwright/test'
test('production welcome carousel remains available without machine services', async ({ page }) => {
  await page.route('**/api/health', route => route.abort())
  await page.goto('/')
  await expect(page.locator('.attract-window')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Touch to start' })).toBeVisible()
  await expect(page.getByText('Local service unavailable')).toHaveCount(0)
})
