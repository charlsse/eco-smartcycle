import { QrCode, UserRound, ScanLine, Check, RotateCcw, ReceiptText, Wrench, Recycle } from 'lucide-react'
import type { ScreenId, Translation } from '../i18n/translations'
import { ScreenLayout } from '../components/Primitives'
const icons = { qr: QrCode, welcome: UserRound, ready: Recycle, inspection: ScanLine, accepted: Check, rejected: RotateCcw, summary: ReceiptText, maintenance: Wrench }
export function PlaceholderScreen({ screen, copy, onHome }: { screen: Exclude<ScreenId, 'idle'>; copy: Translation; onHome: () => void }) {
  const Icon = icons[screen]
  const label = screen === 'qr' ? copy.qrHint : screen === 'welcome' ? copy.noAccount : screen === 'summary' ? copy.noPoints : screen === 'accepted' ? copy.noDeposit : copy.awaiting
  return <ScreenLayout title={copy.screens[screen].title} description={copy.screens[screen].description} copy={copy} onHome={onHome}>
    <div className={`screen-symbol screen-symbol--${screen}`}><Icon size={64} strokeWidth={1.5}/></div>
    <p className="screen-category">{copy.names[screen]}</p>
    <div className="placeholder-detail">{screen === 'summary' ? <span className="empty-total">—</span> : null}{screen === 'maintenance' ? copy.availability : label}</div>
  </ScreenLayout>
}
