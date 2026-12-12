import type { Band, Network } from '../../shared/types'

/** CSS colours for DOM and SVG styles; canvas code resolves the token names through theme.token(). */
export const BAND_TOKEN: Record<Band, string> = { '2.4': 'band-24', '5': 'band-5', '6': 'band-6' }
export const BAND_COLOR: Record<Band, string> = { '2.4': 'var(--band-24)', '5': 'var(--band-5)', '6': 'var(--band-6)' }
export const COLORS = {
  good: 'var(--good)',
  fair: 'var(--fair)',
  poor: 'var(--poor)',
  accent: 'var(--accent)',
  signal: 'var(--signal)',
  label: 'var(--label)',
  label2: 'var(--label-2)',
  label3: 'var(--label-3)'
}

export const dbm = (v: number) => (v < 0 ? `−${Math.abs(v)}` : String(v))

export function rate(bytesPerSec: number): string {
  if (bytesPerSec < 1000) return `${Math.round(bytesPerSec)} B/s`
  if (bytesPerSec < 1e6) return `${Math.round(bytesPerSec / 1000)} KB/s`
  return `${(bytesPerSec / 1e6).toFixed(1)} MB/s`
}

export function clock(at: number): string {
  return new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

export function dayTime(at: number, now = Date.now()): string {
  const d = new Date(at)
  const today = new Date(now)
  if (d.toDateString() === today.toDateString()) return clock(at)
  const yest = new Date(now - 86_400_000)
  if (d.toDateString() === yest.toDateString()) return `Yesterday ${clock(at)}`
  return d.toLocaleDateString([], { weekday: 'short' }) + ' ' + clock(at)
}

export function ago(at: number | null, now: number): string {
  if (!at) return 'Waiting for first scan'
  const s = Math.max(0, Math.round((now - at) / 1000))
  if (s < 2) return 'Updated just now'
  if (s < 90) return `Updated ${s} s ago`
  return `Updated ${Math.round(s / 60)} min ago`
}

export function duration(ms: number): string {
  const m = Math.floor(ms / 60_000)
  if (m < 1) return 'under a minute'
  if (m < 60) return `${m} min`
  return `${Math.floor(m / 60)} h ${m % 60} min`
}

/** Names are hidden by macOS until Location is allowed, so say which kind of "no name" it is. */
export function networkName(n: Pick<Network, 'ssid' | 'band' | 'channel'>, namesVisible: boolean): { text: string; hidden: boolean } {
  if (n.ssid) return { text: n.ssid, hidden: false }
  if (!namesVisible) return { text: `${n.band} GHz · ch ${n.channel}`, hidden: true }
  return { text: 'Hidden network', hidden: true }
}

export function statusLine(n: Network, namesVisible: boolean): string {
  if (n.status === 'connected') return 'Connected'
  if (n.security.unsecured) return `${n.security.label} · unsecured`
  if (!n.ssid) return namesVisible ? 'SSID hidden' : 'Name hidden by macOS'
  return n.status === 'saved' ? 'Saved' : 'New'
}
