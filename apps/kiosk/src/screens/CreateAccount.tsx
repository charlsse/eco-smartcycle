import { CircleCheck } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { TouchButton } from '../components/Primitives'
import { TouchKeyboard } from '../components/TouchKeyboard'
import { PortalSignInQr } from '../components/PortalSignInQr'
import { LocalApiError, localRequest } from '../services/localApi'
import type { Language } from '../i18n/translations'

export function CreateAccount({ language, onClose }: { language: Language; onClose: () => void }) {
  const fil = language === 'fil'
  const [registrationId] = useState(() => crypto.randomUUID())
  const [step, setStep] = useState<'details' | 'code' | 'complete'>('details')
  const [name, setName] = useState(''), [mobile, setMobile] = useState(''), [code, setCode] = useState('')
  const [password, setPassword] = useState(''), [confirmation, setConfirmation] = useState('')
  const [challengeId, setChallengeId] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('')
  const [expiresAt, setExpiresAt] = useState(0), [resendAt, setResendAt] = useState(0), [now, setNow] = useState(Date.now)
  const lastActivity = useRef(0), mounted = useRef(true), submitting = useRef(false)
  const remaining = Math.max(0, Math.ceil((expiresAt - now) / 1000)), cooldown = Math.max(0, Math.ceil((resendAt - now) / 1000))
  useEffect(() => {
    mounted.current = true
    lastActivity.current = Date.now()
    const activity = () => { lastActivity.current = Date.now() }
    const timer = setInterval(() => { setNow(Date.now()); if (!submitting.current && Date.now() - lastActivity.current > 120000) onClose() }, 1000)
    document.addEventListener('pointerdown', activity); document.addEventListener('keydown', activity)
    return () => { mounted.current = false; clearInterval(timer); document.removeEventListener('pointerdown', activity); document.removeEventListener('keydown', activity) }
  }, [onClose])
  useEffect(() => {
    if (step !== 'complete') return
    const timer = setTimeout(onClose, 60000)
    return () => clearTimeout(timer)
  }, [step, onClose])
  async function submit(event?: FormEvent, resend = false) {
    event?.preventDefault()
    if (submitting.current) return
    if ((step === 'details' || resend) && (name.trim().length < 2 || !/^(?:09[0-9]{9}|\+?639[0-9]{9})$/.test(mobile.trim()))) {
      setError(name.trim().length < 2 ? (fil ? 'Ilagay ang buong pangalan.' : 'Enter your full name.') : (fil ? 'Maglagay ng wastong numero: 09XXXXXXXXX o +639XXXXXXXXX.' : 'Enter a valid Philippine mobile number: 09XXXXXXXXX or +639XXXXXXXXX.'))
      return
    }
    if ((step === 'details' || resend) && (password.length < 12 || password !== confirmation)) { setError('Passwords must match and contain at least 12 characters.'); return }
    submitting.current = true; setBusy(true); setError('')
    const verify = step === 'code' && !resend
    try {
      const response = await localRequest('/registration/otp/' + (verify ? 'verify' : 'request'), verify
        ? { registrationId, challengeId, code }
        : { registrationId, name: name.trim(), mobile, password, password_confirmation: confirmation }, crypto.randomUUID(), AbortSignal.timeout(20000)) as { challengeId?: string; expiresIn?: number; resendAfter?: number; created?: boolean; status?: string }
      if (!mounted.current) return
      if (verify) {
        if (response.created !== true || response.status !== 'pending') throw Error('Invalid registration confirmation')
        setPassword(''); setConfirmation(''); setName(''); setMobile(''); setCode(''); setChallengeId(''); setExpiresAt(0); setResendAt(0); setStep('complete')
      } else {
        if (typeof response.challengeId !== 'string' || typeof response.expiresIn !== 'number' || typeof response.resendAfter !== 'number') throw Error('Invalid verification response')
        setPassword(''); setConfirmation(''); setChallengeId(response.challengeId); setCode(''); setStep('code')
        setExpiresAt(Date.now() + response.expiresIn * 1000); setResendAt(Date.now() + response.resendAfter * 1000); setNow(Date.now())
      }
      lastActivity.current = Date.now()
    } catch (failure) {
      if (!mounted.current) return
      const notConfigured = failure instanceof LocalApiError && failure.code === 'registration_not_configured'
      if (failure instanceof LocalApiError && failure.status === 429) {
        const wait = failure.retryAfter
        setError(wait ? (fil ? 'Naabot ang limitasyon ng paghiling ng code. Tingnan ang oras sa ibaba.' : 'Verification request limit reached. See the remaining wait below.') : (fil ? 'Naabot ang limitasyon ng paghiling ng code. Maaaring mas matagal ito sa 60 segundo. Humingi ng tulong sa staff.' : 'Verification request limit reached. This may last longer than 60 seconds. Please ask a staff member.'))
        setResendAt(wait ? Date.now() + wait * 1000 : 0); setNow(Date.now())
        return
      }
      if (failure instanceof LocalApiError && failure.code === 'mobile_already_registered') {
        setError(fil ? 'Nakarehistro na ang numerong ito. Mangyaring mag-sign in sa Resident Portal.' : 'This mobile number is already registered. Please sign in through the Resident Portal.')
        if (resend) { setStep('details'); setCode(''); setChallengeId('') }
        return
      }
      setError(notConfigured ? (fil ? 'Pansamantalang hindi magamit ang paggawa ng account. Humingi ng tulong sa staff.' : 'Account registration is temporarily unavailable. Please ask a staff member.') : failure instanceof LocalApiError && failure.status === 422
        ? (fil ? 'Suriin ang detalye o code. Maaaring mali o expired ang code.' : 'Check your details or code. The code may be invalid or expired.')
        : (fil ? 'Hindi makumpirma ang kahilingan. Suriin ang koneksyon o humingi ng tulong. Walang awtomatikong muling pagpapadala.' : 'Unable to confirm the request. Check connectivity or ask for help. No automatic resend was made.'))
      // An uncertain send must not turn into an immediate duplicate SMS attempt.
      if (!verify && !notConfigured && !(failure instanceof LocalApiError && [401, 403, 409, 422].includes(failure.status))) setResendAt(Date.now() + 60000)
    } finally { submitting.current = false; if (mounted.current) setBusy(false) }
  }
  return <section className="kiosk-registration">
    <div className="screen-topline"><TouchButton variant="quiet" disabled={busy} onClick={onClose}>{fil ? 'Bumalik' : 'Back'}</TouchButton><span>{fil ? 'Bagong residente' : 'New resident'}</span></div>
    <div className={step === 'complete' ? 'registration-card registration-success' : 'registration-card'}>
      {step === 'complete' && <CircleCheck className="registration-success-icon" size={64} aria-hidden="true"/>}
      <h1 tabIndex={-1}>{step === 'complete' ? (fil ? 'Nagawa na ang account' : 'Account Created Successfully!') : fil ? 'Gumawa ng account' : 'Create your account'}</h1>
      {step === 'complete' ? <><p role="status">{fil ? 'Nagawa na ang iyong account at napatunayan na ang iyong numero ng mobile.' : 'Your mobile number has been verified.'}</p><PortalSignInQr fil={fil}/><TouchButton onClick={onClose}>{fil ? 'Tapos' : 'Finish'}</TouchButton></> : <form autoComplete="off" onSubmit={event => void submit(event)}>
        <p>{fil ? 'Gamitin ang iyong numero sa Pilipinas para sa SMS verification. Huwag munang magpasok ng bote.' : 'Use your Philippine mobile number for SMS verification. Please create your account before inserting a bottle.'}</p>
        {step === 'details' ? <><label>{fil ? 'Buong pangalan' : 'Full name'}<input autoComplete="off" value={name} onChange={event => setName(event.target.value)} minLength={2} maxLength={80} required disabled={busy}/></label><label>{fil ? 'Numero ng mobile' : 'Mobile number'}<input type="tel" inputMode="numeric" autoComplete="off" placeholder="09XXXXXXXXX" value={mobile} onChange={event => setMobile(event.target.value)} maxLength={20} required disabled={busy}/></label><small>09XXXXXXXXX / +639XXXXXXXXX</small><label>Password<input type="password" autoComplete="off" data-lpignore="true" value={password} onChange={e=>setPassword(e.target.value)} minLength={12} maxLength={1024} required disabled={busy}/></label><label>Confirm password<input type="password" autoComplete="off" data-lpignore="true" value={confirmation} onChange={e=>setConfirmation(e.target.value)} minLength={12} maxLength={1024} required disabled={busy}/></label><small>Use at least 12 characters. Passphrases are welcome.</small></> : <><p>{fil ? 'Code para sa numerong nagtatapos sa ' : 'Verification for the number ending in '}<strong>{mobile.slice(-4)}</strong></p><label>{fil ? 'Anim na digit na code' : 'Six-digit verification code'}<input inputMode="numeric" autoComplete="off" value={code} onChange={event => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))} pattern="[0-9]{6}" maxLength={6} required disabled={busy}/></label><p role="status">{remaining > 0 ? (fil ? 'Mag-e-expire ang code sa ' : 'Code expires in ') + remaining + 's' : (fil ? 'Expired na ang code.' : 'Code expired.')}</p></>}
        {error && <p role="alert">{error}</p>}
        {step === 'details' && cooldown > 0 && <p role="status">{fil ? 'Maaari muling humiling sa ' : 'You can request another code in '}{cooldown}s</p>}
        <TouchButton type="submit" disabled={busy || (step === 'code' ? !remaining : cooldown > 0)}>{busy ? (fil ? 'Maghintay...' : 'Please wait...') : step === 'code' ? (fil ? 'Patunayan at gumawa ng account' : 'Verify and create account') : (fil ? 'Ipadala ang verification code' : 'Send verification code')}</TouchButton>
        {step === 'code' && <div className="registration-actions"><TouchButton variant="secondary" disabled={busy || cooldown > 0} onClick={() => { setStep('details'); setCode(''); setChallengeId(''); setError('') }}>{cooldown ? (fil ? 'Muling ipadala sa ' : 'Resend in ') + cooldown + 's' : (fil ? 'Muling ipadala ang code' : 'Resend code')}</TouchButton><TouchButton variant="quiet" disabled={busy} onClick={() => { setCode(''); setChallengeId(''); setError(''); setStep('details') }}>{fil ? 'Baguhin ang detalye' : 'Edit details'}</TouchButton></div>}
        <small className="registration-privacy">{fil ? 'Kusang buburahin ang detalye sa screen kapag walang aktibidad.' : 'This screen clears your details after inactivity.'}</small>
      </form>}
    </div>
    <TouchKeyboard key={step} screenKey={'registration-' + step} language={language}/>
  </section>
}
