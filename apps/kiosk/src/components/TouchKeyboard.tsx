import { useEffect, useRef, useState } from 'react'
import type { Language } from '../i18n/translations'

type Field = HTMLInputElement | HTMLTextAreaElement
const supported = (node: EventTarget | null): node is Field => node instanceof HTMLTextAreaElement || node instanceof HTMLInputElement && ['text', 'search', 'tel', 'url', 'email', 'password', 'number'].includes(node.type)

/** Uses the native setter so React controlled inputs receive one ordinary input event. */
export function TouchKeyboard({ screenKey, language }: { screenKey: string; language: Language }) {
  const [field, setField] = useState<Field | null>(null)
  const [shift, setShift] = useState(false)
  const [numeric, setNumeric] = useState(false)
  const selection = useRef({ start: 0, end: 0 })
  const editingType = useRef('text')
  const panel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let restore: (() => void) | undefined
    const focus = (event: FocusEvent) => {
      restore?.(); restore = undefined
      if (!supported(event.target)) return
      if (event.target.readOnly || event.target.disabled || event.target.dataset.keyboard === 'off') { setField(null); return }
      const target = event.target
      // Suppress the OS touch keyboard while this custom keyboard owns the field.
      const mode = target.getAttribute('inputmode')
      const originalType = target.type
      editingType.current = originalType
      setNumeric(['number', 'tel'].includes(originalType) || ['numeric', 'decimal'].includes(mode ?? '') || target.dataset.keypad === 'numeric')
      // Number inputs lack selection APIs; expose a text editing surface while focused.
      if (target instanceof HTMLInputElement && ['number', 'email'].includes(originalType)) target.type = 'text'
      target.setAttribute('inputmode', 'none')
      restore = () => { if (mode === null) target.removeAttribute('inputmode'); else target.setAttribute('inputmode', mode); if (target instanceof HTMLInputElement) target.type = originalType }
      setField(target); setShift(false)
      selection.current = { start: target.selectionStart ?? target.value.length, end: target.selectionEnd ?? target.value.length }
    }
    const select = () => {
      const target = document.activeElement
      if (supported(target)) selection.current = { start: target.selectionStart ?? target.value.length, end: target.selectionEnd ?? target.value.length }
    }
    const outside = (event: MouseEvent) => {
      if (!panel.current?.contains(event.target as Node) && !supported(event.target)) { setField(null); restore?.(); restore = undefined }
    }
    const blur = () => { restore?.(); restore = undefined }
    // Close after the control's click, so layout changes cannot swallow a submit tap.
    document.addEventListener('focusin', focus); document.addEventListener('focusout', blur); document.addEventListener('selectionchange', select); document.addEventListener('click', outside)
    return () => { restore?.(); document.removeEventListener('focusin', focus); document.removeEventListener('focusout', blur); document.removeEventListener('selectionchange', select); document.removeEventListener('click', outside) }
  }, [screenKey])
  // A changed screen remounts the keyboard in App, releasing its temporary input mode.
  useEffect(() => {
    if (!field) return
    document.body.classList.add('keyboard-open')
    const frame = requestAnimationFrame(() => field.scrollIntoView?.({ block: 'center', behavior: 'auto' }))
    return () => { cancelAnimationFrame(frame); document.body.classList.remove('keyboard-open') }
  }, [field])
  if (!field || !field.isConnected) return null
  const rows = numeric ? ['123', '456', '789', '.0-'] : ['1234567890', 'qwertyuiop', 'asdfghjkl', 'zxcvbnm', '@._-']
  const edit = (key: string) => {
    if (field.disabled || field.readOnly) return
    const { start, end } = selection.current
    const from = key === 'Backspace' && start === end ? Math.max(0, start - 1) : start
    const insert = key === 'Backspace' || key === 'Clear' ? '' : key === 'Space' ? ' ' : key
    const value = key === 'Clear' ? '' : field.value.slice(0, from) + insert + field.value.slice(end)
    if (field.maxLength >= 0 && value.length > field.maxLength) return
    const prototype = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
    Object.getOwnPropertyDescriptor(prototype, 'value')?.set?.call(field, value)
    field.dispatchEvent(new Event('input', { bubbles: true }))
    const cursor = key === 'Clear' ? 0 : from + insert.length
    field.focus()
    const restoreCursor = () => {
      if (!field.isConnected || document.activeElement !== field) return
      // React may restore the declared number/email type during its controlled update.
      if (field instanceof HTMLInputElement && ['number', 'email'].includes(editingType.current)) field.setAttribute('type', 'text')
      field.setSelectionRange(cursor, cursor)
      selection.current = { start: cursor, end: cursor }
    }
    restoreCursor()
    requestAnimationFrame(restoreCursor)
  }
  return <div ref={panel} className="touch-keyboard" role="group" aria-label={language === 'fil' ? 'Keyboard sa touchscreen' : 'Touchscreen keyboard'} onPointerDown={event => event.preventDefault()}>
    {rows.map(row => <div className="touch-keyboard-row" key={row}>{[...row].map(char => <button type="button" key={char} onClick={() => edit(shift ? char.toUpperCase() : char)}>{shift ? char.toUpperCase() : char}</button>)}</div>)}
    <div className="touch-keyboard-row">{!numeric && <><button type="button" aria-pressed={shift} onClick={() => setShift(!shift)}>Shift</button><button type="button" onClick={() => edit('Space')}>Space</button></>}<button type="button" aria-label="Backspace" onClick={() => edit('Backspace')}>⌫</button><button type="button" onClick={() => edit('Clear')}>{language === 'fil' ? 'Burahin' : 'Clear'}</button><button type="button" className="keyboard-done" onClick={() => { field.blur(); setField(null) }}>{language === 'fil' ? 'Tapos' : 'Done'}</button></div>
  </div>
}
