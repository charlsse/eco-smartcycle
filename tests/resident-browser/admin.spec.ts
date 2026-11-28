import {test,expect} from '@playwright/test'
import {execFileSync} from 'node:child_process'
import {resolve} from 'node:path'
test('audit isolated admin browser controls, XSS rendering, SQL search and access changes',async({page,request})=>{
 test.setTimeout(90000)
 if(!process.env.RESIDENT_DATABASE?.startsWith(process.env.RESIDENT_TEST_RUN!))throw Error('Isolation required')
 const php=process.env.SMARTCYCLE_PHP!, central=process.env.RESIDENT_API_TARGET!
 const seed=`$db=new PDO('sqlite:'.getenv('RESIDENT_DATABASE'));$db->exec(file_get_contents('admin-schema.sql'));$q=$db->prepare('INSERT INTO administrators(id,email,password,created_at) VALUES(?,?,?,?)');$q->execute(['audit-admin','audit@example.test',password_hash('Audit isolated phrase 83',PASSWORD_BCRYPT),gmdate('c')]);$q=$db->prepare('INSERT INTO residents(id,name,email,password,status,created_at,mobile,mobile_verified_at) VALUES(?,?,?,?,?,?,?,?)');$q->execute(['audit-resident','<img src=x onerror=window.auditXss=1>','audit-resident@example.test','unused','pending',gmdate('c'),'+639170009999',gmdate('c')]);`;
 execFileSync(php,['-r',seed],{cwd:resolve('apps/central-api'),env:process.env,windowsHide:true})
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message))
 await page.goto(central+'/admin');await expect(page.locator('#login')).toBeVisible()
 await page.getByLabel('Email address').fill('audit@example.test');await page.getByLabel('Password',{exact:true}).fill('Audit isolated phrase 83');await page.locator('#login-form button[type=submit]').click()
 await expect(page.locator('#app')).toBeVisible();await expect(page.locator('#stats .stat')).toHaveCount(4)
 for(const tab of ['residents','devices','transactions','audit','overview']){await page.locator(`[data-tab=${tab}]`).click();await expect(page.locator('#records')).not.toContainText('Loading records')}
 await page.locator('[data-tab=residents]').click();await expect(page.locator('#records')).toContainText('<img src=x onerror=window.auditXss=1>');expect(await page.evaluate(()=>(window as any).auditXss)).toBeUndefined();expect(await page.locator('#records img').count()).toBe(0)
 await page.getByLabel('Search records').fill("' OR 1=1 --");await page.locator('#search-form button').click();await expect(page.locator('#records')).toContainText('No records found')
 await page.getByLabel('Search records').fill('audit-resident');await page.locator('#search-form button').click();await page.getByRole('button',{name:'Manage',exact:true}).click();await expect(page.locator('#edit-dialog')).toBeVisible();await page.locator('#cancel-edit').click()
 await page.getByRole('button',{name:'Manage',exact:true}).click();await page.locator('#status').selectOption('active');await page.locator('#reason').fill('Isolated audit approval');await page.locator('#save-edit').click();await expect(page.locator('#edit-dialog')).not.toBeVisible();await expect(page.locator('#records')).toContainText('active')
 await page.locator('[data-tab=devices]').click();await page.getByRole('button',{name:'Manage access'}).first().click();await page.locator('#enabled').selectOption('0');await page.locator('#reason').fill('Isolated audit disable');await page.locator('#save-edit').click();await expect(page.locator('#records')).toContainText('disabled')
 await page.getByRole('button',{name:'Manage access'}).first().click();await page.locator('#enabled').selectOption('1');await page.locator('#reason').fill('Restore isolated fixture access');await page.locator('#save-edit').click();await expect(page.locator('#records')).toContainText('enabled');await page.locator('[data-tab=transactions]').click();await expect(page.locator('#export')).toBeVisible();const csv=await page.request.get(central+'/admin-api/export');expect(csv.status()).toBe(200);expect(await csv.text()).toContain('Transaction ID')
 for(const width of [390,768,1440]){await page.setViewportSize({width,height:900});await page.screenshot({path:resolve('.tools/test-captures',`admin-${width}.png`),fullPage:true});console.log('Admin viewport',width,'document width',await page.evaluate(()=>document.documentElement.scrollWidth))}
 await page.locator('#logout').click();await expect(page.locator('#login')).toBeVisible();expect((await page.request.get(central+'/admin-api/data')).status()).toBe(401);expect(errors).toEqual([])
})
