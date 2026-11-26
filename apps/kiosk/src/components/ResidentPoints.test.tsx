import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import type { LocalTransaction } from '@smartcycle/contracts'
import { ResidentPoints } from './ResidentPoints'
import type { KioskSession } from '../session/models'

it('shows the linked resident and adds only centrally confirmed session points', () => {
  const account: KioskSession = { id: crypto.randomUUID(), startedAt: Date.now(), source: 'mock', resident: { demoId: 'resident:' + crypto.randomUUID(), firstName: 'Test Resident' }, mockBalance: { points: 120, confirmation: 'mock-confirmed' } }
  const pending: LocalTransaction = { id: crypto.randomUUID(), submission_id: crypto.randomUUID(), event_correlation_id: crypto.randomUUID(), proposed_points: 7, confirmed_points: null, status: 'pending_confirmation', sync_status: 'pending', confirmation_source: null, rate_label: 'demo' }
  const view = render(<ResidentPoints account={account} transactions={[pending]} fil={false}/>)
  expect(screen.getByLabelText('Resident points')).toHaveTextContent('Test Resident')
  expect(screen.getByLabelText('Resident points')).toHaveTextContent('Confirmed Eco-Points: 120')
  expect(screen.queryByText(/Points earned this session/)).toBeNull()
  view.rerender(<ResidentPoints account={account} transactions={[{ ...pending, status: 'mock_confirmed', sync_status: 'mock_confirmed', confirmed_points: 7, confirmation_source: 'mock-central' }]} fil={false}/>)
  expect(screen.getByLabelText('Resident points')).toHaveTextContent('Confirmed Eco-Points: 127')
  expect(screen.getByLabelText('Resident points')).toHaveTextContent('Points earned this session: 7')
  view.rerender(<ResidentPoints account={{ ...account, resident: { demoId: 'unidentified', firstName: '' } }} transactions={[]} fil={false}/>)
  expect(screen.queryByLabelText('Resident points')).toBeNull()
})
