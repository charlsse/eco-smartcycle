import type { LocalSnapshot } from '@smartcycle/contracts'
export function localFixture(): LocalSnapshot {
  const id = crypto.randomUUID()
  return { session: { id, status: 'active' }, sequence: 0, transactions: [], bottle: {
    sessionId: id, operationId: crypto.randomUUID(), phase: 'WAITING', gate: 'closed', connected: true,
    count: 0, weightGrams: null, removalConfirmed: false, recoveryId: null, failure: null, deadline: null, lastEvent: null,
  } }
}
