import { test } from 'node:test'
import assert from 'node:assert/strict'
import { deliveryNotice, maskedMobile } from '../apps/resident-portal/src/otpDelivery.ts'

test('unexpected mock delivery fails closed without operator code instructions', () => {
  const text = deliveryNotice({ mode: 'mock', status: 'development_only' })
  assert.match(text, /Unable to send your verification code/)
  assert.doesNotMatch(text, /operator|code expires|SMS was sent/)
})
test('queued and submitted never claim sending or delivery', () => {
  for (const status of ['queued', 'submitted']) {
    assert.match(deliveryNotice({ mode: 'sms', status }), /code has been requested/)
  }
  assert.doesNotMatch(deliveryNotice({ mode: 'sms', status: 'queued' }), /TextBee|queue|code sent|delivered/i)
})
test('sent and delivered show a simple code-entry instruction', () => {
  assert.match(deliveryNotice({ mode: 'sms', status: 'sent' }), /Enter the verification code sent/)
  assert.match(deliveryNotice({ mode: 'sms', status: 'delivered' }), /Enter the verification code sent/)
  assert.match(deliveryNotice(), /If your number is registered/)
})
test('authentication destination messages expose only the final four digits', () => {
  for (const input of ['09170000001', '+639170000001']) {
    assert.equal(maskedMobile(input), '•••• 0001')
    assert.equal(maskedMobile(input).includes(input), false)
  }
  assert.equal(maskedMobile(''), 'your mobile number')
})
