/** Two-actuator commissioning foundation. This module has NO serial/PWM writer. */
export const SENSOR_GPIO = [25, 32, 33, 27, 35, 14]
export function servoConfiguration(value) {
  if (value?.physicalEnabled !== false || !Array.isArray(value.channels) || value.channels.length !== 2) throw Error('physical_actuation_disabled')
  const pins = new Set(SENSOR_GPIO)
  const ids = new Set()
  for (const c of value.channels) {
    if (!['servo-a','servo-b'].includes(c.id) || ids.has(c.id) || ![18,19].includes(c.gpio) || pins.has(c.gpio)) throw Error('gpio_or_channel_conflict')
    ids.add(c.id); pins.add(c.gpio)
    if (typeof c.role !== 'string' || !c.role.trim() || !Number.isFinite(c.minDegrees) || !Number.isFinite(c.maxDegrees) || c.minDegrees < 0 || c.maxDegrees > 180 || c.minDegrees >= c.maxDegrees || !Number.isInteger(c.timeoutMs) || c.timeoutMs < 100 || c.timeoutMs > 30000) throw Error('reviewed_mechanics_required')
    for (const key of ['initialDegrees','recoveryDegrees']) if (!Number.isFinite(c[key]) || c[key] < c.minDegrees || c[key] > c.maxDegrees) throw Error('reviewed_positions_required')
  }
  return structuredClone(value)
}
export class MockServos {
  constructor(config, now=Date.now) { this.config=servoConfiguration(config); this.now=now; this.pending=new Map(); this.seen=new Map(); this.positions=new Map(); this.fault=null; this.inhibited=true }
  recover({openingClear,operatorReviewed}) {
    if (openingClear!==true || operatorReviewed!==true || this.pending.size) throw Error('review_required')
    this.fault=null; this.inhibited=false; this.positions.clear()
    // Safe initialization does not invent a known physical position or send PWM.
  }
  command({id,channel,degrees}) {
    const value={id,channel,degrees}, hash=JSON.stringify(value), old=this.seen.get(id)
    if (old) { if(old!==hash)throw Error('command_conflict');return {id,status:'acknowledged',positionConfirmed:false,simulation:true} }
    const c=this.config.channels.find(c=>c.id===channel)
    if(this.inhibited||this.fault||!c||typeof id!=='string'||!/^[A-Za-z0-9-]{1,100}$/.test(id)||!Number.isFinite(degrees)||degrees<c.minDegrees||degrees>c.maxDegrees||this.pending.has(channel))throw Error('unsafe_command')
    this.seen.set(id,hash); this.pending.set(channel,{id,degrees,deadline:this.now()+c.timeoutMs})
    return {id,status:'acknowledged',positionConfirmed:false,simulation:true}
  }
  confirm({id,channel,observedDegrees}) {
    this.tick(); const p=this.pending.get(channel)
    if(this.inhibited||!p||p.id!==id||!Number.isFinite(observedDegrees)||Math.abs(observedDegrees-p.degrees)>1)throw Error('independent_feedback_required')
    this.positions.set(channel,observedDegrees);this.pending.delete(channel)
    return {id,positionConfirmed:true,simulation:true,depositConfirmed:false}
  }
  tick() { if([...this.pending.values()].some(p=>p.deadline<=this.now()))this.stop('movement_timeout') }
  stop(reason='disconnected') { this.fault=reason;this.inhibited=true;this.pending.clear();this.positions.clear() }
}
