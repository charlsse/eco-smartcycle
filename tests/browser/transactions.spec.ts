import { test, expect } from './fixtures'
import type { LocalSnapshot } from '../../packages/contracts/src/local'
async function ready(page: import('@playwright/test').Page) {
  await page.goto('/#qr')
  await page.getByLabel('Resident QR code').fill('DEMO-001')
  await page.getByRole('button', { name: 'Continue', exact: true }).click()
  await page.getByRole('button', { name: 'Continue to recycling' }).click()
}
async function press(page: import('@playwright/test').Page, name: string) { await page.getByRole('button', { name, exact: true }).click() }
async function gate(page: import('@playwright/test').Page) {
  for (const name of ['Detect bottle', 'Send measurement', 'Eligible bottle', 'Acknowledge gate command', 'Confirm gate open']) await press(page, name)
}
test('durable pending transaction survives reload, duplicate response retry cannot double count', async ({ page, request, baseURL }) => {
  await ready(page); await gate(page)
  await expect(page.getByTestId('transaction-summary')).toContainText('No reward transaction yet')
  let committed: LocalSnapshot | undefined
  await page.route('**/local-api/events', async route => {
    if (route.request().postDataJSON().type === 'deposit_confirmed' && !committed) {
      const response = await route.fetch()
      expect(response.ok()).toBe(true)
      committed = await response.json()
      await route.abort('connectionreset') // The server committed; the browser did not receive it.
    } else await route.continue()
  })
  await press(page, 'Confirm physical deposit')
  await expect(page.getByRole('alert')).toContainText('Processing is paused')
  await expect(page.getByTestId('bottle-count')).toHaveText('0')
  await expect(page.getByRole('button', { name: 'Detect bottle', exact: true })).toBeDisabled()
  await press(page, 'Retry / refresh')
  await expect(page.getByTestId('bottle-count')).toHaveText('1')
  await expect(page.getByTestId('transaction-summary')).toContainText('Proposed: 2')
  await expect(page.getByTestId('transaction-summary')).toContainText('Pending central confirmation')
  expect(committed!.transactions).toHaveLength(1)
  const id = committed!.transactions[0]!.id
  const response = await request.get(`${baseURL}/local-api/transactions/${id}`, { headers: { Origin: baseURL! } })
  expect(response.ok()).toBe(true)
  const transaction = await response.json()
  expect(transaction.transaction.confirmed_points).toBeNull()
  expect(transaction.transaction.physical_confirmed).toBe(1)
  expect(transaction.measurement.unit).toBe('g')
  const pending = await request.get(`${baseURL}/local-api/sync/pending`, { headers: { Origin: baseURL! } })
  expect((await pending.json()).items.some((item: { transaction_id: string }) => item.transaction_id === id)).toBe(true)
  await page.reload()
  await expect(page.getByLabel('Resident QR code')).toBeVisible()
  await page.getByLabel('Resident QR code').fill('DEMO-001'); await press(page, 'Continue'); await press(page, 'Continue to recycling')
  await expect(page.getByTestId('bottle-count')).toHaveText('1')
  await expect(page.getByTestId('transaction-summary')).toContainText('Pending central confirmation')
  await page.screenshot({ path: `test-results/phase5-${test.info().project.name}.png` })
})
test('rejected bottle produces no rewards; local proxy denies foreign origins and API requires credentials', async ({ page, request, baseURL }) => {
  await ready(page); await press(page, 'Detect bottle'); await press(page, 'Reject bottle')
  await expect(page.getByTestId('transaction-summary')).toContainText('No reward transaction yet')
  await expect(page.getByTestId('bottle-count')).toHaveText('0')
  const denied = await request.post(`${baseURL}/local-api/sessions`, { data: { qr: 'DEMO-001' }, headers: { Origin: 'https://example.invalid', 'Idempotency-Key': crypto.randomUUID() } })
  expect(denied.status()).toBe(403)
  const unauthenticated = await request.get((process.env.LOCAL_API_PROXY_TARGET ?? 'http://127.0.0.1:8001') + '/api/v1/health')
  expect(unauthenticated.status()).toBe(401)
})
