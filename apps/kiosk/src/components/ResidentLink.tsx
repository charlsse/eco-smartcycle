import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import type { KioskLink, LinkStatus } from '@smartcycle/contracts'
import { localRequest } from '../services/localApi'
import type { Language } from '../i18n/translations'

export function ResidentLink({ onLinked, language = 'en', sensorOnly = false }: { sensorOnly?: boolean; onLinked: (identifier: string) => void | Promise<void>; language?: Language }) {
  const [image, setImage] = useState(''), [error, setError] = useState(false), [attempt, setAttempt] = useState(0)
  const [expires, setExpires] = useState(0), [remaining, setRemaining] = useState(0)
  const [pairingCode, setPairingCode] = useState('')
  const fil = language === 'fil'
  useEffect(() => {
    const timer = setInterval(() => setRemaining(Math.max(0, Math.ceil(expires - Date.now() / 1000))), 1000)
    return () => clearInterval(timer)
  }, [expires])
  useEffect(() => {
    let disposed = false, link: KioskLink | undefined, timer: ReturnType<typeof setTimeout> | undefined
    async function cancel(id: string) { try { await localRequest('/links/' + id + '/cancel', {}) } catch { /* TTL revokes an undelivered cancellation. */ } }
    async function poll() {
      if (disposed || !link) return
      try {
        const result = await localRequest('/links/' + link.id) as LinkStatus
        if (disposed) return
        if (result.sessionId !== link.sessionId) throw Error('Session mismatch')
        if (result.status === 'linked') { await onLinked('LINK-' + link.id); return }
        if (result.status === 'expired' || result.status === 'cancelled') { setImage(''); setError(true); return }
        timer = setTimeout(() => void poll(), 1500)
      } catch { if (!disposed) { setImage(''); setError(true) } }
    }
    void (async () => {
      setImage(''); setError(false); setPairingCode('')
      try {
        link = await localRequest('/links', {}) as KioskLink
        if (disposed) { void cancel(link.id); return }
        const url = new URL(link.url)
        const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
        const isolatedTest = import.meta.env.DEV && import.meta.env.VITE_ALLOW_LOOPBACK_LINKS === 'true'
        if (link.source !== 'mock-central' || url.username || url.password || url.search ||
          (!isolatedTest && (url.protocol !== 'https:' || loopback)) ||
          (isolatedTest && !['http:', 'https:'].includes(url.protocol)) || !/^#token=[a-f0-9]{64}$/.test(url.hash)) throw Error('Invalid linking response')
        const data = await QRCode.toDataURL(link.url, { width: 320, margin: 4, errorCorrectionLevel: 'M', color: { dark: '#075C36', light: '#FFFFFF' } })
        if (disposed) return
        setExpires(link.expiresAt); setRemaining(Math.max(0, Math.ceil(link.expiresAt - Date.now() / 1000)))
        setPairingCode(url.hash.slice(7, 13).toUpperCase())
        setImage(data); void poll()
      } catch { if (!disposed) setError(true) }
    })()
    return () => { disposed = true; clearTimeout(timer); if (link) void cancel(link.id) }
  }, [attempt, onLinked])
  return <div className="resident-link"><h2>{fil ? 'I-scan upang Magpakilala' : 'Scan to Identify Yourself'}</h2>
    <p>{fil ? 'Gamitin ang camera ng iyong telepono upang i-scan ang QR code at ikonekta ang iyong E.CO SmartCycle account.' : "Use your phone's camera to scan the QR code and connect your E.CO SmartCycle account."}</p>
    {image && remaining > 0 ? <img src={image} width="320" height="320" alt={fil ? 'QR para sa ligtas na pagkonekta ng account' : 'Scan to link your account to this inspected bottle session'}/> : !error && expires === 0 && <p role="status">{fil ? 'Inihahanda ang ligtas na code...' : 'Preparing your secure code...'}</p>}
    <p role="status">{image && remaining > 0 ? (fil ? 'Naghihintay sa pag-sign in / ' : 'Waiting for sign-in / ') + remaining + 's' : ''}</p>
    {image && remaining > 0 && <p>{fil ? 'Itugma ang code sa telepono: ' : 'Match this code on your phone: '}<strong>{pairingCode}</strong></p>}
    <small>{sensorOnly ? (fil ? 'Pagsusuri ng sensor lamang. Hindi pinapagana ang gate o Eco-Points.' : 'Manual bottle passage. Keep the bottle still until weighing completes.') : fil ? 'Pagsubok lamang / sarado ang gate hanggang makilala ang residente.' : 'Secure account linking. Authenticate before depositing your bottle.'}</small>
    {(error || (expires > 0 && remaining === 0)) && <p role="alert">{fil ? 'Expired o hindi magamit ang code. Suriin ang koneksyon at HTTPS portal.' : 'Code expired or linking unavailable. Check connectivity and the HTTPS portal configuration.'}</p>}
    <button className="touch-button touch-button--secondary" onClick={() => { setExpires(0); setAttempt(n => n + 1) }}>{fil ? 'Bagong code' : 'New code'}</button>
  </div>
}
