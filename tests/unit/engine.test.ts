import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Engine, sanitizeSettings, DEFAULT_SETTINGS, toConnection } from '../../src/main/services/engine'
import { MockSource, mockSystem } from '../../src/main/services/mock'
import type { AppState } from '../../src/shared/types'

const dirs: string[] = []
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })))

const waitFor = (engine: Engine, ok: (s: AppState) => boolean, ms = 3000) =>
  new Promise<AppState>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timed out')), ms)
    const check = (s: AppState) => {
      if (!ok(s)) return
      clearTimeout(timer)
      engine.off('state', check)
      resolve(s)
    }
    engine.on('state', check)
  })

function makeEngine() {
  const dataDir = mkdtempSync(join(tmpdir(), 'wifi-radar-'))
  dirs.push(dataDir)
  return { engine: new Engine({ source: new MockSource(), system: mockSystem(), dataDir }), dataDir }
}

describe('Engine with the mock source', () => {
  it('scans, tracks the connection and marks saved networks', async () => {
    const { engine } = makeEngine()
    engine.start()
    const s = await waitFor(engine, (s) => s.networks.length > 0 && s.connection !== null && s.net.router !== null)
    engine.stop()
    expect(s.location).toBe('authorized')
    expect(s.networks[0]).toMatchObject({ ssid: 'Home-5G', status: 'connected' })
    expect(s.networks.find((n) => n.ssid === 'Cafe Guest')).toMatchObject({ status: 'saved', security: { unsecured: true } })
    expect(s.connection).toMatchObject({ generation: 'Wi-Fi 6', quality: 'Excellent' })
    expect(s.events.some((e) => e.kind === 'unsecured-nearby')).toBe(true)
  })

  it('persists survey spots and settings across restarts', async () => {
    const { engine, dataDir } = makeEngine()
    engine.start()
    await waitFor(engine, (s) => s.connection !== null)
    engine.recordSpot('  Kitchen  ')
    engine.setSettings({ pingHost: '-oops', pathLossExponent: 9, publicIp: false })
    engine.stop()
    const again = new Engine({ source: new MockSource(), system: mockSystem(), dataDir })
    expect(again.state.survey[0]).toMatchObject({ name: 'Kitchen', ssid: 'Home-5G' })
    expect(again.state.settings).toMatchObject({ pingHost: '1.1.1.1', pathLossExponent: 4 })
  })

  it('records a speed test result in history and events', async () => {
    const { engine } = makeEngine()
    const done = engine.runSpeedTest()
    expect(engine.state.speed.running).toBe(true)
    await done
    expect(engine.state.speed.last?.downMbps).toBeGreaterThan(300)
    expect(engine.state.events[0]?.kind).toBe('speed-test')
  }, 10_000)
})

describe('Engine network info', () => {
  it('keeps IP and router when the public IP arrives after them', async () => {
    const dataDir = mkdtempSync(join(tmpdir(), 'wifi-radar-'))
    dirs.push(dataDir)
    const system = { ...mockSystem(), fetchPublicIp: () => new Promise<string>((r) => setTimeout(() => r('203.0.113.9'), 300)) }
    const engine = new Engine({ source: new MockSource(), system, dataDir })
    engine.start()
    const s = await waitFor(engine, (s) => s.net.publicIp !== null)
    engine.stop()
    expect(s.net).toMatchObject({ ip: '192.168.1.23', router: '192.168.1.1', publicIp: '203.0.113.9' })
  })
})

describe('engine helpers', () => {
  it('rejects ping hosts that could be read as options', () => {
    expect(sanitizeSettings(DEFAULT_SETTINGS, { pingHost: '-c 100' }).pingHost).toBe('1.1.1.1')
    expect(sanitizeSettings(DEFAULT_SETTINGS, { pingHost: ' 9.9.9.9 ' }).pingHost).toBe('9.9.9.9')
  })
  it('returns no connection when Wi-Fi is off or not associated', () => {
    const base = { interface: 'en0', powerOn: true, ssid: null, bssid: null, rssi: 0, noise: 0, txRate: 0, phyMode: null, channel: null, band: null, width: 0, security: null, txPower: 0 }
    expect(toConnection(base, 0)).toBeNull()
    expect(toConnection({ ...base, channel: 36, band: '5', rssi: -60, noise: 0 }, 0)).toMatchObject({ snr: 35, quality: 'Good' })
  })
})

describe('Location status', () => {
  it('counts as authorized once scans return BSSIDs, whatever the scanner reports', async () => {
    class StaleAuth extends MockSource {
      async request<T>(cmd: string, timeoutMs?: number, args?: Record<string, unknown>): Promise<T> {
        if (cmd === 'auth' || cmd === 'request-auth') return 'notDetermined' as T
        return super.request<T>(cmd, timeoutMs, args)
      }
    }
    const dataDir = mkdtempSync(join(tmpdir(), 'wifi-radar-'))
    dirs.push(dataDir)
    const source = new StaleAuth()
    source.emit = () => true
    const engine = new Engine({ source, system: mockSystem(), dataDir })
    engine.start()
    const s = await waitFor(engine, (s) => s.networks.length > 0)
    engine.stop()
    expect(s.location).toBe('authorized')
  })
})
