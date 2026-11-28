import { BottleController } from '../hardware/controller'
import { LocalApiError, localSnapshot } from '../services/localApi'
import type { ResidentService } from '../services/residents'
import { isMockAccount, validateMockQr } from '../services/residents'
import type { SessionState } from './models'
import type { LocalSnapshot } from '@smartcycle/contracts'
import type { DurableHardwareAdapter } from '../hardware/DurableHardwareAdapter'
interface Options { service: ResidentService; enabled: boolean; linking?: boolean; sensorOnly?: boolean; timeoutMs: number; warningMs: number; now?: () => number; hardwareEnabled?: boolean; hardwareTimeoutMs?: number }
/** Session resets are held until simulated mechanism safety is explicitly confirmed. */
export class SessionController {
  private state: SessionState = { screen: 'idle' }
  readonly bottle: BottleController
  private listeners = new Set<() => void>()
  private request: AbortController | null = null
  private generation = 0
  private deadline = 0
  private remote?: DurableHardwareAdapter
  private starting = false
  private initializationKey: string | null = null
  attachRemote(remote: DurableHardwareAdapter) { this.remote = remote }
  acceptLocalSnapshot(snapshot: LocalSnapshot) {
    if (this.state.screen !== 'welcome' && this.state.screen !== 'ready') return
    if (this.state.session.id !== snapshot.session.id) return
    if (snapshot.bottle.phase === 'ELIGIBLE' && this.bottle.getSnapshot().phase !== 'ELIGIBLE') this.deadline = this.now() + this.options.timeoutMs
    this.bottle.hydrate(snapshot.bottle)
    if (snapshot.session.status === 'completed') {
      // Only a committed backend completion may release a finished deposit.
      this.bottle.clearCompletedSession(); this.generation++; this.deadline = 0
      this.update({ screen: 'idle', reason: this.state.resetPending ?? 'cancelled' })
    } else if (snapshot.session.status === 'completion_requested' && !this.state.resetPending) {
      this.update({ ...this.state, screen: 'ready', resetPending: 'cancelled', warning: false })
    }
  }
  private now: () => number
  constructor(private options: Options) { this.now = options.now ?? Date.now; this.bottle = new BottleController(this.now, options.hardwareTimeoutMs ?? 30_000) }
  getSnapshot = (): SessionState => this.state
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener) } }
  private update(state: SessionState) { this.state = state; this.listeners.forEach(listener => listener()) }
  start = () => {
    if (this.state.screen !== 'idle') return
    if (this.options.linking) { void this.startInspection(); return }
    this.deadline = this.now() + this.options.timeoutMs
    this.update({ screen: 'qr', busy: false, warning: false })
  }
  private async startInspection() {
    if (this.starting) return
    this.starting = true
    this.update({ screen: 'qr', busy: true, warning: false })
    try {
      this.initializationKey ??= crypto.randomUUID()
      const snapshot = await localSnapshot('/sessions', {}, this.initializationKey)
      this.initializationKey = null
      this.deadline = this.now() + this.options.timeoutMs
      this.update({ screen: 'ready', warning: false, session: { id: snapshot.session.id, startedAt: this.now(), source: 'mock', resident: { demoId: snapshot.session.resident_ref ?? 'unidentified', firstName: '' }, mockBalance: { points: 0, confirmation: 'mock-confirmed' } } })
      this.remote?.adopt(snapshot)
    } catch (error) {
      this.deadline = this.now() + this.options.timeoutMs
      const initializationError = error instanceof LocalApiError
        ? error.status === 401 || error.status === 403 ? 'authorization' : error.code === 'central_offline' ? 'connection' : error.status === 503 ? 'configuration' : 'unavailable'
        : 'connection'
      this.update({ screen: 'qr', busy: false, error: 'unavailable', initializationError, warning: false })
    } finally { this.starting = false }
  }
  retryInitialization = () => {
    if (this.options.linking && this.state.screen === 'qr' && !this.state.busy) void this.startInspection()
  }
  reset = (reason: 'cancelled' | 'timeout' = 'cancelled') => {
    if (this.starting) return false
    if (this.remote && (this.state.screen === 'welcome' || this.state.screen === 'ready')) {
      if (!this.state.resetPending) {
        this.update({ ...this.state, screen: 'ready', resetPending: reason, warning: false })
        this.remote.complete()
      }
      return false
    }
    if (!this.bottle.canEnd()) {
      if (this.state.screen === 'ready' && !this.state.resetPending) {
        this.bottle.requestEnd()
        this.update({ ...this.state, warning: false, resetPending: reason })
      }
      return false
    }
    this.bottle.clear()
    this.initializationKey = null
    this.generation++
    this.request?.abort(); this.request = null; this.deadline = 0
    this.update({ screen: 'idle', reason })
    return true
  }
  tick = () => {
    if (!this.remote) this.bottle.tick()
    if (this.state.screen === 'ready' && this.state.resetPending) {
      if (!this.remote && this.bottle.canEnd()) this.reset(this.state.resetPending)
      return
    }
    if (this.state.screen === 'idle') return
    if (this.now() >= this.deadline) { this.reset('timeout'); return }
    const warning = this.deadline - this.now() <= this.options.warningMs
    if (warning !== this.state.warning) this.update({ ...this.state, warning })
  }
  activity = () => {
    this.tick()
    if (this.state.screen === 'idle') return
    this.deadline = this.now() + this.options.timeoutMs
    if (this.state.warning) this.update({ ...this.state, warning: false })
  }
  identify = async (payload: unknown) => {
    this.tick()
    const bottle = this.bottle.getSnapshot()
    const inspected = this.options.linking && this.state.screen === 'ready' && bottle.connected && (this.options.sensorOnly ? ['WAITING', 'DETECTED', 'INSPECTING'].includes(bottle.phase) : bottle.phase === 'ELIGIBLE' && bottle.gate === 'closed')
    if (this.request || (!inspected && (this.state.screen !== 'qr' || this.state.busy))) return
    if (this.options.linking && !inspected) return
    if (inspected && !(typeof payload === 'string' && /^LINK-[a-f0-9-]{36}$/.test(payload))) return
    if (!this.options.enabled) { if (this.state.screen === 'qr') this.update({ ...this.state, error: 'unavailable' }); return }
    this.activity()
    const identifier = this.options.linking && typeof payload === 'string' && /^LINK-[a-f0-9-]{36}$/.test(payload) ? payload : validateMockQr(payload)
    if (!identifier) { this.update({ screen: 'qr', busy: false, error: 'invalid', warning: false }); return }
    const generation = ++this.generation
    const request = new AbortController(); this.request = request
    if (!inspected) this.update({ screen: 'qr', busy: true, warning: false })
    try {
      const account = await this.options.service.identify(identifier, request.signal)
      this.tick()
      if (request.signal.aborted || generation !== this.generation || (!inspected && this.state.screen !== 'qr')) return
      if (inspected && this.state.screen === 'ready' && this.state.resetPending) throw new Error('Session is ending safely')
      if (!account) { if (inspected) throw new Error('Resident unavailable'); this.update({ screen: 'qr', busy: false, error: 'unknown', warning: false }); return }
      if (!isMockAccount(account)) throw new Error('Invalid mock account response')
      this.deadline = this.now() + this.options.timeoutMs
      this.update({ screen: inspected ? 'ready' : 'welcome', warning: false, session: {
        id: account.localSnapshot?.session.id ?? crypto.randomUUID(), startedAt: this.now(), source: 'mock',
        resident: { ...account.resident }, mockBalance: { ...account.balance },
      } })
      if (account.localSnapshot) this.remote?.adopt(account.localSnapshot)
    } catch {
      this.tick()
      if (inspected) throw new Error('Link activation failed. Request a new code or cancel safely.')
      if (!request.signal.aborted && generation === this.generation) {
        this.update({ screen: 'qr', busy: false, error: 'unavailable', warning: false })
      }
    } finally { if (generation === this.generation) this.request = null }
  }
  continue = () => {
    this.tick()
    if (this.state.screen !== 'welcome') return
    this.activity()
    this.bottle.begin(this.state.session.id, this.options.hardwareEnabled ?? false)
    this.update({ ...this.state, screen: 'ready' })
  }
}
