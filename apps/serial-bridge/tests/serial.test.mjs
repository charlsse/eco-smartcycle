import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { request as httpRequest } from 'node:http'
import { EventEmitter } from 'node:events'
import { VERSION, decode, Framer, strictJson, StableWeight, calibration } from '../src/protocol.mjs'
import { Journal, SerialGateway } from '../src/gateway.mjs'
import { selectPort, UsbTransport } from '../src/transport.mjs'
import { createControlServer } from '../src/server.mjs'

const config = { id:'bench-1', reviewed:true, tareRaw:1000, countsPerGram:-100, maxSpreadGrams:0.5, minGrams:2, maxGrams:100, passageBlockedCm:8, passageClearCm:15 }
const boot='a'.repeat(32), boardId='test-board'
function sample(sequence=0,payload={presence:false,raw:1000,distanceCm:25},operationId=null,uptimeMs=sequence*120){return {protocolVersion:VERSION,boardId,bootId:boot,sequence,uptimeMs,type:'sample',operationId,payload}}
function setup(c=config) {
  let time=1000000, seq=0, uptime=0;const writes=[],journal=new Journal(), g=new SerialGateway({journal,boardId,calibration:c,now:()=>time,write:b=>writes.push(JSON.parse(b.toString()))})
  const send=(payload={presence:false,raw:1000,distanceCm:25},op=g.operation,extra={})=>{time+=120;uptime+=120;const f={...sample(seq++,payload,op,uptime),...extra};g.receive(decode(JSON.stringify(f)));return f}
  const ack=()=>{const cmd=writes.at(-1);time++;uptime++;g.receive({protocolVersion:VERSION,boardId,bootId:boot,sequence:seq++,uptimeMs:uptime,type:'ack',operationId:cmd.operationId,payload:{commandId:cmd.commandId,action:cmd.action,accepted:true}})}
  const flush=()=>{for(const {command} of [...g.pending.values()]){time++;uptime++;g.receive({protocolVersion:VERSION,boardId,bootId:boot,sequence:seq++,uptimeMs:uptime,type:'ack',operationId:command.operationId,payload:{commandId:command.commandId,action:command.action,accepted:true}})}}
  g.opened();send(undefined,null);ack()
  const op=randomUUID();g.command({commandId:randomUUID(),operationId:op,action:'begin_operation',payload:{initialSequence:0,recoveryRequired:false}});ack()
  return {g,journal,writes,send,ack,flush,op,advance:n=>{time+=n},time:()=>time,cmd:(action,payload={})=>g.command({commandId:randomUUID(),operationId:op,action,payload})}
}
function measure(s){for(let i=0;i<13;i++){s.send({presence:true,raw:-1000,distanceCm:25});s.flush()}}
function passage(s){for(let i=0;i<2;i++)s.send({presence:false,raw:1000,distanceCm:5});for(let i=0;i<2;i++)s.send({presence:false,raw:1000,distanceCm:25});s.flush()}

test('separate IR and weighing stations report live grams and stable measurement after IR clears',()=>{
  const s=setup()
  s.send({presence:true,raw:1000,distanceCm:25});s.send({presence:true,raw:1000,distanceCm:25});s.flush()
  for(let i=0;i<22;i++){s.send({presence:false,raw:-1000,distanceCm:25});s.flush()}
  assert.equal(s.g.phase,'INSPECTING')
  assert.equal(s.g.samples.weightGrams,20)
  assert.equal(s.journal.events(0).filter(e=>e.message.eventType==='measurement_received').length,1)
  s.journal.close()
})

test('IR detection remains independent of missing HX711 and echo; no weight or passage is invented',()=>{
  const s=setup()
  for(let i=0;i<12;i++){s.send({presence:true,raw:null,distanceCm:null});s.flush()}
  assert.equal(s.g.phase,'DETECTED')
  assert.equal(s.g.samples.raw,null)
  assert.equal(s.g.samples.weightGrams,null)
  assert.deepEqual(s.journal.events(0).map(e=>e.message.eventType),['bottle_detected'])
  s.advance(15100);s.g.tick()
  assert.equal(s.g.phase,'ERROR')
  s.journal.close()
})

test('strict framing accepts partial CRLF frames and rejects invalid UTF8, oversize and incomplete lines',()=>{
  const frames=[],faults=[],f=new Framer(x=>frames.push(x),x=>faults.push(x))
  const line=JSON.stringify(sample())+'\r\n';f.push(Buffer.from(line.slice(0,35)));assert.equal(frames.length,0);f.push(Buffer.from(line.slice(35)));assert.equal(frames.length,1)
  f.push(Buffer.from('bad\n'));f.push(Buffer.from([0xff,10]));f.push(Buffer.from('x'.repeat(5000)+'\n'));f.push(Buffer.from('{'),100);f.tick(2201)
  assert.deepEqual(faults,['malformed_serial','malformed_serial','frame_limit','partial_frame_timeout'])
  f.push(Buffer.from('\n'));f.push(Buffer.from(JSON.stringify(sample(1))+'\n'));assert.equal(frames.length,2)
})
test('duplicate escaped keys, NaN, wrong versions, unexpected fields and invalid sensor ranges fail',()=>{
  for(const text of ['{"a":1,"a":2}','{"a":1,"\\u0061":2}','{"a":NaN}','{"__proto__":{}}'])assert.throws(()=>strictJson(text))
  for(const change of [{protocolVersion:'bad'},{boardId:null},{sequence:-1},{payload:{presence:true,raw:8388607,distanceCm:25}},{payload:{presence:true,raw:2,distanceCm:0}},{extra:true}])assert.throws(()=>decode(JSON.stringify({...sample(),...change})))
})
test('calibration supports negative factors and rejects zero, unreviewed and invalid policies',()=>{
  assert.equal(calibration(config).countsPerGram,-100)
  for(const c of [{...config,countsPerGram:0},{...config,reviewed:false},{...config,maxSpreadGrams:99},{...config,passageClearCm:4}])assert.throws(()=>calibration(c))
  const weight=new StableWeight(config);let stable;for(let i=0;i<9;i++)stable=weight.add(-1000,i*120);assert.equal(stable.weightGrams,20)
})
test('negative, excessive, noisy, unavailable, too brief and gapped weights never become stable',()=>{
  for(const readings of [Array(15).fill(2000),Array(15).fill(-50000),Array.from({length:15},(_,i)=>i%2?-1000:3000),Array(15).fill(null)]){const w=new StableWeight(config);for(let i=0;i<readings.length;i++)assert.equal(w.add(readings[i],i*120),null)}
  const w=new StableWeight(config);for(let i=0;i<7;i++)assert.equal(w.add(-1000,i*120),null);assert.equal(w.add(-1000,3000),null)
})
test('IR then stable weight advances existing business observations once; passage is not a deposit',()=>{
  const s=setup();measure(s);s.cmd('authorize_session',{authorizedUntil:s.time()+5000});passage(s)
  assert.equal(s.g.phase,'OBSERVED');assert.deepEqual(s.journal.events(0).map(e=>e.message.eventType),['bottle_detected','measurement_received','passage_observed'])
  assert.equal(s.g.status().diagnostics.rewardsEnabled,false);assert.equal(s.g.status().diagnostics.servoEnabled,false)
  passage(s);assert.equal(s.journal.cursor(),3);s.journal.close()
})
test('isolated ultrasonic or weight readings cannot start or complete an operation',()=>{
  const s=setup();for(let i=0;i<12;i++)s.send({presence:false,raw:-1000,distanceCm:i%2?25:5});assert.equal(s.journal.cursor(),0);assert.equal(s.g.phase,'WAITING');s.journal.close()
})
test('uncalibrated readings can detect presence but cannot emit weight or passage',()=>{
  const s=setup(null);measure(s);passage(s);assert.deepEqual(s.journal.events(0).map(e=>e.message.eventType),['bottle_detected']);s.journal.close()
})
test('unlinked and expired QR leases block passage without a transaction',()=>{
  for(const expired of [false,true]){const s=setup();measure(s);if(expired)s.cmd('authorize_session',{authorizedUntil:s.time()+1});passage(s);assert.equal(s.g.phase,'ERROR');assert.equal(s.g.faultReason,'unlinked_passage');assert.ok(!s.journal.events(0).some(e=>e.message.eventType==='passage_observed'));s.journal.close()}
})
test('incomplete blocked passage times out and missing echo is not passage confirmation',()=>{
  for(const missing of [false,true]){const s=setup();measure(s);s.cmd('authorize_session',{authorizedUntil:s.time()+5000});for(let i=0;i<2;i++)s.send({presence:false,raw:1000,distanceCm:5});if(missing)s.send({presence:false,raw:1000,distanceCm:null});else{s.advance(3001);s.g.lastSeen=s.time();s.g.tick()}assert.equal(s.g.phase,'ERROR');assert.equal(s.g.faultReason,'incomplete_passage');s.journal.close()}
})
test('duplicate frames have no effects or liveness refresh; conflicting IDs inhibit the operation',()=>{
  const s=setup();const f=s.send({presence:true,raw:-1000,distanceCm:25});const seen=s.g.lastSeen;s.advance(1000);s.g.receive(f);assert.equal(s.g.lastSeen,seen);assert.equal(s.journal.cursor(),0);s.g.receive({...f,payload:{...f.payload,raw:42}});assert.equal(s.g.faultReason,'sequence_conflict');s.journal.close()
})
test('USB loss and reconnection do not replay or resume the active operation',()=>{
  const s=setup();measure(s);s.g.disconnected();const cursor=s.journal.cursor(),writes=s.writes.length;s.g.opened();s.send(undefined,null,{bootId:'b'.repeat(32)});assert.equal(s.g.phase,'ERROR');assert.equal(s.journal.cursor(),cursor);assert.equal(s.writes.length,writes+1);assert.equal(s.g.bound,false);s.journal.close()
})
test('wrong board, stale clocks, command timeouts and uncorrelated ACKs fail closed',()=>{
  let s=setup();s.send(undefined,s.op,{boardId:'other'});assert.equal(s.g.faultReason,'wrong_board');s.journal.close()
  s=setup();s.advance(2000);s.send();assert.equal(s.g.faultReason,'stale_serial_sample');s.journal.close()
  s=setup();s.g.send('beep',s.op,{pattern:'measured'});s.advance(2001);s.g.lastSeen=s.time();s.g.tick();assert.equal(s.g.faultReason,'command_timeout');s.journal.close()
  s=setup();s.send({commandId:randomUUID(),action:'beep',accepted:true},s.op,{type:'ack'});assert.equal(s.g.faultReason,'uncorrelated_ack');s.journal.close()
})
test('control commands deduplicate, conflicts reject and all servo/reset actions remain disabled',()=>{
  const s=setup();const body={commandId:randomUUID(),operationId:s.op,action:'authorize_session',payload:{authorizedUntil:s.time()+5000}};assert.deepEqual(s.g.command(body),s.g.command(body));assert.throws(()=>s.g.command({...body,payload:{authorizedUntil:s.time()+1000}}))
  for(const action of ['request_accept','request_reset','servo','gate_open'])assert.throws(()=>s.cmd(action))
  assert.throws(()=>s.cmd('authorize_session',{authorizedUntil:s.time()+20000}));s.journal.close()
})
test('journal survives restart with cursor and idempotency records; active operation requires review',()=>{
  const dir=mkdtempSync(join(tmpdir(),'smartcycle-serial-')),file=join(dir,'journal.sqlite');const journal=new Journal(file),op=randomUUID(),g=new SerialGateway({journal,boardId});g.operation=op;g.phase='DETECTED';journal.set('operation',op);g.emit('bottle_detected');const id=journal.get('id');journal.close()
  const next=new Journal(file),restart=new SerialGateway({journal:next,boardId});assert.equal(next.get('id'),id);assert.equal(next.cursor(),1);assert.equal(restart.phase,'ERROR');assert.equal(restart.faultReason,'restart_requires_review');next.close();assert.ok(dir.startsWith(tmpdir()));rmSync(dir,{recursive:true})
})
test('reviewed diagnostic end requires clear sensors and explicit disconnected-actuator review',()=>{
  const s=setup();assert.throws(()=>s.cmd('reviewed_end',{operatorReviewed:true,actuatorDisconnected:true}));for(let i=0;i<9;i++)s.send();s.flush();assert.throws(()=>s.cmd('reviewed_end',{operatorReviewed:true,actuatorDisconnected:false}));s.cmd('reviewed_end',{operatorReviewed:true,actuatorDisconnected:true});assert.equal(s.g.operation,null);assert.equal(s.journal.cursor(),0);s.journal.close()
})
test('COM changes follow a unique USB identity, never the first available port',()=>{
  const ports=[{path:'COM8',serialNumber:'0001',vendorId:'10C4',productId:'EA60'},{path:'COM4'}]
  assert.equal(selectPort(ports,{port:'COM5'}),null);assert.equal(selectPort(ports,{port:'COM5',serialNumber:'0001',vendorId:'10c4',productId:'ea60'}),'COM8');assert.equal(selectPort([...ports,ports[0]],{port:'COM5',serialNumber:'0001',vendorId:'10c4',productId:'ea60'}),null)
})
test('serial transport handles USB close and re-enumeration with synthetic ports only',async()=>{
  class Port extends EventEmitter {static ports=[{path:'COM5',serialNumber:'test',vendorId:'a',productId:'b'}];static list=async()=>this.ports;constructor(options){super();this.options=options;this.isOpen=false}open(done){this.isOpen=true;done()}close(done){this.isOpen=false;done()}write(_bytes,done){done()}drain(done){done()}}
  const s=setup();const transport=new UsbTransport(s.g,{port:'COM5',serialNumber:'test',vendorId:'a',productId:'b'},Port);transport.stopped=false;await transport.connect();assert.equal(transport.port.options.path,'COM5');transport.port.emit('close');assert.equal(s.g.status().connection,'disconnected');Port.ports[0].path='COM9';await transport.connect();assert.equal(transport.port.options.path,'COM9');transport.stop();s.journal.close()
})
test('loopback API preserves authentication, Origin/Host restrictions, body limits and private paths',async()=>{
  const s=setup(),token='test-token-'.repeat(5),server=createControlServer(s.g,token);await new Promise(r=>server.listen(0,'127.0.0.1',r));const root=`http://127.0.0.1:${server.address().port}`,headers={Authorization:'Bearer '+token}
  try {
    assert.equal((await fetch(root+'/v1/status')).status,401);assert.equal((await fetch(root+'/v1/status',{headers:{...headers,Origin:'https://attacker.test'}})).status,403);assert.equal(await new Promise((resolve,reject)=>{const r=httpRequest(root+'/v1/status',{headers:{...headers,Host:'localhost'}},reply=>{reply.resume();resolve(reply.statusCode)});r.on('error',reject);r.end()}),403)
    assert.equal((await fetch(root+'/v1/status',{headers})).status,200);assert.equal((await fetch(root+'/v1/events?after=99',{headers})).status,409);assert.equal((await fetch(root+'/v1/mock/messages',{headers,method:'POST'})).status,404)
    assert.equal((await fetch(root+'/v1/commands',{headers:{...headers,'Content-Type':'application/json'},method:'POST',body:'x'.repeat(5000)})).status,413)
  }finally{server.closeAllConnections();await new Promise(r=>server.close(r));s.journal.close()}
})

test('silent open USB is reopened without resuming an interrupted operation', async()=>{
  class Port extends EventEmitter {
    static list=async()=>[{path:'COM5'}]
    constructor(options){super();this.options=options;this.isOpen=false}
    open(done){this.isOpen=true;done()}
    close(done){this.isOpen=false;done()}
    set(lines,done){this.lines=lines;done()}
  }
  const s=setup(), transport=new UsbTransport(s.g,{port:'COM5'},Port)
  transport.stopped=false;await transport.connect()
  const old=transport.port
  assert.deepEqual(old.lines,{dtr:false,rts:false})
  s.advance(6000);transport.tick()
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(old.isOpen,false)
  assert.notEqual(transport.port,old)
  assert.equal(s.g.phase,'ERROR')
  assert.equal(s.g.operation,s.op)
  assert.equal(s.g.status().connection,'disconnected')
  transport.stop();s.journal.close()
})
