import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { IdleScreen } from './IdleScreen'
import { translations } from '../i18n/translations'
const settings = vi.hoisted(() => ({ reduced: false }))
vi.mock('motion/react', async importOriginal => ({ ...await importOriginal<typeof import('motion/react')>(), useReducedMotion: () => settings.reduced }))
afterEach(() => { vi.useRealTimers(); settings.reduced = false })
it('loops five slides every six seconds and keeps a single start action', () => {
  vi.useFakeTimers()
  const start = vi.fn()
  const { container, unmount } = render(<IdleScreen copy={translations.en} onStart={start}/>)
  for (let i = 0; i < 6; i++) {
    expect(container.querySelector('.idle-screen')).toHaveAttribute('data-slide', String(i % 5))
    expect(screen.getAllByRole('button')).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: /Touch to start/ }))
    act(() => vi.advanceTimersByTime(6000))
  }
  expect(start).toHaveBeenCalledTimes(6)
  unmount()
})
it('cleans up its interval and restarts from slide one when remounted', () => {
  vi.useFakeTimers(); const clear = vi.spyOn(window, 'clearInterval')
  const first = render(<IdleScreen copy={translations.en} onStart={() => {}}/>)
  act(() => vi.advanceTimersByTime(12000)); first.unmount()
  expect(clear).toHaveBeenCalled()
  const second = render(<IdleScreen copy={translations.en} onStart={() => {}}/>)
  expect(second.container.querySelector('.idle-screen')).toHaveAttribute('data-slide', '0')
  clear.mockRestore()
})
it('keeps reduced-motion content stationary', () => {
  settings.reduced = true; vi.useFakeTimers()
  const { container } = render(<IdleScreen copy={translations.en} onStart={() => {}}/>)
  act(() => vi.advanceTimersByTime(30000))
  expect(container.querySelector('.idle-screen')).toHaveAttribute('data-slide', '0')
})
