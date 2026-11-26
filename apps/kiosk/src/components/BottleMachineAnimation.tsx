import { useEffect } from 'react'
import { motion, useAnimationControls, useReducedMotion } from 'motion/react'
import type { BottleState } from '../hardware/models'
export function BottleMachineAnimation({ state, onDepositAnimationComplete }: { state: BottleState; onDepositAnimationComplete: (operationId: string) => void }) {
  const bottle = useAnimationControls()
  const gate = useAnimationControls()
  const reduced = useReducedMotion()
  useEffect(() => {
    let active = true
    if (state.phase === 'ERROR') { bottle.stop(); gate.stop(); return }
    const waiting = state.phase === 'WAITING'
    const returning = state.phase === 'REJECTED' || state.phase === 'WAITING_REMOVAL'
    const deposited = state.phase === 'DEPOSIT_CONFIRMED'
    const target = waiting ? { x: 55, y: 102, opacity: .25, rotate: -12, scale: 1 } : returning ? { x: state.removalConfirmed ? 15 : 95, y: 120, opacity: state.removalConfirmed ? 0 : 1, rotate: -12, scale: 1 } : deposited ? { x: 245, y: 300, opacity: .75, rotate: 12, scale: .65 } : { x: 230, y: 150, opacity: 1, rotate: 0, scale: 1 }
    void bottle.start({ ...target, transition: { duration: reduced ? 0 : .65, ease: 'easeInOut' } }).then(() => { if (active && deposited) onDepositAnimationComplete(state.operationId) })
    void gate.start({ rotate: state.gate === 'open' ? 50 : 0, transition: { duration: reduced ? 0 : .4 } })
    return () => { active = false; bottle.stop(); gate.stop() }
  }, [state.phase, state.gate, state.operationId, state.removalConfirmed, bottle, gate, reduced, onDepositAnimationComplete])
  return <svg className="bottle-machine-animation" viewBox="0 0 470 425" role="img" aria-label="Single-opening recycling machine illustration" data-phase={state.phase}>
    <rect x="132" y="32" width="258" height="365" rx="30" fill="var(--color-soft-green)" stroke="#BAD1BF" strokeWidth="3"/>
    <rect x="152" y="50" width="218" height="45" rx="12" fill="var(--color-green-dark)"/><text x="261" y="79" textAnchor="middle" fill="white" fontSize="19" fontWeight="700">E.CO SmartCycle</text>
    <path d="M178 112v140h174V112" fill="#E2EDE0" stroke="#B4C9B7" strokeDasharray="6 5"/>
    <ellipse data-testid="shared-opening" cx="145" cy="177" rx="30" ry="53" fill="#203D2A" stroke="#8CAF94" strokeWidth="7"/>
    <path d="M174 230h177" stroke="#A8C1AB" strokeWidth="3"/>
    <motion.path animate={gate} initial={{ rotate: 0 }} style={{ transformOrigin: '195px 257px' }} d="M195 257h124" stroke="var(--color-green-dark)" strokeWidth="10" strokeLinecap="round"/>
    <path d="M186 294l17 80h120l17-80z" fill="#D0E2CD" stroke="#93B18F" strokeWidth="3"/>
    <path d="m242 323 19-17 20 17m-20-17v42m-18-3 18 17 20-17" stroke="var(--color-green-dark)" strokeWidth="4" fill="none"/>
    <motion.g initial={{ x: 55, y: 102, opacity: .25, rotate: -12 }} animate={bottle}>
      <rect x="12" y="0" width="25" height="13" rx="3" fill="var(--color-green-dark)"/>
      <path d="M14 13h21v15l12 13v56q0 9-9 9H12q-9 0-9-9V41l11-13z" fill="#D7F1E1" stroke="#64A67D" strokeWidth="3"/>
      <rect x="4" y="52" width="42" height="28" rx="3" fill="var(--color-green-dark)"/><path d="m17 66 6 6 12-15" stroke="white" strokeWidth="3" fill="none"/>
    </motion.g>
    {state.phase === 'INSPECTING' && <g className="inspection-scan"><path d="M193 160h140" stroke="var(--color-green-dark)" strokeWidth="3"/><path d="M193 165h140v22H193z" fill="var(--color-green-dark)" opacity=".1"/></g>}
    {(state.phase === 'REJECTED' || state.phase === 'WAITING_REMOVAL') && !state.removalConfirmed && <path d="M118 177H49m14-12-14 12 14 12" stroke="#9B6F00" strokeWidth="4" fill="none" strokeLinecap="round"/>}
    {state.phase === 'ERROR' && <g><circle cx="357" cy="112" r="21" fill="#FFF4C9"/><text x="357" y="120" textAnchor="middle" fill="#8B3D21" fontSize="25" fontWeight="800">!</text></g>}
    <path d="M155 399h35m147 0h35" stroke="#28462E" strokeWidth="9" strokeLinecap="round"/>
  </svg>
}
