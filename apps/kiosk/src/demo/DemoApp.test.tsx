import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import DemoApp from './DemoApp'

afterEach(() => vi.restoreAllMocks())
function advanceTo(title: string) {
  for (let count = 0; count < 20 && !screen.queryByRole('heading', { name: title, level: 1 }); count++) {
    fireEvent.click(screen.getByRole('button', { name: /^(Next|Touch to start)/ }))
  }
  expect(screen.getByRole('heading', { name: title, level: 1 })).toBeInTheDocument()
}

it('walks the full phone-free flow, credits once, and resets without calling any service', () => {
  const fetch = vi.spyOn(globalThis, 'fetch').mockRejectedValue(Error('No API should be called'))
  render(<DemoApp />)
  advanceTo('Generate / scan QR')
  expect(screen.getByTestId('demo-balance')).toHaveTextContent('120')
  advanceTo('Duplicate transaction?')
  expect(screen.getByTestId('demo-balance')).toHaveTextContent('120')
  fireEvent.click(screen.getByRole('button', { name: 'Next' }))
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Credit Eco-Points')
  expect(screen.getByTestId('demo-balance')).toHaveTextContent('125')
  advanceTo('Transaction confirmed')
  expect(screen.getByTestId('demo-balance')).toHaveTextContent('125')
  advanceTo('Return to standby')
  fireEvent.click(screen.getByRole('button', { name: 'Back to start' }))
  expect(screen.getByRole('button', { name: 'Touch to start' })).toBeInTheDocument()
  expect(fetch).not.toHaveBeenCalled()
})

it.each([
  ['invalid', 'Reject bottle'], ['denied', 'Access denied'],
  ['deviceRejected', 'Transaction rejected'], ['duplicateRejected', 'Transaction rejected'],
])('demonstrates the %s branch without crediting points', (scenario, title) => {
  render(<DemoApp />)
  fireEvent.change(screen.getByLabelText('Demo scenario'), { target: { value: scenario } })
  advanceTo(title)
  expect(screen.getByTestId('demo-balance')).toHaveTextContent('120')
  expect(screen.getByText('Balance unchanged · No points awarded')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Next: return to standby' }))
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Return to standby')
})

it('loops back to initialization when no bottle is detected and restarts cleanly', () => {
  render(<DemoApp />)
  advanceTo('Bottle detected?')
  fireEvent.click(screen.getByRole('button', { name: 'No bottle — wait' }))
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Initialize system')
  fireEvent.click(screen.getByRole('button', { name: 'Restart demo' }))
  expect(screen.getByRole('button', { name: 'Touch to start' })).toBeInTheDocument()
})
