/** Wire format v1. Keep aligned with schemas/v1/health.schema.json. */
export type HealthResponse = {
  schemaVersion: '1'
  service: 'smartcycle-local-api'
} & (
  | { status: 'ok'; database: 'connected' }
  | { status: 'degraded'; database: 'unavailable' }
)

export function parseHealthResponse(value: unknown): HealthResponse {
  if (typeof value !== 'object' || value === null) throw new Error('Invalid health response')
  const data = value as Record<string, unknown>
  const validState = (data.status === 'ok' && data.database === 'connected') ||
    (data.status === 'degraded' && data.database === 'unavailable')
  if (Object.keys(data).length !== 4 || data.schemaVersion !== '1' ||
      data.service !== 'smartcycle-local-api' || !validState) {
    throw new Error('Invalid health response')
  }
  return data as HealthResponse
}

export * from './hardware'
export * from './local'
export * from './central'
export * from './resident'
