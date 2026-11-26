/** Transport-neutral interface; no HID, keyboard capture, camera, or serial assumptions. */
export interface QrScannerAdapter {
  readonly kind: 'disabled' | 'simulated'
  subscribe(onPayload: (payload: unknown) => void): () => void
  dispose(): void
}
export interface SimulatedScanner extends QrScannerAdapter { kind: 'simulated'; simulate(payload: string): void }
export function createScanner(development: boolean, mode: string): QrScannerAdapter | SimulatedScanner {
  if (!development || mode !== 'simulated') return { kind: 'disabled', subscribe: () => () => {}, dispose() {} }
  const listeners = new Set<(payload: unknown) => void>()
  return {
    kind: 'simulated',
    subscribe(handler) { listeners.add(handler); return () => { listeners.delete(handler) } },
    simulate(payload) { listeners.forEach(handler => handler(payload)) },
    dispose() { listeners.clear() },
  }
}
export function canSimulate(scanner: QrScannerAdapter): scanner is SimulatedScanner {
  return scanner.kind === 'simulated' && 'simulate' in scanner
}
