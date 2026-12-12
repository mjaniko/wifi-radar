import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { matchConnected, networkIds, NetworkTracker } from '../../src/main/services/tracker'
import type { RawConnection, RawNetwork } from '../../src/shared/types'

const fixture = (JSON.parse(readFileSync('tests/fixtures/scan-no-location.json', 'utf8')) as { data: RawNetwork[] }).data

const net = (over: Partial<RawNetwork>): RawNetwork => ({
  ssid: 'Home', bssid: 'aa', rssi: -50, noise: -90, channel: 6, band: '2.4', width: 20, security: ['wpa2Personal'], ...over
})
const conn = (over: Partial<RawConnection>): RawConnection => ({
  interface: 'en0', powerOn: true, ssid: null, bssid: null, rssi: -51, noise: -96, txRate: 360, phyMode: '11ax',
  channel: 149, band: '5', width: 80, security: 'wpa2Personal', txPower: 8, ...over
})
const ctx = (c: RawConnection | null = null, known: string[] = []) => ({ connection: c, known: new Set(known), exponent: 3 })

describe('networkIds', () => {
  it('gives every network in a real no-Location scan a unique id', () => {
    const ids = networkIds(fixture)
    expect(new Set(ids).size).toBe(fixture.length)
  })
  it('suffixes duplicates by signal order', () => {
    const ids = networkIds([net({ bssid: null, ssid: null, rssi: -80 }), net({ bssid: null, ssid: null, rssi: -40 })])
    expect(ids[1]).not.toContain('#')
    expect(ids[0]).toMatch(/#2$/)
  })
})

describe('matchConnected', () => {
  const nets = [
    { id: 'a', bssid: 'aa', ssid: 'Home', channel: 6, band: '2.4' as const, rssi: -50 },
    { id: 'b', bssid: 'bb', ssid: 'Home', channel: 36, band: '5' as const, rssi: -45 },
    { id: 'c', bssid: null, ssid: null, channel: 149, band: '5' as const, rssi: -52 },
    { id: 'd', bssid: null, ssid: null, channel: 149, band: '5' as const, rssi: -75 }
  ]
  it('prefers BSSID, then SSID on the same channel, then the closest signal on that channel', () => {
    expect(matchConnected(nets, conn({ bssid: 'BB', channel: 1 }))).toBe('b')
    expect(matchConnected(nets, conn({ ssid: 'Home', channel: 36 }))).toBe('b')
    expect(matchConnected(nets, conn({}))).toBe('c')
    expect(matchConnected(nets, conn({ channel: null }))).toBeNull()
  })
})

describe('NetworkTracker', () => {
  it('smooths RSSI, labels saved and connected networks and estimates distance', () => {
    const t = new NetworkTracker()
    t.update([net({}), net({ bssid: 'bb', ssid: 'Cafe', security: ['none'], rssi: -70, channel: 11 })], 0)
    t.update([net({ rssi: -60 }), net({ bssid: 'bb', ssid: 'Cafe', security: ['none'], rssi: -70, channel: 11 })], 5000)
    const list = t.list(ctx(conn({ ssid: 'Home', bssid: 'aa', channel: 6, band: '2.4', rssi: -55 }), ['Cafe']))
    expect(list[0]).toMatchObject({ id: 'aa', status: 'connected', rssi: -55 })
    expect(list[1]).toMatchObject({ id: 'bb', status: 'saved', security: { unsecured: true } })
    expect(t.list(ctx())[0]).toMatchObject({ id: 'aa', rssi: -54, status: 'new', distanceM: expect.any(Number) })
  })
  it('drops networks unseen for 150 s and keeps firstSeen across updates', () => {
    const t = new NetworkTracker()
    t.update([net({})], 0)
    t.update([net({ bssid: 'bb' })], 100_000)
    expect(t.list(ctx()).find((n) => n.id === 'aa')?.firstSeen).toBe(0)
    t.update([net({ bssid: 'bb' })], 151_000)
    expect(t.list(ctx()).map((n) => n.id)).toEqual(['bb'])
  })
  it('treats zero noise from CoreWLAN as unknown', () => {
    const t = new NetworkTracker()
    t.update([net({ noise: 0 })], 0)
    expect(t.list(ctx())[0]!.noise).toBe(-95)
  })
})
