import type { MockAccountSnapshot } from '../session/models'
export interface ResidentService {
  identify(identifier: string, signal: AbortSignal): Promise<MockAccountSnapshot | null>
}
/** Fictional fixtures only. No network requests or production authorization. */
export const mockResidentService: ResidentService = {
  async identify(identifier, signal) {
    signal.throwIfAborted()
    if (identifier !== 'DEMO-001') return null
    return { source: 'mock', resident: { demoId: 'DEMO-001', firstName: 'Demo' }, balance: { points: 120, confirmation: 'mock-confirmed' } }
  },
}
/** Exact mock identifier grammar. Never accepts URLs, JSON, credentials or names. */
export function validateMockQr(payload: unknown): string | null {
  return typeof payload === 'string' && payload.length === 8 && /^DEMO-[0-9]{3}$/.test(payload) ? payload : null
}
export function isMockAccount(value: MockAccountSnapshot): boolean {
  return value?.source === 'mock' && ((value.resident?.demoId === 'DEMO-001' && value.resident.firstName === 'Demo') || (/^resident:[a-f0-9-]{36}$/.test(value.resident?.demoId ?? '') && typeof value.resident?.firstName === 'string' && value.resident.firstName.length > 0 && value.resident.firstName.length <= 80 && !!value.localSnapshot)) && value.balance?.confirmation === 'mock-confirmed' &&
    Number.isSafeInteger(value.balance.points) && value.balance.points >= 0
}
