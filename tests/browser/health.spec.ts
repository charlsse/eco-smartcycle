import { expect, test } from '@playwright/test'
const screenIds = ['qr', 'welcome', 'ready', 'inspection', 'accepted', 'rejected', 'summary', 'maintenance']
async function fits(page: import('@playwright/test').Page) {
  expect(await page.evaluate(() => ({ horizontal: document.documentElement.scrollWidth > innerWidth, vertical: document.documentElement.scrollHeight > innerHeight }))).toEqual({ horizontal: false, vertical: false })
  for (const button of await page.locator('button:visible').all()) {
    const box = await button.boundingBox()
    expect(box?.height).toBeGreaterThanOrEqual(56)
    expect(box?.y).toBeGreaterThanOrEqual(0)
    expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(page.viewportSize()!.height)
  }
}
test('idle, logo, language switching, tap-anywhere, and keyboard start', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('button', { name: /Touch to start/ })).toBeVisible()
  await expect.poll(() => page.locator('.partner img').evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true)
  await fits(page)
  await page.getByRole('button', { name: 'Filipino', exact: true }).click()
  await expect(page.locator('html')).toHaveAttribute('lang', 'fil')
  await expect(page.getByRole('button', { name: /Pindutin para/ })).toBeVisible()
  await fits(page)
  await page.getByRole('button', { name: 'English', exact: true }).click()
  await page.getByRole('heading', { level: 1 }).click()
  await expect(page).toHaveURL(/#qr$/)
  await page.getByRole('button', { name: 'Cancel session' }).click()
  await page.getByRole('button', { name: /Touch to start/ }).focus()
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/#qr$/)
})
test('legacy deep links resolve to safe screens in both languages', async ({ page }) => {
  for (const id of screenIds) {
    await page.goto(`/#${id}`)
    // A hash-only navigation may retain the requested URL when the safe screen
    // is already active. Assert the rendered admission boundary, not URL spelling.
    if (['qr', 'welcome', 'ready'].includes(id)) {
      await expect(page.getByLabel('Resident QR code')).toBeVisible()
      await expect(page.getByRole('button', { name: 'Continue to recycling' })).toHaveCount(0)
    } else {
      await expect(page.locator('.attract-window')).toBeVisible()
    }
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await fits(page)
    await page.getByRole('button', { name: 'Filipino', exact: true }).click()
    await fits(page)
  }
})
test('public preview tools stay hidden and service loss does not replace the carousel', async ({ page }) => {
  await page.route('**/api/health', route => route.abort())
  await page.goto('/')
  await expect(page.locator('.attract-window')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Screen previews' })).toHaveCount(0)
  await expect(page.getByText('Local service unavailable')).toHaveCount(0)
})

test('reduced motion stops decorative animation', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  expect(await page.locator('.floating-bottle').evaluate(el => getComputedStyle(el).animationName)).toBe('none')
})
