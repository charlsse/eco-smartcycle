import { test, expect } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
for (const [width, height] of [[1920,1080],[1366,768],[1280,800]]) {
  test(`deployment maintenance page ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width: width!, height: height! })
    await page.goto('/maintenance.html')
    await expect(page.getByRole('heading')).toHaveText('Temporarily unavailable')
    await expect(page.getByRole('img')).toBeVisible()
    for (const name of ['English','Filipino']) {
      await page.getByRole('button',{name,exact:true}).click()
      expect(await page.evaluate(()=>document.documentElement.scrollHeight<=innerHeight && document.documentElement.scrollWidth<=innerWidth)).toBe(true)
      for (const button of await page.getByRole('button').all()) expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(56)
    }
    const folder=resolve('.tools/test-captures/ui-redesign/screenshots',`${width}x${height}`); mkdirSync(folder,{recursive:true})
    await page.screenshot({path:resolve(folder,'maintenance-deployment-fil.png')})
  })
}
