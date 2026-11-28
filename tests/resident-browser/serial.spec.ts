import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'

test('isolated USB fixture pairs before insertion and preserves two observations without physical deposits or points',async({page,context})=>{
  test.skip(process.env.SMARTCYCLE_ISOLATED_SERIAL!=='1','Requires isolated synthetic serial fixture')
  test.setTimeout(90000)
  const php=process.env.SMARTCYCLE_PHP!,origin=process.env.RESIDENT_ORIGIN!,token=readFileSync(process.env.GATEWAY_TOKEN_FILE!,'utf8').trim()
  const central=(args:string[])=>execFileSync(php,['artisan',...args],{cwd:resolve('apps/central-api'),env:process.env,windowsHide:true,encoding:'utf8'})
  const sensor=async(body:object)=>{const response=await fetch(`http://127.0.0.1:${process.env.SERIAL_TEST_PORT}/sample`,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)});expect(response.status).toBe(200)}
  await page.goto(origin+'/register');await page.getByLabel('Full name').fill('Synthetic USB Resident');await page.getByLabel('Mobile number',{exact:true}).fill('09170000040');await page.getByLabel('Password',{exact:true}).fill('A private serial phrase 92');await page.getByLabel('Confirm password').fill('A private serial phrase 92')
  const sent=page.waitForResponse(r=>r.url().endsWith('/otp/request'));await page.getByRole('button',{name:'Send Verification Code',exact:true}).click();const id=(await(await sent).json()).challengeId
  await page.getByLabel('Six-digit verification code').fill(central(['resident:mock-otp',id]).trim());await page.getByRole('button',{name:'Verify number',exact:true}).click();await expect(page.getByRole('heading',{name:'Sign in',exact:true})).toBeVisible()
  central(['resident:approve-development','+639170000040'])
  await page.getByLabel('Password',{exact:true}).fill('A private serial phrase 92');await page.getByRole('button',{name:'Sign In',exact:true}).click();await expect(page.locator('.balance-card strong')).toHaveText('0')
  const kiosk=await context.newPage(); let link=''
  kiosk.on('response',async response=>{if(response.url().endsWith('/local-api/links')&&response.request().method()==='POST'&&response.status()===200)link=(await response.json()).url})
  await kiosk.goto(process.env.KIOSK_ORIGIN!+'/official/#qr')
  await expect(kiosk.getByAltText('Scan to link your account to this inspected bottle session')).toBeVisible()
  await expect(kiosk.getByRole('button',{name:'Test physical sensors'})).toHaveCount(0)
  await expect(kiosk.getByText('Sensor diagnostics',{exact:true})).toHaveCount(0)
  await expect.poll(()=>link).not.toBe('')
  await page.goto(link); await page.getByRole('button',{name:'Link my session',exact:true}).click()
  await expect(page.getByRole('heading',{name:'You’re connected.'})).toBeVisible()
  await expect(kiosk.getByLabel('Resident points')).toContainText('Synthetic USB Resident')
  for(let count=1;count<=2;count++) {
    await sensor({presence:true,raw:1000,distanceCm:25})
    await expect(kiosk.getByTestId('bottle-status')).toHaveText('Bottle detected')
    await sensor({presence:false,raw:-1000,distanceCm:25})
    await expect(kiosk.getByTestId('bottle-status')).toHaveText('Inspecting bottle')
    await expect(kiosk.locator('.weight-readout')).toContainText('20')
    await kiosk.waitForTimeout(500)
    await sensor({presence:false,raw:1000,distanceCm:5});await kiosk.waitForTimeout(400)
    await sensor({presence:false,raw:1000,distanceCm:25})
    await expect(kiosk.getByTestId('bottle-count')).toHaveText('0')
    await expect(kiosk.getByText('Passage observed. Deposit and PET material are unverified. No points awarded.')).toBeVisible()
    execFileSync(php,['artisan','smartcycle:sync',process.env.CENTRAL_DEVICE_ID!],{cwd:resolve('apps/local-api'),env:process.env,windowsHide:true,encoding:'utf8'})
    await page.goto(origin+'/history')
    await expect(page.locator('.history-row')).toHaveCount(0)
    await expect(kiosk.getByRole('button',{name:'Inspect another bottle',exact:true})).toBeEnabled()
    if(count===1) {
      await kiosk.getByRole('button',{name:'Inspect another bottle',exact:true}).click()
      await expect(kiosk.getByTestId('bottle-status')).toHaveText('Ready to recycle')
      await expect(kiosk.getByLabel('Resident points')).toContainText('Synthetic USB Resident')
    }
  }
  await page.goto(origin+'/dashboard');await expect(page.locator('.balance-card strong')).toHaveText('0')
  await kiosk.getByRole('button',{name:'End session',exact:true}).click()
  await expect(kiosk.getByTestId('bottle-status')).toHaveCount(0)
  await kiosk.locator('.start-prompt').click()
  await expect(kiosk.getByAltText('Scan to link your account to this inspected bottle session')).toBeVisible()
  await expect(kiosk.getByTestId('bottle-count')).toHaveText('0')
  await kiosk.getByRole('button',{name:'End session',exact:true}).click()
  await expect(kiosk.getByTestId('bottle-status')).toHaveCount(0)
  await kiosk.close()
})
