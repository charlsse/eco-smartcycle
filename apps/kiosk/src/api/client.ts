import { parseHealthResponse, type HealthResponse } from '@smartcycle/contracts'

const apiUrl = import.meta.env.PROD
  ? window.location.origin
  : (import.meta.env.VITE_LOCAL_API_URL || 'http://127.0.0.1:8000')

export async function getHealth(signal?: AbortSignal): Promise<HealthResponse> {
  const timeout = AbortSignal.timeout(5000)
  const response = await fetch(`${apiUrl.replace(/\/$/, '')}/api/health`, {
    headers: { Accept: 'application/json' },
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    credentials: 'omit',
  })
  if (!response.ok && response.status !== 503) throw new Error('Local API request failed')
  const health = parseHealthResponse(await response.json())
  if ((response.status === 200 && health.status === 'ok') ||
      (response.status === 503 && health.status === 'degraded')) return health
  throw new Error('Inconsistent health response')
}
