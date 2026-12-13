import { EventEmitter } from 'node:events'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { classifySecurity } from '../../shared/security'
import { phyInfo, quality } from '../../shared/signal'
import type {
  AppEvent, AppState, Connection, LocationAuth, RawConnection, RawNetwork, Settings, SignalSample, SpeedResult, SurveySpot
} from '../../shared/types'
import { parseJoinError, type Counters } from './parse'
import type { WifiSource } from './helper'
import { DeviceTracker, type DeviceSystem, type StoredDevice } from './devices'
import { EventDetector } from './events'
import { JsonFile, JsonlStore } from './store'
import { NetworkTracker } from './tracker'

export interface SystemApi extends DeviceSystem {
  readNetmask(iface: string): string | null
  readMac(iface: string): string | null
  readCounters(iface: string): Promise<Counters | null>
  readRoute(): Promise<{ gateway: string | null; iface: string | null }>
  readDns(): Promise<string[]>
  readIPv4(iface: string): string | null
  ping(host: string): Promise<number | null>
  runNetworkQuality(): Promise<SpeedResult>
  fetchPublicIp(): Promise<string | null>
}

export const DEFAULT_SETTINGS: Settings = { publicIp: true, pingHost: '1.1.1.1', notifications: true, pathLossExponent: 3 }

const DAY = 86_400_000
const KEEP_MS = 7 * DAY
const SIGNAL_WINDOW_MS = 30 * 60_000
const SIGNAL_EVERY_MS = 5000
const SIGNAL_PERSIST_EVERY_MS = 30_000
const MAX_EVENTS = 200
/**
 * Each full scan takes the radio off its channel, which measurably added latency spikes
 * (3 ms to 14 ms average to the router at one scan per 5 s), so scan only as often as the screen needs.
 */
export const SCAN_EVERY = {
  active: { full: 60_000, cached: 10_000 },
  visible: { full: 300_000, cached: 30_000 },
  background: { full: 900_000, cached: 60_000 }
} as const
const SCAN_HUNGRY_TABS = new Set(['radar', 'channels'])
const HOST_RE = /^[a-zA-Z0-9][a-zA-Z0-9.:-]{0,252}$/

export function toConnection(raw: RawConnection | null, since: number): Connection | null {
  if (!raw || !raw.powerOn || raw.channel === null) return null
  const noise = raw.noise || -95
  const { standard, generation } = phyInfo(raw.phyMode, raw.band)
  return {
    ssid: raw.ssid,
    bssid: raw.bssid,
    rssi: raw.rssi,
    noise,
    snr: raw.rssi - noise,
    txRate: Math.round(raw.txRate),
    standard,
    generation,
    channel: raw.channel,
    band: raw.band,
    width: raw.width,
    security: raw.security ? classifySecurity([raw.security]) : null,
    quality: quality(raw.rssi),
    connectedSince: since
  }
}

export function sanitizeSettings(current: Settings, patch: Partial<Settings>): Settings {
  const next = { ...current }
  if (typeof patch.publicIp === 'boolean') next.publicIp = patch.publicIp
  if (typeof patch.notifications === 'boolean') next.notifications = patch.notifications
  if (typeof patch.pingHost === 'string' && HOST_RE.test(patch.pingHost.trim())) next.pingHost = patch.pingHost.trim()
  if (typeof patch.pathLossExponent === 'number' && Number.isFinite(patch.pathLossExponent))
    next.pathLossExponent = Math.min(4, Math.max(2, Math.round(patch.pathLossExponent * 10) / 10))
  return next
}

export interface EngineOptions {
  source: WifiSource
  system: SystemApi
  dataDir: string
  now?: () => number
}

/** Owns every timer and the AppState the windows render; emits 'state' and 'app-event'. */
export class Engine extends EventEmitter {
  readonly state: AppState
  private readonly src: WifiSource
  private readonly sys: SystemApi
  private readonly now: () => number
  private readonly tracker = new NetworkTracker()
  private readonly detector: EventDetector
  private readonly devices: DeviceTracker
  private readonly stores
  private known = new Set<string>()
  private rawConn: RawConnection | null = null
  private connKey: string | null = null
  private connectedSince = 0
  private counters: { c: Counters; at: number } | null = null
  private timers: NodeJS.Timeout[] = []
  private busy = new Set<string>()
  private lastSignalAt = 0
  private activity: { visible: boolean; tab: string } = { visible: true, tab: 'radar' }
  private lastSignalPersistAt = 0
  private emitQueued = false
  private errorFrom: string | null = null

  constructor(opts: EngineOptions) {
    super()
    this.src = opts.source
    this.sys = opts.system
    this.now = opts.now ?? Date.now
    const dir = opts.dataDir
    this.stores = {
      events: new JsonlStore<AppEvent>(join(dir, 'events.jsonl'), KEEP_MS),
      speed: new JsonlStore<SpeedResult>(join(dir, 'speed.jsonl'), 90 * DAY),
      signal: new JsonlStore<SignalSample>(join(dir, 'signal.jsonl'), KEEP_MS),
      survey: new JsonFile<SurveySpot[]>(join(dir, 'survey.json')),
      settings: new JsonFile<Settings>(join(dir, 'settings.json'))
    }
    const now = this.now()
    const speedHistory = this.stores.speed.load(now).sort((a, b) => b.at - a.at)
    this.state = {
      source: this.src.kind,
      location: 'unknown',
      wifiOn: true,
      networks: [],
      connection: null,
      net: { interface: 'en0', ip: null, router: null, dns: [], publicIp: null },
      throughput: { rxBps: 0, txBps: 0, sessionRx: 0, sessionTx: 0, history: [] },
      ping: { routerMs: null, internetMs: null },
      lastScanAt: null,
      speed: { last: speedHistory[0] ?? null, history: speedHistory.slice(0, 20), running: false, startedAt: null, phase: null, error: null },
      signal: this.stores.signal.load(now).filter((s) => now - s.at <= SIGNAL_WINDOW_MS),
      events: this.stores.events.load(now).sort((a, b) => b.at - a.at).slice(0, MAX_EVENTS),
      survey: this.stores.survey.readArray<SurveySpot>(),
      settings: sanitizeSettings(DEFAULT_SETTINGS, this.stores.settings.read(DEFAULT_SETTINGS)),
      devices: [],
      join: { ssid: null, running: false, error: null, needsPassword: false },
      deviceScan: { running: false, lastAt: null, error: null, stats: null },
      error: null
    }
    this.devices = new DeviceTracker(this.sys, new JsonFile<StoredDevice[]>(join(dir, 'devices.json')), this.now)
    this.state.devices = this.devices.list()
    const recentWarnings = this.state.events.filter((e) => e.kind === 'unsecured-nearby' && e.ref && now - e.at < DAY)
    this.detector = new EventDetector(recentWarnings.map((e) => e.ref!))
  }

  start(): void {
    this.src.on('event', (name: string, payload: Record<string, unknown>) => {
      if (name === 'location' && typeof payload.status === 'string') this.setLocation(payload.status as LocationAuth)
      if (name === 'ready') void this.onReady()
    })
    this.src.on('error', (err: Error) => this.setError(err.message, 'helper'))
    this.src.start()
    this.every(1000, 'conn', () => this.pollConnection())
    this.every(1000, 'tput', () => this.pollThroughput())
    this.every(1000, 'scan', () => this.scheduledScan())
    this.every(10_000, 'ping', () => this.pollPing())
    this.every(30_000, 'net', () => this.pollNetInfo())
    this.every(60_000, 'known', () => this.pollKnown())
    this.every(10_000, 'auth', () => (this.state.location === 'authorized' ? Promise.resolve() : this.pollAuth()))
    this.every(5 * 60_000, 'pubip', () => this.pollPublicIp())
    this.every(5 * 60_000, 'devices', () => this.sweepDevices())
  }

  stop(): void {
    for (const t of this.timers) clearInterval(t)
    this.timers = []
    this.src.stop()
  }

  /** The window and tab the user is looking at decide how often to scan. */
  setActivity(activity: Partial<{ visible: boolean; tab: string }>): void {
    this.activity = { ...this.activity, ...activity }
    // Coming back to a scan-hungry view refreshes from the cache at once instead of waiting.
    void this.guard('scan', () => this.scheduledScan())
  }

  scanInterval(): { full: number; cached: number } {
    if (!this.activity.visible) return SCAN_EVERY.background
    return SCAN_HUNGRY_TABS.has(this.activity.tab) ? SCAN_EVERY.active : SCAN_EVERY.visible
  }

  private lastFullScanAt = 0

  private async scheduledScan(): Promise<void> {
    const now = this.now()
    const every = this.scanInterval()
    if (now - this.lastFullScanAt >= every.full) return this.scan()
    if (now - (this.state.lastScanAt ?? 0) >= every.cached) return this.scan('cached')
  }

  scanNow(): Promise<void> {
    return this.guard('scan', () => this.scan())
  }

  requestLocation(): Promise<void> {
    return this.src.request<LocationAuth>('request-auth').then((s) => this.setLocation(s), () => {})
  }

  async runSpeedTest(): Promise<void> {
    if (this.state.speed.running) return
    this.state.speed = { ...this.state.speed, running: true, startedAt: this.now(), phase: 'Measuring download and upload…', error: null }
    this.queueEmit()
    try {
      const result = await this.sys.runNetworkQuality()
      this.stores.speed.append(result)
      this.state.speed = { last: result, history: [result, ...this.state.speed.history].slice(0, 20), running: false, startedAt: null, phase: null, error: null }
      this.addEvents([{ at: result.at, kind: 'speed-test', text: `Speed test: ${Math.round(result.downMbps)} ↓ / ${Math.round(result.upMbps)} ↑ Mbps`, warn: false }])
    } catch (err) {
      this.state.speed = { ...this.state.speed, running: false, startedAt: null, phase: null, error: (err as Error).message }
    }
    this.queueEmit()
  }

  recordSpot(name: string): SurveySpot | null {
    const conn = this.state.connection
    if (!conn) return null
    const spot: SurveySpot = {
      id: randomUUID(),
      at: this.now(),
      name: name.trim().slice(0, 40) || `Spot ${this.state.survey.length + 1}`,
      ssid: conn.ssid,
      rssi: conn.rssi,
      txRate: conn.txRate,
      pingMs: this.state.ping.routerMs
    }
    this.state.survey = [spot, ...this.state.survey]
    this.stores.survey.write(this.state.survey)
    this.queueEmit()
    return spot
  }

  deleteSpot(id: string): void {
    this.state.survey = this.state.survey.filter((s) => s.id !== id)
    this.stores.survey.write(this.state.survey)
    this.queueEmit()
  }

  scanDevices(): Promise<void> {
    return this.guard('devices', () => this.sweepDevices())
  }

  /** Joins through the scanner (it can see names), then waits until the connection really reports the network. */
  async connect(ssid: string, password: string | null, bssid: string | null = null): Promise<void> {
    if (this.state.join.running) return
    const name = ssid.trim()
    const fail = (error: string, needsPassword = false) => {
      this.state.join = { ssid: name, running: false, error, needsPassword }
      this.queueEmit()
    }
    if (!name || Buffer.byteLength(name) > 32) return fail('That network name isn’t valid')
    if (password !== null && (password.length < 8 || password.length > 63)) return fail('Wi-Fi passwords are 8 to 63 characters', true)
    this.state.join = { ssid: name, running: true, error: null, needsPassword: false }
    this.queueEmit()
    try {
      await this.src.request('join', 45_000, { ssid: name, bssid, password })
    } catch (err) {
      const e = parseJoinError((err as Error).message, name)
      return fail(e.message, e.needsPassword)
    }
    const deadline = this.now() + 20_000
    while (this.now() < deadline) {
      await this.guard('conn', () => this.pollConnection())
      if (this.state.connection?.ssid === name) {
        this.state.join = { ssid: name, running: false, error: null, needsPassword: false }
        void this.guard('scan', () => this.scan())
        void this.guard('net', () => this.pollNetInfo())
        this.queueEmit()
        return
      }
      await new Promise((r) => setTimeout(r, 1000))
    }
    fail(`macOS didn’t switch to ${name}`)
  }

  renameDevice(mac: string, nickname: string): void {
    this.devices.rename(mac, nickname)
    this.state.devices = this.devices.list()
    this.queueEmit()
  }

  forgetDevice(mac: string): void {
    this.devices.forget(mac)
    this.state.devices = this.devices.list()
    this.queueEmit()
  }

  setSettings(patch: Partial<Settings>): void {
    const before = this.state.settings
    this.state.settings = sanitizeSettings(before, patch)
    this.stores.settings.write(this.state.settings)
    if (!this.state.settings.publicIp) this.state.net = { ...this.state.net, publicIp: null }
    else if (!before.publicIp) void this.pollPublicIp()
    this.refreshNetworks()
    this.queueEmit()
  }

  private async onReady(): Promise<void> {
    await this.pollAuth()
    if (this.state.location === 'notDetermined') await this.requestLocation()
    await Promise.all([this.pollKnown(), this.pollConnection(), this.pollNetInfo(), this.pollPublicIp()])
    await this.guard('scan', () => this.scan())
    await this.guard('devices', () => this.sweepDevices())
  }

  private every(ms: number, key: string, fn: () => Promise<void>): void {
    this.timers.push(setInterval(() => void this.guard(key, fn), ms))
  }

  private async guard(key: string, fn: () => Promise<void>): Promise<void> {
    if (this.busy.has(key)) return
    this.busy.add(key)
    try {
      await fn()
      if (this.errorFrom === key) this.setError(null, null)
    } catch (err) {
      this.setError((err as Error).message, key)
    } finally {
      this.busy.delete(key)
    }
  }

  private async scan(kind: 'scan' | 'cached' = 'scan'): Promise<void> {
    const raw = await this.src.request<RawNetwork[]>(kind, 20_000)
    const now = this.now()
    if (kind === 'scan') this.lastFullScanAt = now
    this.tracker.update(raw, now)
    // CoreLocation can report notDetermined to a fresh scanner that already has access; BSSIDs prove it.
    if (raw.some((n) => n.bssid)) this.state.location = 'authorized'
    this.state.lastScanAt = now
    this.refreshNetworks()
    this.addEvents(this.detector.onScan(this.state.networks, now))
    this.queueEmit()
  }

  private async pollConnection(): Promise<void> {
    const raw = await this.src.request<RawConnection>('current', 5000)
    const now = this.now()
    this.rawConn = raw
    this.state.wifiOn = raw.powerOn
    this.state.net = { ...this.state.net, interface: raw.interface }
    const key = raw.powerOn && raw.channel !== null ? `${raw.ssid ?? ''}|${raw.channel}|${raw.band}` : null
    const changed = key !== this.connKey
    if (changed && (key === null || this.connKey === null || raw.ssid !== this.state.connection?.ssid)) this.connectedSince = now
    this.connKey = key
    this.state.connection = toConnection(raw, this.connectedSince)
    this.addEvents(this.detector.onConnection(this.state.connection, now))
    if (this.state.connection && now - this.lastSignalAt >= SIGNAL_EVERY_MS) {
      const sample = { at: now, rssi: this.state.connection.rssi }
      this.lastSignalAt = now
      this.state.signal = [...this.state.signal.filter((s) => now - s.at <= SIGNAL_WINDOW_MS), sample]
      if (now - this.lastSignalPersistAt >= SIGNAL_PERSIST_EVERY_MS) {
        this.lastSignalPersistAt = now
        this.stores.signal.append(sample)
      }
    }
    this.refreshNetworks()
    if (changed) void this.guard('net', () => this.pollNetInfo())
    this.queueEmit()
  }

  private async sweepDevices(): Promise<void> {
    this.state.deviceScan = { ...this.state.deviceScan, running: true }
    this.queueEmit()
    const iface = this.state.net.interface
    try {
      const events = await this.devices.sweep({
        iface,
        ip: this.state.net.ip ?? this.sys.readIPv4(iface),
        netmask: this.sys.readNetmask(iface),
        router: this.state.net.router,
        ownMac: this.sys.readMac(iface),
        bssids: new Set(this.state.networks.flatMap((n) => (n.bssid ? [n.bssid.toLowerCase()] : [])))
      })
      this.addEvents(events)
      this.state.deviceScan = { running: false, lastAt: this.now(), error: null, stats: this.devices.stats }
    } catch (err) {
      this.state.deviceScan = { ...this.state.deviceScan, running: false, error: (err as Error).message }
    }
    this.state.devices = this.devices.list()
    this.queueEmit()
  }

  private async pollThroughput(): Promise<void> {
    const c = await this.sys.readCounters(this.state.net.interface)
    const now = this.now()
    if (!c) return
    const prev = this.counters
    this.counters = { c, at: now }
    if (!prev || now <= prev.at) return
    const secs = (now - prev.at) / 1000
    // Counters reset when the interface restarts; treat a drop as zero traffic, not negative.
    const dRx = Math.max(0, c.rx - prev.c.rx)
    const dTx = Math.max(0, c.tx - prev.c.tx)
    const t = this.state.throughput
    const rxBps = Math.round(dRx / secs)
    const txBps = Math.round(dTx / secs)
    this.state.throughput = {
      rxBps,
      txBps,
      sessionRx: t.sessionRx + dRx,
      sessionTx: t.sessionTx + dTx,
      history: [...t.history, { at: now, rx: rxBps, tx: txBps }].slice(-120)
    }
    this.queueEmit()
  }

  private async pollPing(): Promise<void> {
    const router = this.state.net.router
    const [routerMs, internetMs] = await Promise.all([
      router ? this.sys.ping(router) : Promise.resolve(null),
      this.sys.ping(this.state.settings.pingHost)
    ])
    this.state.ping = { routerMs, internetMs }
    this.queueEmit()
  }

  private async pollNetInfo(): Promise<void> {
    const [route, dns] = await Promise.all([this.sys.readRoute(), this.sys.readDns()])
    const iface = this.state.net.interface
    this.state.net = {
      ...this.state.net,
      ip: this.sys.readIPv4(iface),
      router: route.iface === iface || route.iface === null ? route.gateway : this.state.net.router,
      dns
    }
    this.queueEmit()
  }

  private async pollKnown(): Promise<void> {
    const ssids = await this.src.request<string[]>('known', 5000)
    this.known = new Set(ssids)
    this.refreshNetworks()
  }

  private async pollAuth(): Promise<void> {
    this.setLocation(await this.src.request<LocationAuth>('auth', 5000))
  }

  private async pollPublicIp(): Promise<void> {
    if (!this.state.settings.publicIp) return
    // Await before spreading: a spread taken earlier would undo IP/router updates made meanwhile.
    const publicIp = await this.sys.fetchPublicIp()
    this.state.net = { ...this.state.net, publicIp }
    this.queueEmit()
  }

  private setLocation(status: LocationAuth): void {
    if (status === this.state.location) return
    const gained = status === 'authorized' && this.state.location !== 'unknown'
    this.state.location = status
    // Ids switch from fallback keys to BSSIDs once names are visible, so start the list fresh.
    if (gained) {
      this.tracker.clear()
      void this.guard('scan', () => this.scan())
    }
    this.queueEmit()
  }

  private refreshNetworks(): void {
    this.state.networks = this.tracker.list({ connection: this.rawConn, known: this.known, exponent: this.state.settings.pathLossExponent })
  }

  private addEvents(events: AppEvent[]): void {
    if (!events.length) return
    for (const e of events) {
      this.stores.events.append(e)
      this.emit('app-event', e)
    }
    this.state.events = [...events.reverse(), ...this.state.events].slice(0, MAX_EVENTS)
    this.queueEmit()
  }

  private setError(message: string | null, from: string | null): void {
    this.state.error = message
    this.errorFrom = from
    this.queueEmit()
  }

  private queueEmit(): void {
    if (this.emitQueued) return
    this.emitQueued = true
    setImmediate(() => {
      this.emitQueued = false
      this.emit('state', this.state)
    })
  }
}
