import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { TransactionSummary } from './TransactionSummary'
import type { LocalTransaction } from '@smartcycle/contracts'
const pending: LocalTransaction = { id: crypto.randomUUID(), submission_id: crypto.randomUUID(), event_correlation_id: crypto.randomUUID(), proposed_points: 2, confirmed_points: null, status: 'pending_confirmation', sync_status: 'retrying', sync_error: 'central_offline', confirmation_source: null, rate_label: 'demo' }
it('shows pending, delayed and blocked confirmations without claiming credits, then displays authority confirmation', () => {
  const { rerender } = render(<TransactionSummary transactions={[pending]} language="en" central={{ source: 'mock-central', status: 'offline', errorCode: 'central_offline' }}/>)
  expect(screen.getByRole('alert')).toHaveTextContent('retry scheduled')
  expect(screen.getByTestId('central-status')).toHaveTextContent('Offline')
  expect(screen.getByTestId('transaction-summary')).toHaveTextContent('Confirmed: —')
  rerender(<TransactionSummary transactions={[{ ...pending, sync_status: 'blocked', sync_error: 'idempotency_conflict' }]} language="en"/>)
  expect(screen.getByRole('alert')).toHaveTextContent('administrator review')
  expect(screen.getByRole('alert')).not.toHaveTextContent('idempotency_conflict')
  rerender(<TransactionSummary transactions={[{ ...pending, sync_status: 'mock_confirmed', sync_error: null, confirmed_points: 7, status: 'mock_confirmed', confirmation_source: 'mock-central' }]} language="en"/>)
  expect(screen.queryByRole('alert')).toBeNull()
  expect(screen.getByTestId('transaction-summary')).toHaveTextContent('Confirmed: 7')
})
it('provides Filipino retry copy and shows the points status', () => {
  render(<TransactionSummary transactions={[pending]} language="fil"/>)
  expect(screen.getByRole('alert')).toHaveTextContent('muling pagsubok')
  expect(screen.getByTestId('transaction-summary')).toHaveTextContent('Kumpirmado')
})
