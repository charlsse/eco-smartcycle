import { test, expect } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'

test('password enrollment, recovery, persistent browser restoration and logout revocation', async ({ browser }) => {
  const php=process.env.SMARTCYCLE_PHP!, origin=process.env.RESIDENT_ORIGIN!
  const command=(code:string)=>execFileSync(php,['-r',code],{env:process.env,windowsHide:true,encoding:'utf8'})
  if(!process.env.RESIDENT_DATABASE?.startsWith(process.env.RESIDENT_TEST_RUN!))throw Error('Isolated database required')
  command(`$db=new PDO('sqlite:'.getenv('RESIDENT_DATABASE'));$db->exec("INSERT INTO residents VALUES('legacy-password-test','Legacy','legacy-password@test.invalid','unusable','pending','2026-01-01','+639170000030','2026-01-01')");`)
  const context=await browser.newContext(), page=await context.newPage()
  await page.goto(origin+'/login')
  await page.getByRole('button',{name:'Set Up Password',exact:true}).click()
  await page.getByLabel('Mobile number',{exact:true}).fill('09170000030')
  async function verify(){
    const pending=page.waitForResponse(r=>r.url().endsWith('/otp/request'))
    await page.getByRole('button',{name:'Send Verification Code',exact:true}).click()
    const response=await pending;expect(response.status(),await response.text()).toBe(200)
    const id=(await response.json()).challengeId
    const code=execFileSync(php,['artisan','resident:mock-otp',id],{cwd:resolve('apps/central-api'),env:process.env,windowsHide:true,encoding:'utf8'}).trim()
    await page.getByLabel('Six-digit verification code').fill(code)
    await page.getByRole('button',{name:'Verify number',exact:true}).click()
    await expect(page.getByRole('heading',{name:'Create your password',exact:true})).toBeVisible()
  }
  await verify()
  const first='A secret garden phrase 41', second='Another secret garden phrase 73'
  async function save(password:string){await page.getByLabel('Password',{exact:true}).fill(password);await page.getByLabel('Confirm password').fill(password);await page.getByRole('button',{name:'Save password',exact:true}).click();await expect(page.getByRole('heading',{name:'Sign in',exact:true})).toBeVisible()}
  await save(first)
  await page.getByLabel('Password',{exact:true}).fill(first);await page.getByLabel('Remember Me').check();await page.getByRole('button',{name:'Sign In',exact:true}).click()
  await expect(page.locator('.balance-card strong')).toHaveText('0')
  const cookies=await context.cookies();const remembered=cookies.filter(c=>c.name==='resident_remember')
  expect(remembered).toHaveLength(1);expect(remembered[0].secure).toBe(true);expect(remembered[0].httpOnly).toBe(true)
  await context.close()
  const restarted=await browser.newContext();await restarted.addCookies(remembered)
  const restored=await restarted.newPage();await restored.goto(origin+'/dashboard');await expect(restored.locator('.balance-card strong')).toHaveText('0')
  const rotated=(await restarted.cookies()).filter(c=>c.name==='resident_remember');expect(rotated[0].value).not.toBe(remembered[0].value)
  await restored.getByRole('button',{name:'Sign out',exact:true}).click()
  const replay=await browser.newContext();await replay.addCookies(rotated);const replayPage=await replay.newPage();await replayPage.goto(origin+'/dashboard');await expect(replayPage.getByRole('heading',{name:'Sign in',exact:true})).toBeVisible();await replay.close()
  await restarted.close()
  const reset=await browser.newContext();const resetPage=await reset.newPage();await resetPage.goto(origin+'/login')
  await resetPage.getByRole('button',{name:'Forgot Password',exact:true}).click();await resetPage.getByLabel('Mobile number',{exact:true}).fill('09170000030')
  command("$db=new PDO('sqlite:'.getenv('RESIDENT_DATABASE'));$db->exec('UPDATE otp_challenges SET created_at=created_at-61');")
  const request=resetPage.waitForResponse(r=>r.url().endsWith('/otp/request'));await resetPage.getByRole('button',{name:'Send Verification Code',exact:true}).click();const challenge=(await (await request).json()).challengeId
  const code=execFileSync(php,['artisan','resident:mock-otp',challenge],{cwd:resolve('apps/central-api'),env:process.env,windowsHide:true,encoding:'utf8'}).trim()
  await resetPage.getByLabel('Six-digit verification code').fill(code);await resetPage.getByRole('button',{name:'Verify number',exact:true}).click()
  await resetPage.getByLabel('Password',{exact:true}).fill(second);await resetPage.getByLabel('Confirm password').fill(second);await resetPage.getByRole('button',{name:'Save password',exact:true}).click()
  await expect(resetPage.getByRole('heading',{name:'Sign in',exact:true})).toBeVisible();await expect(resetPage.getByRole('button',{name:'Sign In',exact:true})).toBeEnabled()
  await resetPage.getByLabel('Password',{exact:true}).fill(first);await resetPage.getByRole('button',{name:'Sign In',exact:true}).click();await expect(resetPage.getByRole('alert')).toContainText('incorrect')
  await resetPage.getByLabel('Password',{exact:true}).fill(second);await resetPage.getByRole('button',{name:'Sign In',exact:true}).click();await expect(resetPage.locator('.balance-card strong')).toHaveText('0')
  await reset.close()
})
