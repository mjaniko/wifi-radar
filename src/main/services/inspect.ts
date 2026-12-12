import { execFile } from 'node:child_process'
import { promises as dns } from 'node:dns'
import { closeSync, existsSync, openSync, readSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import type { ConnectionsReport, Direction, Finding, NetConn, NetProcess, Signer, StartupItem } from '../../shared/types'

const run = promisify(execFile)

export interface RawSocket {
  pid: number
  command: string
  user: string | null
  proto: 'TCP' | 'UDP'
  name: string
  state: string | null
}

/** Parses `lsof -i -n -P -F pcLPnT`: one field per line, p starts a process and f a socket. */
export function parseLsof(text: string): RawSocket[] {
  const out: RawSocket[] = []
  let pid = 0
  let command = ''
  let user: string | null = null
  let cur: Partial<RawSocket> | null = null
  const flush = () => {
    if (cur?.name && cur.proto) out.push({ pid, command, user, proto: cur.proto, name: cur.name, state: cur.state ?? null })
    cur = null
  }
  for (const line of text.split('\n')) {
    const tag = line[0]
    const v = line.slice(1)
    if (tag === 'p') {
      flush()
      pid = Number(v)
    } else if (tag === 'c') command = v
    else if (tag === 'L') user = v
    else if (tag === 'f') {
      flush()
      cur = {}
    } else if (tag === 'P' && cur) cur.proto = v === 'UDP' ? 'UDP' : 'TCP'
    else if (tag === 'n' && cur) cur.name = v
    else if (tag === 'T' && cur && v.startsWith('ST=')) cur.state = v.slice(3)
  }
  flush()
  return out
}

/** Splits "host:port" (IPv6 in brackets) into parts. */
export function splitEndpoint(ep: string): { host: string; port: number | null } {
  const m = ep.match(/^\[?(.*?)\]?:(\d+|\*)$/)
  if (!m) return { host: ep, port: null }
  return { host: m[1]!, port: m[2] === '*' ? null : Number(m[2]) }
}

const LOOPBACK = /^(127\.|::1$|localhost$)/
export const isLoopback = (host: string) => LOOPBACK.test(host)
const ANY = new Set(['*', '0.0.0.0', '::', '[::]'])

export function toConn(s: RawSocket, listenPorts: ReadonlySet<number>): NetConn {
  const [local, remote] = s.name.split('->')
  const l = splitEndpoint(local!)
  let direction: Direction = 'other'
  if (s.state === 'LISTEN') direction = 'listening'
  else if (remote) direction = l.port !== null && listenPorts.has(l.port) ? 'inbound' : 'outbound'
  return { proto: s.proto, local: local!, remote: remote ?? null, remoteHost: null, state: s.state, direction }
}

/** Ports a socket accepts from other devices: listening on all interfaces or a non-loopback address. */
export function exposedPort(s: RawSocket): number | null {
  if (s.state !== 'LISTEN') return null
  const { host, port } = splitEndpoint(s.name)
  return port !== null && (ANY.has(host) || !isLoopback(host)) ? port : null
}

/** `nettop -P -L 1 -x -J bytes_in,bytes_out` lines look like "name.pid,in,out,". */
export function parseNettop(text: string): Map<number, { bytesIn: number; bytesOut: number }> {
  const out = new Map<number, { bytesIn: number; bytesOut: number }>()
  for (const line of text.split('\n')) {
    const m = line.match(/^(.*)\.(\d+),(\d+),(\d+),?$/)
    if (m) out.set(Number(m[2]), { bytesIn: Number(m[3]), bytesOut: Number(m[4]) })
  }
  return out
}

export function parseCodesign(text: string, path: string): Signer {
  if (/not signed at all/i.test(text)) return { kind: 'unsigned', name: null }
  if (/Signature=adhoc/.test(text)) return { kind: 'adhoc', name: null }
  const authority = text.match(/^Authority=(.*)$/m)?.[1] ?? null
  if (authority) {
    const dev = authority.match(/^(?:Developer ID Application|Apple Development|Mac Developer|3rd Party Mac Developer Application|Apple Distribution): (.+?)(?: \([A-Z0-9]+\))?$/)
    if (dev) return { kind: 'developer', name: dev[1]! }
    if (/Apple|Software Signing/.test(authority)) return { kind: 'apple', name: 'Apple' }
    return { kind: 'developer', name: authority }
  }
  // Platform binaries in sealed system folders carry no Authority line.
  if (/^\/(System|usr|bin|sbin)\//.test(path)) return { kind: 'apple', name: 'Apple' }
  return { kind: 'unknown', name: null }
}

/** For an executable inside an .app bundle, the bundle is what carries the signature. */
export function signTarget(path: string): string {
  const m = path.match(/^(.*?\.app)\/Contents\//)
  return m ? m[1]! : path
}

const SUSPICIOUS_DIR = /^\/(private\/)?tmp\/|^\/private\/var\/folders\/|^\/Users\/[^/]+\/(Downloads|Public)\/|\/\.[^/]+\//
export const unusualLocation = (path: string | null) => !!path && SUSPICIOUS_DIR.test(path)

const REMOTE_TOOLS: [RegExp, string][] = [
  [/teamviewer/i, 'TeamViewer'],
  [/anydesk/i, 'AnyDesk'],
  [/rustdesk/i, 'RustDesk'],
  [/splashtop/i, 'Splashtop'],
  [/screenconnect|connectwise/i, 'ConnectWise ScreenConnect'],
  [/logmein/i, 'LogMeIn'],
  [/remoting_host|chrome remote desktop/i, 'Chrome Remote Desktop'],
  [/parsec/i, 'Parsec'],
  [/vnc(server)?\b|realvnc|tigervnc/i, 'VNC']
]
const APPLE_REMOTE: Record<number, string> = { 22: 'Remote Login (SSH)', 5900: 'Screen Sharing', 3283: 'Remote Management' }

export function remoteTool(p: Pick<NetProcess, 'name' | 'path'>): string | null {
  const hay = `${p.name} ${p.path ?? ''}`
  return REMOTE_TOOLS.find(([re]) => re.test(hay))?.[1] ?? null
}

/** Turns what was collected into plain warnings, most serious first. */
export function findingsFor(processes: NetProcess[], startup: StartupItem[], selfPath: string): Finding[] {
  const out: Finding[] = []
  const isSelf = (path: string | null) => !!path && (path.startsWith(selfPath) || path.includes('Wi-Fi Radar'))
  let appleListeners = 0
  for (const p of processes) {
    if (isSelf(p.path)) continue
    const talks = p.conns.some((c) => c.remote && !isLoopback(splitEndpoint(c.remote).host)) || p.exposedPorts.length > 0
    if (!talks) continue
    const where = p.path ?? p.name
    if (p.signer.kind === 'unsigned')
      out.push({ severity: 'poor', title: `Unsigned program using the network: ${p.name}`, detail: `${where} has no code signature, so nobody vouches for who made it. Malware is often unsigned.`, path: p.path })
    else if (p.signer.kind === 'adhoc')
      out.push({ severity: 'fair', title: `Program without a verified developer: ${p.name}`, detail: `${where} is signed only locally (ad hoc). Common for tools you built yourself; unusual for downloaded apps.`, path: p.path })
    // A verified developer signature in a hidden folder is normal for CLI tools; unsigned code there is the classic RAT pattern.
    if (unusualLocation(p.path) && p.signer.kind !== 'developer' && p.signer.kind !== 'apple')
      out.push({ severity: 'poor', title: `Program running from an unusual folder: ${p.name}`, detail: `${where} runs from a temporary, Downloads or hidden folder, where malware likes to hide.`, path: p.path })
    const tool = remoteTool(p)
    if (tool) out.push({ severity: 'fair', title: `Remote-access software is running: ${tool}`, detail: `${p.name} lets someone control this Mac remotely. Fine if you installed it and know who connects; remove it if you don’t.`, path: p.path })
    for (const port of p.exposedPorts) {
      if (APPLE_REMOTE[port] && p.signer.kind === 'apple')
        out.push({ severity: 'fair', title: `${APPLE_REMOTE[port]} is turned on`, detail: `Other devices can connect to this Mac on port ${port}. Turn it off in System Settings › General › Sharing if you don’t use it.`, path: null })
      else if (p.signer.kind === 'apple') appleListeners++
      else out.push({ severity: 'fair', title: `${p.name} accepts connections from your network`, detail: `It listens on port ${port}, so other devices on your network can connect to it. Expected for apps like Docker or file sharing.`, path: p.path })
    }
  }
  for (const s of startup) {
    if (!s.program) continue
    if (!existsSync(s.program)) {
      out.push({ severity: 'info', title: `Login item points to a missing program: ${s.label}`, detail: `${s.file} starts ${s.program}, which no longer exists. Usually left over from an uninstalled app.`, path: s.file })
      continue
    }
    if (s.signer.kind === 'unsigned' || unusualLocation(s.program))
      out.push({ severity: 'poor', title: `Suspicious program starts automatically: ${s.label}`, detail: `${s.program} launches at ${s.scope === 'user' ? 'login' : 'startup'} and is ${s.signer.kind === 'unsigned' ? 'unsigned' : 'in an unusual folder'}. This is how many RATs stay installed.`, path: s.file })
    else if (s.signer.kind === 'adhoc')
      out.push({ severity: 'fair', title: `Program without a verified developer starts automatically: ${s.label}`, detail: `${s.program} launches automatically and is signed only locally.`, path: s.file })
    else if (s.signer.kind === 'script')
      out.push({ severity: 'fair', title: `A script starts automatically: ${s.label}`, detail: `${s.program} runs at ${s.scope === 'user' ? 'login' : 'startup'}. Scripts can’t be signed, so check you recognise the app it belongs to.`, path: s.file })
  }
  if (appleListeners) out.push({ severity: 'info', title: `${appleListeners} Apple service${appleListeners === 1 ? '' : 's'} accept local network connections`, detail: 'Normal for AirPlay, AirDrop and Handoff.', path: null })
  const rank = { poor: 0, fair: 1, info: 2 }
  return out.sort((a, b) => rank[a.severity] - rank[b.severity])
}

const signerCache = new Map<string, Signer>()

/** Scripts (#!) can't carry a code signature, so "unsigned" would mislead. */
function isScript(path: string): boolean {
  try {
    const fd = openSync(path, 'r')
    const buf = Buffer.alloc(2)
    readSync(fd, buf, 0, 2, 0)
    closeSync(fd)
    return buf.toString() === '#!'
  } catch {
    return false
  }
}

async function signerFor(path: string | null): Promise<Signer> {
  if (!path || !path.startsWith('/')) return { kind: 'unknown', name: null }
  const target = signTarget(path)
  const hit = signerCache.get(target)
  if (hit) return hit
  if (target === path && isScript(path)) {
    signerCache.set(path, { kind: 'script', name: null })
    return signerCache.get(path)!
  }
  let signer: Signer
  try {
    const { stderr } = await run('codesign', ['-dv', '--verbose=2', target], { timeout: 5000 })
    signer = parseCodesign(stderr, target)
  } catch (err) {
    signer = parseCodesign(String((err as { stderr?: string }).stderr ?? ''), target)
  }
  signerCache.set(target, signer)
  return signer
}

const hostCache = new Map<string, string | null>()

async function reverse(ip: string): Promise<string | null> {
  if (hostCache.has(ip)) return hostCache.get(ip)!
  const timeout = new Promise<null>((r) => setTimeout(() => r(null), 1500))
  const name = await Promise.race([dns.reverse(ip).then((n) => n[0] ?? null, () => null), timeout])
  hostCache.set(ip, name)
  return name
}

async function readStartup(): Promise<StartupItem[]> {
  const dirs: [string, StartupItem['scope']][] = [
    [join(homedir(), 'Library/LaunchAgents'), 'user'],
    ['/Library/LaunchAgents', 'all users'],
    ['/Library/LaunchDaemons', 'system']
  ]
  const items: StartupItem[] = []
  for (const [dir, scope] of dirs) {
    let files: string[]
    try {
      files = readdirSync(dir).filter((f) => f.endsWith('.plist'))
    } catch {
      continue
    }
    for (const f of files) {
      const file = join(dir, f)
      let program: string | null = null
      try {
        const { stdout } = await run('plutil', ['-convert', 'json', '-o', '-', file], { timeout: 3000 })
        const plist = JSON.parse(stdout) as { Program?: string; ProgramArguments?: string[] }
        program = plist.Program ?? plist.ProgramArguments?.[0] ?? null
      } catch {
        // Unreadable plists are reported without a program.
      }
      items.push({ label: f.replace(/\.plist$/, ''), file, scope, program, signer: program && existsSync(program) ? await signerFor(program) : { kind: 'unknown', name: null } })
    }
  }
  return items
}

export async function inspectConnections(selfPath: string): Promise<ConnectionsReport> {
  const [lsof, nettop, startup] = await Promise.all([
    run('lsof', ['-i', '-n', '-P', '-F', 'pcLPnT'], { timeout: 15_000, maxBuffer: 16 * 1024 * 1024 }).then((r) => r.stdout, (e: { stdout?: string }) => e.stdout ?? ''),
    run('nettop', ['-P', '-L', '1', '-n', '-x', '-J', 'bytes_in,bytes_out'], { timeout: 10_000 }).then((r) => r.stdout, () => ''),
    readStartup()
  ])
  const sockets = parseLsof(lsof)
  const traffic = parseNettop(nettop)
  const pids = [...new Set(sockets.map((s) => s.pid))]
  const paths = new Map<number, string>()
  if (pids.length) {
    const { stdout } = await run('ps', ['-p', pids.join(','), '-o', 'pid=,comm='], { timeout: 5000 }).catch(() => ({ stdout: '' }))
    for (const line of stdout.split('\n')) {
      const m = line.trim().match(/^(\d+)\s+(.*)$/)
      if (m) paths.set(Number(m[1]), m[2]!)
    }
    // ps reports argv[0], which can be a bare name; the mapped executable ("txt") is the real path.
    const bare = [...paths].filter(([, p]) => !p.startsWith('/')).map(([pid]) => pid)
    if (bare.length) {
      const { stdout: txt } = await run('lsof', ['-a', '-p', bare.join(','), '-d', 'txt', '-F', 'pn'], { timeout: 5000 }).catch((e: { stdout?: string }) => ({ stdout: e.stdout ?? '' }))
      let pid = 0
      for (const line of txt.split('\n')) {
        if (line[0] === 'p') pid = Number(line.slice(1))
        else if (line[0] === 'n' && pid && !paths.get(pid)!.startsWith('/')) paths.set(pid, line.slice(1))
      }
    }
  }

  const byPid = new Map<number, RawSocket[]>()
  for (const s of sockets) byPid.set(s.pid, [...(byPid.get(s.pid) ?? []), s])
  const processes: NetProcess[] = await Promise.all(
    [...byPid].map(async ([pid, socks]) => {
      const listen = new Set(socks.filter((s) => s.state === 'LISTEN').map((s) => splitEndpoint(s.name).port).filter((p): p is number => p !== null))
      const path = paths.get(pid) ?? null
      const t = traffic.get(pid)
      // Purely local sockets (both ends on this Mac) are inter-process plumbing, not network use.
      const conns = socks.map((s) => toConn(s, listen)).filter((c) => !(c.remote && isLoopback(splitEndpoint(c.remote).host)) && !(c.direction === 'listening' && isLoopback(splitEndpoint(c.local).host)))
      return {
        pid,
        name: path && !/^[\d.]+$/.test(path.split('/').pop()!) ? path.split('/').pop()! : socks[0]!.command,
        path,
        user: socks[0]!.user,
        signer: await signerFor(path),
        bytesIn: t?.bytesIn ?? null,
        bytesOut: t?.bytesOut ?? null,
        conns,
        exposedPorts: [...new Set(socks.map(exposedPort).filter((p): p is number => p !== null))]
      }
    })
  )
  const visible = processes.filter((p) => p.conns.length > 0)

  const remotes = [...new Set(visible.flatMap((p) => p.conns.map((c) => (c.remote ? splitEndpoint(c.remote).host : null))).filter((h): h is string => !!h))].slice(0, 60)
  const names = new Map(await Promise.all(remotes.map(async (ip) => [ip, await reverse(ip)] as const)))
  for (const p of visible) for (const c of p.conns) if (c.remote) c.remoteHost = names.get(splitEndpoint(c.remote).host) ?? null

  visible.sort((a, b) => (b.bytesIn ?? 0) + (b.bytesOut ?? 0) - ((a.bytesIn ?? 0) + (a.bytesOut ?? 0)))
  return {
    at: Date.now(),
    processes: visible,
    startup,
    findings: findingsFor(visible, startup, selfPath),
    partial: typeof process.getuid === 'function' ? process.getuid() !== 0 : true
  }
}
