import { expect, test } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'

test('new residents register on the kiosk with automatic keyboards and no shared login', async ({ page, context }) => {
  test.setTimeout(90000)
  await page.route('**/portal-entry', route => route.fulfill({ json: { url: 'https://residents.example.org/login' } }))
  const portal = process.env.RESIDENT_ORIGIN!, kiosk = process.env.KIOSK_ORIGIN!
  const sizes = [[1920,1080], [1366,768], [1280,800]]
  for (let index = 0; index < sizes.length; index++) {
    const [width, height] = sizes[index]!
    await page.setViewportSize({ width: width!, height: height! })
    await page.goto(kiosk)
    await page.getByRole('button', { name: 'New user? Create account', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Create your account' })).toBeVisible()
    const name = page.getByLabel('Full name'), phone = page.getByLabel('Mobile number')
    const keyboard = page.getByRole('group', { name: 'Touchscreen keyboard' })
    await name.fill('New Kiosk Resident ' + index)
    await expect(keyboard.getByRole('button', { name: 'q', exact: true })).toBeVisible()
    await keyboard.getByRole('button', { name: 'Done', exact: true }).click()
    await page.getByLabel('Password',{exact:true}).fill('My private river phrase 83');await keyboard.getByRole('button',{name:'Done',exact:true}).click()
    await page.getByLabel('Confirm password').fill('My private river phrase 83');await keyboard.getByRole('button',{name:'Done',exact:true}).click()
    if (index === 0) {
      await phone.fill('123'); await keyboard.getByRole('button', { name: 'Done', exact: true }).click()
      await page.getByRole('button', { name: 'Send verification code', exact: true }).click()
      await expect(page.getByRole('alert')).toContainText('valid Philippine mobile number')
      await expect(page.getByRole('button', { name: 'Send verification code', exact: true })).toBeEnabled()
    }
    await phone.fill('0917000001' + index)
    await expect(keyboard.getByRole('button', { name: 'q', exact: true })).toHaveCount(0)
    await expect(keyboard.getByRole('button', { name: '1', exact: true })).toBeVisible()
    const phoneBounds = (await phone.boundingBox())!, keyboardBounds = (await keyboard.boundingBox())!
    expect(phoneBounds.y + phoneBounds.height).toBeLessThanOrEqual(keyboardBounds.y)
    await keyboard.getByRole('button', { name: 'Done', exact: true }).click()
    await page.screenshot({ path: resolve('.tools/test-captures/approved-flow/screenshots', 'registration-' + width + '.png') })
    await page.getByLabel('Password', {exact:true}).fill('My private river phrase 83')
    await keyboard.getByRole('button', {name:'Done',exact:true}).click()
    await page.getByLabel('Confirm password').fill('My private river phrase 83')
    await keyboard.getByRole('button', {name:'Done',exact:true}).click()
    const requested = page.waitForResponse(r => r.url().endsWith('/registration/otp/request'))
    await page.getByRole('button', { name: 'Send verification code', exact: true }).click()
    const response = await requested
    expect(response.status(), await response.text()).toBe(200)
    const challengeId = (await response.json()).challengeId
    const otp = execFileSync(process.env.SMARTCYCLE_PHP!, ['artisan', 'resident:mock-otp', challengeId], { cwd: resolve('apps/central-api'), env: process.env, windowsHide: true, encoding: 'utf8' }).trim()
    const code = page.getByLabel('Six-digit verification code')
    await code.click()
    for (const digit of otp) await keyboard.getByRole('button', { name: digit, exact: true }).click()
    await expect(code).toHaveValue(otp)
    await page.screenshot({ path: resolve('.tools/test-captures/approved-flow/screenshots', 'registration-otp-' + width + '.png') })
    const verified = page.waitForResponse(r => r.url().endsWith('/registration/otp/verify'))
    await keyboard.getByRole('button', { name: 'Done', exact: true }).click()
    await page.getByRole('button', { name: 'Verify and create account', exact: true }).click()
    expect((await verified).status()).toBe(200)
    await expect(page.getByRole('heading', { name: 'Account Created Successfully!', exact: true })).toBeVisible()
    await expect(page.getByText('Your mobile number has been verified.')).toBeVisible()
    await expect(page.getByAltText('Resident Portal sign-in QR code')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Finish', exact: true })).toBeInViewport()
    await page.screenshot({ path: resolve('.tools', 'registration-success-' + width + '.png'), fullPage: true })
    await expect(page.getByRole('textbox')).toHaveCount(0)
    await expect(keyboard).toHaveCount(0)
    const resident = await context.request.get(portal + '/resident-api/session')
    expect((await resident.json()).resident).toBeNull()
    await page.getByRole('button', { name: 'Finish', exact: true }).click()
    await expect(page.getByRole('button', { name: 'New user? Create account', exact: true })).toBeVisible()
  }
  await page.getByRole('button', { name: 'New user? Create account', exact: true }).click()
  await expect(page.getByLabel('Full name')).toHaveValue('')
  await expect(page.getByLabel('Mobile number')).toHaveValue('')
  await page.getByRole('button', { name: 'Filipino', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Gumawa ng account' })).toBeVisible()
  await page.getByRole('button', { name: 'Bumalik', exact: true }).click()
})
