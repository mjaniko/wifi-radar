import { execFile } from 'node:child_process'
import { networkInterfaces } from 'node:os'
import { promisify } from 'node:util'
import type { SpeedResult } from '../../shared/types'
import { parseNetstat, parseNetworkQuality, parsePing, parseRoute, parseScutilDns, type Counters } from './parse'

const run = promisify(execFile)

export async function readCounters(iface: string): Promise<Counters | null> {
  const { stdout } = await run('netstat', ['-ibn'], { timeout: 5000 })
  return parseNetstat(stdout, iface)
}

export async function readRoute(): Promise<{ gateway: string | null; iface: string | null }> {
  try {
    const { stdout } = await run('route', ['-n', 'get', 'default'], { timeout: 5000 })
    return parseRoute(stdout)
  } catch {
    return { gateway: null, iface: null }
  }
}

export async function readDns(): Promise<string[]> {
  try {
    const { stdout } = await run('scutil', ['--dns'], { timeout: 5000 })
    return parseScutilDns(stdout)
  } catch {
    return []
  }
}

export function readIPv4(iface: string): string | null {
  return networkInterfaces()[iface]?.find((a) => a.family === 'IPv4' && !a.internal)?.address ?? null
}

export async function ping(host: string): Promise<number | null> {
  try {
    const { stdout } = await run('ping', ['-c', '1', '-t', '2', '--', host], { timeout: 4000 })
    return parsePing(stdout)
  } catch {
    return null
  }
}

export async function runNetworkQuality(): Promise<SpeedResult> {
  const { stdout } = await run('networkQuality', ['-c'], { timeout: 120_000, maxBuffer: 32 * 1024 * 1024 })
  return parseNetworkQuality(stdout, Date.now())
}

export async function fetchPublicIp(): Promise<string | null> {
  try {
    const res = await fetch('https://api.ipify.org', { signal: AbortSignal.timeout(5000) })
    const text = (await res.text()).trim()
    return /^[\d.:a-fA-F]+$/.test(text) ? text : null
  } catch {
    return null
  }
}
