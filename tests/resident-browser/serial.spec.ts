import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'

test('synthetic USB sensors drive real Laravel and kiosk; QR authorization never turns a passage into points',async({page,context})=>{
  test.skip(process.env.SMARTCYCLE_ISOLATED_SERIAL!=='1','Requires isolated synthetic serial fixture')
  test.setTimeout(90000)
  const php=process.env.SMARTCYCLE_PHP!,origin=process.env.RESIDENT_ORIGIN!,token=readFileSync(process.env.GATEWAY_TOKEN_FILE!,'utf8').trim()
  const central=(args:string[])=>execFileSync(php,['artisan',...args],{cwd:resolve('apps/central-api'),env:process.env,windowsHide:true,encoding:'utf8'})
  const sensor=async(body:object)=>{const response=await fetch(`http://127.0.0.1:${process.env.SERIAL_TEST_PORT}/sample`,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)});expect(response.status).toBe(200)}
  const diagnostics=await context.newPage()
  let sessionWrites=0
  diagnostics.on('request',r=>{if(r.method()==='POST'&&r.url().endsWith('/local-api/sessions'))sessionWrites++})
  await diagnostics.goto(process.env.KIOSK_ORIGIN!+'/official/?sensors=1')
  await expect(diagnostics.getByRole('heading',{name:'Live USB sensor test'})).toBeVisible()
  await expect(diagnostics.getByRole('complementary',{name:'Physical sensor status'})).toContainText('Connected')
  await sensor({presence:true,raw:1200,distanceCm:10})
  await expect(diagnostics.getByRole('complementary',{name:'Physical sensor status'})).toContainText('1200')
  await expect(diagnostics.getByRole('complementary',{name:'Physical sensor status'})).toContainText('10.0 cm')
  await sensor({presence:false,raw:1000,distanceCm:25})
  await expect(diagnostics.getByRole('complementary',{name:'Physical sensor status'})).toContainText('Beam clear')
  expect(sessionWrites).toBe(0)
  await diagnostics.close()
  await page.goto(origin+'/register');await page.getByLabel('Full name').fill('Synthetic USB Resident');await page.getByLabel('Mobile number',{exact:true}).fill('09170000040');await page.getByLabel('Password',{exact:true}).fill('A private serial phrase 92');await page.getByLabel('Confirm password').fill('A private serial phrase 92')
  const sent=page.waitForResponse(r=>r.url().endsWith('/otp/request'));await page.getByRole('button',{name:'Send Verification Code',exact:true}).click();const id=(await(await sent).json()).challengeId
  await page.getByLabel('Six-digit verification code').fill(central(['resident:mock-otp',id]).trim());await page.getByRole('button',{name:'Verify number',exact:true}).click();await expect(page.getByRole('heading',{name:'Sign in',exact:true})).toBeVisible()
  central(['resident:approve-development','+639170000040'])
  await page.getByLabel('Password',{exact:true}).fill('A private serial phrase 92');await page.getByRole('button',{name:'Sign In',exact:true}).click();await expect(page.locator('.balance-card strong')).toHaveText('0')
  const kiosk=await context.newPage();let link='';kiosk.on('response',async r=>{if(r.url().endsWith('/local-api/links')&&r.request().method()==='POST'&&r.status()===200)link=(await r.json()).url});await kiosk.goto(process.env.KIOSK_ORIGIN!+'/#qr')
  const status=kiosk.getByRole('complementary',{name:'Physical sensor status'})
  await expect(status).toContainText('Connected');await expect(status).toContainText('Gate disabled')
  await expect(kiosk.getByAltText('Scan to link your account to this inspected bottle session')).toHaveCount(0)
  await expect(kiosk.getByTestId('bottle-status')).toHaveText('Ready to recycle')
  await sensor({presence:true,raw:1000,distanceCm:25});await expect(kiosk.getByTestId('bottle-status')).toHaveText('Bottle detected');await sensor({presence:true,raw:-1000,distanceCm:25});await expect(kiosk.getByTestId('bottle-status')).toHaveText('Inspecting bottle');await expect(kiosk.locator('.weight-readout')).toContainText('20')
  await expect(kiosk.getByAltText('Scan to link your account to this inspected bottle session')).toBeVisible()
  await expect(kiosk.getByRole('button',{name:'Detect bottle',exact:true})).toHaveCount(0)
  await expect.poll(async()=>new URL(link).hash.slice(7,13).toUpperCase()).toBe(await kiosk.locator('.resident-link strong').textContent())
  await page.goto(link);await page.getByRole('button',{name:'Link my session',exact:true}).click();await expect(page.getByRole('heading',{name:'You’re connected.'})).toBeVisible()
  await expect(kiosk.getByLabel('Resident points')).toContainText('Synthetic USB Resident')
  await kiosk.waitForTimeout(500) // Ensure the clear baseline after stable weight.
  await sensor({presence:false,raw:1000,distanceCm:5});await kiosk.waitForTimeout(400);await sensor({presence:false,raw:1000,distanceCm:25})
  await expect(status).toContainText('Drop-path passage observed');await expect(kiosk.getByTestId('bottle-count')).toHaveText('0')
  await kiosk.screenshot({path:resolve('.tools','serial-kiosk-integration.png'),fullPage:true})
  const counts=execFileSync(php,['-r',"$db=new PDO('sqlite:'.getenv('DB_DATABASE'));echo $db->query('SELECT COUNT(*) FROM local_transactions')->fetchColumn().':'.$db->query(\"SELECT COUNT(*) FROM operation_events WHERE type='passage_observed'\")->fetchColumn();"],{env:process.env,windowsHide:true,encoding:'utf8'})
  expect(counts).toBe('0:1')
  await page.goto(origin+'/dashboard');await expect(page.locator('.balance-card strong')).toHaveText('0')
  await sensor({disconnected:true});await expect(status).toContainText('Disconnected');await expect(kiosk.getByTestId('bottle-status')).toHaveText('Processing stopped safely')
  await sensor({reconnect:true});await expect(status).toContainText('Connected');await expect(kiosk.getByTestId('bottle-count')).toHaveText('0');await expect(kiosk.getByTestId('bottle-status')).toHaveText('Processing stopped safely')
  await kiosk.close()
})
