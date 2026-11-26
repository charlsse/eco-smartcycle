import { expect, it, vi } from 'vitest'
import { SessionController } from './controller'
import { DurableHardwareAdapter } from '../hardware/DurableHardwareAdapter'
import { localFixture } from '../test/localFixture'
import { mockResidentService } from '../services/residents'

it('initializes an unidentified inspection session and refuses identity before eligibility', async () => {
  const snapshot = localFixture()
  snapshot.session.resident_ref = 'unidentified'
  const identify = vi.fn(mockResidentService.identify)
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(snapshot))))
  const controller = new SessionController({ service: { identify }, enabled: true, linking: true, timeoutMs: 120000, warningMs: 15000 })
  const remote = new DurableHardwareAdapter(controller, false)
  controller.attachRemote(remote)
  controller.start()
  expect(controller.getSnapshot()).toMatchObject({ screen: 'qr', busy: true })
  await vi.waitFor(() => expect(controller.getSnapshot()).toMatchObject({ screen: 'ready', session: { resident: { demoId: 'unidentified' } } }))
  expect(controller.bottle.getSnapshot().phase).toBe('WAITING')
  await controller.identify('LINK-' + crypto.randomUUID())
  expect(identify).not.toHaveBeenCalled()
  expect(controller.getSnapshot().screen).toBe('ready')
})

it('retains the inspected session if resident authentication fails', async () => {
  const snapshot = localFixture()
  snapshot.session.resident_ref = 'unidentified'
  snapshot.bottle.phase = 'ELIGIBLE'
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(snapshot))))
  const controller = new SessionController({ service: { identify: async () => { throw new Error('expired') } }, enabled: true, linking: true, timeoutMs: 120000, warningMs: 15000 })
  controller.attachRemote(new DurableHardwareAdapter(controller, false))
  controller.start()
  await vi.waitFor(() => expect(controller.bottle.getSnapshot().phase).toBe('ELIGIBLE'))
  await controller.identify('bad')
  expect(controller.getSnapshot().screen).toBe('ready')
  await expect(controller.identify('LINK-' + crypto.randomUUID())).rejects.toThrow('Link activation failed')
  expect(controller.getSnapshot()).toMatchObject({ screen: 'ready', session: { id: snapshot.session.id, resident: { demoId: 'unidentified' } } })
  expect(controller.bottle.getSnapshot().gate).toBe('closed')
})

it('blocks QR identification during USB sensor inspection until bottle eligibility and gate safety are confirmed', async () => {
  const snapshot = localFixture()
  snapshot.session.resident_ref = 'unidentified'
  snapshot.bottle.gate = 'unknown'
  const identify = vi.fn(async () => ({ source:'mock' as const, resident:{demoId:'resident:'+crypto.randomUUID(),firstName:'Resident'},balance:{points:0,confirmation:'mock-confirmed' as const},localSnapshot:snapshot }))
  vi.stubGlobal('fetch',vi.fn(async()=>new Response(JSON.stringify(snapshot))))
  const controller=new SessionController({service:{identify},enabled:true,linking:true,sensorOnly:true,timeoutMs:120000,warningMs:15000})
  controller.attachRemote(new DurableHardwareAdapter(controller,false,true,true))
  controller.start()
  await vi.waitFor(()=>expect(controller.getSnapshot().screen).toBe('ready'))
  await controller.identify('DEMO-001')
  expect(identify).not.toHaveBeenCalled()
  await controller.identify('LINK-'+crypto.randomUUID())
  expect(identify).not.toHaveBeenCalled()
  expect(controller.bottle.getSnapshot().phase).toBe('WAITING')
  expect(controller.bottle.getSnapshot().gate).toBe('unknown')
})

it('retries failed initialization with the same idempotency key and adopts the inspected session', async () => {
  const snapshot = localFixture()
  snapshot.session.resident_ref = 'unidentified'
  const fetch = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({error:{code:'central_offline'}}), {status:503}))
    .mockResolvedValueOnce(new Response(JSON.stringify(snapshot)))
  vi.stubGlobal('fetch', fetch)
  const controller = new SessionController({service:mockResidentService,enabled:true,linking:true,timeoutMs:120000,warningMs:15000})
  controller.attachRemote(new DurableHardwareAdapter(controller,false))
  controller.start()
  await vi.waitFor(() => expect(controller.getSnapshot()).toMatchObject({screen:'qr',busy:false,initializationError:'connection'}))
  controller.retryInitialization()
  await vi.waitFor(() => expect(controller.getSnapshot()).toMatchObject({screen:'ready'}))
  expect(fetch.mock.calls[0]![1].headers['Idempotency-Key']).toBe(fetch.mock.calls[1]![1].headers['Idempotency-Key'])
})
