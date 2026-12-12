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
    rpm: rpm === null ? null : Math.round(rpm),
    server: typeof d.test_endpoint === 'string' ? d.test_endpoint : null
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

export interface JoinError {
  message: string
  needsPassword: boolean
}

const WRONG_PASSWORD = new Set([-3912, -3924, -3925])

/** Turns the scanner's "JOIN|code|needsPassword|text" errors into something a person can act on. */
export function parseJoinError(raw: string, ssid: string): JoinError {
  const m = raw.match(/^JOIN\|(-?\d+)\|([01])\|(.*)$/s)
  if (!m) return { message: `Couldn’t join ${ssid}: ${raw}`, needsPassword: false }
  const code = Number(m[1])
  const needsPassword = m[2] === '1'
  const text = m[3]!
  if (text === 'not-found') return { message: `${ssid} isn’t in range right now.`, needsPassword: false }
  if (text === 'no-saved-password') return { message: `macOS didn’t share the saved password for ${ssid}. Type it below to connect.`, needsPassword: true }
  if (WRONG_PASSWORD.has(code)) return { message: `Wrong password for ${ssid}. Check it and try again.`, needsPassword: true }
  if (code === -3930) return { message: 'macOS didn’t allow switching networks. It may require an administrator to change Wi-Fi networks.', needsPassword: false }
  if (code === -3905 || code === -3909 || code === -3913) return { message: `${ssid} didn’t accept the connection (macOS error ${code}). Move closer or try again.`, needsPassword: false }
  if (code === -3900 && needsPassword) return { message: `macOS rejected the request for ${ssid} (error −3900). Type the password below to try again.`, needsPassword: true }
  return { message: `Couldn’t join ${ssid}: ${text} (macOS error ${code}).`, needsPassword }
}
