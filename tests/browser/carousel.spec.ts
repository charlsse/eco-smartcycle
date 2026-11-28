import { test, expect } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

test('automatic carousel loop, bilingual layouts and start from every slide', async ({ page }) => {
  const time = new Date('2026-11-08T00:00:00Z')
  await page.clock.install({ time })
  await page.clock.pauseAt(new Date(time.getTime() + 1000))
  await page.goto('/')
  const carousel = page.locator('.idle-screen')
  const start = page.getByRole('button', { name: /Touch to start|Pindutin para/ })
  const original = await start.boundingBox()
  for (let index = 0; index < 5; index++) {
    await expect(carousel).toHaveAttribute('data-slide', String(index))
    await page.clock.runFor(700)
    for (const language of ['English', 'Filipino']) {
      await page.getByRole('button', { name: language, exact: true }).click()
      // Screenshots are captured separately with the real animation clock.
      expect(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight && document.documentElement.scrollWidth <= innerWidth)).toBe(true)
      const box = await start.boundingBox()
      expect(box!.y).toBeCloseTo(original!.y, 0)
      expect(box!.height).toBeGreaterThanOrEqual(56)
      const bounds = await page.locator('.attract-copy').last().boundingBox()
      const window = await page.locator('.attract-window').boundingBox()
      expect(bounds!.y).toBeGreaterThanOrEqual(window!.y)
      expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(window!.y + window!.height)
    }
    await page.getByRole('button', { name: 'English', exact: true }).click()
    // No manual controls are contained in the carousel; the only button is Start.
    await expect(carousel.getByRole('button')).toHaveCount(2)
    await expect(carousel.getByRole('button', {name: /Create.*account|Gumawa.*account/i})).toBeVisible()
    await page.clock.fastForward(6000)
  }
  await expect(carousel).toHaveAttribute('data-slide', '0')
  for (let index = 0; index < 5; index++) {
    await page.clock.fastForward(index * 6000)
    // fastForward fires interval once; runFor advances each six-second step.
    for (let step = 1; step < index; step++) await page.clock.fastForward(6000)
    await expect(carousel).toHaveAttribute('data-slide', String(index))
    await start.click()
    await expect(page).toHaveURL(/#qr$/)
    await expect(page.locator('.attract-window')).toHaveCount(0)
    await page.getByRole('button', { name: 'Cancel session', exact: true }).click()
    await expect(carousel).toHaveAttribute('data-slide', '0')
  }
  await page.goto('/maintenance.html')
  await expect(page.locator('.attract-window')).toHaveCount(0)
})

// Real time verifies the actual horizontal transition, not just timer state.
test('rendered promotional slides in both languages', async ({ page }, info) => {
  test.setTimeout(45000)
  const folder = resolve('.tools/test-captures/ui-redesign/screenshots', info.project.name)
  mkdirSync(folder, { recursive: true })
  await page.goto('/')
  for (let index = 0; index < 5; index++) {
    await expect(page.locator('.idle-screen')).toHaveAttribute('data-slide', String(index), { timeout: 8000 })
    await expect(page.locator('.attract-slide')).toHaveCount(1)
    for (const language of ['English', 'Filipino']) {
      await page.getByRole('button', { name: language, exact: true }).click()
      await expect(page.locator('html')).toHaveAttribute('lang', language === 'English' ? 'en' : 'fil')
      await page.screenshot({ path: resolve(folder, `slide-${index + 1}-${language}.png`) })
      for (const selector of ['.attract-copy', '.promo-board']) {
        const content = page.locator(selector)
        if (await content.count()) {
          const b = (await content.boundingBox())!, w = (await page.locator('.attract-window').boundingBox())!
          expect(b.y).toBeGreaterThanOrEqual(w.y)
          expect(b.y + b.height).toBeLessThanOrEqual(w.y + w.height)
          expect(b.x).toBeGreaterThanOrEqual(w.x)
          expect(b.x + b.width).toBeLessThanOrEqual(w.x + w.width)
        }
      }
    }
  }
  await expect(page.locator('.idle-screen')).toHaveAttribute('data-slide', '0', { timeout: 8000 })
  await expect(page.locator('.attract-slide')).toHaveCount(1)
})
