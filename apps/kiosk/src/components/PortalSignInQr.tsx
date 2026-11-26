import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { currentPortalSignInUrl } from '../services/portalUrl'
import { TouchButton } from './Primitives'

export function PortalSignInQr({ fil }: { fil: boolean }) {
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<{ attempt: number; entry?: { url: string; image: string }; failed?: boolean }>({ attempt: -1 })
  const entry = result.attempt === attempt ? result.entry : undefined
  const failed = result.attempt === attempt && result.failed
  useEffect(() => { const timer = setInterval(() => setAttempt(value => value + 1), 15000); return () => clearInterval(timer) }, [])
  useEffect(() => {
    const controller = new AbortController()
    let active = true
    void currentPortalSignInUrl(controller.signal).then(async url => {
      const image = await QRCode.toDataURL(url, { width: 360, margin: 4, errorCorrectionLevel: 'M', color: { dark: '#075C36', light: '#FFFFFF' } })
      if (active) setResult({ attempt, entry: { url, image } })
    }).catch(() => { if (active) setResult({ attempt, failed: true }) })
    return () => { active = false; controller.abort() }
  }, [attempt])
  return <div className="portal-signin-qr">
    <h2>{fil ? 'I-scan para Buksan ang Resident Portal' : 'Scan to Open Resident Portal'}</h2>
    {entry ? <><img src={entry.image} width={360} height={360} alt={fil ? 'QR para sa pag-sign in sa Resident Portal' : 'Resident Portal sign-in QR code'}/>
      <p>{fil ? 'I-scan ang QR gamit ang camera ng iyong telepono. Mag-log in gamit ang iyong nakarehistrong numero at ilagay ang bagong SMS code na matatanggap sa iyong telepono.' : "Scan this QR code using your phone's camera. Log in with your registered mobile number and verify using the SMS code sent to your phone."}</p>
      <p className="portal-manual-label">{fil ? 'O buksan ang link na ito sa iyong telepono:' : 'Or open this link on your phone:'}</p><p className="portal-manual-url">{entry.url}</p>
    </> : failed ? <><p role="alert">{fil ? 'Hindi magamit ang Resident Portal ngayon. Subukang muli o humingi ng tulong sa staff.' : 'The Resident Portal is currently unavailable. Retry or ask a staff member for help.'}</p><TouchButton variant="secondary" onClick={() => setAttempt(value => value + 1)}>{fil ? 'Subukang muli' : 'Retry portal link'}</TouchButton></> : <p role="status">{fil ? 'Inihahanda ang ligtas na portal link...' : 'Preparing your secure portal link...'}</p>}
  </div>
}
