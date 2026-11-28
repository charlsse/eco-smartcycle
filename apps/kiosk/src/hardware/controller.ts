import { parseHardwareEvent } from '@smartcycle/contracts'
import type { BottleState, Failure } from './models'
export class BottleController {
  private listeners = new Set<() => void>()
  private state: BottleState = this.empty()
  private seen = new Set<string>()
  private sequence = 0
  private beganAt = 0
  private ending = false
  private operationCounted = false
  constructor(private now = Date.now, private timeoutMs = 30_000) {}
  private empty(): BottleState { return { phase: 'WAITING', sessionId: null, operationId: '', connected: false, gate: 'closed', count: 0, weightGrams: null, removalConfirmed: false, recoveryId: null, failure: null, deadline: null, lastEvent: null } }
  getSnapshot = () => this.state
  hydrate(state: BottleState) { this.state = { ...state }; this.listeners.forEach(fn => fn()) }
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener) } }
  private set(patch: Partial<BottleState>) { this.state = { ...this.state, ...patch }; this.listeners.forEach(fn => fn()) }
  begin(sessionId: string, connected: boolean) {
    if (this.state.sessionId) return
    this.ending = false; this.state = { ...this.empty(), sessionId, connected }; this.nextOperation()
  }
  private nextOperation() {
    this.sequence = 0; this.seen.clear(); this.beganAt = this.now(); this.operationCounted = false
    this.set({ phase: 'WAITING', operationId: crypto.randomUUID(), gate: 'closed', weightGrams: null, removalConfirmed: false, recoveryId: null, failure: null, deadline: null, lastEvent: null })
  }
  canEnd = () => !this.state.sessionId || this.state.phase === 'WAITING'
  clear() { if (!this.canEnd()) return false; this.state = this.empty(); this.listeners.forEach(fn => fn()); return true }
  clearCompletedSession() { this.state = this.empty(); this.listeners.forEach(fn => fn()) }
  private fail(reason: Failure) { this.set({ phase: 'ERROR', failure: reason, gate: 'unknown', deadline: null, recoveryId: null }) }
  requestEnd() { this.ending = true; if (!this.canEnd()) this.fail('session_end') }
  disconnect = () => { if (this.state.sessionId) { this.set({ connected: false }); this.fail('disconnected') } }
  reconnect = () => { if (this.state.sessionId) this.set({ connected: true }) }
  tick = () => { if (this.state.deadline !== null && this.now() >= this.state.deadline) this.fail('timeout') }
  acknowledgeRejection = () => {
    this.tick()
    if (this.state.phase === 'REJECTED') this.set({ phase: 'WAITING_REMOVAL' })
  }
  requestRecovery = () => {
    this.tick()
    if (!this.state.connected || !['ERROR', 'DEPOSIT_CONFIRMED', 'WAITING_REMOVAL'].includes(this.state.phase)) return
    if (this.state.phase === 'WAITING_REMOVAL' && !this.state.removalConfirmed) return
    // A token binds the later safe-reset confirmation to this explicit recovery attempt.
    this.set({ recoveryId: crypto.randomUUID(), deadline: this.now() + this.timeoutMs })
  }
  receive = (raw: unknown): boolean => {
    this.tick()
    const e = parseHardwareEvent(raw)
    if (!e || !this.state.sessionId || !this.state.connected || e.sessionId !== this.state.sessionId || e.operationId !== this.state.operationId ||
      e.occurredAt < this.beganAt || this.now() - e.occurredAt > 15_000 || e.occurredAt > this.now() + 2000 || this.seen.has(e.eventId) || e.sequence <= this.sequence) return false
    if (this.seen.size >= 4096 && e.type !== 'reset_complete') { if (this.state.phase !== 'ERROR') this.fail('device_failure'); return false }
    this.seen.add(e.eventId); this.sequence = e.sequence
    const phase = this.state.phase
    const progress = (patch: Partial<BottleState>) => { this.set({ ...patch, lastEvent: e.type, deadline: this.now() + this.timeoutMs }); return true }
    if (e.type === 'bin_full') { this.fail('bin_full'); return true }
    if (e.type === 'device_error') { if (e.reason === 'disconnected') this.set({ connected: false }); this.fail(e.reason); return true }
    if (e.type === 'reset_complete') {
      if (!this.state.recoveryId || e.recoveryId !== this.state.recoveryId || !['ERROR', 'DEPOSIT_CONFIRMED', 'WAITING_REMOVAL'].includes(phase)) return false
      if (phase === 'WAITING_REMOVAL' && !this.state.removalConfirmed) return false
      this.nextOperation(); return true
    }
    if (phase === 'ERROR') return false
    switch (e.type) {
      case 'bottle_detected': return phase === 'WAITING' && !this.ending ? progress({ phase: 'DETECTED' }) : false
      case 'measurement_received': return ['DETECTED', 'INSPECTING'].includes(phase) ? progress({ phase: 'INSPECTING', weightGrams: e.weightGrams }) : false
      case 'validation_accepted': return phase === 'INSPECTING' ? progress({ phase: 'ELIGIBLE' }) : false
      case 'validation_rejected': return ['DETECTED', 'INSPECTING'].includes(phase) ? progress({ phase: 'REJECTED' }) : false
      case 'accept_command_acknowledged': return phase === 'ELIGIBLE' ? progress({ phase: 'GATE_OPERATING', gate: 'acknowledged' }) : false
      case 'gate_open_confirmed': return phase === 'GATE_OPERATING' && this.state.gate === 'acknowledged' ? progress({ gate: 'open' }) : false
      case 'deposit_confirmed':
        if (phase !== 'GATE_OPERATING' || this.state.gate !== 'open' || this.operationCounted) return false
        this.operationCounted = true
        return progress({ phase: 'DEPOSIT_CONFIRMED', count: this.state.count + 1 })
      case 'bottle_removed':
        return ['REJECTED', 'WAITING_REMOVAL'].includes(phase) && !this.state.removalConfirmed ? progress({ phase: 'WAITING_REMOVAL', removalConfirmed: true }) : false
      default: return false
    }
  }
}
