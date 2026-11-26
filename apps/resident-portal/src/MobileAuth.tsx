import { useEffect, useState, type FormEvent } from 'react'
import { ArrowRight, ShieldCheck } from 'lucide-react'
import type { PortalResident } from '@smartcycle/contracts'
import { api } from './api'
import { deliveryNotice, maskedMobile, type OtpDelivery } from './otpDelivery'

type Purpose = 'register' | 'login' | 'enroll' | 'reset' | 'migrate' | 'reauth' | 'change'
export function MobileAuth({initial='login', mobile='', done}:{initial?:Purpose;mobile?:string;done:(r:PortalResident)=>void}) {
  const [purpose,setPurpose]=useState<Purpose>(initial), [phone,setPhone]=useState(mobile), [name,setName]=useState(''), [email,setEmail]=useState('')
  const [password,setPassword]=useState(''), [confirmation,setConfirmation]=useState(''), [remember,setRemember]=useState(false)
  const [challenge,setChallenge]=useState(''), [code,setCode]=useState(''), [grant,setGrant]=useState(false)
  const [busy,setBusy]=useState(false), [error,setError]=useState(''), [notice,setNotice]=useState(''), [delivery,setDelivery]=useState<OtpDelivery>()
  const [resendAt,setResendAt]=useState(0), [expiresAt,setExpiresAt]=useState(0), [now,setNow]=useState(Date.now())
  useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer)},[])
  const cooldown=Math.max(0,Math.ceil((resendAt-now)/1000)), remaining=Math.max(0,Math.ceil((expiresAt-now)/1000))
  function switchTo(next:Purpose){setPurpose(next);setChallenge('');setCode('');setPassword('');setConfirmation('');setRemember(false);setGrant(false);setError('');setNotice('');setDelivery(undefined)}
  async function send(){
    setBusy(true);setError('')
    try {
      const result=await api<{challengeId:string;resendAfter:number;expiresIn:number;delivery?:OtpDelivery}>('/otp/request',{purpose,mobile:phone,...(purpose==='register'?{name,password,password_confirmation:confirmation}:{}),...(purpose==='migrate'?{email,password}:{})})
      if(result.delivery?.mode==='mock'&&import.meta.env.MODE!=='test') throw Error('SMS delivery is unavailable. Please try again later.')
      setChallenge(result.challengeId);setCode('');setResendAt(Date.now()+result.resendAfter*1000);setExpiresAt(Date.now()+result.expiresIn*1000);setDelivery(result.delivery);setNotice(deliveryNotice(result.delivery))
    } catch(e){setError((e as Error).message)} finally{setBusy(false)}
  }
  async function submit(event:FormEvent){
    event.preventDefault();if(busy)return
    if(purpose!=='login'&&!challenge&&!grant){await send();return}
    setBusy(true);setError('')
    try {
      if(purpose==='login') {
        const result=await api<{resident:PortalResident}>('/login',{mobile:phone,password,remember});setPassword('');done(result.resident)
      } else if(grant) {
        await api('/password',{password,password_confirmation:confirmation});switchTo('login');setNotice('Password saved. Sign in with your mobile number and password.')
      } else {
        const result=await api<{resident?:PortalResident;passwordRequired?:boolean;registered?:boolean}>('/otp/verify',{challengeId:challenge,code})
        setCode('');setPassword('');setConfirmation('')
        if(result.passwordRequired){setGrant(true);setChallenge('');setNotice('Number verified. Create your new password within five minutes.')}
        else if(purpose==='reauth'){switchTo('change');setPhone('');setNotice('Current number verified. Enter your new number.')}
        else if(result.resident)done(result.resident)
        else {switchTo('login');setNotice('Mobile number verified. You can now sign in.')}
      }
    } catch(e){setError((e as Error).message)} finally{setBusy(false)}
  }
  const title=grant?'Create your password':purpose==='register'?'Create your account':purpose==='enroll'?'Set Up Password':purpose==='reset'?'Reset your password':purpose==='migrate'?'Keep your existing account':purpose==='reauth'?'Verify your current number':purpose==='change'?'Verify your new number':'Sign in'
  const passwordFields=grant||!challenge&&['login','register','migrate'].includes(purpose)
  return <form className="card auth-form" onSubmit={submit}>
    <span className="otp-symbol"><ShieldCheck size={26}/></span><p className="eyebrow">E.CO SMARTCYCLE</p><h2>{title}</h2>
    <p>{purpose==='login'?'Enter your registered mobile number and password.':grant?'Use at least 12 characters. Passphrases are welcome.':'Verify your Philippine mobile number by SMS.'}</p>
    {!grant&&!challenge&&<>
      {purpose==='register'&&<label>Full name<input value={name} onChange={e=>setName(e.target.value)} autoComplete="name" minLength={2} maxLength={80} required/></label>}
      {purpose==='migrate'&&<label>Existing account email<input type="email" value={email} onChange={e=>setEmail(e.target.value)} required autoComplete="username"/></label>}
      <label>Mobile number<input type="tel" autoComplete="username" placeholder="09XXXXXXXXX" value={phone} onChange={e=>setPhone(e.target.value)} readOnly={purpose==='reauth'} maxLength={20} required/></label><small>Use 09XXXXXXXXX or +639XXXXXXXXX.</small>
    </>}
    {passwordFields&&<><label>Password<input type="password" autoComplete={purpose==='login'||purpose==='migrate'?'current-password':'new-password'} value={password} onChange={e=>setPassword(e.target.value)} minLength={purpose==='login'||purpose==='migrate'?1:12} maxLength={1024} required/></label>
      {(grant||purpose==='register')&&<><label>Confirm password<input type="password" autoComplete="new-password" value={confirmation} onChange={e=>setConfirmation(e.target.value)} minLength={12} maxLength={1024} required/></label><small>At least 12 characters. No special character rules.</small></>}
      {purpose==='login'&&<label className="remember-option"><input type="checkbox" checked={remember} onChange={e=>setRemember(e.target.checked)}/> Remember Me</label>}
    </>}
    {challenge&&<><p>Verification for <strong>{maskedMobile(phone)}</strong></p><label>Six-digit verification code<input className="otp-input" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,'').slice(0,6))} pattern="[0-9]{6}" maxLength={6} required autoFocus/></label><p>{remaining?`Code expires in ${remaining}s`:'Code expired. Request a new code.'}</p></>}
    {notice&&<p role="status" className="otp-delivery-note" data-delivery-mode={delivery?.mode??'unknown'}>{notice}</p>}{error&&<p className="error" role="alert">{error}</p>}
    <button className="button" disabled={busy||!!challenge&&!remaining}>{busy?'Please wait…':purpose==='login'?'Sign In':grant?'Save password':challenge?'Verify number':'Send Verification Code'}<ArrowRight size={18}/></button>
    {challenge&&<div className="otp-resend"><button type="button" className="inline-button" disabled={busy||cooldown>0} onClick={()=>void send()}>{cooldown?`Resend Code in ${cooldown}s`:'Resend Code'}</button><button type="button" className="inline-button" disabled={busy} onClick={()=>{setChallenge('');setCode('');setError('')}}>Edit details</button></div>}
    {['login','register','enroll','reset','migrate'].includes(purpose)&&<div className="auth-switch">{(['login','register','enroll','reset','migrate'] as const).filter(p=>p!==purpose).map(p=><button key={p} type="button" className="inline-button" disabled={busy} onClick={()=>switchTo(p)}>{({login:'Sign in',register:'Create an account',enroll:'Set Up Password',reset:'Forgot Password',migrate:'Move an existing email account'})[p]}</button>)}</div>}
    <small>Mobile verification confirms access to your number. Barangay residency requires separate approval.</small>
  </form>
}
