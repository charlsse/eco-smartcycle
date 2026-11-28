import { DatabaseSync } from 'node:sqlite'
import { randomUUID, createHash } from 'node:crypto'
import { exact, VERSION, UUID, StableWeight } from './protocol.mjs'

export class Journal {
  constructor(path = ':memory:') {
    this.db = new DatabaseSync(path)
    this.db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA busy_timeout=3000; CREATE TABLE IF NOT EXISTS meta(key TEXT PRIMARY KEY,value TEXT NOT NULL); CREATE TABLE IF NOT EXISTS events(cursor INTEGER PRIMARY KEY AUTOINCREMENT,message TEXT NOT NULL); CREATE TABLE IF NOT EXISTS commands(id TEXT PRIMARY KEY,hash TEXT NOT NULL,result TEXT NOT NULL);')
    if (!this.get('id')) this.set('id', randomUUID())
  }
  get(key) { const row = this.db.prepare('SELECT value FROM meta WHERE key=?').get(key); return row ? JSON.parse(row.value) : null }
  set(key, value) { this.db.prepare('INSERT OR REPLACE INTO meta VALUES(?,?)').run(key, JSON.stringify(value)) }
  append(message) { this.db.prepare('INSERT INTO events(message) VALUES(?)').run(JSON.stringify(message)) }
  cursor() { return this.db.prepare('SELECT COALESCE(MAX(cursor),0) n FROM events').get().n }
  events(after) { return this.db.prepare('SELECT cursor,message FROM events WHERE cursor>? ORDER BY cursor LIMIT 100').all(after).map(row => ({ cursor: row.cursor, message: JSON.parse(row.message) })) }
  command(id) { return this.db.prepare('SELECT * FROM commands WHERE id=?').get(id) }
  saveCommand(id, hash, result) { this.db.prepare('INSERT OR REPLACE INTO commands VALUES(?,?,?)').run(id, hash, JSON.stringify(result)) }
  close() { this.db.close() }
}

/** Trusted-loopback bridge. Sensor observations never assert PET, gate movement or a deposit. */
export class SerialGateway {
  constructor({ journal, boardId, calibration = null, write = () => { throw Error('serial_disconnected') }, now = Date.now }) {
    Object.assign(this, { journal, boardId, calibration, write, now })
    this.weight = new StableWeight(calibration)
    this.operation = journal.get('operation')
    this.phase = this.operation ? 'ERROR' : 'WAITING'
    this.sequence = journal.get('sequence') ?? 0
    this.head = journal.get('head')
    this.bootId = null; this.lastSeen = 0; this.authorizedUntil = 0; this.pending = new Map(); this.samples = null; this.faultReason = this.operation ? 'restart_requires_review' : null
    this.clearSamples = []; this.transportOpen = false; this.presenceCount = 0; this.clearCount = 0; this.passageCount = 0; this.passageStarted = 0; this.measuredAt = 0; this.bound = false; this.dedup = new Map()
  }
  status() {
    return { mode: 'usb-serial-1', protocolVersion: 'esp32-usb-events-1', serialProtocolVersion: VERSION, journalId: this.journal.get('id'), cursor: this.journal.cursor(), operationId: this.operation, phase: this.phase, gateState: 'unknown', connection: this.transportOpen && this.lastSeen && this.now() - this.lastSeen < 2500 ? 'connected' : 'disconnected', diagnostics: { transport: this.transportStats ?? null, boardId: this.boardId, servoEnabled: false, rewardsEnabled: false, calibrated: !!this.calibration, calibrationId: this.calibration?.id ?? null, bound: this.bound, authorized: this.authorizedUntil > this.now(), fault: this.faultReason, sensors: this.samples, pendingCommands: this.pending.size } }
  }
  emit(eventType, payload = {}) {
    if (!this.operation) return
    const message = { protocolVersion: 'esp32-usb-events-1', messageId: randomUUID(), operationId: this.operation, eventType, timestamp: this.now(), sequence: ++this.sequence, payload }
    this.journal.db.exec('BEGIN IMMEDIATE')
    try { this.journal.append(message); this.journal.set('sequence', this.sequence); this.journal.set('phase', this.phase); this.journal.db.exec('COMMIT') }
    catch (e) { this.journal.db.exec('ROLLBACK'); throw e }
  }
  fault(reason) {
    if (['disconnected','heartbeat_timeout'].includes(reason)) this.samples = null
    this.faultReason = reason; this.bound = false; this.authorizedUntil = 0; this.weight.reset()
    if (this.operation && this.phase !== 'ERROR') { this.phase = 'ERROR'; this.emit('device_error', { reason: ({disconnected:'disconnected',unstable_weight_timeout:'unstable_weight',heartbeat_timeout:'communication_timeout',command_timeout:'communication_timeout',incomplete_passage:'sensor_failure'})[reason] ?? 'device_failure' }) }
  }
  opened() { this.transportOpen = true; this.lastSeen = 0; this.bootId = null; this.bound = false; this.weight.reset() }
  disconnected() { this.transportOpen = false; this.lastSeen = 0; this.clearSamples = []; this.pending.clear(); this.fault('disconnected') }
  send(action, operationId = this.operation, payload = {}) {
    if (!this.bootId || !this.transportOpen || this.pending.size >= 8) throw Error('serial_not_ready')
    const commandId = randomUUID(), command = { protocolVersion: VERSION, commandId, bootId: this.bootId, operationId, action, payload }
    this.pending.set(commandId, { command, deadline: this.now() + 2000 })
    try { this.write(Buffer.from(JSON.stringify(command) + '\n')) }
    catch (e) { this.pending.delete(commandId); this.fault('write_failed'); throw e }
    return commandId
  }
  receive(frame) {
    if (frame.boardId !== this.boardId) { this.fault('wrong_board'); return }
    const digest = createHash('sha256').update(JSON.stringify(frame)).digest('hex'), key = frame.bootId + ':' + frame.sequence
    if (this.dedup.has(key)) { if (this.dedup.get(key) !== digest) this.fault('sequence_conflict'); return }
    if (this.head && this.head.bootId === frame.bootId && (frame.sequence <= this.head.sequence || frame.uptimeMs < this.head.uptimeMs)) { this.fault('counter_rollback'); return }
    if (this.bootId && this.bootId !== frame.bootId) { this.pending.clear(); this.fault('device_reboot') }
    const hello = !this.bootId || this.bootId !== frame.bootId
    if (hello) this.clockOffset = this.now() - frame.uptimeMs
    if (Math.abs(this.now() - frame.uptimeMs - this.clockOffset) > 1500) { this.fault('stale_serial_sample'); return }
    this.bootId = frame.bootId
    this.head = { bootId: frame.bootId, sequence: frame.sequence, uptimeMs: frame.uptimeMs }
    this.journal.set('head', this.head)
    this.dedup.set(key, digest); if (this.dedup.size > 256) this.dedup.delete(this.dedup.keys().next().value)
    this.lastSeen = this.now()
    if (hello) this.send('hello', null)
    if (frame.type === 'ack') {
      const pending = this.pending.get(frame.payload.commandId)
      if (!pending || pending.command.action !== frame.payload.action || pending.command.bootId !== frame.bootId || pending.command.operationId !== frame.operationId) { this.fault('uncorrelated_ack'); return }
      this.pending.delete(frame.payload.commandId)
      if (!frame.payload.accepted) { this.fault('command_denied'); return }
      if (frame.payload.action === 'hello' && !this.operation) this.faultReason = null
      if (frame.payload.action === 'bind_operation') this.bound = true
      return
    }
    const { presence, raw, distanceCm } = frame.payload
    if (this.calibration && presence === false && raw !== null && distanceCm !== null && distanceCm >= this.calibration.passageClearCm && Math.abs((raw - this.calibration.tareRaw) / this.calibration.countsPerGram) <= this.calibration.maxSpreadGrams) {
      this.clearSamples.push(this.now()); this.clearSamples = this.clearSamples.filter(time => this.now()-time <= 1800).slice(-24)
    } else this.clearSamples = []
    // Diagnostics always available; only fresh operation-bound samples advance business observations.
    const liveGrams = this.calibration && raw !== null ? (raw - this.calibration.tareRaw) / this.calibration.countsPerGram : null
    this.samples = { presence, raw, distanceCm, weightGrams: liveGrams !== null && Math.abs(liveGrams) < 0.75 ? 0 : liveGrams, stable: false, passage: this.samples?.passage ?? 'waiting' }
    if (!this.operation || this.phase === 'ERROR' || !this.bound || frame.operationId !== this.operation) { this.weight.reset(); return }
    if (presence === null) { this.presenceCount = 0; this.weight.reset(); return }
    this.presenceCount = presence ? this.presenceCount + 1 : 0
    if (this.phase === 'WAITING' && this.presenceCount >= 2) {
      this.phase = 'DETECTED'; this.detectedAt = this.now(); this.emit('bottle_detected'); this.send('beep', this.operation, { pattern: 'detected' })
    }
    if (this.phase === 'DETECTED') {
      // The bottle moves from the IR opening to a separate weighing platform.
      // Detection remains latched; stable calibrated mass is required next.
      // IR works independently of HX711. Missing mass never becomes zero or
      // a stable weight; it must not hide a working presence detector.
      const weight = this.weight.add(raw, this.now())
      if (weight) {
        this.phase = 'INSPECTING'; this.measuredAt = this.now(); this.measuredWeight = weight; this.samples.weightGrams = weight.weightGrams; this.samples.stable = true
        this.clearCount = 0; this.emit('measurement_received', weight); this.send('beep', this.operation, { pattern: 'measured' })
      }
    } else if (this.measuredWeight) { this.samples.weightGrams = this.measuredWeight.weightGrams; this.samples.stable = true }
    if (this.phase !== 'INSPECTING' || !this.calibration) return
    // Establish a clear baseline after weight measurement, then require blocked->clear with hysteresis.
    if (distanceCm === null) { this.clearCount = 0; if (this.passageStarted) this.fault('incomplete_passage'); return }
    const blocked = distanceCm <= this.calibration.passageBlockedCm, clear = distanceCm >= this.calibration.passageClearCm
    if (!this.passageStarted) {
      if (clear) this.clearCount++
      if (blocked && this.clearCount >= 3) this.passageCount++
      else if (!blocked) this.passageCount = 0
      if (this.passageCount >= 2) { this.passageStarted = this.now(); this.samples.passage = 'blocked'; this.clearCount = 0 }
    } else {
      this.clearCount = clear ? this.clearCount + 1 : 0
      const unloaded = raw !== null && Math.abs((raw - this.calibration.tareRaw) / this.calibration.countsPerGram) <= this.calibration.maxSpreadGrams
      if (this.clearCount >= 2 && !presence && unloaded) {
        if (this.authorizedUntil <= this.now()) { this.fault('unlinked_passage'); return }
        this.phase = 'OBSERVED'; this.samples.passage = 'observed'; this.emit('passage_observed', { weightEventRequired: true }); this.send('beep', this.operation, { pattern: 'observed' })
      }
    }
  }
  tick() {
    if (this.transportOpen && this.lastSeen && this.now() - this.lastSeen > 2500) this.fault('heartbeat_timeout')
    for (const [id, pending] of this.pending) if (pending.deadline <= this.now()) { this.pending.delete(id); this.fault('command_timeout') }
    if (this.phase === 'DETECTED' && this.now() - this.detectedAt > 15000) this.fault('unstable_weight_timeout')
    if (this.phase === 'INSPECTING' && (this.now() - this.measuredAt > 30000 || this.passageStarted && this.now() - this.passageStarted > 3000)) this.fault('incomplete_passage')
  }
  command(body) {
    exact(body, ['commandId', 'operationId', 'action', 'payload'])
    if (!UUID.test(body.commandId) || !UUID.test(body.operationId)) throw Error('invalid_command')
    const hash = createHash('sha256').update(JSON.stringify(body)).digest('hex'), old = this.journal.command(body.commandId)
    if (old) { if (old.hash !== hash) throw Error('command_conflict'); return JSON.parse(old.result) }
    if (['request_accept', 'request_reset'].includes(body.action)) throw Error('servo_and_physical_confirmation_disabled')
    let result = { commandId: body.commandId, status: 'acknowledged' }
    // Persist unknown intent BEFORE any serial write. An uncertain command is never replayed after restart.
    this.journal.saveCommand(body.commandId, hash, { commandId: body.commandId, status: 'unknown' })
    if (body.action === 'begin_operation') {
      exact(body.payload, ['initialSequence', 'recoveryRequired'])
      if (this.operation || !Number.isSafeInteger(body.payload.initialSequence) || body.payload.initialSequence < 0 || typeof body.payload.recoveryRequired !== 'boolean') throw Error('operation_unresolved')
      this.operation = body.operationId; this.sequence = body.payload.initialSequence; this.phase = body.payload.recoveryRequired ? 'ERROR' : 'WAITING'; this.weight.reset(); this.measuredWeight = null; this.presenceCount = 0; this.passageStarted = 0; this.passageCount = 0; this.clearCount = 0; if (this.samples) this.samples.passage = 'waiting'
      this.journal.set('operation', this.operation); this.journal.set('sequence', this.sequence)
      if (this.phase !== 'ERROR') this.send('bind_operation')
    } else {
      if (body.operationId !== this.operation) throw Error('operation_mismatch')
      if (body.action === 'authorize_session') {
        exact(body.payload, ['authorizedUntil'])
        if (!Number.isSafeInteger(body.payload.authorizedUntil) || body.payload.authorizedUntil > this.now() + 10000 || body.payload.authorizedUntil < this.now()) throw Error('invalid_lease')
        this.authorizedUntil = body.payload.authorizedUntil
      } else if (body.action === 'reviewed_end') {
        exact(body.payload, ['operatorReviewed', 'actuatorDisconnected'])
        if (body.payload.operatorReviewed !== true || body.payload.actuatorDisconnected !== true || this.status().connection !== 'connected' || this.clearSamples.length < 8 || this.now() - this.clearSamples[0] < 750 || this.pending.size) throw Error('physical_review_required')
        this.send('clear_operation'); this.operation = null; this.authorizedUntil = 0; this.bound = false; this.phase = 'WAITING'; this.faultReason = null; if (this.samples) this.samples.passage = 'waiting'; this.journal.set('operation', null)
      } else if (body.action === 'finish_manual_passage') {
        exact(body.payload, [])
        if (this.phase !== 'OBSERVED' || this.status().connection !== 'connected' || this.clearSamples.length < 8 || this.now() - this.clearSamples[0] < 750 || this.pending.size) throw Error('opening_not_clear')
        this.send('clear_operation'); this.operation = null; this.authorizedUntil = 0; this.bound = false; this.phase = 'WAITING'; this.faultReason = null; this.journal.set('operation', null)
      } else if (body.action === 'release_operation') {
        exact(body.payload, [])
        if (this.phase !== 'WAITING' || this.status().connection !== 'connected' || !this.samples || this.samples.presence !== false || this.pending.size || (this.calibration && (this.clearSamples.length < 8 || this.now() - this.clearSamples[0] < 750))) throw Error('review_required')
        this.send('clear_operation'); this.operation = null; this.authorizedUntil = 0; this.bound = false; this.journal.set('operation', null)
      } else if (body.action === 'inhibit_operation') {
        exact(body.payload, []); this.send('inhibit'); this.fault('backend_inhibited')
      } else throw Error('unsupported_command')
    }
    this.journal.saveCommand(body.commandId, hash, result)
    return result
  }
}
