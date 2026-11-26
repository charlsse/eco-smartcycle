const raw = Number(import.meta.env.VITE_SESSION_TIMEOUT_SECONDS ?? 120)
export const sessionConfig = {
  // Invalid configuration falls back to a finite safe default. No disabled timeout option.
  timeoutMs: (Number.isFinite(raw) && raw >= 30 && raw <= 600 ? raw : 120) * 1000,
  warningMs: 15_000,
  scannerMode: import.meta.env.VITE_QR_SCANNER ?? 'simulated',
  development: import.meta.env.DEV,
}
export const residentLinking = !(import.meta.env.DEV && import.meta.env.VITE_KIOSK_DIAGNOSTICS === 'true' && import.meta.env.VITE_RESIDENT_LINKING !== 'true')
