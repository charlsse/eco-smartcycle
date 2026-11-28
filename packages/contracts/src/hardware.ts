/** Application proposal only: not a verified ESP32 protocol. */
export const hardwareEventTypes = ['bottle_detected', 'measurement_received', 'validation_accepted', 'validation_rejected', 'accept_command_acknowledged', 'gate_open_confirmed', 'deposit_confirmed', 'bottle_removed', 'reset_complete', 'bin_full', 'device_error'] as const
export type HardwareEventType = typeof hardwareEventTypes[number]
type EventData =
  | { type: 'measurement_received'; weightGrams: number }
  | { type: 'validation_rejected'; reason: 'ineligible' | 'inspection_failed' }
  | { type: 'device_error'; reason: 'device_failure' | 'sensor_failure' | 'unstable_weight' | 'communication_timeout' | 'gate_failure' | 'disconnected' }
  | { type: 'reset_complete'; recoveryId: string; openingClear: true; gateClosed: true; mechanismIdle: true; binAvailable: true }
  | { type: Exclude<HardwareEventType, 'measurement_received' | 'validation_rejected' | 'device_error' | 'reset_complete'> }
export type HardwareEvent = { schemaVersion: 'proposal-1'; source: 'mock'; sessionId: string; operationId: string; eventId: string; sequence: number; occurredAt: number } & EventData
const id = (value: unknown): value is string => typeof value === 'string' && /^[a-zA-Z0-9-]{1,80}$/.test(value)
export function parseHardwareEvent(value: unknown): HardwareEvent | null {
  if (!value || typeof value !== 'object') return null
  const e = value as Record<string, unknown>
  if (e.schemaVersion !== 'proposal-1' || e.source !== 'mock' || !id(e.sessionId) || !id(e.operationId) || !id(e.eventId) ||
    !Number.isSafeInteger(e.sequence) || Number(e.sequence) < 1 || !Number.isSafeInteger(e.occurredAt) || Number(e.occurredAt) < 0 ||
    !hardwareEventTypes.includes(e.type as HardwareEventType)) return null
  const extra: Record<string, string[]> = { measurement_received: ['weightGrams'], validation_rejected: ['reason'], device_error: ['reason'], reset_complete: ['recoveryId', 'openingClear', 'gateClosed', 'mechanismIdle', 'binAvailable'] }
  const keys = ['schemaVersion', 'source', 'sessionId', 'operationId', 'eventId', 'sequence', 'occurredAt', 'type', ...(extra[String(e.type)] ?? [])]
  if (Object.keys(e).length !== keys.length || Object.keys(e).some(key => !keys.includes(key))) return null
  if (e.type === 'measurement_received' && (typeof e.weightGrams !== 'number' || !Number.isFinite(e.weightGrams) || e.weightGrams < 0)) return null
  if (e.type === 'validation_rejected' && !['ineligible', 'inspection_failed'].includes(String(e.reason))) return null
  if (e.type === 'device_error' && !['device_failure', 'sensor_failure', 'unstable_weight', 'communication_timeout', 'gate_failure', 'disconnected'].includes(String(e.reason))) return null
  if (e.type === 'reset_complete' && (!id(e.recoveryId) || e.openingClear !== true || e.gateClosed !== true || e.mechanismIdle !== true || e.binAvailable !== true)) return null
  return e as HardwareEvent
}
