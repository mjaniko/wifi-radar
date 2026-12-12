import type { AppEvent, Device, DeviceRole, SweepStats } from '../../shared/types'
import type { JsonFile } from './store'

export interface ArpEntry {
  ip: string
  mac: string
}

const MAC_RE = /^([0-9a-f]{2}:){5}[0-9a-f]{2}$/

/** macOS prints MAC octets without leading zeros ("a8:6e:84:40:ea:f"). */
export function normalizeMac(raw: string): string {
  return raw
    .toLowerCase()
    .split(':')
    .map((p) => p.padStart(2, '0'))
    .join(':')
}

export function parseArp(text: string, iface?: string): ArpEntry[] {
  const out: ArpEntry[] = []
  for (const line of text.split('\n')) {
    const m = line.match(/\((\d+\.\d+\.\d+\.\d+)\) at ([0-9a-f:]+) on (\S+)/i)
    if (!m || (iface && m[3] !== iface)) continue
    const mac = normalizeMac(m[2]!)
    // Skip broadcast and multicast entries; only real devices remain.
    if (!MAC_RE.test(mac) || mac === 'ff:ff:ff:ff:ff:ff' || parseInt(mac.slice(0, 2), 16) & 1) continue
    out.push({ ip: m[1]!, mac })
  }
  return out
}

const toInt = (ip: string) => ip.split('.').reduce((n, o) => (n << 8) + Number(o), 0) >>> 0
const toIp = (n: number) => [24, 16, 8, 0].map((s) => (n >>> s) & 255).join('.')

/** Host addresses in the subnet; empty for anything larger than a /22 so a sweep stays quick. */
export function subnetHosts(ip: string, netmask: string): string[] {
  const mask = toInt(netmask)
  const size = (~mask >>> 0) + 1
  if (size < 4 || size > 1024) return []
  const network = (toInt(ip) & mask) >>> 0
  return Array.from({ length: size - 2 }, (_, i) => toIp(network + i + 1))
}

export const isPrivateMac = (mac: string) => (parseInt(mac.slice(0, 2), 16) & 2) !== 0

export function cleanHostname(name: string | null, ip: string): string | null {
  if (!name || name === ip) return null
  const short = name.replace(/\.$/, '').replace(/\.(local|lan|home|localdomain|home\.arpa)$/i, '')
  return short && !/^\d+\.\d+\.\d+\.\d+$/.test(short) ? short : null
}

export const compareIp = (a: string, b: string) => toInt(a) - toInt(b)

export async function mapLimit<T, R>(items: readonly T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length)
  let next = 0
  const worker = async () => {
    while (next < items.length) {
      const i = next++
      out[i] = await fn(items[i]!)
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
  return out
}

export interface StoredDevice {
  id: string
  mac: string | null
  ip: string
  hostname: string | null
  hostnameAt: number
  nickname: string | null
  firstSeen: number
  lastSeen: number
  lastReplyAt: number
}

export interface DeviceSystem {
  readArp(): Promise<string>
  pingOnce(ip: string): Promise<boolean>
  lookupHostname(ip: string): Promise<string | null>
}

export interface SweepContext {
  iface: string
  ip: string | null
  netmask: string | null
  router: string | null
  /** This Mac's own hardware address, which never needs the neighbour table. */
  ownMac?: string | null
  /** BSSIDs seen in Wi-Fi scans, to recognise access points on the wired side. */
  bssids: ReadonlySet<string>
}

const KEEP_MS = 30 * 86_400_000
const NAME_TTL_MS = 30 * 60_000

/** Finds devices on the local subnet: ping sweep, then the ARP table, then name lookups. */
export class DeviceTracker {
  private devices = new Map<string, StoredDevice>()
  private baseline: boolean
  private lastSweepAt = 0
  private ctx: SweepContext | null = null
  stats: SweepStats | null = null

  constructor(
    private readonly sys: DeviceSystem,
    private readonly store: JsonFile<StoredDevice[]>,
    private readonly now: () => number
  ) {
    const now0 = now()
    for (const raw of store.readArray<StoredDevice>()) {
      const d = { ...raw, id: raw.id ?? raw.mac ?? '' }
      if (d.id && now0 - d.lastSeen < KEEP_MS) this.devices.set(d.id, d)
    }
    // With nothing remembered, the first sweep only learns what is already there.
    this.baseline = this.devices.size === 0
  }

  async sweep(ctx: SweepContext): Promise<AppEvent[]> {
    this.ctx = ctx
    if (!ctx.ip || !ctx.netmask) throw new Error('Not connected to a local network')
    const hosts = subnetHosts(ctx.ip, ctx.netmask).filter((h) => h !== ctx.ip)
    const replies = await mapLimit(hosts, 64, (h) => this.sys.pingOnce(h))
    const replied = new Set(hosts.filter((_, i) => replies[i]))
    const now = this.now()
    const events: AppEvent[] = []
    const fresh: StoredDevice[] = []

    const arp = parseArp(await this.sys.readArp(), ctx.iface)
    this.stats = { checked: hosts.length, answered: replied.size, arpEntries: arp.length }
    // macOS can hide the neighbour table from an app; then devices are known by IP alone.
    const entries: { ip: string; mac: string | null }[] = arp.length ? arp : [...replied, ctx.ip].map((ip) => ({ ip, mac: ip === ctx.ip ? (ctx.ownMac ?? null) : null }))
    for (const { ip, mac } of entries) {
      const id = mac ?? `ip:${ip}`
      const byIp = mac ? this.devices.get(`ip:${ip}`) : undefined
      if (byIp) this.devices.delete(byIp.id)
      const prev = this.devices.get(id) ?? (byIp && { ...byIp, id, mac })
      const answered = replied.has(ip) || ip === ctx.ip
      const d: StoredDevice = prev
        ? { ...prev, ip, lastSeen: now, lastReplyAt: answered ? now : prev.lastReplyAt }
        : { id, mac, ip, hostname: null, hostnameAt: 0, nickname: null, firstSeen: now, lastSeen: now, lastReplyAt: answered ? now : 0 }
      this.devices.set(id, d)
      if (!prev) fresh.push(d)
    }

    const stale = [...this.devices.values()].filter((d) => d.lastSeen === now && (d.hostnameAt === 0 || now - d.hostnameAt > NAME_TTL_MS))
    await mapLimit(stale, 8, async (d) => {
      d.hostname = cleanHostname(await this.sys.lookupHostname(d.ip), d.ip) ?? d.hostname
      d.hostnameAt = now
    })

    if (!this.baseline) {
      for (const d of fresh) {
        if (d.ip === ctx.ip) continue
        events.push({ at: now, kind: 'new-device', text: `New device joined: ${d.hostname ?? d.ip}${d.mac ? ` (${d.mac})` : ''}`, warn: false, ref: d.id })
      }
    }
    this.baseline = false
    this.lastSweepAt = now
    this.save()
    return events
  }

  rename(id: string, nickname: string): void {
    const d = this.devices.get(id)
    if (!d) return
    d.nickname = nickname.trim().slice(0, 40) || null
    this.save()
  }

  forget(id: string): void {
    this.devices.delete(id)
    this.save()
  }

  list(): Device[] {
    const ctx = this.ctx
    const role = (d: StoredDevice): DeviceRole | null =>
      d.ip === ctx?.ip ? 'this-mac' : d.ip === ctx?.router ? 'router' : d.mac && ctx?.bssids.has(d.mac) ? 'access-point' : null
    const order = { router: 0, 'access-point': 1, 'this-mac': 2 } as const
    const presence = (d: StoredDevice): Device['presence'] =>
      d.lastSeen !== this.lastSweepAt ? 'offline' : d.lastReplyAt === this.lastSweepAt ? 'online' : 'idle'
    const rank = { online: 0, idle: 1, offline: 2 } as const
    return [...this.devices.values()]
      .map((d): Device => ({
        id: d.id,
        mac: d.mac,
        ip: d.ip,
        hostname: d.hostname,
        nickname: d.nickname,
        role: role(d),
        privateAddress: d.mac !== null && isPrivateMac(d.mac),
        presence: presence(d),
        firstSeen: d.firstSeen,
        lastSeen: d.lastSeen
      }))
      .sort((a, b) => rank[a.presence] - rank[b.presence] || (a.role ? order[a.role] : 9) - (b.role ? order[b.role] : 9) || compareIp(a.ip, b.ip))
  }

  private save(): void {
    this.store.write([...this.devices.values()])
  }
}
