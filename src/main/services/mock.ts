import { EventEmitter } from 'node:events'
import type { RawConnection, RawNetwork, SpeedResult } from '../../shared/types'
import type { WifiSource } from './helper'
import type { SystemApi } from './engine'

const SAMPLE: RawNetwork[] = [
  { ssid: 'Home-5G', bssid: 'a4:2b:b0:11:3c:01', rssi: -44, noise: -92, channel: 36, band: '5', width: 80, security: ['wpa3Personal'] },
  { ssid: 'Home', bssid: 'a4:2b:b0:11:3c:00', rssi: -52, noise: -90, channel: 6, band: '2.4', width: 20, security: ['wpa2Personal'] },
  { ssid: 'Office_6E', bssid: '5c:e9:31:aa:02:7f', rssi: -63, noise: -95, channel: 37, band: '6', width: 160, security: ['wpa3Personal'] },
  { ssid: 'DIRECT-42-Printer', bssid: '9e:1a:7c:40:55:12', rssi: -66, noise: -90, channel: 1, band: '2.4', width: 20, security: ['wpa2Personal'] },
  { ssid: 'Cafe Guest', bssid: 'e8:48:b8:09:21:c4', rssi: -71, noise: -89, channel: 11, band: '2.4', width: 20, security: ['none'] },
  { ssid: 'eduroam', bssid: '00:3a:9a:5d:e1:30', rssi: -74, noise: -93, channel: 100, band: '5', width: 40, security: ['wpa2Enterprise'] },
  { ssid: 'Neighbor_5', bssid: '10:7b:44:c2:9f:6a', rssi: -78, noise: -93, channel: 149, band: '5', width: 80, security: ['wpa2Personal'] },
  { ssid: null, bssid: 'f2:9f:c2:18:aa:0b', rssi: -80, noise: -90, channel: 6, band: '2.4', width: 20, security: ['wpa2Personal'] },
  { ssid: 'OldRouter', bssid: '00:14:bf:3e:77:90', rssi: -83, noise: -90, channel: 3, band: '2.4', width: 20, security: ['wep'] }
]

const KNOWN = ['Home-5G', 'Home', 'Office_6E', 'Cafe Guest', 'eduroam']

const jitter = (v: number, by: number) => Math.round(v + (Math.random() * 2 - 1) * by)

/** Stand-in for the Swift helper so the UI can be developed off macOS or without Wi-Fi. */
export class MockSource extends EventEmitter implements WifiSource {
  readonly kind = 'mock'
  private rssi = -44
  /** Network the mock is "connected" to; joinNetwork in mockSystem changes it. */
  joined = 'Home-5G'

  start(): void {
    setTimeout(() => this.emit('event', 'ready', { location: 'authorized' }), 0)
  }

  stop(): void {}

  async request<T>(cmd: string, _timeoutMs?: number, args?: Record<string, unknown>): Promise<T> {
    switch (cmd) {
      case 'scan':
      case 'cached':
        await new Promise((r) => setTimeout(r, 400))
        return SAMPLE.map((n) => ({ ...n, rssi: jitter(n.rssi, 3) })) as T
      case 'current': {
        this.rssi = Math.max(-52, Math.min(-40, jitter(this.rssi, 1)))
        const n = SAMPLE.find((x) => x.ssid === this.joined) ?? SAMPLE[0]!
        const offset = n.rssi - SAMPLE[0]!.rssi
        const conn: RawConnection = {
          interface: 'en0', powerOn: true, ssid: n.ssid, bssid: n.bssid, rssi: this.rssi + offset, noise: n.noise,
          txRate: n.band === '2.4' ? 144 : Math.random() < 0.8 ? 1201 : 1081, phyMode: '11ax', channel: n.channel, band: n.band, width: n.width,
          security: n.security[0] ?? null, txPower: 20
        }
        return conn as T
      }
      case 'join': {
        await new Promise((r) => setTimeout(r, 800))
        const { ssid, password } = (args ?? {}) as { ssid?: string; password?: string | null }
        const target = SAMPLE.find((n) => n.ssid === ssid)
        if (!target) throw new Error('JOIN|0|0|not-found')
        const secured = !target.security.includes('none')
        if (secured && !password && !KNOWN.includes(ssid!)) throw new Error('JOIN|0|1|no-saved-password')
        if (password === 'wrongpassword') throw new Error('JOIN|-3924|1|Invalid PMK')
        this.joined = ssid!
        return {} as T
      }
      case 'known':
        return KNOWN as T
      case 'auth':
      case 'request-auth':
        return 'authorized' as T
      default:
        throw new Error(`Unknown command: ${cmd}`)
    }
  }
}

export function mockSystem(): SystemApi {
  let rx = 0
  let tx = 0
  let testing = false
  return {
    // During a mock speed test the counters climb like a real test, so the live view has something to show.
    readCounters: async () => ({
      rx: (rx += testing ? 42e6 + Math.random() * 12e6 : 2000 + Math.random() * 30_000),
      tx: (tx += testing ? 9e6 + Math.random() * 4e6 : 1000 + Math.random() * 8000)
    }),
    readRoute: async () => ({ gateway: '192.168.1.1', iface: 'en0' }),
    readDns: async () => ['192.168.1.1'],
    readIPv4: () => '192.168.1.23',
    ping: async (host) => (host === '192.168.1.1' ? 3 : 16) + Math.round(Math.random() * 3),
    runNetworkQuality: async (): Promise<SpeedResult> => {
      testing = true
      await new Promise((r) => setTimeout(r, 6000))
      testing = false
      return { at: Date.now(), downMbps: 360 + Math.round(Math.random() * 60), upMbps: 84 + Math.round(Math.random() * 12), idleLatencyMs: 14, rpm: 1840, server: 'sample-edge.aaplimg.com' }
    },
    fetchPublicIp: async () => '203.0.113.42',
    readNetmask: () => '255.255.255.0',
    readMac: () => 'c2:82:a1:9a:22:9e',
    readArp: async () =>
      [
        ['192.168.1.1', 'a4:2b:b0:11:3c:ff'],
        ['192.168.1.2', 'a4:2b:b0:11:3c:01'],
        ['192.168.1.23', 'c2:82:a1:9a:22:9e'],
        ['192.168.1.31', 'f0:18:98:5a:11:02'],
        ['192.168.1.40', '46:9e:a6:bd:68:d7'],
        ['192.168.1.41', '76:ec:07:8a:7c:fd'],
        ['192.168.1.52', 'b8:27:eb:44:10:9c'],
        ['192.168.1.60', '3c:22:fb:7e:00:41']
      ]
        .map(([ip, mac]) => `? (${ip}) at ${mac} on en0 ifscope [ethernet]`)
        .join('\n'),
    pingOnce: async (ip) => !['192.168.1.41'].includes(ip) && ['1', '2', '31', '40', '52', '60'].some((h) => ip === `192.168.1.${h}`),
    lookupHostname: async (ip) =>
      ({ '192.168.1.31': 'Living-Room-TV.local', '192.168.1.40': 'Ninos-iPhone.local', '192.168.1.52': 'raspberrypi.local', '192.168.1.60': 'Office-Printer.local' })[ip] ?? null
  }
}
