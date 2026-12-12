import { classifySecurity } from '../../shared/security'
import { bandFromChannel, estimateDistance } from '../../shared/signal'
import type { Network, RawConnection, RawNetwork } from '../../shared/types'

const ALPHA = 0.4
// Full scans can be a minute or more apart, so a network stays listed for a few of them.
const EXPIRE_MS = 150_000
const UNKNOWN_NOISE = -95

interface Entry {
  net: Omit<Network, 'status' | 'distanceM' | 'rssi'>
  smooth: number
}

export interface TrackContext {
  connection: RawConnection | null
  known: ReadonlySet<string>
  exponent: number
}

/** Without Location access macOS hides BSSIDs, so fall back to a key built from what is visible. */
export function networkIds(raw: readonly RawNetwork[]): string[] {
  const seen = new Map<string, number>()
  const order = raw.map((r, i) => ({ r, i })).sort((a, b) => b.r.rssi - a.r.rssi)
  const ids: string[] = new Array(raw.length)
  for (const { r, i } of order) {
    const band = r.band ?? bandFromChannel(r.channel)
    const base = r.bssid ?? `${band}/${r.channel}/${r.width}/${r.ssid ?? ''}/${r.security.join('+')}`
    const n = (seen.get(base) ?? 0) + 1
    seen.set(base, n)
    ids[i] = n === 1 ? base : `${base}#${n}`
  }
  return ids
}

export function matchConnected(nets: readonly Pick<Network, 'id' | 'bssid' | 'ssid' | 'channel' | 'band' | 'rssi'>[], conn: RawConnection | null): string | null {
  if (!conn || conn.channel === null) return null
  if (conn.bssid) {
    const bssid = conn.bssid.toLowerCase()
    const hit = nets.find((n) => n.bssid?.toLowerCase() === bssid)
    if (hit) return hit.id
  }
  const sameChannel = nets.filter((n) => n.channel === conn.channel && (!conn.band || n.band === conn.band))
  if (conn.ssid) {
    const hit = sameChannel.find((n) => n.ssid === conn.ssid) ?? nets.find((n) => n.ssid === conn.ssid)
    if (hit) return hit.id
  }
  if (!sameChannel.length) return null
  return sameChannel.reduce((a, b) => (Math.abs(b.rssi - conn.rssi) < Math.abs(a.rssi - conn.rssi) ? b : a)).id
}

export class NetworkTracker {
  private entries = new Map<string, Entry>()

  update(raw: readonly RawNetwork[], now: number): void {
    const ids = networkIds(raw)
    raw.forEach((r, i) => {
      const id = ids[i]!
      const prev = this.entries.get(id)
      const smooth = prev ? prev.smooth + ALPHA * (r.rssi - prev.smooth) : r.rssi
      this.entries.set(id, {
        smooth,
        net: {
          id,
          ssid: r.ssid,
          bssid: r.bssid,
          noise: r.noise || prev?.net.noise || UNKNOWN_NOISE,
          channel: r.channel,
          band: r.band ?? bandFromChannel(r.channel),
          width: r.width,
          security: classifySecurity(r.security),
          firstSeen: prev?.net.firstSeen ?? now,
          lastSeen: now
        }
      })
    })
    for (const [id, e] of this.entries) if (now - e.net.lastSeen > EXPIRE_MS) this.entries.delete(id)
  }

  list(ctx: TrackContext): Network[] {
    const base = [...this.entries.values()].map((e) => ({ ...e.net, rssi: Math.round(e.smooth) }))
    const connectedId = matchConnected(base, ctx.connection)
    return base
      .map((n): Network => {
        const status = n.id === connectedId ? 'connected' : n.ssid && ctx.known.has(n.ssid) ? 'saved' : 'new'
        const rssi = status === 'connected' && ctx.connection ? ctx.connection.rssi : n.rssi
        return { ...n, rssi, status, distanceM: estimateDistance(rssi, n.band, ctx.exponent) }
      })
      .sort((a, b) => Number(b.status === 'connected') - Number(a.status === 'connected') || b.rssi - a.rssi)
  }

  clear(): void {
    this.entries.clear()
  }
}
