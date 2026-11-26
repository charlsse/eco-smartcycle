import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { portalSignInUrl } from '../src/services/portalUrl.ts'

type State = { active?: boolean; origin?: string; entry?: string }
const state = (): State => JSON.parse(readFileSync(resolve(process.cwd(), '../../.tools/resident-tunnel/status.json'), 'utf8')) as State

/** Read-only health checks. Never returns launcher internals, credentials or session data. */
export async function readyPortalEntry(readState: () => State = state, probe: typeof fetch = fetch): Promise<string> {
  const current = readState()
  const login = portalSignInUrl(current.origin ?? '')
  if (current.active !== true || !login || new URL(login).origin !== current.origin || current.entry !== 'http://127.0.0.1:8085') throw Error('Inactive portal')
  for (const [url, headers] of [
    ['http://127.0.0.1:8085/login', { Host: new URL(login).host }],
    [login, {}],
  ] as const) {
    const result = await probe(url, { headers, redirect: 'manual', signal: AbortSignal.timeout(5000) })
    await result.body?.cancel()
    if (result.status !== 200 || !result.headers.get('content-type')?.includes('text/html')) throw Error('Portal unavailable')
  }
  const latest = readState()
  if (!latest.active || latest.origin !== current.origin) throw Error('Portal changed during check')
  return login
}
