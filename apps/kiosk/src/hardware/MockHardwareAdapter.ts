import type { HardwareEvent, HardwareEventType } from '@smartcycle/contracts'
import type { BottleController } from './controller'
/** Emits only explicit developer actions. No serial/device/motor or automatic success timers. */
export class MockHardwareAdapter {
  private sequence = 0
  private operation = ''
  constructor(private controller: BottleController, readonly enabled: boolean) {}
  emit(type: HardwareEventType, weightGrams = 20): boolean {
    if (!this.enabled) return false
    const s = this.controller.getSnapshot()
    if (!s.sessionId) return false
    if (this.operation !== s.operationId) { this.operation = s.operationId; this.sequence = 0 }
    const base = { schemaVersion: 'proposal-1', source: 'mock', sessionId: s.sessionId, operationId: s.operationId, eventId: crypto.randomUUID(), sequence: ++this.sequence, occurredAt: Date.now(), type }
    const extra = type === 'measurement_received' ? { weightGrams } : type === 'validation_rejected' ? { reason: 'ineligible' } : type === 'device_error' ? { reason: 'device_failure' } : type === 'reset_complete' ? { recoveryId: s.recoveryId, openingClear: true, gateClosed: true, mechanismIdle: true, binAvailable: true } : {}
    return this.controller.receive({ ...base, ...extra } as HardwareEvent)
  }
  disconnect() { if (this.enabled) this.controller.disconnect() }
  reconnect() { if (this.enabled) this.controller.reconnect() }
  requestRecovery() { if (this.enabled) this.controller.requestRecovery() }
}
