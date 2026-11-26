import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { RefreshCw, ArrowLeft } from 'lucide-react'
import type { Translation, Language } from '../i18n/translations'
import { BrandMark } from './BrandMark'
import type { ServiceState } from '../hooks/useServiceHealth'

export function TouchButton({ variant = 'primary', className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'quiet' }) {
  return <button type="button" className={`touch-button touch-button--${variant} ${className}`} {...props} />
}
export function Brand({ copy }: { copy: Translation }) {
  return <div className="brand"><span className="brand-symbol"><BrandMark/></span><div><div className="brand-wordmark">E.CO <span>SmartCycle</span></div><p>{copy.tagline}</p></div></div>
}
export function Partner({ copy }: { copy: Translation }) {
  return <div className="partner"><img src="/assets/barangay-cembo-logo.png" alt="Barangay Cembo" width="64" height="64" /><div><span>{copy.partner}</span><strong>{copy.community}</strong></div></div>
}
export function LanguageSwitcher({ language, onChange, copy }: { language: Language; onChange: (language: Language) => void; copy: Translation }) {
  return <div className="language-switch" role="group" aria-label={copy.language}>{(['en', 'fil'] as const).map(lang => <button key={lang} type="button" lang={lang} aria-pressed={language === lang} onClick={() => onChange(lang)}>{lang === 'en' ? 'English' : 'Filipino'}</button>)}</div>
}
export function Availability({ copy }: { copy: Translation }) {
  return <div className="availability"><span className="status-dot" /><span><strong>{copy.demo}</strong><small>{copy.availability}</small></span></div>
}
export function ServiceStatus({ copy, state, retry }: { copy: Translation; state: ServiceState; retry: () => void }) {
  return <button type="button" className="service-status" onClick={retry} disabled={state === 'checking'} aria-label={`${copy.retry}: ${copy[state]}`}><RefreshCw size={17} /><span role="status">{copy[state]}</span></button>
}
export function ScreenLayout({ children, title, description, copy, onHome }: { children: ReactNode; title: string; description: string; copy: Translation; onHome: () => void }) {
  return <section className="placeholder-screen"><div className="screen-topline"><TouchButton variant="quiet" onClick={onHome}><ArrowLeft size={22} />{copy.home}</TouchButton><span className="preview-pill">{copy.previewLabel}</span></div><div className="placeholder-body">{children}<h1 tabIndex={-1}>{title}</h1><p className="screen-description">{description}</p><p className="preview-notice">{copy.safety}</p></div></section>
}
