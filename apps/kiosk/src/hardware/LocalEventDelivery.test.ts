import { expect, it } from 'vitest'
import { PollingDelivery } from './LocalEventDelivery'
import { localFixture } from '../test/localFixture'
it('suppresses duplicate and stale snapshots across operation changes', () => {
  const delivery = new PollingDelivery(), s = localFixture()
  expect(delivery.accept(s)).toBe(true); expect(delivery.accept(s)).toBe(false)
  expect(delivery.accept({ ...s, sequence: 2 })).toBe(true)
  expect(delivery.accept({ ...s, sequence: 1 })).toBe(false)
  const next = { ...s, bottle: { ...s.bottle, operationId: crypto.randomUUID() } }
  expect(delivery.accept(next)).toBe(true)
  expect(delivery.accept({ ...s, sequence: 3 })).toBe(false)
  expect(delivery.accept({ ...next, bottle: { ...next.bottle, connected: false } })).toBe(true)
})
it('backs off reconnection up to eight seconds and resets after success', () => {
  let now = 0; const delivery = new PollingDelivery(() => now)
  for (const delay of [1000,2000,4000,8000,8000]) {
    delivery.failed(); expect(delivery.canPoll()).toBe(false)
    now += delay; expect(delivery.canPoll()).toBe(true)
  }
  delivery.succeeded(); delivery.failed(); now += 1000; expect(delivery.canPoll()).toBe(true)
})
