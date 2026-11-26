import { useReducer, useState } from 'react'
import { ArrowLeft, ArrowRight, Check, RotateCcw, ScanLine, Leaf } from 'lucide-react'
import { Brand, Partner, LanguageSwitcher, TouchButton } from '../components/Primitives'
import { IdleScreen } from '../screens/IdleScreen'
import { BottleMachineAnimation } from '../components/BottleMachineAnimation'
import { translations, type Language } from '../i18n/translations'
import type { BottleState } from '../hardware/models'
import './demo.css'

const steps = [
  ['standby', 'Ready to recycle', 'Walk through the complete SmartCycle process. No phone, bottle, sensors, or internet connection needed.'],
  ['initialize', 'Initialize system', 'Load the recycling module, sensors, and connectivity. All systems are simulated and ready.'],
  ['detect', 'Bottle detected?', 'The simulated presence sensor checks for a bottle before starting inspection.'],
  ['weight', 'Measure weight', 'Read and record the bottle’s weight: 25 grams.'],
  ['criteria', 'Meets acceptance criteria?', 'Check that the bottle is an eligible, empty PET bottle with an acceptable weight.'],
  ['qr', 'Generate / scan QR', 'A demonstration QR identifies Demo Resident. Continue here without scanning or using a phone.'],
  ['resident', 'Resident authenticated?', 'Check that the demonstration resident is verified and their account is active.'],
  ['gate', 'Open gate', 'The simulated gate opens to allow bottle insertion. No physical mechanism is operated.'],
  ['submit', 'Submit transaction', 'Send the recorded weight and resident data to the simulated server.'],
  ['device', 'Device authenticated?', 'The simulated server checks the machine’s credentials before accepting its transaction.'],
  ['duplicate', 'Duplicate transaction?', 'Check the transaction identifier to ensure this bottle has not already been credited.'],
  ['credit', 'Credit Eco-Points', 'Compute 5 demonstration Eco-Points and add them to Demo Resident’s simulated balance.'],
  ['confirmed', 'Transaction confirmed', 'The transaction succeeded. Your demonstration Eco-Points balance has been updated.'],
  ['return', 'Return to standby', 'This cycle is complete. The machine is ready for the next transaction.'],
  ['invalid', 'Reject bottle', 'Invalid Bottle. The bottle does not meet the acceptance criteria. No points are credited.'],
  ['denied', 'Access denied', 'Resident authentication failed. The gate remains closed and no points are credited.'],
  ['deviceRejected', 'Transaction rejected', 'Invalid device. The server rejects the transaction and no points are credited.'],
  ['duplicateRejected', 'Transaction rejected', 'Duplicate detected. This transaction has already been submitted, so no additional points are credited.'],
] as const
type Step = typeof steps[number][0]
type Scenario = 'success' | 'invalid' | 'denied' | 'deviceRejected' | 'duplicateRejected'
type State = { step: Step; scenario: Scenario; balance: number; credited: boolean; history: Step[] }
type Action = { type: 'next' } | { type: 'restart' } | { type: 'noBottle' } | { type: 'scenario'; scenario: Scenario }
const initial: State = { step: 'standby', scenario: 'success', balance: 120, credited: false, history: [] }
const scenarios: [Scenario, string][] = [['success', 'Successful recycling'], ['invalid', 'Invalid bottle'], ['denied', 'Resident authentication fails'], ['deviceRejected', 'Invalid device'], ['duplicateRejected', 'Duplicate transaction']]
const path: Step[] = ['standby', 'initialize', 'detect', 'weight', 'criteria', 'qr', 'resident', 'gate', 'submit', 'device', 'duplicate', 'credit', 'confirmed', 'return']
const rejected: Step[] = ['invalid', 'denied', 'deviceRejected', 'duplicateRejected']
function reducer(state: State, action: Action): State {
  if (action.type === 'restart') return { ...initial, scenario: state.scenario }
  if (action.type === 'scenario') return { ...initial, scenario: action.scenario }
  if (action.type === 'noBottle') return state.step === 'detect' ? { ...state, step: 'initialize', history: [...state.history, state.step] } : state
  if (state.step === 'return') return { ...initial, scenario: state.scenario }
  let next: Step = rejected.includes(state.step) ? 'return' : path[path.indexOf(state.step) + 1] ?? 'standby'
  if (state.step === 'criteria' && state.scenario === 'invalid') next = 'invalid'
  if (state.step === 'resident' && state.scenario === 'denied') next = 'denied'
  if (state.step === 'device' && state.scenario === 'deviceRejected') next = 'deviceRejected'
  if (state.step === 'duplicate' && state.scenario === 'duplicateRejected') next = 'duplicateRejected'
  const credit = next === 'credit' && !state.credited
  return { ...state, step: next, history: [...state.history, state.step], balance: state.balance + (credit ? 5 : 0), credited: state.credited || credit }
}

const animationComplete = () => {}
export default function DemoApp() {
  const [state, dispatch] = useReducer(reducer, initial)
  const [language, setLanguage] = useState<Language>('en')
  const copy = translations[language]
  const [id, title, description] = steps.find(step => step[0] === state.step)!
  const error = rejected.includes(id)
  const success = id === 'confirmed' || id === 'credit'
  const authenticated = state.history.includes('gate') || id === 'gate'
  const phase: BottleState['phase'] = error ? 'REJECTED' : success || id === 'return' && state.credited ? 'DEPOSIT_CONFIRMED' : ['gate','submit','device','duplicate'].includes(id) ? 'GATE_OPERATING' : ['criteria','qr','resident'].includes(id) ? 'ELIGIBLE' : id === 'weight' ? 'INSPECTING' : id === 'detect' ? 'DETECTED' : 'WAITING'
  const bottle: BottleState = { phase, sessionId:'demo-session', operationId:'demo-bottle', connected:true, gate:authenticated ? 'open':'closed', count:state.credited ? 1:0, weightGrams:['initialize','detect','standby'].includes(id) ? null:25, removalConfirmed:false, recoveryId:null, failure:null, deadline:null, lastEvent:null }
  const next = <div className="kiosk-demo-actions">{id === 'detect' && <TouchButton variant="secondary" onClick={() => dispatch({type:'noBottle'})}><ArrowLeft size={18}/>No bottle — wait</TouchButton>}<TouchButton onClick={() => dispatch({type:'next'})}>{id === 'return' ? 'Back to start' : error ? 'Next: return to standby' : 'Next'}<ArrowRight size={22}/></TouchButton></div>
  return <div className="kiosk-shell kiosk-demo-shell">
    <header className="kiosk-header"><Brand copy={copy}/><Partner copy={copy}/><LanguageSwitcher language={language} onChange={setLanguage} copy={copy}/></header>
    <main className="kiosk-main">
      {id === 'standby' ? <IdleScreen copy={copy} language={language} onStart={() => dispatch({type:'next'})}/> : <section className="bottle-workflow" data-phase={phase}>
        <div className="screen-topline"><TouchButton variant="quiet" onClick={() => dispatch({type:'restart'})}>End session</TouchButton><span className="preview-pill">Demo mode · No phone needed</span></div>
        <div className="resident-points"><strong>{authenticated ? 'Demo Resident' : 'Recycling session'}</strong><p>Eco-Points: <b data-testid="demo-balance">{state.balance}</b></p><small>Simulated balance · No real rewards</small></div>
        {id === 'qr' || id === 'resident' || id === 'denied' ? <div className="resident-content kiosk-demo-resident">
          <div className="flow-icon"><ScanLine size={44}/></div><h1 tabIndex={-1}>{title}</h1><p className="flow-description">{description}</p>
          {id === 'qr' && <div className="scanner-panel kiosk-demo-qr"><ScanLine size={84}/><strong>DEMO-RESIDENT-001</strong><p>Demo QR ready. Click Next to identify the resident.</p></div>}
          {id === 'resident' && <div className="mock-balance"><span>Demo Resident</span><strong>{state.balance}</strong><p>Demonstration Eco-Points</p></div>}
          {error && <p role="status">Balance unchanged · No points awarded</p>}{next}
        </div> : <div className="bottle-workspace"><div className="bottle-display">
          <BottleMachineAnimation state={bottle} onDepositAnimationComplete={animationComplete}/>
          <div className="bottle-copy"><p className="device-status">{error ? 'Demo rejection' : 'Simulated device connected'}</p><h1 tabIndex={-1}>{title}</h1><p className="bottle-detail" role="status">{description}</p>
            {id === 'initialize' && <p className="kiosk-demo-checks"><Check size={17}/> Module loaded · Sensors ready · Connected</p>}
            {bottle.weightGrams !== null && <p className="weight-readout">Weight (g): 25.0</p>}
            {success && <div className="kiosk-demo-earned"><Leaf size={24}/><strong>+5 Eco-Points</strong><span>Demonstration credit</span></div>}
            {error && <p role="status">Balance unchanged · No points awarded</p>}
            <div className="deposit-count"><span>Confirmed demo deposits</span><strong>{bottle.count}</strong></div>{next}
          </div>
        </div></div>}
      </section>}
    </main>
    <footer className="kiosk-footer kiosk-demo-footer"><p className="official-footer">{copy.footer}</p><div className="kiosk-demo-controls"><label htmlFor="demo-scenario">Demo scenario<select id="demo-scenario" value={state.scenario} onChange={event => dispatch({type:'scenario', scenario:event.target.value as Scenario})}>{scenarios.map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select></label><TouchButton variant="quiet" onClick={() => dispatch({type:'restart'})}><RotateCcw size={17}/>Restart demo</TouchButton></div></footer>
  </div>
}
