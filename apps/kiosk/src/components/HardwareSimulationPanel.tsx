import { useState } from 'react'
import type { HardwareEventType } from '@smartcycle/contracts'
import type { BottleState } from '../hardware/models'
import type { HardwareAdapter } from '../hardware/DurableHardwareAdapter'
import type { BottleCopy } from '../i18n/bottle'
import { TouchButton } from './Primitives'
export function HardwareSimulationPanel({ state: s, adapter, copy, pending, blocked = false, authenticated = true }: { state: BottleState; adapter: HardwareAdapter; copy: BottleCopy; pending: boolean; blocked?: boolean; authenticated?: boolean }) {
  const [weight, setWeight] = useState('20')
  if (!import.meta.env.DEV || import.meta.env.VITE_KIOSK_DIAGNOSTICS !== 'true' || !adapter.enabled) return null
  const phase = s.phase
  const actions: { type: HardwareEventType; label: string; allowed: boolean }[] = [
    { type: 'bottle_detected', label: copy.detect, allowed: phase === 'WAITING' && !pending },
    { type: 'measurement_received', label: copy.measure, allowed: ['DETECTED', 'INSPECTING'].includes(phase) && weight.trim() !== '' && Number.isFinite(Number(weight)) && Number(weight) >= 0 },
    { type: 'validation_accepted', label: copy.eligible, allowed: phase === 'INSPECTING' },
    { type: 'validation_rejected', label: copy.reject, allowed: ['DETECTED', 'INSPECTING'].includes(phase) },
    { type: 'accept_command_acknowledged', label: copy.ack, allowed: phase === 'ELIGIBLE' && authenticated },
    { type: 'gate_open_confirmed', label: copy.gate, allowed: phase === 'GATE_OPERATING' && s.gate === 'acknowledged' },
    { type: 'deposit_confirmed', label: copy.deposit, allowed: phase === 'GATE_OPERATING' && s.gate === 'open' },
    { type: 'bottle_removed', label: copy.remove, allowed: ['REJECTED', 'WAITING_REMOVAL'].includes(phase) && !s.removalConfirmed },
    { type: 'bin_full', label: copy.full, allowed: phase !== 'ERROR' },
    { type: 'device_error', label: copy.failure, allowed: phase !== 'ERROR' },
  ]
  return <aside className="hardware-panel" aria-label={copy.panel}><h2>{copy.panel}</h2><label className="weight-control">{copy.weight}<input type="number" min="0" step="any" value={weight} onChange={e => setWeight(e.target.value)}/></label>
    <fieldset disabled={blocked}><div className="hardware-actions">{actions.map(action => <TouchButton variant="secondary" key={action.type} disabled={!s.connected || !action.allowed} onClick={() => adapter.emit(action.type, Number(weight))}>{action.label}</TouchButton>)}
      <TouchButton variant="secondary" onClick={() => s.connected ? adapter.disconnect() : adapter.reconnect()}>{s.connected ? copy.disconnect : copy.reconnect}</TouchButton>
      <TouchButton variant="secondary" disabled={!s.connected || !!s.recoveryId || !(['ERROR', 'DEPOSIT_CONFIRMED'].includes(phase) || (phase === 'WAITING_REMOVAL' && s.removalConfirmed))} onClick={() => adapter.requestRecovery()}>{copy.recover}</TouchButton>
      <TouchButton variant="secondary" disabled={!s.connected || !s.recoveryId} onClick={() => adapter.emit('reset_complete')}>{copy.reset}</TouchButton>
    </div></fieldset><p className="recovery-hint">{copy.resetHint}</p>
  </aside>
}
