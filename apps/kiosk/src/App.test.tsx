import { render, screen, fireEvent } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
vi.mock('./session/config', () => ({ residentLinking: false, sessionConfig: { development: true, scannerMode: 'simulated', timeoutMs: 120000, warningMs: 15000 } }))
import App from './App'
import { localFixture } from './test/localFixture'
beforeEach(() => {
  window.history.replaceState(null, '', '/')
  const snapshot = localFixture()
  vi.stubGlobal('fetch', vi.fn(async (url: string) => new Response(JSON.stringify(
    url === '/local-api/sessions' ? { source: 'mock', resident: { demoId: 'DEMO-001', firstName: 'Demo' }, balance: { points: 120, confirmation: 'mock-confirmed' }, snapshot } :
      url.endsWith('/complete') ? { ...snapshot, session: { ...snapshot.session, status: 'completed' } } :
        { schemaVersion: '1', service: 'smartcycle-local-api', status: 'ok', database: 'connected' }
  ))))
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open') }
})
it('switches languages without starting and translates the QR form', () => {
  render(<App />); fireEvent.click(screen.getByRole('button', { name: 'Filipino' }))
  fireEvent.click(screen.getByRole('button', { name: /Pindutin para/ }))
  expect(screen.getByRole('button', { name: 'Magpatuloy' })).toBeInTheDocument()
  expect(document.documentElement.lang).toBe('fil')
})
it('rejects invalid QR, begins a demo session, continues and clears personal data on cancellation', async () => {
  render(<App />); fireEvent.click(screen.getByRole('button', { name: /Touch to start/ }))
  fireEvent.change(screen.getByLabelText('Resident QR code'), { target: { value: 'bad' } })
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
  expect(screen.getByRole('alert')).toHaveTextContent('This QR code is invalid')
  fireEvent.change(screen.getByLabelText('Resident QR code'), { target: { value: 'DEMO-001' } })
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
  expect(await screen.findByRole('heading', { name: 'Welcome, Demo!' })).toBeInTheDocument()
  expect(screen.getByText('120')).toBeInTheDocument()
  expect(screen.queryByLabelText('Resident QR code')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Continue to recycling' }))
  expect(screen.getByRole('heading', { name: 'Ready to recycle' })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'End session' }))
  expect(screen.queryByText('120')).not.toBeInTheDocument()
  expect(screen.queryByText('Welcome, Demo!')).not.toBeInTheDocument()
  expect(await screen.findByRole('button', { name: /Touch to start/ })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: /Touch to start/ }))
  expect(screen.getByLabelText('Resident QR code')).toHaveValue('')
})
it.each(['welcome', 'ready'])('protects direct #%s navigation', id => {
  window.history.replaceState(null, '', `/#${id}`); render(<App />)
  expect(screen.getByLabelText('Resident QR code')).toBeInTheDocument()
  expect(screen.queryByText('120')).not.toBeInTheDocument()
})
it('keeps the welcome slideshow available when services fail', () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
  const { container } = render(<App />)
  expect(container.querySelector('.attract-window')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Touch to start' })).toBeInTheDocument()
  expect(screen.queryByText(/demonstration|screen previews|local service unavailable/i)).not.toBeInTheDocument()
})
it('does not expose placeholder screens through URL navigation', () => {
  window.history.replaceState(null, '', '/#accepted')
  render(<App />)
  expect(screen.getByRole('button', { name: 'Touch to start' })).toBeInTheDocument()
})
