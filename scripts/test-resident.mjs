import { createServer } from 'node:net'
import { spawn, spawnSync } from 'node:child_process'
import { mkdirSync, writeFileSync, appendFileSync, readdirSync } from 'node:fs'
import { randomBytes, randomUUID } from 'node:crypto'
import { resolve } from 'node:path'
import { isolatedLaravelRouter } from './isolated-laravel-router.mjs'
// Independent files must not share accounts, device changes, sessions or outboxes.
// Restarting the owned services also bounds development-server cache growth.
if (process.argv.length === 2) {
 let failed=false
 // Serial has its own --serial fixture and is run separately, never counted as a pass here.
 for (const file of readdirSync(resolve('tests/resident-browser')).filter(file=>file.endsWith('.spec.ts') && file!=='serial.spec.ts').sort()) {
  const test=spawn(process.execPath,[process.argv[1],file],{env:process.env,stdio:'inherit',windowsHide:true})
  const code=await new Promise((resolve,reject)=>{test.on('exit',resolve);test.on('error',reject)})
  failed ||= code !== 0
 }
 process.exit(failed ? 1 : 0)
}
async function port(){const server=createServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));const value=server.address().port;await new Promise(r=>server.close(r));return value}
const serialMode=process.argv.includes('--serial')
const [centralPort,localPort,portalPort,kioskPort,gatewayPort,serialTestPort]=await Promise.all([port(),port(),port(),port(),port(),port()])
const root=process.cwd(), run=resolve('.tools',`resident-${randomUUID()}`), php=process.env.SMARTCYCLE_PHP||resolve('.tools/php/php.exe')
mkdirSync(run,{recursive:true});writeFileSync(resolve(run,'local.sqlite'),'')
const local=resolve('apps/local-api'), central=resolve('apps/central-api')
for(const d of ['bootstrap','framework/cache/data','framework/sessions','framework/views','logs'])mkdirSync(resolve(central,'storage',d),{recursive:true})
const env={RESIDENT_ALLOW_LOOPBACK_LINKS:'true',VITE_ALLOW_LOOPBACK_LINKS:'true',...process.env,APP_ENV:'local',RESIDENT_SMS_DRIVER:'mock',RESIDENT_SMS_REAL_ENABLED:'false',TEXTBEE_OPERATOR_CONFIRMED:'false',APP_DEBUG:'false',APP_KEY:`base64:${randomBytes(32).toString('base64')}`,SESSION_DRIVER:'file',SESSION_COOKIE:'smartcycle_resident',SESSION_LIFETIME:'30',SESSION_SAME_SITE:'strict',SESSION_SECURE_COOKIE:'false',CACHE_STORE:'file',CACHE_PREFIX:randomUUID(),DB_CONNECTION:'sqlite',DB_DATABASE:resolve(run,'local.sqlite'),RESIDENT_DATABASE:resolve(run,'resident.sqlite'),RESIDENT_DEVELOPMENT_ENABLED:'true',RESIDENT_ORIGIN:`http://127.0.0.1:${portalPort}`,RESIDENT_API_TARGET:`http://127.0.0.1:${centralPort}`,RESIDENT_MOCK_CONFIRMATION:'pending',RESIDENT_MOCK_POINTS_PER_BOTTLE:'7',KIOSK_SIMULATION_ENABLED:'true',DEMO_POINTS_PER_BOTTLE:'2',GATEWAY_ENABLED:'false',GATEWAY_MANUAL_PASSAGE_ENABLED:'false',CENTRAL_SYNC_ENABLED:'true',CENTRAL_DRIVER:'resident-mock',CENTRAL_DEVICE_TOKEN_FILE:resolve(run,'central-token'),LOCAL_API_DEVICE_TOKEN_FILE:resolve(run,'local-token'),LOCAL_API_PROXY_TARGET:`http://127.0.0.1:${localPort}`,KIOSK_ORIGIN:`http://127.0.0.1:${kioskPort}`,VITE_KIOSK_DIAGNOSTICS:'true',VITE_QR_SCANNER:'disabled',VITE_RESIDENT_LINKING:'true',VITE_HARDWARE_ADAPTER:'mock',SMARTCYCLE_PHP:php,RESIDENT_TEST_RUN:run}
if(process.argv.includes('--registration-loopback')) Object.assign(env,{CENTRAL_SYNC_ENABLED:'false',KIOSK_REGISTRATION_ENABLED:'true',CENTRAL_DRIVER:'resident-loopback',CENTRAL_API_URL:`http://127.0.0.1:${centralPort}/device-api`,RESIDENT_REMOTE_DEVICE_API:'true'})
if(serialMode){
 const token=resolve(run,'serial-token'), calibration=resolve(run,'serial-calibration.json')
 writeFileSync(token,randomBytes(32).toString('hex'))
 writeFileSync(calibration,JSON.stringify({id:'synthetic-negative',reviewed:true,tareRaw:1000,countsPerGram:-100,maxSpreadGrams:0.5,minGrams:2,maxGrams:100,passageBlockedCm:8,passageClearCm:15}))
 Object.assign(env,{GATEWAY_ENABLED:'true',GATEWAY_MANUAL_PASSAGE_ENABLED:'true',RESIDENT_POINTS_PER_BOTTLE:'',GATEWAY_DRIVER:'usb-serial',GATEWAY_CALIBRATION_FILE:calibration,GATEWAY_TOKEN_FILE:token,GATEWAY_URL:`http://127.0.0.1:${gatewayPort}`,SMARTCYCLE_GATEWAY_PORT:String(gatewayPort),SERIAL_TEST_PORT:String(serialTestPort),SMARTCYCLE_ISOLATED_SERIAL:'1',VITE_HARDWARE_ADAPTER:'usb-serial',KIOSK_SIMULATION_ENABLED:'false'})
}
function command(cwd,args){const r=spawnSync(php,args,{cwd,env,encoding:'utf8',windowsHide:true});if(r.status!==0)throw Error(r.stdout+r.stderr);return r.stdout}
command(local,['artisan','migrate','--force']);const out=command(local,['artisan','smartcycle:provision','resident-integration',`--token-file=${env.LOCAL_API_DEVICE_TOKEN_FILE}`]);
env.CENTRAL_DEVICE_ID=out.match(/[0-9a-f]{8}-[0-9a-f-]{27}/i)?.[0];if(!env.CENTRAL_DEVICE_ID)throw Error('No device ID')
command(central,['artisan','resident:install']);command(central,['artisan','resident:register-device',env.CENTRAL_DEVICE_ID,`--token-file=${env.CENTRAL_DEVICE_TOKEN_FILE}`]);
const children=[]
function start(cmd,args,cwd){const p=spawn(cmd,args,{cwd,env,windowsHide:true,stdio:['ignore','pipe','pipe']});children.push(p);p.stdout.on('data',chunk=>appendFileSync(resolve(run,'process-output.log'),chunk));p.stderr.on('data',chunk=>appendFileSync(resolve(run,'process-errors.log'),chunk));p.on('exit',(code,signal)=>appendFileSync(resolve(run,'process-output.log'),JSON.stringify({command:args[0],code,signal})+'\n'));return p}
async function wait(url,p){for(let i=0;i<80;i++){if(p.exitCode!==null)throw Error('Server exited: '+url);try{if((await fetch(url)).ok)return}catch{}await new Promise(r=>setTimeout(r,200))}throw Error('Server unavailable: '+url)}
try{
 if(serialMode)start(process.execPath,[resolve('apps/serial-bridge/tests/synthetic-board.mjs')],root)
 const centralRouter=isolatedLaravelRouter(resolve(run,'central-runtime'),resolve(central,'bootstrap.php'), true)
 const localRouter=isolatedLaravelRouter(resolve(run,'local-runtime'),resolve(local,'bootstrap/app.php'), true)
 const c=start(php,['-S',`127.0.0.1:${centralPort}`,'-t',resolve(central,'public'),centralRouter],central)
 const l=start(php,['-S',`127.0.0.1:${localPort}`,'-t',resolve(local,'public'),localRouter],resolve(local,'public'))
 const p=start(process.execPath,[resolve('node_modules/vite/bin/vite.js'),'--port',String(portalPort),'--mode','test'],resolve('apps/resident-portal'))
 const k=start(process.execPath,[resolve('node_modules/vite/bin/vite.js'),'--port',String(kioskPort)],resolve('apps/kiosk'))
 await Promise.all([wait(`http://127.0.0.1:${centralPort}/resident-api/session`,c),wait(`http://127.0.0.1:${localPort}/api/health`,l),wait(env.RESIDENT_ORIGIN,p),wait(env.KIOSK_ORIGIN,k)])
 if(serialMode)start(php,['artisan','smartcycle:gateway-poll','resident-integration','--watch'],local)
 const test=spawn(process.execPath,[resolve('node_modules/@playwright/test/cli.js'),'test','--config','playwright.resident.config.ts',...process.argv.slice(2).filter(arg=>!['--registration-loopback','--serial'].includes(arg))],{cwd:root,env,windowsHide:true,stdio:'inherit'});children.push(test)
 process.exitCode=await new Promise((r,j)=>{test.on('exit',r);test.on('error',j)})
}finally{for(const p of children)p.kill();console.log('Isolated resident verification artifacts: '+run)}
