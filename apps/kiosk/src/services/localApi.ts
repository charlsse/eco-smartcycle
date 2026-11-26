import { parseLocalSnapshot, type LocalSnapshot } from '@smartcycle/contracts'
import { isMockAccount, type ResidentService } from './residents'
import type { MockAccountSnapshot } from '../session/models'
import { residentLinking } from '../session/config'
export class LocalApiError extends Error {
  constructor(readonly status: number, readonly code?: string, readonly retryAfter?: number) { super('Local API request failed') }
}
/** Device credential belongs to the loopback server proxy, never to the browser bundle. */
export async function localRequest(path: string, body?: object, key: string = crypto.randomUUID(), signal?: AbortSignal): Promise<unknown> {
  const response = await fetch(`/local-api${path}`, {
    method: body === undefined ? 'GET' : 'POST', cache: 'no-store', signal: signal ?? AbortSignal.timeout(8000),
    headers: { Accept: 'application/json', ...(body === undefined ? {} : { 'Content-Type': 'application/json', 'Idempotency-Key': key }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  if (!response.ok) {
    let code: string | undefined
    try { const value = await response.json(); if (typeof value?.error?.code === 'string') code = value.error.code } catch { /* Non-JSON proxy errors retain the HTTP status. */ }
    const wait = Number(response.headers.get('Retry-After'))
    throw new LocalApiError(response.status, code, Number.isInteger(wait) && wait > 0 && wait <= 86400 ? wait : undefined)
  }
  return response.json()
}
export async function localSnapshot(path: string, body?: object, key?: string): Promise<LocalSnapshot> {
  return parseLocalSnapshot(await localRequest(path, body, key))
}
export const localResidentService: ResidentService = {
  async identify(identifier, signal) {
    if (residentLinking && /^LINK-[a-f0-9-]{36}$/.test(identifier)) {
      const value = await localRequest('/links/' + identifier.slice(5) + '/activate', {}, crypto.randomUUID(), signal) as MockAccountSnapshot & { snapshot: unknown }
      const account = { ...value, localSnapshot: parseLocalSnapshot(value.snapshot) }
      if (!isMockAccount(account)) throw new Error('Invalid linked account')
      return account
    }
    if (identifier !== 'DEMO-001') {
      try { await localRequest('/sessions', { qr: identifier }, crypto.randomUUID(), signal) }
      catch (error) { if (error instanceof LocalApiError && error.status === 422) return null; throw error }
      throw new Error('Unexpected mock identity')
    }
    const value = await localRequest('/sessions', { qr: identifier }, crypto.randomUUID(), signal) as MockAccountSnapshot & { snapshot?: unknown }
    if (!isMockAccount(value)) throw new Error('Invalid mock account')
    return { source: value.source, resident: value.resident, balance: value.balance, localSnapshot: parseLocalSnapshot(value.snapshot) }
  },
}
