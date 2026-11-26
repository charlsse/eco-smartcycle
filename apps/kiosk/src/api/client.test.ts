import { describe, expect, it, vi } from 'vitest'
import { getHealth } from './client'
import schema from '../../../../packages/contracts/schemas/v1/health.schema.json'
import { parseHealthResponse } from '@smartcycle/contracts'

const healthy = { schemaVersion: '1', service: 'smartcycle-local-api', status: 'ok', database: 'connected' }

describe('health client boundary', () => {
  it('fetches the local health endpoint and validates its response', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(healthy)))
    vi.stubGlobal('fetch', fetchMock)
    await expect(getHealth()).resolves.toEqual(healthy)
    expect(fetchMock).toHaveBeenCalledWith('http://127.0.0.1:8000/api/health', expect.objectContaining({ credentials: 'omit' }))
    expect(Object.keys(healthy).sort()).toEqual([...schema.required].sort())
  })
  it('accepts a truthful degraded 503', async () => {
    const data = { ...healthy, status: 'degraded', database: 'unavailable' }
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify(data), { status: 503 })))
    await expect(getHealth()).resolves.toEqual(data)
  })
  it.each([null, {}, { ...healthy, schemaVersion: '2' }, { ...healthy, database: 'unavailable' }, { ...healthy, secret: 'unexpected' }])('rejects malformed or incompatible payloads', (value) => {
    expect(() => parseHealthResponse(value)).toThrow('Invalid health response')
  })
  it('rejects HTTP failures', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('error', { status: 500 })))
    await expect(getHealth()).rejects.toThrow('Local API request failed')
  })
})
