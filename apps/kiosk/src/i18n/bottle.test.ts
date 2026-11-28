import { expect, it } from 'vitest'
import { bottleTranslations } from './bottle'
it('provides translated, non-sensitive guidance for each supported hardware fault', () => {
  for (const language of ['en','fil'] as const) {
    const copy = bottleTranslations[language]
    for (const reason of ['sensor_failure','unstable_weight','communication_timeout','gate_failure','timeout','bin_full','device_failure','disconnected','session_end'] as const) {
      expect(copy.faults[reason].length).toBeGreaterThan(10)
      expect(copy.faults[reason]).not.toMatch(/COM\d|GPIO\d|token|stack trace/i)
    }
    expect(copy.details.ERROR.length).toBeGreaterThan(30)
  }
})
