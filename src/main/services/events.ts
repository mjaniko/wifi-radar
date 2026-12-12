import { CALL_DBM } from '../../shared/levels'
import type { AppEvent, Connection, Network } from '../../shared/types'

const NEW_AFTER_MS = 10 * 60_000
const DIP_DBM = CALL_DBM
const DIP_MIN_MS = 10_000

const label = (n: Pick<Network, 'ssid' | 'band' | 'channel'>) => n.ssid ?? `a hidden network on ${n.band} GHz channel ${n.channel}`

export class EventDetector {
  private seen = new Map<string, number>()
  private warned: Set<string>
  private scans = 0
  private prev: Pick<Connection, 'ssid' | 'bssid' | 'channel' | 'band'> | null | undefined
  private dip: { start: number; min: number } | null = null

  /** Ids already warned about recently, so a restart doesn't repeat the same warnings. */
  constructor(alreadyWarned: Iterable<string> = []) {
    this.warned = new Set(alreadyWarned)
  }

  onScan(nets: readonly Network[], now: number): AppEvent[] {
    const out: AppEvent[] = []
    const baseline = this.scans++ < 2
    for (const n of nets) {
      const last = this.seen.get(n.id)
      this.seen.set(n.id, now)
      // Only stable ids (name or BSSID visible) are worth announcing; others reshuffle between scans.
      const stable = n.ssid !== null || n.bssid !== null
      if (!baseline && stable && (last === undefined || now - last > NEW_AFTER_MS)) {
        out.push({ at: now, kind: 'new-network', text: `New network nearby: ${label(n)}`, warn: false, ref: n.id })
      }
      if (n.security.unsecured && stable && !this.warned.has(n.id)) {
        this.warned.add(n.id)
        out.push({ at: now, kind: 'unsecured-nearby', text: `Unsecured network nearby: ${label(n)} (${n.security.label})`, warn: true, ref: n.id })
      }
    }
    return out
  }

  onConnection(conn: Connection | null, now: number): AppEvent[] {
    const out: AppEvent[] = []
    const prev = this.prev
    const name = (c: Pick<Connection, 'ssid'>) => c.ssid ?? 'a network'
    if (prev !== undefined) {
      if (!prev && conn) out.push({ at: now, kind: 'connect', text: `Connected to ${name(conn)}`, warn: conn.security?.unsecured ?? false })
      else if (prev && !conn) out.push({ at: now, kind: 'disconnect', text: `Disconnected from ${name(prev)}`, warn: true })
      else if (prev && conn) {
        if (prev.ssid !== conn.ssid) out.push({ at: now, kind: 'connect', text: `Switched to ${name(conn)}`, warn: conn.security?.unsecured ?? false })
        else if (prev.bssid && conn.bssid && prev.bssid !== conn.bssid)
          out.push({ at: now, kind: 'roam', text: `Roamed to access point ${conn.bssid} (${conn.band} GHz)`, warn: false })
        else if (!conn.bssid && prev.channel !== conn.channel)
          out.push({ at: now, kind: 'roam', text: `Moved to channel ${conn.channel} (${conn.band} GHz)`, warn: false })
      }
    }
    this.prev = conn && { ssid: conn.ssid, bssid: conn.bssid, channel: conn.channel, band: conn.band }

    if (conn && conn.rssi < DIP_DBM) {
      this.dip = this.dip ? { ...this.dip, min: Math.min(this.dip.min, conn.rssi) } : { start: now, min: conn.rssi }
    } else if (this.dip) {
      const ms = now - this.dip.start
      if (conn && ms >= DIP_MIN_MS) {
        out.push({ at: now, kind: 'signal-dip', text: `Signal dipped to ${this.dip.min} dBm for ${Math.round(ms / 1000)} s`, warn: false })
      }
      this.dip = null
    }
    return out
  }
}
