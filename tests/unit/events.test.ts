import { describe, expect, it } from 'vitest'
import { EventDetector } from '../../src/main/services/events'
import { classifySecurity } from '../../src/shared/security'
import type { Connection, Network } from '../../src/shared/types'

const n = (id: string, over: Partial<Network> = {}): Network => ({
  id, ssid: id, bssid: id, rssi: -60, noise: -90, channel: 6, band: '2.4', width: 20, security: classifySecurity(['wpa2Personal']),
  status: 'new', distanceM: 5, firstSeen: 0, lastSeen: 0, ...over
})
const c = (over: Partial<Connection> = {}): Connection => ({
  ssid: 'Home', bssid: 'aa', rssi: -50, noise: -90, snr: 40, txRate: 600, standard: '802.11ax', generation: 'Wi-Fi 6',
  channel: 36, band: '5', width: 80, security: classifySecurity(['wpa2Personal']), quality: 'Excellent', connectedSince: 0, ...over
})

describe('EventDetector', () => {
  it('announces new networks only after the baseline scans', () => {
    const d = new EventDetector()
    expect(d.onScan([n('a')], 0)).toEqual([])
    expect(d.onScan([n('a')], 5000)).toEqual([])
    expect(d.onScan([n('a'), n('b')], 10_000).map((e) => e.text)).toEqual(['New network nearby: b'])
  })
  it('warns once per unsecured network, even during the baseline', () => {
    const d = new EventDetector()
    const open = n('cafe', { security: classifySecurity(['none']) })
    expect(d.onScan([open], 0)).toMatchObject([{ kind: 'unsecured-nearby', warn: true }])
    expect(d.onScan([open], 5000)).toEqual([])
  })
  it('ignores networks whose id is only a fallback key', () => {
    const d = new EventDetector()
    d.onScan([], 0)
    d.onScan([], 1)
    expect(d.onScan([n('5/36/80//x', { ssid: null, bssid: null, security: classifySecurity(['none']) })], 2)).toEqual([])
  })
  it('reports connect, roam, disconnect and a sustained signal dip', () => {
    const d = new EventDetector()
    expect(d.onConnection(null, 0)).toEqual([])
    expect(d.onConnection(c(), 1000)[0]?.kind).toBe('connect')
    expect(d.onConnection(c({ bssid: 'bb' }), 2000)[0]?.kind).toBe('roam')
    expect(d.onConnection(c({ bssid: 'bb', rssi: -78 }), 3000)).toEqual([])
    expect(d.onConnection(c({ bssid: 'bb', rssi: -74 }), 15_000)).toEqual([])
    expect(d.onConnection(c({ bssid: 'bb', rssi: -60 }), 16_000)[0]?.text).toBe('Signal dipped to -78 dBm for 13 s')
    expect(d.onConnection(null, 17_000)[0]?.kind).toBe('disconnect')
  })
})

describe('EventDetector across restarts', () => {
  it('does not repeat an unsecured warning seeded from recent history', () => {
    const d = new EventDetector(['cafe'])
    expect(d.onScan([n('cafe', { security: classifySecurity(['none']) })], 0)).toEqual([])
  })
})
