import { render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { HardwareStatus } from './HardwareStatus'

afterEach(()=>vi.unstubAllGlobals())
it('shows live sensor diagnostics and the gate/reward lock without claiming an accepted bottle',async()=>{
  vi.stubGlobal('fetch',vi.fn(async()=>new Response(JSON.stringify({hardware:{mode:'usb-serial',connection:'connected',calibrated:true,servoEnabled:false,rewardsEnabled:false,presence:true,raw:-1000,weightGrams:20,distanceCm:25,passage:'observed'}}))))
  render(<HardwareStatus enabled/>)
  expect(await screen.findByText(/Drop-path passage observed/)).toBeVisible()
  expect(screen.getByRole('complementary')).toHaveTextContent('Gate disabled')
  expect(screen.getByRole('complementary')).toHaveTextContent('20.00 g')
  expect(screen.queryByText('Bottle Accepted!')).not.toBeInTheDocument()
})
it('clears stale readings when the bridge cannot be reached',async()=>{
  vi.stubGlobal('fetch',vi.fn().mockRejectedValue(new Error('offline')))
  render(<HardwareStatus enabled/>)
  expect(await screen.findByText(/Sensors:/)).toHaveTextContent('Disconnected')
  expect(screen.getByRole('complementary')).toHaveTextContent('Calibration required')
})
it('does not request hardware data in the existing mock mode',()=>{
  const fetch=vi.fn();vi.stubGlobal('fetch',fetch)
  render(<HardwareStatus enabled={false}/>)
  expect(fetch).not.toHaveBeenCalled()
})
it('hides cached readings explicitly reported by a disconnected bridge',async()=>{
  vi.stubGlobal('fetch',vi.fn(async()=>new Response(JSON.stringify({hardware:{mode:'usb-serial',connection:'disconnected',calibrated:true,servoEnabled:false,rewardsEnabled:false,presence:true,raw:987654,weightGrams:20,distanceCm:25,passage:'observed'}}))))
  render(<HardwareStatus enabled/>)
  expect(await screen.findByText(/Sensors:/)).toHaveTextContent('Disconnected')
  expect(screen.queryByText('987654')).not.toBeInTheDocument()
  expect(screen.queryByText(/Drop-path passage observed/)).not.toBeInTheDocument()
})
