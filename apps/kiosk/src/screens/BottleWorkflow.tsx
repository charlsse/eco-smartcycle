import { ResidentLink } from '../components/ResidentLink'
import { ResidentPoints } from '../components/ResidentPoints'
import type { KioskSession } from '../session/models'
import { residentLinking } from '../session/config'
import { HardwareSimulationPanel } from '../components/HardwareSimulationPanel'
import { useCallback, useState } from 'react'
import type { BottleState } from '../hardware/models'
import type { BottleController } from '../hardware/controller'
import type { HardwareAdapter } from '../hardware/DurableHardwareAdapter'
import type { Language } from '../i18n/translations'
import { bottleTranslations } from '../i18n/bottle'
import { TouchButton } from '../components/Primitives'
import { BottleMachineAnimation } from '../components/BottleMachineAnimation'
import { TransactionSummary } from '../components/TransactionSummary'
import type { LocalTransaction, LocalSnapshot } from '@smartcycle/contracts'
export function BottleWorkflow({ state, hardware, controller, language, pending, onEnd, onLinked, unidentified = false, blocked = false, transactions = [], central, account }: { state: BottleState; hardware: HardwareAdapter; controller: BottleController; language: Language; pending: boolean; onEnd: () => void; blocked?: boolean; transactions?: LocalTransaction[]; onLinked?: (identifier: string) => void; unidentified?: boolean; central?: LocalSnapshot['central']; account?: KioskSession }) {
  const copy = bottleTranslations[language]
  const [finished, setFinished] = useState<string | null>(null)
  const complete = useCallback((operationId: string) => setFinished(operationId), [])
  const title = state.phase === 'DEPOSIT_CONFIRMED' && finished !== state.operationId ? copy.settling : copy.states[state.phase]
  return <section className="bottle-workflow" data-phase={state.phase}><div className="screen-topline"><TouchButton variant="quiet" disabled={pending} onClick={onEnd}>{copy.end}</TouchButton>{!hardware.enabled && !hardware.remoteGateway && <span className="preview-pill">{copy.stopped}</span>}</div>
    {pending && <p className="safe-reset-notice" role="alert">{copy.pending}</p>}
    {account && <ResidentPoints account={account} transactions={transactions} fil={language === 'fil'}/>}
    <div className="bottle-workspace"><div className="bottle-display">
      {residentLinking && unidentified && !pending && state.connected && (hardware.physicalSerial ? ['WAITING', 'DETECTED', 'INSPECTING'].includes(state.phase) : state.phase === 'ELIGIBLE' && state.gate === 'closed') && onLinked ? <ResidentLink sensorOnly={hardware.physicalSerial} language={language} onLinked={onLinked}/> : <BottleMachineAnimation state={state} onDepositAnimationComplete={complete}/>}
      <div className="bottle-copy"><h1 tabIndex={-1} data-testid="bottle-status">{title}</h1>
      <p className="bottle-detail" role="status">{state.failure ? `${copy.faults[state.failure]} ${copy.details.ERROR}` : state.removalConfirmed ? copy.removed : state.phase === 'GATE_OPERATING' ? state.gate === 'open' ? copy.open : copy.acknowledged : copy.details[state.phase]}</p>
      {state.weightGrams !== null && <p className="weight-readout">{copy.weight}: {state.weightGrams.toFixed(2)} g</p>}
      {state.phase === 'REJECTED' && <TouchButton variant="secondary" onClick={controller.acknowledgeRejection}>{copy.removalGuide}</TouchButton>}
      {hardware.physicalSerial && state.passageObserved && !pending && <><p role="status">{language === 'en' ? 'Passage observed. Deposit and PET material are unverified. No points awarded.' : 'Nakita ang pagdaan. Hindi pa beripikado ang deposito o PET. Walang puntos na ibinigay.'}</p><TouchButton disabled={blocked || !state.inspectionCanContinue} onClick={() => hardware.nextBottle?.()}>{language === 'en' ? 'Inspect another bottle' : 'Suriin ang isa pang bote'}</TouchButton></>}
      <div className="deposit-count"><span>{copy.count}</span><strong data-testid="bottle-count">{state.count}</strong></div><TransactionSummary transactions={transactions} language={language} central={central}/></div>
    </div><HardwareSimulationPanel authenticated={!unidentified} pending={pending} blocked={blocked} state={state} adapter={hardware} copy={copy}/></div>
  </section>
}
