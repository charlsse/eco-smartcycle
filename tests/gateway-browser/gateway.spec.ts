import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
const token = () => readFileSync(process.env.SMARTCYCLE_GATEWAY_TOKEN_FILE!, 'utf8').trim()
async function gateway(path: string, body?: object) {
  const response = await fetch(`${process.env.GATEWAY_URL}/v1${path}`, { method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${token()}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) })
  expect(response.status, path + ": " + await response.clone().text()).toBe(200)
  return response.json()
}
async function inject(type: string, payload: object = {}) {
  const s = await gateway('/status')
  return gateway('/mock/messages', { protocolVersion: 'esp32-proposal-1', messageId: crypto.randomUUID(), operationId: s.operationId, eventType: type, sequence: s.sequence + 1, timestamp: Date.now(), payload })
}
function command(action: string) {
  const output = execFileSync(process.env.SMARTCYCLE_PHP ?? resolve('.tools/php/php.exe'), ['artisan','smartcycle:gateway-command','isolated-browser-test',action], { cwd: resolve('apps/local-api'), env: process.env, encoding: 'utf8', windowsHide: true })
  return JSON.parse(output.trim()) as { commandId: string; recoveryId: string | null }
}
async function reset() {
  const c = command('request_reset')
  await inject('command_ack', { commandId: c.commandId, commandType: 'request_reset' })
  const status = await gateway('/status')
  await inject('reset_complete', { commandId:c.commandId, recoveryId:c.recoveryId, openingClear:true, gateClosed:true, mechanismIdle:true, binAvailable:true })
  return status.operationId
}
test('Python journal drives Laravel persistence and React, with explicit ACK/deposit/reset and heartbeat recovery', async ({ page }) => {
  await page.goto('/#qr')
  await page.getByLabel('Resident QR code').fill('DEMO-001')
  await page.getByRole('button', { name:'Continue', exact:true }).click()
  await page.getByRole('button', { name:'Continue to recycling' }).click()
  await expect(page.getByText('Device connected', { exact:true })).toBeVisible()
  await expect(page.getByRole('button', { name:'Detect bottle', exact:true })).toHaveCount(0)
  await inject('bottle_detected'); await expect(page.getByTestId('bottle-status')).toHaveText('Bottle detected')
  await inject('measurement_received',{weightGrams:23.5}); await expect(page.getByTestId('bottle-status')).toHaveText('Inspecting bottle')
  await inject('validation_accepted'); await expect(page.getByTestId('bottle-status')).toHaveText('Bottle eligible · deposit pending')
  const c=command('request_accept')
  await expect(page.getByTestId('bottle-count')).toHaveText('0')
  await inject('command_ack',{commandId:c.commandId,commandType:'request_accept'})
  await expect(page.getByRole('status')).toContainText('Command acknowledged')
  await inject('gate_open_confirmed'); await expect(page.getByRole('status')).toContainText('Gate open confirmed')
  await inject('deposit_confirmed'); await expect(page.getByTestId('bottle-count')).toHaveText('1')
  await expect(page.getByTestId('transaction-summary')).toContainText('Pending central confirmation')
  const old=await reset()
  await expect.poll(async () => (await gateway('/status')).operationId).not.toBe(old)
  await expect(page.getByTestId('bottle-status')).toHaveText('Ready to recycle')
  await inject('bottle_detected'); await expect(page.getByTestId('bottle-status')).toHaveText('Bottle detected')
  await inject('validation_rejected',{reason:'ineligible'}); await expect(page.getByTestId('bottle-status')).toHaveText('Bottle Not Accepted')
  await inject('bottle_removed'); await expect(page.getByRole('status')).toContainText('Removal confirmed')
  await reset(); await expect(page.getByTestId('bottle-status')).toHaveText('Ready to recycle')
  await gateway('/mock/heartbeat',{enabled:false})
  await expect(page.getByTestId('bottle-status')).toHaveText('Processing stopped safely',{timeout:15000})
  await gateway('/mock/heartbeat',{enabled:true})
  await expect(page.getByText('Device connected',{exact:true})).toBeVisible({timeout:15000})
  await expect(page.getByTestId('bottle-count')).toHaveText('1')
  await page.getByRole('button',{name:'End session'}).click()
  await expect(page.getByRole('alert')).toContainText('Session ending safely')
  await reset(); await expect(page).toHaveURL(/#idle$/)
})
