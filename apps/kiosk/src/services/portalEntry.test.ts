// @vitest-environment node
import { expect, it, vi } from 'vitest'
import { readyPortalEntry } from '../../server/portalEntry'
const active = { active: true, origin: 'https://current.example.org', entry: 'http://127.0.0.1:8085' }
const html = () => new Response('<html></html>', { headers: { 'Content-Type': 'text/html' } })
it('checks private entry and public login without requesting SMS or linking', async () => {
  const probe = vi.fn(async () => html())
  expect(await readyPortalEntry(() => active, probe)).toBe('https://current.example.org/login')
  expect(probe.mock.calls).toHaveLength(2)
})
it('rejects stopped, private, non-HTTPS and credential-bearing origins before network access', async () => {
  const probe = vi.fn()
  for (const state of [{ ...active, active: false }, { ...active, origin: 'http://example.org' }, { ...active, origin: 'https://127.0.0.1' }, { ...active, origin: 'https://user:pass@example.org' }, { ...active, entry: 'http://127.0.0.1:8000' }]) {
    await expect(readyPortalEntry(() => state, probe)).rejects.toThrow()
  }
  expect(probe).not.toHaveBeenCalled()
})
it('fails closed on unavailable public DNS/entry and rotation during a probe', async () => {
  await expect(readyPortalEntry(() => active, vi.fn().mockRejectedValue(Error('DNS')))).rejects.toThrow()
  await expect(readyPortalEntry(() => active, vi.fn(async () => new Response('', { status: 503 })))).rejects.toThrow()
  const readState = vi.fn().mockReturnValueOnce(active).mockReturnValueOnce({ ...active, origin: 'https://rotated.example.org' })
  await expect(readyPortalEntry(readState, vi.fn(async () => html()))).rejects.toThrow()
})
