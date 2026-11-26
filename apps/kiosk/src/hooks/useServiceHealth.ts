import { useEffect, useState } from 'react'
import { getHealth } from '../api/client'
export type ServiceState = 'checking' | 'online' | 'degraded' | 'offline'
export function useServiceHealth() {
  const [state, setState] = useState<ServiceState>('checking')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    void getHealth(controller.signal).then(result => {
      if (!controller.signal.aborted) setState(result.status === 'ok' ? 'online' : 'degraded')
    }).catch(() => { if (!controller.signal.aborted) setState('offline') })
    return () => controller.abort()
  }, [attempt])
  return { state, retry: () => { setState('checking'); setAttempt(value => value + 1) } }
}
