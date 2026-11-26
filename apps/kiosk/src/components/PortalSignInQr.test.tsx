import QRCode from 'qrcode'
import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { PortalSignInQr } from './PortalSignInQr'
import { portalSignInUrl } from '../services/portalUrl'

afterEach(() => vi.unstubAllGlobals())
it('creates an HTTPS login URL without registration details and rejects unsafe origins', () => {
  expect(portalSignInUrl('https://residents.example.org/register?mobile=private#otp=private')).toBe('https://residents.example.org/login')
  for (const raw of ['', 'http://192.168.1.10:5174', 'http://127.0.0.1:5174', 'https://localhost', 'https://127.0.0.1', 'https://[::1]', 'https://a.local', 'javascript:alert(1)', 'https://user:pass@example.org']) expect(portalSignInUrl(raw)).toBeNull()
})
it('uses the current runtime origin and contains only a login URL', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ url: 'https://current.example.org/login' }))))
  const encode = vi.spyOn(QRCode, 'toDataURL')
  render(<PortalSignInQr fil={false}/>)
  expect(await screen.findByAltText('Resident Portal sign-in QR code')).toHaveAttribute('src', expect.stringContaining('data:image/png'))
  expect(encode).toHaveBeenCalledWith('https://current.example.org/login', expect.any(Object))
  expect(screen.getByText('https://current.example.org/login')).toBeVisible()
  expect(screen.queryByRole('link')).not.toBeInTheDocument()
  expect(screen.getByText(/phone's camera/)).toBeVisible()
})
it('shows no stale QR on failure and retries with a rotated hostname', async () => {
  const request = vi.fn().mockResolvedValueOnce(new Response('{}', { status: 503 })).mockResolvedValueOnce(new Response(JSON.stringify({ url: 'https://rotated.example.org/login' })))
  vi.stubGlobal('fetch', request)
  render(<PortalSignInQr fil={false}/>)
  expect(await screen.findByRole('alert')).toHaveTextContent('unavailable')
  expect(screen.queryByRole('img')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Retry portal link' }))
  expect(await screen.findByText('https://rotated.example.org/login')).toBeVisible()
  expect(request).toHaveBeenCalledTimes(2)
})
it('rejects a response containing credentials or query data instead of encoding it', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ url: 'https://example.org/login?otp=private' }))))
  render(<PortalSignInQr fil={false}/>)
  expect(await screen.findByRole('alert')).toBeVisible()
  expect(screen.queryByRole('img')).not.toBeInTheDocument()
})
