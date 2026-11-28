import { useEffect, useState } from 'react'
import { localRequest } from '../services/localApi'

/** Public availability only. Detailed readings belong to authenticated maintenance. */
export function HardwareStatus({ enabled, fil = false }: { enabled: boolean; fil?: boolean }) {
  const [available, setAvailable] = useState<boolean | null>(null)
  useEffect(() => {
    if (!enabled) return
    let stopped = false, timer: ReturnType<typeof setTimeout> | undefined
    const poll = async () => {
      try {
        const response = await localRequest('/readiness', undefined, undefined, AbortSignal.timeout(4000)) as { hardware?: { connection?: string; calibrated?: boolean; fault?: string | null; presence?: boolean | null; raw?: number | null; distanceCm?: number | null } }
        const h = response.hardware
        if (!stopped) setAvailable(!!h && h.connection === 'connected' && h.calibrated === true && !h.fault && typeof h.presence === 'boolean' && typeof h.raw === 'number' && typeof h.distanceCm === 'number')
      } catch { if (!stopped) setAvailable(false) }
      finally { if (!stopped) timer = setTimeout(() => void poll(), 1500) }
    }
    void poll()
    return () => { stopped = true; clearTimeout(timer) }
  }, [enabled])
  if (!enabled || available !== false) return null
  return <p className="persistence-error" role="alert">{fil ? 'Pansamantalang hindi magamit ang kiosk. Mangyaring makipag-ugnayan sa administrator.' : 'Kiosk temporarily unavailable. Please contact the administrator.'}</p>
}
