/** Versioned local API v1 snapshots. Only Central receipts can confirm rewards. */
export interface LocalTransaction {
  id: string; submission_id: string; event_correlation_id: string
  proposed_points: number | null; confirmed_points: number | null
  status: 'awaiting_rate' | 'pending_confirmation' | 'mock_confirmed' | 'mock_rejected' | 'recorded' | 'confirmed' | 'rejected'
  sync_status: 'pending' | 'retrying' | 'blocked' | 'mock_confirmed' | 'mock_rejected' | 'recorded' | 'confirmed' | 'rejected'
  sync_error?: string | null
  confirmation_source: 'mock-central' | 'central' | null; rate_label: string
}
export interface LocalBottle {
  passageObserved?: boolean
  inspectionCanContinue?: boolean
  phase: 'WAITING' | 'DETECTED' | 'INSPECTING' | 'ELIGIBLE' | 'GATE_OPERATING' | 'DEPOSIT_CONFIRMED' | 'REJECTED' | 'WAITING_REMOVAL' | 'ERROR'
  sessionId: string; operationId: string; connected: boolean
  gate: 'closed' | 'acknowledged' | 'open' | 'unknown'; count: number; weightGrams: number | null
  removalConfirmed: boolean; recoveryId: string | null
  failure: 'timeout' | 'bin_full' | 'device_failure' | 'sensor_failure' | 'unstable_weight' | 'communication_timeout' | 'gate_failure' | 'disconnected' | 'session_end' | null
  deadline: number | null; lastEvent: string | null
}
export interface LocalSnapshot {
  session: { id: string; status: 'active' | 'completion_requested' | 'completed'; resident_ref?: string }
  bottle: LocalBottle; sequence: number; transactions: LocalTransaction[]
  central?: { source: 'mock-central'; status: 'disabled' | 'unknown' | 'online' | 'offline' | 'error'; errorCode: string | null }
}
const integer = (v: unknown) => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0
const uuid = (v: unknown) => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(v)
export function parseLocalSnapshot(value: unknown): LocalSnapshot {
  if (!value || typeof value !== 'object') throw new Error('Invalid local snapshot')
  const v = value as LocalSnapshot, b = v.bottle, s = v.session
  if (!s || !uuid(s.id) || !['active', 'completion_requested', 'completed'].includes(s.status) || (s.resident_ref !== undefined && typeof s.resident_ref !== 'string') ||
    !b || (b.inspectionCanContinue !== undefined && typeof b.inspectionCanContinue !== 'boolean') || (b.passageObserved !== undefined && typeof b.passageObserved !== 'boolean') || b.sessionId !== s.id || !uuid(b.operationId) || !['WAITING','DETECTED','INSPECTING','ELIGIBLE','GATE_OPERATING','DEPOSIT_CONFIRMED','REJECTED','WAITING_REMOVAL','ERROR'].includes(b.phase) ||
    !['closed','acknowledged','open','unknown'].includes(b.gate) || typeof b.connected !== 'boolean' || !integer(b.count) ||
    !(b.weightGrams === null || (typeof b.weightGrams === 'number' && Number.isFinite(b.weightGrams) && b.weightGrams >= 0)) ||
    typeof b.removalConfirmed !== 'boolean' || !(b.recoveryId === null || uuid(b.recoveryId)) ||
    !(b.failure === null || ['timeout','bin_full','device_failure','sensor_failure','unstable_weight','communication_timeout','gate_failure','disconnected','session_end'].includes(b.failure)) ||
    !(b.deadline === null || integer(b.deadline)) || b.lastEvent !== null || !integer(v.sequence) || !Array.isArray(v.transactions)) throw new Error('Invalid local snapshot')
  for (const t of v.transactions) {
    if (!t || !uuid(t.id) || !uuid(t.submission_id) || !uuid(t.event_correlation_id) ||
      !(t.proposed_points === null || integer(t.proposed_points)) || !(t.confirmed_points === null || integer(t.confirmed_points)) ||
      !['awaiting_rate','pending_confirmation','mock_confirmed','mock_rejected','recorded','confirmed','rejected'].includes(t.status) ||
      !['pending','retrying','blocked','mock_confirmed','mock_rejected','recorded','confirmed','rejected'].includes(t.sync_status) || typeof t.rate_label !== 'string' ||
      !(t.confirmation_source === null || t.confirmation_source === 'mock-central' || t.confirmation_source === 'central') ||
      (t.confirmed_points !== null && !((t.status === 'mock_confirmed' && t.confirmation_source === 'mock-central') || (t.status === 'confirmed' && t.confirmation_source === 'central')))) throw new Error('Invalid local transaction')
  }
  if (v.central && (v.central.source !== 'mock-central' || !['disabled','unknown','online','offline','error'].includes(v.central.status) || !(v.central.errorCode === null || typeof v.central.errorCode === 'string'))) throw new Error('Invalid central status')
  return v
}
