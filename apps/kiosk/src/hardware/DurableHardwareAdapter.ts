import type { HardwareEventType, LocalSnapshot, LocalTransaction } from '@smartcycle/contracts'
import type { SessionController } from '../session/controller'
import { LocalApiError, localSnapshot } from '../services/localApi'
import { PollingDelivery } from './LocalEventDelivery'
export interface HardwareAdapter {
  readonly enabled: boolean
  readonly remoteGateway?: boolean
  readonly physicalSerial?: boolean
  nextBottle?(): void
  emit(type: HardwareEventType, weightGrams?: number): boolean
  disconnect(): void; reconnect(): void; requestRecovery(): void
}
interface TransportState { busy: boolean; error: boolean; retryable: boolean; transactions: LocalTransaction[]; central?: LocalSnapshot['central'] }
/** Every animation advance follows a validated, committed Laravel snapshot. No optimistic deposit. */
export class DurableHardwareAdapter implements HardwareAdapter {
  private snapshot: LocalSnapshot | null = null
  private pending: { path: string; body: object; key: string } | null = null
  private completionRequested = false
  private polling = false
  private delivery = new PollingDelivery()
  private listeners = new Set<() => void>()
  private state: TransportState = { busy: false, error: false, retryable: false, transactions: [] }
  constructor(private controller: SessionController, readonly enabled: boolean, readonly remoteGateway = false, readonly physicalSerial = false) {}
  getSnapshot = () => this.state
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener) } }
  private update(patch: Partial<TransportState>) { this.state = { ...this.state, ...patch }; this.listeners.forEach(fn => fn()) }
  adopt = (snapshot: LocalSnapshot) => {
    if (!this.delivery.accept(snapshot)) return
    this.snapshot = snapshot
    this.controller.acceptLocalSnapshot(snapshot)
    this.update({ transactions: snapshot.session.status === 'completed' ? [] : snapshot.transactions, central: snapshot.central })
    if (snapshot.session.status === 'completed') { this.snapshot = null; this.completionRequested = false }
  }
  private async execute() {
    const request = this.pending
    if (!request || this.state.busy || this.polling) return
    this.update({ busy: true, error: false })
    try {
      this.adopt(await localSnapshot(request.path, request.body, request.key))
      this.pending = null; this.update({ retryable: false })
    } catch (error) {
      // A known 4xx means no commit; unknown/network/5xx outcomes retain EXACT key and event for retry.
      if (error instanceof LocalApiError && error.status < 500 && !request.path.endsWith('/complete')) this.pending = null
      this.update({ error: true, retryable: this.pending !== null })
    } finally { this.update({ busy: false }); this.flushCompletion() }
  }
  retry = () => { this.delivery.succeeded(); if (this.pending) void this.execute(); else void this.poll() }
  private write(path: string, body: object = {}, requireSimulation = true) {
    if ((requireSimulation && !this.enabled) || this.state.busy || this.pending) return false
    this.pending = { path, body, key: crypto.randomUUID() }
    if (this.polling) this.update({ busy: true })
    else void this.execute()
    return true
  }
  poll = async () => {
    if (!this.snapshot || this.polling || this.state.busy || this.pending || !this.delivery.canPoll()) return
    // Background reads must not disable a touch target between pointer-down and click.
    this.polling = true
    try { this.adopt(await localSnapshot(`/sessions/${this.snapshot.session.id}`)); this.delivery.succeeded(); this.update({ error: false }) }
    catch { this.delivery.failed(); this.update({ error: true }) }
    finally {
      this.polling = false
      if (this.pending) { this.update({ busy: false }); void this.execute() }
      else this.flushCompletion()
    }
  }
  private flushCompletion() {
    if (this.completionRequested && this.snapshot && !this.state.busy && !this.pending) {
      this.completionRequested = false
      this.write(`/sessions/${this.snapshot.session.id}/complete`, {}, false)
    }
  }
  complete = () => { this.completionRequested = true; this.flushCompletion() }
  nextBottle = () => { if (this.snapshot) this.write(`/sessions/${this.snapshot.session.id}/next`, {}, false) }
  emit(type: HardwareEventType, weightGrams = 20): boolean { return this.send(type, weightGrams) }
  private send(type: HardwareEventType, weightGrams = 20, reason = 'device_failure') {
    const s = this.snapshot
    if (!s || this.state.error) return false
    const extra = type === 'measurement_received' ? { weightGrams } : type === 'validation_rejected' ? { reason: 'ineligible' } : type === 'device_error' ? { reason } : type === 'reset_complete' ? { recoveryId: s.bottle.recoveryId, openingClear: true, gateClosed: true, mechanismIdle: true, binAvailable: true } : {}
    return this.write('/events', { schemaVersion: 'proposal-1', source: 'mock', sessionId: s.session.id, operationId: s.bottle.operationId, eventId: crypto.randomUUID(), sequence: s.sequence + 1, occurredAt: Date.now(), type, ...extra })
  }
  disconnect = () => { this.send('device_error', 20, 'disconnected') }
  reconnect = () => { if (this.snapshot) this.write(`/submissions/${this.snapshot.bottle.operationId}/reconnect`) }
  requestRecovery = () => { if (this.snapshot) this.write(`/submissions/${this.snapshot.bottle.operationId}/recovery`) }
}
