import { fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { expect, it, vi } from 'vitest'
import { TouchKeyboard } from './TouchKeyboard'

function Form({ type = 'text' }: { type?: string }) {
  const [value, setValue] = useState('abcd')
  return <><input aria-label="Value" type={type} value={value} onChange={e => setValue(e.target.value)}/><TouchKeyboard screenKey="form" language="en"/></>
}
it('replaces selections in a controlled input and supports clear, shift, space and done', () => {
  render(<Form/>)
  const input = screen.getByLabelText('Value') as HTMLInputElement
  fireEvent.focusIn(input); input.setSelectionRange(1, 3); fireEvent(document, new Event('selectionchange'))
  // Selection changes are observed for the active field, just as on a physical keyboard.
  fireEvent.focusIn(input); input.focus(); input.setSelectionRange(1, 3); fireEvent(document, new Event('selectionchange'))
  fireEvent.click(screen.getByRole('button', { name: 'x' }))
  expect(input).toHaveValue('axd')
  fireEvent.click(screen.getByRole('button', { name: 'Clear' }))
  fireEvent.click(screen.getByRole('button', { name: 'Shift' }))
  fireEvent.click(screen.getByRole('button', { name: 'A' }))
  fireEvent.click(screen.getByRole('button', { name: 'Space' }))
  expect(input).toHaveValue('A ')
  fireEvent.click(screen.getByRole('button', { name: 'Done' }))
  expect(screen.queryByRole('group')).not.toBeInTheDocument()
})
it('opens a numeric keypad and releases OS suppression when the screen unmounts', () => {
  const view = render(<Form type="number"/>)
  const input = screen.getByLabelText('Value')
  fireEvent.focusIn(input)
  expect(screen.getByRole('button', { name: '1' })).toBeVisible()
  expect(screen.queryByRole('button', { name: 'q' })).not.toBeInTheDocument()
  expect(input).toHaveAttribute('inputmode', 'none')
  view.unmount()
  expect(input).not.toHaveAttribute('inputmode')
})

it('preserves cursor and selection across controlled numeric updates', async () => {
  function Numeric() {
    const [value, setValue] = useState('1234')
    return <><input aria-label="Number" type="number" value={value} onChange={e => setValue(e.target.value)}/><TouchKeyboard screenKey="numeric" language="en"/></>
  }
  render(<Numeric/>)
  const input = screen.getByLabelText('Number') as HTMLInputElement
  fireEvent.focusIn(input); input.focus(); input.setSelectionRange(1, 3); fireEvent(document, new Event('selectionchange'))
  fireEvent.click(screen.getByRole('button', { name: '5' }))
  fireEvent.click(screen.getByRole('button', { name: '0' }))
  expect(input.value).toBe('1504')
  await vi.waitFor(() => expect(input.selectionStart).toBe(3))
})
