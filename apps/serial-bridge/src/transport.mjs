import { SerialPort } from 'serialport'
import { Framer } from './protocol.mjs'

/** Reconnect only to the configured device identity; never choose the first available COM port. */
export function selectPort(ports, config) {
  if (config.serialNumber) {
    const found = ports.filter(p => p.serialNumber === config.serialNumber && p.vendorId?.toLowerCase() === config.vendorId?.toLowerCase() && p.productId?.toLowerCase() === config.productId?.toLowerCase())
    return found.length === 1 ? found[0].path : null
  }
  return ports.some(p => p.path.toLowerCase() === config.port.toLowerCase()) ? config.port : null
}
export class UsbTransport {
  constructor(gateway, config, Port = SerialPort) {
    Object.assign(this, { gateway, config, Port }); this.port = null; this.stopped = true; this.generation = 0
    this.framer = new Framer(frame => gateway.receive(frame), reason => gateway.fault(reason))
  }
  write(bytes) {
    if (!this.port?.isOpen) throw Error('disconnected')
    this.port.write(bytes, error => { if (error) this.drop() })
    this.port.drain(error => { if (error) this.drop() })
  }
  start() { this.stopped = false; void this.connect(); this.timer = setInterval(() => { this.framer.tick(); this.gateway.tick(); if (!this.port) void this.connect() }, 1000) }
  async connect() {
    if (this.stopped || this.port || this.connecting) return
    this.connecting = true
    const generation = this.generation
    try {
      const path = selectPort(await this.Port.list(), this.config)
      if (!path || this.stopped || generation !== this.generation) return
      const port = new this.Port({ path, baudRate: 115200, autoOpen: false, lock: true }); this.port = port
      port.on('data', data => { if (this.port === port) this.framer.push(data) })
      port.on('error', () => { if (this.port === port) this.drop() })
      port.on('close', () => { if (this.port === port) this.drop() })
      port.open(error => {
        if (error) { if (this.port === port) this.drop(); return }
        if (this.stopped || this.port !== port) { port.close(() => {}); return }
        this.framer.reset(); this.gateway.opened()
      })
    } catch { this.gateway.disconnected() }
    finally { this.connecting = false }
  }
  drop() {
    this.generation++; const old = this.port; this.port = null; this.framer.reset(); this.gateway.disconnected()
    if (old?.isOpen) old.close(() => {})
  }
  stop() { this.stopped = true; clearInterval(this.timer); this.drop() }
}
