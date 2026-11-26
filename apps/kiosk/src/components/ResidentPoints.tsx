import type { LocalTransaction } from '@smartcycle/contracts'
import type { KioskSession } from '../session/models'

export function ResidentPoints({ account, transactions, fil }: { account: KioskSession; transactions: LocalTransaction[]; fil: boolean }) {
  if (account.resident.demoId === 'unidentified') return null
  // The baseline is captured at linking, before this session can accept a deposit.
  const confirmed = transactions.filter(t => ((t.status === 'mock_confirmed' && t.confirmation_source === 'mock-central') || (t.status === 'confirmed' && t.confirmation_source === 'central')) && t.confirmed_points !== null)
  const earned = confirmed.reduce((sum, t) => sum + (t.confirmed_points ?? 0), 0)
  return <div className="resident-points" aria-label={fil ? 'Puntos ng residente' : 'Resident points'}>
    <strong>{account.resident.firstName}</strong>
    <p>{fil ? 'Kumpirmadong Eco-Points' : 'Confirmed Eco-Points'}: <strong>{(account.mockBalance.points + earned).toLocaleString('en-US')}</strong></p>
    {confirmed.length > 0 && <p>{fil ? 'Nakuhang puntos sa session na ito' : 'Points earned this session'}: <strong>{earned.toLocaleString('en-US')}</strong></p>}
  </div>
}
