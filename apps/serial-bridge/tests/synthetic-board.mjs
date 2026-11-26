// TEST ONLY. No SerialPort import, COM access, production route registration or real authority DB.
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { Journal, SerialGateway } from '../src/gateway.mjs'
import { calibration, strictJson, VERSION } from '../src/protocol.mjs'
import { createControlServer } from '../src/server.mjs'
const env=process.env, run=resolve(env.RESIDENT_TEST_RUN || 'invalid')
if(env.SMARTCYCLE_ISOLATED_SERIAL!=='1'||!run.startsWith(resolve('.tools')+'\\resident-')||!resolve(env.DB_DATABASE||'invalid').startsWith(run+'\\'))throw Error('Isolated synthetic board only')
const token=readFileSync(env.GATEWAY_TOKEN_FILE,'utf8').trim(),journal=new Journal(resolve(run,'serial-test.sqlite'))
let seq=0, operation=null, enabled=true, payload={presence:false,raw:1000,distanceCm:25}
const start=Date.now(),bootId='c'.repeat(32),boardId='synthetic-board'
const gateway=new SerialGateway({journal,boardId,calibration:calibration(strictJson(readFileSync(env.GATEWAY_CALIBRATION_FILE,'utf8'))),write:bytes=>{
  const command=JSON.parse(bytes.toString())
  if(command.action==='bind_operation')operation=command.operationId
  if(command.action==='clear_operation')operation=null
  setTimeout(()=>gateway.receive({protocolVersion:VERSION,boardId,bootId,sequence:seq++,uptimeMs:Date.now()-start,type:'ack',operationId:command.operationId,payload:{commandId:command.commandId,action:command.action,accepted:true}}),1)
}})
const server=createControlServer(gateway,token)
server.listen(Number(env.SMARTCYCLE_GATEWAY_PORT),'127.0.0.1',()=>gateway.opened())
const interval=setInterval(()=>{gateway.tick();if(enabled)gateway.receive({protocolVersion:VERSION,boardId,bootId,sequence:seq++,uptimeMs:Date.now()-start,type:'sample',operationId:operation,payload})},120)
const control=createServer(async(req,res)=>{
  if(req.headers.host!==`127.0.0.1:${env.SERIAL_TEST_PORT}`||req.headers.origin||req.headers.authorization!=='Bearer '+token){res.writeHead(403);res.end();return}
  if(req.method==='POST'&&req.url==='/sample'){
    let text='';for await(const chunk of req){text+=chunk;if(text.length>1024){res.writeHead(413);res.end();return}}
    const value=JSON.parse(text)
    if(value.disconnected===true){enabled=false;gateway.disconnected()}
    else if(value.reconnect===true){enabled=true;gateway.opened()}
    else payload=value
  }
  res.setHeader('Content-Type','application/json');res.end(JSON.stringify(gateway.status()))
})
control.listen(Number(env.SERIAL_TEST_PORT),'127.0.0.1')
const stop=()=>{clearInterval(interval);control.close();server.close();journal.close();process.exit()}
process.on('SIGTERM',stop);process.on('SIGINT',stop)
