import { residentLinking } from '../session/config'
import { useState } from 'react'
import { QrCode, ArrowRight, UserRound, Recycle } from 'lucide-react'
import type { SessionState } from '../session/models'
import type { QrScannerAdapter } from '../scanner/adapter'
import { canSimulate } from '../scanner/adapter'
import type { SessionCopy } from '../i18n/session'
import { TouchButton } from '../components/Primitives'
export function ResidentFlow({ state, scanner, copy, onCancel, onContinue, onRetryInitialization }: {
  state: Exclude<SessionState, { screen: 'idle' }>; scanner: QrScannerAdapter; copy: SessionCopy
  onCancel: () => void; onContinue: () => void; onLinked: (identifier: string) => void
  onRetryInitialization?: () => void
}) {
  const [payload, setPayload] = useState('')
  const identified = state.screen === 'welcome' || state.screen === 'ready'
  return <section className="resident-flow">
    <div className="screen-topline"><TouchButton variant="quiet" disabled={residentLinking && state.screen === 'qr' && state.busy} onClick={onCancel}>{copy.cancel}</TouchButton><span className="preview-pill">{copy.sessionLabel}</span></div>
    <div className="resident-content">
      <div className="flow-icon">{state.screen === 'qr' ? <QrCode size={44}/> : state.screen === 'welcome' ? <UserRound size={44}/> : <Recycle size={44}/>}</div>
      <h1 tabIndex={-1}>{state.screen === 'qr' && residentLinking ? state.busy ? copy.initializing : copy.initializationUnavailable : state.screen === 'qr' ? copy.qrTitle : state.screen === 'welcome' ? `${copy.welcome} ${state.session.resident.firstName}!` : copy.ready}</h1>
      <p className="flow-description">{state.screen === 'qr' && residentLinking ? state.busy ? copy.initializationWait : state.initializationError === 'connection' ? copy.initializationConnection : state.initializationError === 'authorization' ? copy.initializationAuthorization : state.initializationError === 'configuration' ? copy.initializationConfiguration : copy.initializationHelp : state.screen === 'qr' ? copy.qrDescription : state.screen === 'welcome' ? copy.fictional : copy.readyNote}</p>
      {state.screen === 'qr' && <>
        {residentLinking ? !state.busy && <TouchButton onClick={onRetryInitialization}>{copy.retryInitialization}<ArrowRight size={22}/></TouchButton> : canSimulate(scanner) ? <form className="scanner-panel" onSubmit={event => { event.preventDefault(); if (state.busy) return; const value = payload; setPayload(''); scanner.simulate(value) }}>
          <strong className="scanner-label">{copy.dev}</strong>
          <label htmlFor="demo-qr">{copy.payload}</label>
          <div className="scanner-input-row"><input id="demo-qr" value={payload} onChange={event => setPayload(event.target.value)} disabled={state.busy} maxLength={64} autoComplete="off" autoCorrect="off" spellCheck={false} aria-describedby="qr-hint"/><TouchButton type="submit" disabled={state.busy}>{state.busy ? copy.scanning : copy.scan}</TouchButton></div>
          <p id="qr-hint">{copy.hint}</p>
        </form> : <p className="scanner-panel">{copy.scannerOff}</p>}
        {!residentLinking && state.error && <p className="identification-error" role="alert">{copy[state.error]}</p>}
      </>}
      {identified && <>
        <div className="mock-balance"><span>{copy.balance}</span><strong>{state.session.mockBalance.points.toLocaleString('en-US')}</strong><p>{copy.balanceNote}</p></div>
        <TouchButton className="flow-continue" onClick={state.screen === 'welcome' ? onContinue : onCancel}>{state.screen === 'welcome' ? copy.continue : copy.end}<ArrowRight size={22}/></TouchButton>
      </>}
    </div>
  </section>
}
