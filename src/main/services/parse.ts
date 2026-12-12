import type { SpeedResult } from '../../shared/types'

export interface Counters {
  rx: number
  tx: number
}

/** Byte counters from `netstat -ibn`, read from the interface's <Link#> row. */
export function parseNetstat(text: string, iface: string): Counters | null {
  for (const line of text.split('\n')) {
    const cols = line.trim().split(/\s+/)
    if (cols[0] !== iface || !cols[2]?.startsWith('<Link#')) continue
    // Counted from the end because the Address column is empty for some interfaces.
    const rx = Number(cols[cols.length - 5])
    const tx = Number(cols[cols.length - 2])
    if (Number.isFinite(rx) && Number.isFinite(tx)) return { rx, tx }
  }
  return null
}

export function parseRoute(text: string): { gateway: string | null; iface: string | null } {
  const field = (name: string) => text.match(new RegExp(`^\\s*${name}:\\s*(\\S+)`, 'm'))?.[1] ?? null
  return { gateway: field('gateway'), iface: field('interface') }
}

export function parseScutilDns(text: string): string[] {
  const servers = [...text.matchAll(/nameserver\[\d+\]\s*:\s*(\S+)/g)].map((m) => m[1]!)
  return [...new Set(servers)]
}

export function parsePing(text: string): number | null {
  const m = text.match(/time[=<]([\d.]+)\s*ms/)
  return m ? Math.round(Number(m[1]) * 10) / 10 : null
}

const mbps = (bps: unknown) => (typeof bps === 'number' ? Math.round(bps / 1e5) / 10 : 0)
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null)

export function parseNetworkQuality(json: string, at: number): SpeedResult {
  const d = JSON.parse(json) as Record<string, unknown>
  if (typeof d.dl_throughput !== 'number') throw new Error(String(d.error_description ?? 'networkQuality returned no result'))
  const dl = num(d.dl_responsiveness)
  const ul = num(d.ul_responsiveness)
  const rpm = num(d.responsiveness) ?? (dl !== null && ul !== null ? (dl + ul) / 2 : (dl ?? ul))
  const rtt = num(d.base_rtt)
  return {
    at,
    downMbps: mbps(d.dl_throughput),
    upMbps: mbps(d.ul_throughput),
    idleLatencyMs: rtt === null ? null : Math.round(rtt),
    rpm: rpm === null ? null : Math.round(rpm)
  }
}

export type HelperMessage =
  | { kind: 'reply'; id: number; ok: true; data: unknown }
  | { kind: 'reply'; id: number; ok: false; error: string }
  | { kind: 'event'; event: string; payload: Record<string, unknown> }

export function parseHelperLine(line: string): HelperMessage | null {
  let msg: Record<string, unknown>
  try {
    msg = JSON.parse(line) as Record<string, unknown>
  } catch {
    return null
  }
  if (typeof msg.event === 'string') return { kind: 'event', event: msg.event, payload: msg }
  if (typeof msg.id !== 'number') return null
  if (msg.ok === true) return { kind: 'reply', id: msg.id, ok: true, data: msg.data }
  return { kind: 'reply', id: msg.id, ok: false, error: String(msg.error ?? 'helper error') }
}

/** networksetup exits 0 even on failure, so the outcome is in its text; null means it joined. */
export function parseJoinOutput(text: string): string | null {
  const t = text.trim()
  if (!t) return null
  if (/could not find network/i.test(t)) return 'Network not found; it may be out of range'
  if (/-3905|-3906|password|auth/i.test(t)) return 'Wrong password, or the network refused the connection'
  if (/failed|error/i.test(t)) return 'macOS could not join the network'
  return null
}
