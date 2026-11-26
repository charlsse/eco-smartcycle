import { describe, expect, it, vi } from 'vitest'
import { SessionController } from './controller'
import { mockResidentService, validateMockQr, type ResidentService } from '../services/residents'
import type { MockAccountSnapshot } from './models'
import { canSimulate, createScanner } from '../scanner/adapter'
function setup(service: ResidentService = mockResidentService, enabled = true) {
  let now = 1000
  const controller = new SessionController({ service, enabled, timeoutMs: 30_000, warningMs: 15_000, now: () => now })
  return { controller, advance: (ms: number) => { now += ms; controller.tick() } }
}
describe('QR boundary', () => {
  it.each(['', 'DEMO-001\n', ' DEMO-001', 'demo-001', 'https://example.com', '{"id":"DEMO-001"}', 'DEMO-0001', null, 123, 'A'.repeat(10000)])('rejects malformed payload case %#', value => {
    expect(validateMockQr(value)).toBeNull()
  })
  it('accepts only the exact demo grammar', () => expect(validateMockQr('DEMO-001')).toBe('DEMO-001'))
})
describe('session transitions and privacy', () => {
  it('cannot identify from idle or continue without an identity', async () => {
    const { controller: c } = setup()
    await c.identify('DEMO-001'); c.continue()
    expect(c.getSnapshot().screen).toBe('idle')
    c.start(); c.continue()
    expect(c.getSnapshot().screen).toBe('qr')
  })
  it('rejects invalid and unknown identifiers, then welcomes and reaches ready', async () => {
    const { controller: c } = setup(); c.start()
    await c.identify('bad'); expect(c.getSnapshot()).toMatchObject({ screen: 'qr', error: 'invalid' })
    await c.identify('DEMO-999'); expect(c.getSnapshot()).toMatchObject({ screen: 'qr', error: 'unknown' })
    await c.identify('DEMO-001')
    expect(c.getSnapshot()).toMatchObject({ screen: 'welcome', session: { source: 'mock', resident: { firstName: 'Demo' }, mockBalance: { points: 120, confirmation: 'mock-confirmed' } } })
    c.continue(); expect(c.getSnapshot().screen).toBe('ready')
    c.reset(); expect(c.getSnapshot()).toEqual({ screen: 'idle', reason: 'cancelled' })
  })
  it('warns, extends on activity, expires and clears identity', async () => {
    const { controller: c, advance } = setup(); c.start(); await c.identify('DEMO-001')
    advance(15_000); expect(c.getSnapshot()).toMatchObject({ warning: true })
    c.activity(); advance(14_000); expect(c.getSnapshot()).toMatchObject({ warning: false })
    advance(16_000); expect(c.getSnapshot()).toEqual({ screen: 'idle', reason: 'timeout' })
  })
  it('expires QR attempts and ready sessions too', async () => {
    const { controller: c, advance } = setup(); c.start(); advance(30_000)
    expect(c.getSnapshot().screen).toBe('idle')
    c.start(); await c.identify('DEMO-001'); c.continue(); advance(30_000)
    expect(c.getSnapshot()).toEqual({ screen: 'idle', reason: 'timeout' })
  })
  it('ignores duplicate scans and stale responses after cancellation/restart', async () => {
    let resolve!: (account: MockAccountSnapshot) => void
    const service = { identify: vi.fn(() => new Promise<MockAccountSnapshot>(done => { resolve = done })) }
    const { controller: c } = setup(service); c.start()
    const pending = c.identify('DEMO-001'); await c.identify('DEMO-001')
    expect(service.identify).toHaveBeenCalledTimes(1)
    const signal = service.identify.mock.calls[0] as unknown as [string, AbortSignal]
    c.reset(); expect(signal[1].aborted).toBe(true); c.start()
    resolve((await mockResidentService.identify('DEMO-001', new AbortController().signal))!)
    await pending; expect(c.getSnapshot()).toEqual({ screen: 'qr', busy: false, warning: false })
  })
  it('ignores late responses after expiry even if the polling timer was suspended', async () => {
    let now = 0
    let resolve!: (account: MockAccountSnapshot) => void
    const c = new SessionController({ enabled: true, timeoutMs: 30_000, warningMs: 15_000, now: () => now, service: { identify: () => new Promise(done => { resolve = done }) } })
    c.start(); const pending = c.identify('DEMO-001'); now = 31_000
    resolve((await mockResidentService.identify('DEMO-001', new AbortController().signal))!); await pending
    expect(c.getSnapshot()).toEqual({ screen: 'idle', reason: 'timeout' })
  })
  it('reports service errors without creating a session', async () => {
    const { controller: c } = setup({ identify: async () => { throw new Error('offline') } }); c.start(); await c.identify('DEMO-001')
    expect(c.getSnapshot()).toMatchObject({ screen: 'qr', error: 'unavailable', busy: false })
  })
  it('does not identify when development scanning is disabled', async () => {
    const service = { identify: vi.fn() }; const { controller: c } = setup(service, false)
    c.start(); await c.identify('DEMO-001'); expect(service.identify).not.toHaveBeenCalled()
    expect(c.getSnapshot()).toMatchObject({ screen: 'qr', error: 'unavailable' })
  })
})
it('production and unconfigured scanners cannot emit scans', () => {
  expect(canSimulate(createScanner(false, 'simulated'))).toBe(false)
  expect(canSimulate(createScanner(true, 'camera'))).toBe(false)
})
it('simulator unsubscribes and disposes listeners', () => {
  const scanner = createScanner(true, 'simulated'); const receive = vi.fn()
  const unsubscribe = scanner.subscribe(receive)
  if (!canSimulate(scanner)) throw new Error('Expected simulator')
  scanner.simulate('DEMO-001'); expect(receive).toHaveBeenCalledTimes(1)
  unsubscribe(); scanner.simulate('DEMO-001'); expect(receive).toHaveBeenCalledTimes(1)
  scanner.subscribe(receive); scanner.dispose(); scanner.simulate('DEMO-001'); expect(receive).toHaveBeenCalledTimes(1)
})
