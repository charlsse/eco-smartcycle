import { render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { HardwareStatus } from './HardwareStatus'
afterEach(() => vi.unstubAllGlobals())
it('keeps healthy technical readings out of the public kiosk', async () => {
  const fetch = vi.fn(async () => new Response(JSON.stringify({hardware:{connection:'connected',calibrated:true,fault:null,presence:false,raw:-1000,distanceCm:25}})))
  vi.stubGlobal('fetch', fetch)
  render(<HardwareStatus enabled/>)
  await waitFor(() => expect(fetch).toHaveBeenCalledOnce())
  expect(screen.queryByText(/HX711|Sensor diagnostics|Gate disabled|Drop-path/)).not.toBeInTheDocument()
})
it('shows an honest friendly failure when the bridge cannot be reached', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
  render(<HardwareStatus enabled/>)
  expect(await screen.findByRole('alert')).toHaveTextContent('Kiosk temporarily unavailable. Please contact the administrator.')
})
it('does not request USB data when the physical adapter is disabled', () => {
  const fetch = vi.fn(); vi.stubGlobal('fetch', fetch)
  render(<HardwareStatus enabled={false}/>)
  expect(fetch).not.toHaveBeenCalled()
})
it('does not treat missing sensor readings as a healthy connection', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({hardware:{connection:'connected',calibrated:true,fault:null,presence:false,raw:null,distanceCm:null}}))))
  render(<HardwareStatus enabled/>)
  expect(await screen.findByRole('alert')).toHaveTextContent('Kiosk temporarily unavailable')
})
