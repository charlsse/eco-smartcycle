import type { LocalSnapshot } from '@smartcycle/contracts'
/** Serialized authenticated polling: snapshots, not unverified animation events. */
export interface LocalEventDelivery {
  accept(snapshot: LocalSnapshot): boolean
  canPoll(): boolean
  succeeded(): void
  failed(): void
}
export class PollingDelivery implements LocalEventDelivery {
  private session = ''
  private operation = ''
  private sequence = -1
  private seen = new Set<string>()
  private fingerprint = ''
  private retryAt = 0
  private backoff = 1000
  constructor(private now = Date.now) {}
  accept(snapshot: LocalSnapshot): boolean {
    if (snapshot.session.id !== this.session) {
      this.session = snapshot.session.id; this.operation = ''; this.sequence = -1; this.seen.clear(); this.fingerprint = ''
    }
    if (snapshot.bottle.operationId !== this.operation) {
      if (this.seen.has(snapshot.bottle.operationId)) return false
      this.operation = snapshot.bottle.operationId; this.seen.add(this.operation); this.sequence = -1
    }
    if (snapshot.sequence < this.sequence) return false
    this.sequence = snapshot.sequence
    const fingerprint = JSON.stringify(snapshot)
    if (fingerprint === this.fingerprint) return false
    this.fingerprint = fingerprint
    return true
  }
  canPoll() { return this.now() >= this.retryAt }
  succeeded() { this.retryAt = 0; this.backoff = 1000 }
  failed() { this.retryAt = this.now() + this.backoff; this.backoff = Math.min(8000, this.backoff * 2) }
}
