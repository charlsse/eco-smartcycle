import { expect, it, vi } from 'vitest'
import { DurableHardwareAdapter } from './DurableHardwareAdapter'
import { SessionController } from '../session/controller'
import { mockResidentService } from '../services/residents'
import { localFixture } from '../test/localFixture'
import { parseLocalSnapshot } from '@smartcycle/contracts'
function setup() {
  const controller = new SessionController({ service: mockResidentService, enabled: true, timeoutMs: 120_000, warningMs: 15_000 })
  const adapter = new DurableHardwareAdapter(controller, true)
  const snapshot = localFixture()
  adapter.adopt(snapshot)
  return { adapter, snapshot }
}
it('serializes a deliberate mock input behind a background poll without disabling the target mid-tap', async () => {
  const { adapter, snapshot } = setup()
  let finishRead!: (value: Response) => void
  const fetcher = vi.fn().mockImplementationOnce(() => new Promise<Response>(resolve => { finishRead = resolve }))
    .mockResolvedValueOnce(new Response(JSON.stringify({ ...snapshot, sequence: 1, bottle: { ...snapshot.bottle, phase: 'DETECTED' } })))
  vi.stubGlobal('fetch', fetcher)
  const read = adapter.poll()
  expect(adapter.getSnapshot().busy).toBe(false)
  expect(adapter.emit('bottle_detected')).toBe(true)
  expect(adapter.getSnapshot().busy).toBe(true)
  expect(adapter.emit('bottle_detected')).toBe(false)
  expect(fetcher).toHaveBeenCalledTimes(1)
  finishRead(new Response(JSON.stringify(snapshot)))
  await read
  await vi.waitFor(() => expect(adapter.getSnapshot().busy).toBe(false))
  expect(fetcher).toHaveBeenCalledTimes(2)
  expect(JSON.parse(fetcher.mock.calls[1]![1].body).type).toBe('bottle_detected')
})
it('does not animate an uncommitted event; uncertain retry preserves exact event and key', async () => {
  const { adapter, snapshot } = setup()
  const fetcher = vi.fn().mockRejectedValueOnce(new TypeError('connection lost')).mockResolvedValueOnce(new Response(JSON.stringify({ ...snapshot, sequence: 1, bottle: { ...snapshot.bottle, phase: 'DETECTED' } })))
  vi.stubGlobal('fetch', fetcher)
  expect(adapter.emit('bottle_detected')).toBe(true)
  expect(adapter.emit('bottle_detected')).toBe(false)
  await vi.waitFor(() => expect(adapter.getSnapshot().error).toBe(true))
  expect(adapter.getSnapshot().transactions).toEqual([])
  adapter.retry()
  await vi.waitFor(() => expect(adapter.getSnapshot().busy).toBe(false))
  expect(fetcher.mock.calls[0]![1].body).toEqual(fetcher.mock.calls[1]![1].body)
  expect(fetcher.mock.calls[0]![1].headers['Idempotency-Key']).toEqual(fetcher.mock.calls[1]![1].headers['Idempotency-Key'])
  expect(adapter.getSnapshot().error).toBe(false)
})
it('rejects malformed snapshots and local-only reward confirmations', () => {
  const snapshot = localFixture()
  expect(() => parseLocalSnapshot({ ...snapshot, bottle: { ...snapshot.bottle, count: -1 } })).toThrow()
  expect(() => parseLocalSnapshot({ ...snapshot, transactions: [{ id: crypto.randomUUID(), submission_id: snapshot.bottle.operationId, event_correlation_id: crypto.randomUUID(), proposed_points: 1, confirmed_points: 1, status: 'pending_confirmation', sync_status: 'pending', confirmation_source: null, rate_label: 'DEMO' }] })).toThrow()
})
it('safe completion waits for Laravel and clears resident data even with simulation disabled', async () => {
  const snapshot = localFixture()
  const service = { identify: async () => ({ source: 'mock' as const, resident: { demoId: 'DEMO-001', firstName: 'Demo' }, balance: { points: 120, confirmation: 'mock-confirmed' as const }, localSnapshot: snapshot }) }
  const controller = new SessionController({ service, enabled: true, timeoutMs: 120_000, warningMs: 15_000 })
  const adapter = new DurableHardwareAdapter(controller, false); controller.attachRemote(adapter)
  controller.start(); await controller.identify('DEMO-001'); controller.continue()
  let resolve!: (response: Response) => void
  vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(r => { resolve = r })))
  expect(controller.reset()).toBe(false)
  expect(controller.getSnapshot().screen).toBe('ready')
  resolve(new Response(JSON.stringify({ ...snapshot, session: { ...snapshot.session, status: 'completed' } })))
  await vi.waitFor(() => expect(controller.getSnapshot().screen).toBe('idle'))
  expect(controller.getSnapshot()).not.toHaveProperty('session')
  expect(controller.bottle.getSnapshot().sessionId).toBeNull()
})
