import { residentLinking } from './config'
import { DurableHardwareAdapter } from '../hardware/DurableHardwareAdapter'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { SessionController } from './controller'
import { sessionConfig } from './config'
import { localResidentService } from '../services/localApi'
import { canSimulate, createScanner } from '../scanner/adapter'
export function useResidentSession() {
  const [scanner] = useState(() => createScanner(sessionConfig.development, sessionConfig.scannerMode))
  const [{ controller, hardware }] = useState(() => {
    const mode = import.meta.env.VITE_HARDWARE_ADAPTER ?? 'mock'
    const controller = new SessionController({ ...sessionConfig, service: localResidentService, enabled: canSimulate(scanner) || residentLinking, linking: residentLinking, sensorOnly: mode === 'usb-serial' })
    const hardware = new DurableHardwareAdapter(controller, import.meta.env.DEV && mode === 'mock', mode === 'gateway-mock' || mode === 'usb-serial', mode === 'usb-serial')
    controller.attachRemote(hardware)
    return { controller, hardware }
  })
  const persistence = useSyncExternalStore(hardware.subscribe, hardware.getSnapshot)
  const bottle = useSyncExternalStore(controller.bottle.subscribe, controller.bottle.getSnapshot)
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot)
  useEffect(() => {
    const unsubscribe = scanner.subscribe(payload => { void controller.identify(payload) })
    const interval = window.setInterval(() => { controller.tick(); void hardware.poll() }, 1000)
    const onActivity = () => controller.activity()
    const onVisibility = () => controller.tick()
    const onUnload = (event: BeforeUnloadEvent) => { if (!controller.bottle.canEnd()) { event.preventDefault(); event.returnValue = '' } }
    window.addEventListener('beforeunload', onUnload)
    window.addEventListener('pointerdown', onActivity)
    window.addEventListener('keydown', onActivity)
    window.addEventListener('focus', onVisibility)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('beforeunload', onUnload)
      unsubscribe(); scanner.dispose(); window.clearInterval(interval); controller.reset()
      window.removeEventListener('pointerdown', onActivity); window.removeEventListener('keydown', onActivity)
      window.removeEventListener('focus', onVisibility); document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [controller, scanner, hardware])
  return { state, controller, scanner, bottle, hardware, persistence }
}
