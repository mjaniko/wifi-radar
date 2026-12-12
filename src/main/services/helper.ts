import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { EventEmitter } from 'node:events'
import { parseHelperLine } from './parse'

export interface WifiSource extends EventEmitter {
  readonly kind: 'helper' | 'mock'
  start(): void
  stop(): void
  request<T>(cmd: string, timeoutMs?: number): Promise<T>
}

interface Pending {
  resolve: (v: unknown) => void
  reject: (e: Error) => void
  timer: NodeJS.Timeout
}

/** Talks to the Swift helper over JSON lines and restarts it with backoff if it dies. */
export class HelperClient extends EventEmitter implements WifiSource {
  readonly kind = 'helper'
  private proc: ChildProcessWithoutNullStreams | null = null
  private pending = new Map<number, Pending>()
  private nextId = 1
  private buffer = ''
  private stopped = false
  private failures = 0

  constructor(private readonly bin: string) {
    super()
  }

  start(): void {
    this.stopped = false
    const proc = spawn(this.bin, [], { stdio: ['pipe', 'pipe', 'pipe'] })
    this.proc = proc
    proc.stdout.setEncoding('utf8')
    proc.stdout.on('data', (chunk: string) => this.onData(chunk))
    proc.stderr.on('data', () => {})
    proc.on('error', (err) => this.emit('error', err))
    proc.on('exit', () => {
      this.proc = null
      this.failAll(new Error('Wi-Fi helper exited'))
      if (this.stopped) return
      const delay = Math.min(30_000, 1000 * 2 ** this.failures++)
      setTimeout(() => !this.stopped && this.start(), delay)
    })
  }

  stop(): void {
    this.stopped = true
    this.proc?.stdin.end()
    this.proc?.kill()
    this.failAll(new Error('Wi-Fi helper stopped'))
  }

  request<T>(cmd: string, timeoutMs = 15_000): Promise<T> {
    const proc = this.proc
    if (!proc) return Promise.reject(new Error('Wi-Fi helper is not running'))
    const id = this.nextId++
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id)
        reject(new Error(`Wi-Fi helper timed out on ${cmd}`))
      }, timeoutMs)
      this.pending.set(id, { resolve: resolve as (v: unknown) => void, reject, timer })
      proc.stdin.write(JSON.stringify({ id, cmd }) + '\n')
    })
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
