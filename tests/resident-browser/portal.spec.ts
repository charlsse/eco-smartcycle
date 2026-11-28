const portalOrigin=process.env.RESIDENT_ORIGIN!, kioskOrigin=process.env.KIOSK_ORIGIN!
import { test, expect } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { mkdirSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'
const php=process.env.SMARTCYCLE_PHP!
function clearTestCooldown(){
 if(!process.env.RESIDENT_TEST_RUN||!process.env.RESIDENT_DATABASE?.startsWith(process.env.RESIDENT_TEST_RUN))throw Error('Isolated database required')
 execFileSync(php,['-r',"$db=new PDO('sqlite:'.getenv('RESIDENT_DATABASE'));$db->exec('UPDATE otp_challenges SET created_at=created_at-61');"],{env:process.env,windowsHide:true})
}
function central(args:string[]){return execFileSync(php,['artisan',...args],{cwd:resolve('apps/central-api'),env:process.env,windowsHide:true,encoding:'utf8'})}
test('resident registration, device QR linking, validated deposit, pending and idempotent confirmation',async({page,context})=>{
 test.setTimeout(120000)
 await page.goto('/register');await page.getByLabel('Full name').fill('Development Resident');await page.getByLabel('Mobile number',{exact:true}).fill('09170000001')
 await page.getByLabel('Password',{exact:true}).fill('My private river phrase 83');await page.getByLabel('Confirm password').fill('My private river phrase 83')
 const request=page.waitForResponse(r=>r.url().endsWith('/otp/request'));await page.getByRole('button',{name:'Send Verification Code',exact:true}).click();const challenge=(await (await request).json()).challengeId
 for(const [width,height]of [[390,844],[768,1024],[1440,1000]]){await page.setViewportSize({width,height});await expect(page.getByLabel('Six-digit verification code')).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await page.screenshot({path:resolve('.tools/test-captures/resident-portal/screenshots',`otp-${width}.png`),fullPage:true})}
 await page.setViewportSize({width:1366,height:900})
 await page.getByLabel('Six-digit verification code').fill(central(['resident:mock-otp',challenge]).trim());await page.getByRole('button',{name:'Verify number',exact:true}).click()
 await page.getByLabel('Password',{exact:true}).fill('My private river phrase 83');await page.getByRole('button',{name:'Sign In',exact:true}).click()
 await expect(page.getByText('Account verification pending',{exact:true})).toBeVisible();await expect(page.locator('.balance-card strong')).toHaveText('0')
 const cookie=(await context.cookies()).find(c=>c.name==='smartcycle_resident');expect(cookie?.httpOnly).toBe(true);expect(cookie?.sameSite).toBe('Strict')
 const noCsrf=await page.request.patch('/resident-api/profile',{data:{name:'Attack'},headers:{Origin:portalOrigin}});expect(noCsrf.status()).toBe(419)
 const machine=await page.request.post('/api/v1/events',{data:{}});expect(machine.status()).not.toBe(200)
 central(['resident:approve-development','+639170000001'])
 await page.reload();await expect(page.getByText('Account verification pending',{exact:true})).toHaveCount(0)
 const kiosk=await context.newPage();let link: {url:string};kiosk.on('response',async r=>{if(r.url().endsWith('/local-api/links')&&r.request().method()==='POST'&&r.status()===200)link=await r.json()})
 await kiosk.goto(kioskOrigin+'/#qr')
 await expect(kiosk.getByTestId('bottle-status')).toHaveText('Ready to recycle')
 await expect(kiosk.getByRole('img',{name:/Scan to link/})).toHaveCount(0)
 for(const name of ['Detect bottle','Send measurement','Eligible bottle']) {
  const response=kiosk.waitForResponse(r=>r.url().endsWith('/local-api/events')&&r.request().method()==='POST')
  const qr = name === 'Eligible bottle' ? kiosk.waitForResponse(r=>r.url().endsWith('/local-api/links') && r.request().method()==='POST') : undefined
  await kiosk.getByRole('button',{name,exact:true}).click();expect((await response).status()).toBe(200)
  if(qr) { const result=await qr; expect(result.status(), await result.text()).toBe(200) }
 }
 await expect(kiosk.getByAltText('Scan to link your account to this inspected bottle session')).toBeVisible()
 const previous=link!
 const regenerated=kiosk.waitForResponse(r=>r.url().endsWith('/local-api/links') && r.request().method()==='POST')
 await kiosk.getByRole('button',{name:'New code',exact:true}).click()
 const refreshed=await regenerated;expect(refreshed.status(),await refreshed.text()).toBe(200)
 link=await refreshed.json();expect(link!.url).not.toBe(previous.url)
 await expect(kiosk.getByAltText('Scan to link your account to this inspected bottle session')).toBeVisible()
 for(const [width,height]of [[1920,1080],[1366,768],[1280,800]]) {
  await kiosk.setViewportSize({width,height})
  await expect(kiosk.getByRole('heading',{name:'Scan to Identify Yourself'})).toBeVisible()
  expect(await kiosk.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
  await kiosk.screenshot({path:resolve('.tools/test-captures/approved-flow/screenshots', 'qr-'+width+'.png'),fullPage:true})
 }
 await page.getByRole('button',{name:'Sign out'}).click();await expect(page).toHaveURL(portalOrigin+'/');clearTestCooldown();await page.goto(link!.url)
 await page.getByLabel('Mobile number',{exact:true}).fill('09170000001');await page.getByLabel('Password',{exact:true}).fill('My private river phrase 83');await page.getByRole('button',{name:'Sign In',exact:true}).click();await expect(page).toHaveURL(/\/link$/)
 await page.getByRole('button',{name:'Link my session'}).click();await expect(page.getByRole('heading',{name:'You’re connected.'})).toBeVisible()
 await expect(kiosk.getByRole('img',{name:/Scan to link/})).toHaveCount(0)
 await expect(kiosk.getByLabel('Resident points')).toContainText('Development Resident')
 await expect(kiosk.getByLabel('Resident points')).toContainText('Confirmed Eco-Points: 0')
 await kiosk.screenshot({path:resolve('.tools/test-captures/approved-flow/screenshots','linked-resident-points.png'),fullPage:true})
 for(const name of ['Acknowledge gate command','Confirm gate open','Confirm physical deposit']) {
  const response=kiosk.waitForResponse(r=>r.url().endsWith('/local-api/events')&&r.request().method()==='POST')
  await kiosk.getByRole('button',{name,exact:true}).click();const event=await response;expect(event.status(), await event.text()).toBe(200)
 }
 await expect(kiosk.getByTestId('bottle-count')).toHaveText('1')
 await kiosk.reload();await expect(kiosk.getByTestId('bottle-count')).toHaveText('1')
 await kiosk.getByRole('button',{name:'End session',exact:true}).click();await expect(kiosk.getByRole('alert')).toContainText('Finishing your session safely')
 await kiosk.reload();await expect(kiosk.getByRole('alert')).toContainText('Finishing your session safely')
 await kiosk.getByRole('button',{name:'Request safe recovery',exact:true}).click();await kiosk.getByRole('button',{name:'Confirm safe reset',exact:true}).click();await expect(kiosk).toHaveURL(/#idle$/)
 function sync(mode:string){return execFileSync(php,['artisan','smartcycle:sync','resident-integration'],{cwd:resolve('apps/local-api'),env:{...process.env,RESIDENT_MOCK_CONFIRMATION:mode},windowsHide:true,encoding:'utf8'})}
 sync('pending');await page.goto('/dashboard');await expect(page.locator('.balance-card strong')).toHaveText('0');await expect(page.locator('.status-pending')).toHaveText('Pending')
 await expect.poll(()=>sync('confirm'),{timeout:20000}).toContain('reconciled: 1');expect(sync('confirm')).toContain('reconciled: 0')
 await page.getByRole('button',{name:'Refresh account'}).click();await expect(page.locator('.balance-card strong')).toHaveText('7');await expect(page.locator('.status-confirmed')).toHaveText('Confirmed')
 const folder=resolve('.tools/test-captures/resident-portal/screenshots');mkdirSync(folder,{recursive:true})
 for(const [width,height]of [[390,844],[768,1024],[1366,900]]) {
  await page.setViewportSize({width,height})
  for(const view of ['dashboard','history','rewards','profile']) {
   await page.goto('/'+view);await expect(page.locator('.account-content h1')).toBeVisible()
   if(view==='dashboard')await expect(page.locator('.balance-card strong')).toHaveText('7')
   expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
   await page.screenshot({path:resolve(folder,`${view}-${width}.png`),fullPage:true})
  }
 }
 await page.setViewportSize({width:1366,height:900})
 await page.goto(link.url);await page.getByRole('button',{name:'Link my session'}).click();await expect(page.getByRole('alert')).toContainText('expired or has already been used')
 await page.goto('/rewards');await expect(page.getByText('Something to look forward to')).toBeVisible();await expect(page.getByRole('button',{name:/redeem/i})).toHaveCount(0)
 await page.getByRole('button',{name:'Sign out'}).click();await page.goto('/dashboard');await expect(page.getByRole('heading',{name:'Sign in',exact:true})).toBeVisible()
 clearTestCooldown()
 await page.getByLabel('Mobile number',{exact:true}).fill('+639170000001')
 await page.getByLabel('Password',{exact:true}).fill('wrong');await page.getByRole('button',{name:'Sign In',exact:true}).click();await expect(page.getByRole('alert')).toContainText('incorrect')
 await page.getByLabel('Password',{exact:true}).fill('My private river phrase 83');await page.getByRole('button',{name:'Sign In',exact:true}).click()
 await expect(page.locator('.balance-card strong')).toHaveText('7')
 await page.goto('/profile');await expect(page.getByLabel('Full name')).toHaveValue('Development Resident');await expect(page.getByLabel('Verified mobile number')).toHaveValue('+639170000001')
 const deniedChange=await page.request.post('/resident-api/otp/request',{data:{purpose:'change',mobile:'09170000002'},headers:{Origin:portalOrigin,'X-CSRF-TOKEN':(await (await page.request.get('/resident-api/session')).json()).csrfToken}});expect(deniedChange.status()).toBe(403)
 await page.getByRole('button',{name:'Change mobile number',exact:true}).click()
 clearTestCooldown()
 for(const step of ['current','new']){
  if(step==='new')await page.getByLabel('Mobile number',{exact:true}).fill('09170000002')
  const sent=page.waitForResponse(r=>r.url().endsWith('/otp/request'));await page.getByRole('button',{name:'Send Verification Code',exact:true}).click();const id=(await (await sent).json()).challengeId
  await page.getByLabel('Six-digit verification code').fill(central(['resident:mock-otp',id]).trim());await page.getByRole('button',{name:'Verify number',exact:true}).click()
  if(step==='current')await expect(page.getByRole('heading',{name:'Verify your new number'})).toBeVisible()
 }
 await expect(page.getByLabel('Verified mobile number')).toHaveValue('+639170000002');await page.goto('/dashboard');await expect(page.locator('.balance-card strong')).toHaveText('7')
 await page.getByRole('button',{name:'Sign out'}).click()
 await kiosk.close()
})
test.beforeEach(() => {
 const run=resolve(process.env.RESIDENT_TEST_RUN || 'invalid')
 if(!run.startsWith(resolve('.tools') + '\\resident-'))throw Error('Isolated test cache required')
 const cache=resolve(run,'central-runtime','cache')
 if(!cache.startsWith(run+'\\'))throw Error('Unexpected cache path')
 rmSync(cache,{recursive:true,force:true});mkdirSync(cache,{recursive:true})
})

test('public landing and resident layouts at mobile tablet and desktop sizes',async({page})=>{
 const folder=resolve('.tools/test-captures/resident-portal/screenshots');mkdirSync(folder,{recursive:true})
 for(const [width,height]of [[390,844],[768,1024],[1440,1000]]){
  await page.setViewportSize({width,height});await page.goto('/');await expect(page.getByRole('heading',{name:/Small actions/})).toBeVisible();await expect(page.getByText(/Touch to start|Simulate QR scan|hardware diagnostics/i)).toHaveCount(0)
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await page.screenshot({path:resolve(folder,`landing-${width}.png`),fullPage:true})
  await page.goto('/login');await expect(page.getByLabel('Mobile number',{exact:true})).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await page.screenshot({path:resolve(folder,`login-${width}.png`),fullPage:true})
 }
})
