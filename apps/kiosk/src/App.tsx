import { HardwareStatus } from './components/HardwareStatus'
import { CreateAccount } from './screens/CreateAccount'
import { BottleWorkflow } from './screens/BottleWorkflow'
import { TouchKeyboard } from './components/TouchKeyboard'
import { useCallback, useEffect, useState } from 'react'
import { MotionConfig } from 'motion/react'
import { translations, screenIds, type Language, type ScreenId } from './i18n/translations'
import { sessionTranslations } from './i18n/session'
import { Brand, Partner, LanguageSwitcher, TouchButton } from './components/Primitives'
import { IdleScreen } from './screens/IdleScreen'
import { ResidentFlow } from './screens/ResidentFlow'
import { useResidentSession } from './session/useResidentSession'
export default function App() {
  const [registration, setRegistration] = useState(false)
  const [sensorTesting, setSensorTesting] = useState(() => new URLSearchParams(window.location.search).get('sensors') === '1')
  const closeRegistration = useCallback(() => setRegistration(false), [])
  const [initialHash] = useState(() => window.location.hash)
  const [language, setLanguage] = useState<Language>('en')
  const { state, controller, scanner, bottle, hardware, persistence } = useResidentSession()
  const copy = translations[language]
  const flowCopy = sessionTranslations[language]
  const screen = state.screen
  useEffect(() => { document.documentElement.lang = language }, [language])
  useEffect(() => {
    // URL changes cannot restore an identity or bypass identification.
    const applyHash = (value: string) => {
      setRegistration(false)
      const hash = value.slice(1)
      const id = screenIds.find(value => value === hash) ?? 'idle'
      if (!controller.reset()) { window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}#ready`); return }
      if (id === 'qr' || id === 'welcome' || id === 'ready') { controller.start() }
    }
    const onHash = () => applyHash(window.location.hash)
    applyHash(initialHash)
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [controller, initialHash])
  useEffect(() => {
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}#${screen}`)
    if (screen !== 'idle') document.querySelector<HTMLElement>('h1')?.focus()
  }, [screen])
  const navigate = (id: ScreenId) => {
    if (!controller.reset()) return
    if (id === 'qr' || id === 'welcome' || id === 'ready') { controller.start() }
  }
  const cancel = () => { if (controller.reset()) { setLanguage('en') } }
  return <MotionConfig reducedMotion="user"><div className="kiosk-shell" onClick={event => {
    if (!sensorTesting && !registration && screen === 'idle' && !(event.target as HTMLElement).closest('button, a, dialog, [role="group"]')) navigate('qr')
  }}>
    <header className="kiosk-header"><Brand copy={copy}/><Partner copy={copy}/><LanguageSwitcher language={language} onChange={setLanguage} copy={copy}/></header>
    <main className="kiosk-main">
      <HardwareStatus enabled={hardware.physicalSerial === true} fil={language === 'fil'}/>
      {hardware.physicalSerial && screen === 'idle' && <TouchButton variant="secondary" onClick={() => setSensorTesting(value => !value)}>{sensorTesting ? 'Return to kiosk' : 'Test physical sensors'}</TouchButton>}
      {sensorTesting && hardware.physicalSerial ? <section className="resident-flow"><h1 tabIndex={-1}>Live USB sensor test</h1><p>Readings above come from the connected ESP32. This screen does not start a recycling session or create a transaction.</p><ol><li>IR: clear the beam, block it with an opaque object, then clear it again. The reading must change both ways.</li><li>HX711: leave the mounted platform empty, then place and remove a known mass. RAW must change repeatably. Grams require reviewed tare and calibration.</li><li>Ultrasonic: hold a flat target at measured distances, then move it across the sensing path. Compare the displayed centimeters with your measurements.</li></ol><p>If IR remains blocked in both states, check receiver alignment, OUT to GPIO25, and receiver output type. Reversing polarity cannot fix an input that never changes.</p><p>Servo and Eco-Points remain disabled.</p></section> : <>
      {persistence.error && state.screen !== 'idle' && <div className="persistence-error" role="alert"><p>{language === 'en' ? 'Unable to confirm your transaction. Processing is paused. Please try again.' : 'Hindi makuha ang kumpirmasyon ng lokal na API. Nakahinto ang pagproseso; walang bagong kumpirmadong reward.'}</p><TouchButton variant="secondary" disabled={persistence.busy} onClick={hardware.retry}>{language === 'en' ? 'Retry / refresh' : 'Subukan muli'}</TouchButton></div>}
      {registration && state.screen === 'idle' ? <CreateAccount language={language} onClose={closeRegistration}/> : state.screen === 'idle' ? <><IdleScreen onCreateAccount={() => setRegistration(true)} copy={copy} language={language} onStart={() => navigate('qr')}/>{state.reason === 'timeout' && <p className="timeout-notice" role="status">{flowCopy.timeout}</p>}</> : state.screen === 'ready' ? <BottleWorkflow account={state.resetPending ? undefined : state.session} onLinked={controller.identify} unidentified={state.session.resident.demoId === 'unidentified'} blocked={persistence.busy || persistence.error} transactions={persistence.transactions} central={persistence.central} state={bottle} hardware={hardware} controller={controller.bottle} language={language} pending={!!state.resetPending} onEnd={cancel}/> : <ResidentFlow key={state.screen} state={state} scanner={scanner} onLinked={controller.identify} copy={flowCopy} onCancel={cancel} onContinue={controller.continue} onRetryInitialization={controller.retryInitialization}/>}
      {state.screen !== 'idle' && state.warning && <div className="inactivity-warning" role="alert"><p>{flowCopy.warning}</p><TouchButton variant="secondary" onClick={controller.activity}>{flowCopy.stay}</TouchButton><TouchButton variant="quiet" onClick={cancel}>{flowCopy.cancel}</TouchButton></div>}
      </>}
    </main>
    <footer className="kiosk-footer"><p className="official-footer">{copy.footer}</p></footer>
    {!registration && <TouchKeyboard key={`${screen}:${bottle.phase}`} screenKey={`${screen}:${bottle.phase}`} language={language}/>}
  </div></MotionConfig>
}
