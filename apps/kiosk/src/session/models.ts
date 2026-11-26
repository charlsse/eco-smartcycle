/** Display-only snapshot. Never an authoritative resident identity or account ledger. */
export interface ResidentDisplay { readonly demoId: string; readonly firstName: string }
export interface MockAccountSnapshot {
  readonly localSnapshot?: import('@smartcycle/contracts').LocalSnapshot
  readonly source: 'mock'; readonly resident: ResidentDisplay
  readonly balance: { readonly points: number; readonly confirmation: 'mock-confirmed' }
}
export interface KioskSession {
  readonly id: string; readonly startedAt: number; readonly resident: ResidentDisplay
  readonly mockBalance: MockAccountSnapshot['balance']; readonly source: 'mock'
}
export type IdentificationError = 'invalid' | 'unknown' | 'unavailable'
export type SessionState =
  | { screen: 'idle'; reason?: 'cancelled' | 'timeout' }
  | { screen: 'qr'; busy: boolean; error?: IdentificationError; initializationError?: 'connection' | 'authorization' | 'configuration' | 'unavailable'; warning: boolean }
  | { screen: 'welcome' | 'ready'; session: KioskSession; warning: boolean; resetPending?: 'cancelled' | 'timeout' }
