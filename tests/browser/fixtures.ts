import { test as base, expect, type APIRequestContext } from '@playwright/test'
import type { LocalSnapshot } from '../../packages/contracts/src/local'
async function clean(request: APIRequestContext, baseURL: string) {
  // Only the disposable device/database created by scripts/test-browser.mjs may be reset.
  if (process.env.SMARTCYCLE_ISOLATED_BROWSER !== '1') throw new Error('Use npm run test:browser:isolated to avoid altering development operations')
  async function write(path: string, data: object = {}): Promise<LocalSnapshot> {
    const response = await request.post(`${baseURL}/local-api${path}`, { data, headers: { Origin: baseURL, 'Idempotency-Key': crypto.randomUUID() } })
    expect(response.ok(), `${path}: ${response.status()}`).toBe(true)
    return response.json()
  }
  const created = await request.post(`${baseURL}/local-api/sessions`, { data: { qr: 'DEMO-001' }, headers: { Origin: baseURL, 'Idempotency-Key': crypto.randomUUID() } })
  expect(created.ok()).toBe(true)
  let snapshot: LocalSnapshot = (await created.json()).snapshot
  snapshot = await write(`/sessions/${snapshot.session.id}/complete`)
  if (snapshot.session.status === 'completed') return
  if (!snapshot.bottle.connected) snapshot = await write(`/submissions/${snapshot.bottle.operationId}/reconnect`)
  snapshot = await write(`/submissions/${snapshot.bottle.operationId}/recovery`)
  await write('/events', { schemaVersion: 'proposal-1', source: 'mock', sessionId: snapshot.session.id, operationId: snapshot.bottle.operationId, eventId: crypto.randomUUID(), sequence: snapshot.sequence + 1, occurredAt: Date.now(), type: 'reset_complete', recoveryId: snapshot.bottle.recoveryId, openingClear: true, gateClosed: true, mechanismIdle: true, binAvailable: true })
}
export const test = base.extend<{ isolatedDevice: void }>({
  isolatedDevice: [async ({ request, baseURL }, use) => { await clean(request, baseURL!); await use(); await clean(request, baseURL!) }, { auto: true }],
})
export { expect }
