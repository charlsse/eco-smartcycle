import {test} from 'node:test'
import assert from 'node:assert/strict'
import {MockServos,servoConfiguration} from '../src/servos.mjs'
// Synthetic positions only. These are NOT installation angles or mechanical guidance.
const config=()=>({physicalEnabled:false,channels:['servo-a','servo-b'].map((id,i)=>({id,gpio:18+i,role:'synthetic fixture',minDegrees:10,maxDegrees:30,initialDegrees:10,recoveryDegrees:10,timeoutMs:500}))})
test('two servo channels require reviewed configuration and cannot activate PWM',()=>{
 assert.throws(()=>servoConfiguration({...config(),physicalEnabled:true}))
 const c=config();c.channels[1].gpio=25;assert.throws(()=>servoConfiguration(c))
 const u=config();u.channels[0].role=null;assert.throws(()=>servoConfiguration(u))
 const s=new MockServos(config());assert.throws(()=>s.command({id:'one',channel:'servo-a',degrees:20}))
 s.recover({openingClear:true,operatorReviewed:true});assert.equal(s.positions.size,0)
 const ack=s.command({id:'one',channel:'servo-a',degrees:20});assert.equal(ack.positionConfirmed,false)
 s.command({id:'two',channel:'servo-b',degrees:25});assert.equal(s.pending.size,2)
 assert.throws(()=>s.confirm({id:'forged',channel:'servo-a',observedDegrees:20}))
 assert.equal(s.confirm({id:'one',channel:'servo-a',observedDegrees:20}).depositConfirmed,false)
 assert.throws(()=>s.command({id:'one',channel:'servo-a',degrees:21}))
})
test('timeout and disconnect inhibit both motors and require explicit reviewed recovery',()=>{
 let now=0;const s=new MockServos(config(),()=>now);s.recover({openingClear:true,operatorReviewed:true});s.command({id:'one',channel:'servo-a',degrees:20});now=501;s.tick()
 assert.equal(s.fault,'movement_timeout');assert.equal(s.positions.size,0)
 assert.throws(()=>s.confirm({id:'one',channel:'servo-a',observedDegrees:20}))
 assert.throws(()=>s.recover({openingClear:false,operatorReviewed:true}))
 s.recover({openingClear:true,operatorReviewed:true});s.stop();assert.equal(s.inhibited,true)
})
