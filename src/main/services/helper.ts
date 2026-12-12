import { spawn } from 'node:child_process'
import { EventEmitter } from 'node:events'
import { rmSync } from 'node:fs'
import { createServer, type Server, type Socket } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseHelperLine } from './parse'

export interface WifiSource extends EventEmitter {
  readonly kind: 'helper' | 'mock'
  start(): void
  stop(): void
  request<T>(cmd: string, timeoutMs?: number, args?: Record<string, unknown>): Promise<T>
}

interface Pending {
  resolve: (v: unknown) => void
  reject: (e: Error) => void
  timer: NodeJS.Timeout
}

interface Channel {
  write(line: string): void
  close(): void
}

/**
 * Talks to the Swift helper over JSON lines and restarts it with backoff if it goes away.
 * Given an .app path it launches the helper through LaunchServices and talks over a Unix
 * socket, because only a launched app (not a child process) gets its own Location grant.
 */
export class HelperClient extends EventEmitter implements WifiSource {
  readonly kind = 'helper'
  private channel: Channel | null = null
  private server: Server | null = null
  private socket: Socket | null = null
  private pending = new Map<number, Pending>()
  private nextId = 1
  private buffer = ''
  private stopped = false
  private failures = 0
  private readonly socketPath = join(tmpdir(), `wifi-radar-${process.pid}.sock`)

  constructor(private readonly helper: string) {
    super()
  }

  start(): void {
    this.stopped = false
    if (this.helper.endsWith('.app')) this.startApp()
    else this.startChild()
  }

  stop(): void {
    this.stopped = true
    this.channel?.close()
    this.server?.close()
    this.server = null
    rmSync(this.socketPath, { force: true })
    this.failAll(new Error('Wi-Fi helper stopped'))
  }

  request<T>(cmd: string, timeoutMs = 15_000, args?: Record<string, unknown>): Promise<T> {
    const channel = this.channel
    if (!channel) return Promise.reject(new Error('Wi-Fi helper is not running'))
    const id = this.nextId++
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id)
        reject(new Error(`Wi-Fi helper timed out on ${cmd}`))
      }, timeoutMs)
      this.pending.set(id, { resolve: resolve as (v: unknown) => void, reject, timer })
      channel.write(JSON.stringify(args ? { id, cmd, args } : { id, cmd }) + '\n')
    })
  }

  private startChild(): void {
    const proc = spawn(this.helper, [], { stdio: ['pipe', 'pipe', 'pipe'] })
    this.channel = { write: (l) => proc.stdin.write(l), close: () => (proc.stdin.end(), proc.kill()) }
    proc.stdout.setEncoding('utf8')
    proc.stdout.on('data', (chunk: string) => this.onData(chunk))
    proc.stderr.on('data', () => {})
    proc.on('error', (err) => this.emit('error', err))
    proc.on('exit', () => this.onGone())
  }

  private startApp(): void {
    rmSync(this.socketPath, { force: true })
    const server = createServer((socket: Socket) => {
      // One helper at a time; a stale connection from an earlier launch is dropped.
      const previous = this.socket
      this.socket = socket
      previous?.destroy()
      socket.setEncoding('utf8')
      this.buffer = ''
      this.channel = { write: (l) => socket.write(l), close: () => socket.destroy() }
      socket.on('data', (chunk: string) => this.onData(chunk))
      socket.on('error', () => {})
      socket.on('close', () => {
        if (this.socket !== socket) return
        this.socket = null
        this.onGone()
      })
    })
    server.on('error', (err) => this.emit('error', err))
    server.listen(this.socketPath, () => {
      const open = spawn('open', ['-g', '-n', '-a', this.helper, '--args', '--socket', this.socketPath], { stdio: 'ignore' })
      open.on('error', (err) => this.emit('error', err))
    })
    this.server = server
  }

  private onGone(): void {
    this.channel = null
    this.failAll(new Error('Wi-Fi helper exited'))
    if (this.stopped) return
    this.server?.close()
    this.server = null
    const delay = Math.min(30_000, 1000 * 2 ** this.failures++)
    setTimeout(() => !this.stopped && this.start(), delay)
  }

  private onData(chunk: string): void {
    this.buffer += chunk
    let nl: number
    while ((nl = this.buffer.indexOf('\n')) >= 0) {
      const msg = parseHelperLine(this.buffer.slice(0, nl))
      this.buffer = this.buffer.slice(nl + 1)
      if (!msg) continue
      if (msg.kind === 'event') {
        if (msg.event === 'ready') this.failures = 0
        this.emit('event', msg.event, msg.payload)
        continue
      }
      const p = this.pending.get(msg.id)
      if (!p) continue
      this.pending.delete(msg.id)
      clearTimeout(p.timer)
      if (msg.ok) p.resolve(msg.data)
      else p.reject(new Error(msg.error))
    }
  }

  private failAll(err: Error): void {
    for (const p of this.pending.values()) {
      clearTimeout(p.timer)
      p.reject(err)
    }
    this.pending.clear()
  }
}
