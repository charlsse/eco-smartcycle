/** Central API v1: physical USB receipts and isolated mock receipts remain distinct. */
export const CENTRAL_VERSION = 'central-proposal-1' as const
export interface CentralEnvelope { schemaVersion: typeof CENTRAL_VERSION; source: 'mock-central' | 'central'; deviceId: string }
export interface ResidentAccount { residentRef: string; firstName: string; status: 'active' | 'suspended' }
export interface QrVerification extends CentralEnvelope { residentRef: string; firstName: string; confirmedPoints: number }
export interface ConfirmedPoints { residentRef: string; confirmedPoints: number; asOf: string; authority: 'mock-central' | 'central' }
export interface RecyclingSubmission {
  schemaVersion: typeof CENTRAL_VERSION; source: 'mock-kiosk' | 'usb-serial'; transactionId: string; deviceId: string
  sessionId: string; operationId: string; residentRef: string; eventId: string; weightGrams: number
  eligibility: 'accepted'; physicalConfirmed: true; occurredAt: number
}
export interface CentralAcknowledgment extends CentralEnvelope {
  transactionId: string; residentRef: string; receiptId: string; accepted: boolean; confirmedPoints: number | null
}
/** Future resident-scoped endpoints; no portal screens or redemption implementation yet. */
export interface Reward { rewardId: string; title: string; pointsCost: number; availability: 'available' | 'unavailable'; version: string }
export interface TransactionHistory { items: CentralAcknowledgment[]; nextCursor: string | null }
export interface DeviceRegistration { deviceId: string; status: 'pending' | 'active' | 'revoked'; credentialExpiresAt: string; scopes: ('identity:verify' | 'transactions:submit' | 'device:read')[] }
export interface CentralApiError { error: { code: string; message: string; requestId: string; retryable: boolean } }

export function parseCentralAcknowledgment(value: unknown, expected: RecyclingSubmission): CentralAcknowledgment {
  if (!value || typeof value !== 'object') throw new Error('Invalid central acknowledgment')
  const v = value as CentralAcknowledgment
  const physical = expected.source === 'usb-serial'
  const pointsValid = physical && v.accepted && v.confirmedPoints === null || typeof v.confirmedPoints === 'number' && Number.isSafeInteger(v.confirmedPoints) && v.confirmedPoints >= 0 && v.confirmedPoints <= 1_000_000
  if (Object.keys(v).length !== 8 || v.schemaVersion !== CENTRAL_VERSION || v.source !== (physical ? 'central' : 'mock-central') || v.deviceId !== expected.deviceId ||
    v.transactionId !== expected.transactionId || v.residentRef !== expected.residentRef || typeof v.accepted !== 'boolean' ||
    !pointsValid || (!v.accepted && v.confirmedPoints !== 0) || !(physical ? /^usb-[a-f0-9]{64}$/ : /^mock-[a-f0-9]{64}$/).test(v.receiptId)) throw new Error('Invalid central acknowledgment')
  return v
}
