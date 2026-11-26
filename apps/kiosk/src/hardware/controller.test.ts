import { describe, expect, it } from 'vitest'
import { BottleController } from './controller'
import { MockHardwareAdapter } from './MockHardwareAdapter'
import { parseHardwareEvent, type HardwareEventType } from '@smartcycle/contracts'
import { SessionController } from '../session/controller'
import { mockResidentService } from '../services/residents'
function setup() {
  let now = 100_000; let sequence = 0
  const c = new BottleController(() => now, 30_000); c.begin('session-1', true)
  const event = (type: HardwareEventType, extra = {}) => ({ schemaVersion: 'proposal-1', source: 'mock', sessionId: 'session-1', operationId: c.getSnapshot().operationId, eventId: crypto.randomUUID(), sequence: ++sequence, occurredAt: now, type, ...extra })
  const send = (type: HardwareEventType, extra = {}) => c.receive(event(type, extra))
  const detect = () => { send('bottle_detected'); send('measurement_received', { weightGrams: 20 }) }
  const gate = () => { detect(); send('validation_accepted'); send('accept_command_acknowledged'); send('gate_open_confirmed') }
  const recover = () => { c.requestRecovery(); return send('reset_complete', { recoveryId: c.getSnapshot().recoveryId, openingClear: true, gateClosed: true, mechanismIdle: true, binAvailable: true }) }
  return { c, event, send, detect, gate, recover, advance: (ms: number) => { now += ms; c.tick() } }
}
describe('proposed hardware event contract', () => {
  it('requires valid envelope and payload, rejects extra fields and unsafe reset assertions', () => {
    const { event } = setup()
    const valid = event('measurement_received', { weightGrams: 0 })
    expect(parseHardwareEvent(valid)).not.toBeNull()
    for (const e of [null, {}, { ...valid, source: 'esp32' }, { ...valid, weightGrams: -1 }, { ...valid, weightGrams: Infinity }, { ...valid, arbitrary: true }, { ...valid, sequence: .5 }, event('reset_complete', { recoveryId: 'token', openingClear: false, gateClosed: true, mechanismIdle: true, binAvailable: true })]) expect(parseHardwareEvent(e)).toBeNull()
  })
})
describe('bottle state machine', () => {
  it('counts only explicit deposit after eligibility, command acknowledgment and gate confirmation', () => {
    const { c, send, gate, recover } = setup(); gate()
    expect(c.getSnapshot()).toMatchObject({ phase: 'GATE_OPERATING', count: 0, gate: 'open' })
    expect(send('deposit_confirmed')).toBe(true)
    expect(c.getSnapshot()).toMatchObject({ phase: 'DEPOSIT_CONFIRMED', count: 1 })
    expect(send('deposit_confirmed')).toBe(false)
    expect(send('bottle_detected')).toBe(false)
    expect(recover()).toBe(true); expect(c.getSnapshot()).toMatchObject({ phase: 'WAITING', count: 1 })
    gate(); send('deposit_confirmed'); expect(c.getSnapshot().count).toBe(2)
  })
  it('weight alone cannot classify material or eligibility', () => {
    const { c, detect, send } = setup(); detect()
    expect(c.getSnapshot().phase).toBe('INSPECTING')
    expect(send('deposit_confirmed')).toBe(false)
    expect(send('gate_open_confirmed')).toBe(false)
    expect(c.getSnapshot().count).toBe(0)
  })
  it('command acknowledgment without deposit confirmation times out without success', () => {
    const { c, detect, send, advance } = setup(); detect(); send('validation_accepted'); send('accept_command_acknowledged')
    expect(c.getSnapshot().gate).toBe('acknowledged')
    expect(send('deposit_confirmed')).toBe(false)
    advance(30_000); expect(c.getSnapshot()).toMatchObject({ phase: 'ERROR', failure: 'timeout', count: 0 })
    expect(send('deposit_confirmed')).toBe(false)
  })
  it('requires removal from rejection and separate safe reset before another bottle', () => {
    const { c, detect, send, recover } = setup(); detect(); send('validation_rejected', { reason: 'ineligible' })
    expect(c.getSnapshot().phase).toBe('REJECTED'); c.acknowledgeRejection()
    expect(c.getSnapshot().phase).toBe('WAITING_REMOVAL'); expect(recover()).toBe(false)
    expect(send('bottle_detected')).toBe(false)
    expect(send('bottle_removed')).toBe(true)
    expect(send('bottle_removed')).toBe(false)
    expect(send('bottle_detected')).toBe(false)
    expect(recover()).toBe(true); expect(c.getSnapshot()).toMatchObject({ phase: 'WAITING', count: 0 })
  })
  it('ignores duplicated detection, event IDs, sequence replays, foreign sessions and old operations', () => {
    const { c, event, send, gate, recover } = setup()
    const first = event('bottle_detected'); expect(c.receive(first)).toBe(true)
    expect(c.receive(first)).toBe(false); expect(send('bottle_detected')).toBe(false)
    expect(c.receive(event('measurement_received', { weightGrams: 5, sessionId: 'wrong' }))).toBe(false)
    expect(c.receive(event('measurement_received', { weightGrams: 5, sequence: 1 }))).toBe(false)
    const previousOperation = c.getSnapshot().operationId
    c.disconnect(); c.reconnect(); recover(); gate()
    expect(c.receive(event('deposit_confirmed', { operationId: previousOperation }))).toBe(false)
    expect(c.getSnapshot().count).toBe(0)
  })
  it('rejects stale and future-dated events', () => {
    const { c, event, advance } = setup(); advance(20_000)
    expect(c.receive(event('bottle_detected', { occurredAt: 100_000 }))).toBe(false)
    expect(c.receive(event('bottle_detected', { occurredAt: 123_000 }))).toBe(false)
    expect(c.getSnapshot().phase).toBe('WAITING')
  })
  it.each(['bin_full', 'device_error'] as const)('stops on %s, ignores late success and needs explicit recovery', type => {
    const { c, gate, send, recover } = setup(); gate(); send(type, type === 'device_error' ? { reason: 'device_failure' } : {})
    expect(c.getSnapshot().phase).toBe('ERROR'); expect(c.clear()).toBe(false)
    expect(send('deposit_confirmed')).toBe(false); expect(c.getSnapshot().count).toBe(0)
    expect(recover()).toBe(true)
  })
  it('disconnect holds a safe error even after reconnect until recovery is confirmed', () => {
    const { c, gate, send, recover } = setup(); gate(); c.disconnect()
    expect(c.getSnapshot()).toMatchObject({ phase: 'ERROR', connected: false })
    expect(send('deposit_confirmed')).toBe(false); expect(recover()).toBe(false)
    c.reconnect(); expect(c.getSnapshot().phase).toBe('ERROR'); expect(recover()).toBe(true)
  })
  it('does not accept unsolicited or stale recovery confirmations', () => {
    const { c, send, advance } = setup(); c.disconnect(); c.reconnect()
    const payload = { recoveryId: 'fake', openingClear: true, gateClosed: true, mechanismIdle: true, binAvailable: true }
    expect(send('reset_complete', payload)).toBe(false)
    c.requestRecovery(); const token = c.getSnapshot().recoveryId
    advance(30_000); expect(send('reset_complete', { ...payload, recoveryId: token })).toBe(false)
    expect(c.getSnapshot().phase).toBe('ERROR')
  })
  it('cannot start without a session or simulate when disabled', () => {
    const c = new BottleController(); const adapter = new MockHardwareAdapter(c, true)
    expect(adapter.emit('bottle_detected')).toBe(false)
    c.begin('session-1', true); expect(new MockHardwareAdapter(c, false).emit('bottle_detected')).toBe(false)
    expect(c.getSnapshot().phase).toBe('WAITING')
  })
})
it.each(['cancelled', 'timeout'] as const)('holds %s session reset through active operation and clears only after safe reset', async reason => {
  let now = 100_000
  const c = new SessionController({ enabled: true, hardwareEnabled: true, service: mockResidentService, now: () => now, timeoutMs: 120_000, warningMs: 15_000 })
  c.start(); await c.identify('DEMO-001'); c.continue()
  let sequence = 0
  const send = (type: HardwareEventType, extra = {}) => c.bottle.receive({ schemaVersion: 'proposal-1', source: 'mock', sessionId: c.bottle.getSnapshot().sessionId, operationId: c.bottle.getSnapshot().operationId, eventId: crypto.randomUUID(), sequence: ++sequence, occurredAt: now, type, ...extra })
  send('bottle_detected')
  if (reason === 'timeout') { now += 121_000; c.tick() } else expect(c.reset()).toBe(false)
  expect(c.getSnapshot()).toMatchObject({ screen: 'ready', resetPending: reason })
  expect(c.bottle.getSnapshot().phase).toBe('ERROR')
  c.tick(); c.bottle.requestRecovery()
  send('reset_complete', { recoveryId: c.bottle.getSnapshot().recoveryId, openingClear: true, gateClosed: true, mechanismIdle: true, binAvailable: true })
  c.tick(); expect(c.getSnapshot()).toEqual({ screen: 'idle', reason }); expect(c.bottle.getSnapshot().count).toBe(0)
})
