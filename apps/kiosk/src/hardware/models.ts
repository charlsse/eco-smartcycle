export type BottlePhase = 'WAITING' | 'DETECTED' | 'INSPECTING' | 'ELIGIBLE' | 'GATE_OPERATING' | 'DEPOSIT_CONFIRMED' | 'REJECTED' | 'WAITING_REMOVAL' | 'ERROR'
export type Failure = 'timeout' | 'bin_full' | 'device_failure' | 'sensor_failure' | 'unstable_weight' | 'communication_timeout' | 'gate_failure' | 'disconnected' | 'session_end'
export interface BottleState {
  passageObserved?: boolean
  inspectionCanContinue?: boolean
  phase: BottlePhase; sessionId: string | null; operationId: string; connected: boolean
  gate: 'closed' | 'acknowledged' | 'open' | 'unknown'; count: number; weightGrams: number | null
  removalConfirmed: boolean; recoveryId: string | null; failure: Failure | null
  deadline: number | null; lastEvent: string | null
}
