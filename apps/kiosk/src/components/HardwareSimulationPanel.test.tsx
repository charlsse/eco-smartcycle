import { render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { HardwareSimulationPanel } from './HardwareSimulationPanel'
import { BottleController } from '../hardware/controller'
import { MockHardwareAdapter } from '../hardware/MockHardwareAdapter'
import { bottleTranslations } from '../i18n/bottle'
afterEach(() => vi.unstubAllEnvs())
it('never renders hardware controls in production even for an enabled adapter', () => {
  vi.stubEnv('DEV', false)
  const controller = new BottleController(); controller.begin('test-session', true)
  render(<HardwareSimulationPanel pending={false} state={controller.getSnapshot()} adapter={new MockHardwareAdapter(controller, true)} copy={bottleTranslations.en}/>)
  expect(screen.queryByRole('button')).not.toBeInTheDocument()
})
it('does not render controls for a disabled adapter in development', () => {
  const controller = new BottleController(); controller.begin('test-session', false)
  render(<HardwareSimulationPanel pending={false} state={controller.getSnapshot()} adapter={new MockHardwareAdapter(controller, false)} copy={bottleTranslations.en}/>)
  expect(screen.queryByRole('button')).not.toBeInTheDocument()
})
