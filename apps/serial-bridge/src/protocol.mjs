import { TextDecoder } from 'node:util'
export const VERSION = 'smartcycle-usb-1'
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
export function exact(value, keys) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).sort().join('|') !== [...keys].sort().join('|')) throw Error('unexpected_fields')
}
export function strictJson(text) {
  const value = JSON.parse(text), stack = []
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (c === '{') stack.push(new Set())
    else if (c === '[') stack.push(null)
    else if (c === '}' || c === ']') stack.pop()
    else if (c === '"') {
      const start = i++
      while (i < text.length) { if (text[i] === '\\') i += 2; else if (text[i] === '"') break; else i++ }
      if (text.slice(i + 1).match(/^\s*:/)) {
        const key = JSON.parse(text.slice(start, i + 1)), keys = stack.at(-1)
        if (!keys || keys.has(key) || ['__proto__', 'constructor', 'prototype'].includes(key)) throw Error('duplicate_or_unsafe_key')
        keys.add(key)
      }
    }
    if (stack.length > 8) throw Error('nesting_limit')
  }
  return value
}
const number = n => typeof n === 'number' && Number.isFinite(n)
export function decode(text) {
  const f = strictJson(text)
  exact(f, ['protocolVersion', 'boardId', 'bootId', 'sequence', 'uptimeMs', 'type', 'operationId', 'payload'])
  if (f.protocolVersion !== VERSION || typeof f.boardId !== 'string' || !/^[A-Za-z0-9_-]{1,48}$/.test(f.boardId) || !/^[a-f0-9]{32}$/.test(f.bootId) || !Number.isSafeInteger(f.sequence) || f.sequence < 0 || !Number.isSafeInteger(f.uptimeMs) || f.uptimeMs < 0 || !(f.operationId === null || UUID.test(f.operationId))) throw Error('invalid_envelope')
  if (f.type === 'sample') {
    exact(f.payload, ['presence', 'raw', 'distanceCm'])
    const p = f.payload
    if (!(p.presence === null || typeof p.presence === 'boolean') || !(p.raw === null || Number.isInteger(p.raw) && p.raw > -8388608 && p.raw < 8388607) || !(p.distanceCm === null || number(p.distanceCm) && p.distanceCm >= 2 && p.distanceCm <= 400)) throw Error('invalid_sample')
  } else if (f.type === 'ack') {
    exact(f.payload, ['commandId', 'action', 'accepted'])
    if (!UUID.test(f.payload.commandId) || !['hello', 'bind_operation', 'inhibit', 'clear_operation', 'beep'].includes(f.payload.action) || typeof f.payload.accepted !== 'boolean') throw Error('invalid_ack')
  } else throw Error('unsupported_type')
  return f
}
export class Framer {
  constructor(onFrame, onFault, max = 4096) { Object.assign(this, { onFrame, onFault, max }); this.reset() }
  reset() { this.buffer = []; this.dropping = false; this.startedAt = 0 }
  push(chunk, now = Date.now()) {
    for (const byte of chunk) {
      if (byte === 10) {
        if (!this.dropping) {
          try { if (!this.buffer.length) throw Error('empty_frame'); this.onFrame(decode(new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(this.buffer)))) }
          catch { this.onFault('malformed_serial') }
        }
        this.reset()
      } else if (!this.dropping) {
        if (!this.startedAt) this.startedAt = now
        this.buffer.push(byte)
        if (this.buffer.length > this.max) { this.buffer = []; this.dropping = true; this.onFault('frame_limit') }
      }
    }
  }
  tick(now = Date.now()) { if (this.startedAt && now - this.startedAt > 2000) { this.buffer = []; this.dropping = true; this.startedAt = 0; this.onFault('partial_frame_timeout') } }
}
export function calibration(value) {
  exact(value, ['id', 'reviewed', 'tareRaw', 'countsPerGram', 'maxSpreadGrams', 'minGrams', 'maxGrams', 'passageBlockedCm', 'passageClearCm'])
  if (typeof value.id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(value.id) || value.reviewed !== true || ![value.tareRaw, value.countsPerGram, value.maxSpreadGrams, value.minGrams, value.maxGrams, value.passageBlockedCm, value.passageClearCm].every(number) || Math.abs(value.countsPerGram) < 0.000001 || Math.abs(value.tareRaw) >= 8388607 || value.maxSpreadGrams <= 0 || value.maxSpreadGrams > 5 || value.minGrams <= 0 || value.maxGrams <= value.minGrams || value.maxGrams > 1000 || value.passageBlockedCm < 2 || value.passageClearCm <= value.passageBlockedCm || value.passageClearCm > 400) throw Error('invalid_calibration')
  return value
}
export class StableWeight {
  constructor(config) { this.config = config; this.samples = [] }
  reset() { this.samples = [] }
  add(raw, now) {
    if (!this.config || raw === null) { this.reset(); return null }
    this.samples.push({ raw, now }); this.samples = this.samples.filter(s => now - s.now <= 1800).slice(-24)
    const rows = this.samples
    if (rows.length < 8 || now - rows[0].now < 750 || rows.some((s, i) => i && s.now - rows[i - 1].now > 250)) return null
    const mean = rows.reduce((n, s) => n + s.raw, 0) / rows.length, spread = Math.max(...rows.map(s => s.raw)) - Math.min(...rows.map(s => s.raw))
    const grams = (mean - this.config.tareRaw) / this.config.countsPerGram
    if (spread / Math.abs(this.config.countsPerGram) > this.config.maxSpreadGrams || grams < this.config.minGrams || grams > this.config.maxGrams) return null
    return { weightGrams: grams, rawMean: mean, rawSpread: spread, sampleCount: rows.length, stableMs: now - rows[0].now, calibrationId: this.config.id }
  }
}
