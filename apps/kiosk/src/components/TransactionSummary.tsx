import type { LocalTransaction, LocalSnapshot } from '@smartcycle/contracts'
import type { Language } from '../i18n/translations'
const labels = {
  en: { demo: 'Eco-Points', proposed: 'Proposed', confirmed: 'Confirmed', pending: 'Pending central confirmation', unset: 'Points rate unavailable', rejected: 'Transaction declined', empty: 'No reward transaction yet', saved: 'Transaction saved' },
  fil: { demo: 'Eco-Points', proposed: 'Iminungkahi', confirmed: 'Kumpirmado', pending: 'Hinihintay ang sentral na kumpirmasyon', unset: 'Hindi magamit ang rate ng puntos', rejected: 'Tinanggihan ang transaksyon', empty: 'Wala pang transaksyon ng puntos', saved: 'Naitala ang transaksyon' },
}
export function TransactionSummary({ transactions, language, central }: { transactions: LocalTransaction[]; language: Language; central?: LocalSnapshot['central'] }) {
  const c = labels[language], latest = transactions.at(-1)
  return <div className="transaction-summary" data-status={latest?.status ?? 'empty'} data-testid="transaction-summary">
    <strong>{c.demo}</strong>
    {central && central.status !== 'disabled' && <p data-testid="central-status">{language === 'en' ? 'Rewards service' : 'Serbisyo ng gantimpala'}: {central.status === 'online' ? (language === 'en' ? 'Online' : 'Konektado') : central.status === 'offline' ? 'Offline' : central.status === 'error' ? (language === 'en' ? 'Service error' : 'Error sa serbisyo') : (language === 'en' ? 'Not recently checked' : 'Hindi pa nasusuri')}</p>}
    {latest && ['retrying','blocked'].includes(latest.sync_status) && <p role="alert">{latest.sync_status === 'retrying' ? (language === 'en' ? 'Confirmation delayed; retry scheduled. Your record is saved locally. Do not repeat this deposit.' : 'Naantala ang kumpirmasyon; nakatakda ang muling pagsubok. Naitala na ito sa makina. Huwag ulitin ang hulog.') : (language === 'en' ? 'Confirmation needs administrator review.' : 'Kailangan ng administrator para sa kumpirmasyon.')}</p>}
    {latest ? <><p>{c.proposed}: {latest.proposed_points ?? '—'} · {c.confirmed}: {latest.confirmed_points ?? '—'}</p><p>{latest.status === 'awaiting_rate' ? c.unset : latest.status === 'pending_confirmation' ? c.pending : ['mock_rejected','rejected'].includes(latest.status) ? c.rejected : latest.status === 'recorded' ? c.unset : c.confirmed} · {c.saved}</p></> : <p>{c.empty}</p>}
  </div>
}
