import { describe, expect, it } from 'vitest'
import { classifySecurity } from '../../src/shared/security'
import { estimateDistance, phyInfo, quality, signalLevel } from '../../src/shared/signal'
import { load24, load5, recommend24, recommend5 } from '../../src/shared/channels'

describe('classifySecurity', () => {
  it('reads a real WPA2/WPA3 transition access point despite umbrella flags', () => {
    const s = classifySecurity(['wpaPersonalMixed', 'wpa2Personal', 'personal', 'wpa3Personal', 'wpa3Transition'])
    expect(s).toEqual({ label: 'WPA2/WPA3 Personal', level: 3, unsecured: false, mixed: true })
  })
  it('treats plain WPA2 with the umbrella WPA-mixed flag as WPA2', () => {
    expect(classifySecurity(['wpaPersonalMixed', 'wpa2Personal', 'personal']).label).toBe('WPA2 Personal')
  })
  it('flags open and WEP networks as unsecured', () => {
    expect(classifySecurity(['none'])).toMatchObject({ label: 'Open', unsecured: true })
    expect(classifySecurity(['wep'])).toMatchObject({ label: 'WEP', unsecured: true })
  })
  it('ranks WPA3 above WPA2 and enterprise above personal', () => {
    expect(classifySecurity(['wpa3Personal']).level).toBeGreaterThan(classifySecurity(['wpa2Personal']).level)
    expect(classifySecurity(['wpa3Enterprise']).level).toBe(5)
    expect(classifySecurity(['wpa2Enterprise', 'enterprise']).label).toBe('WPA2 Enterprise')
  })
  it('treats Enhanced Open as encrypted and its transition mode as unsecured', () => {
    expect(classifySecurity(['owe']).unsecured).toBe(false)
    expect(classifySecurity(['oweTransition']).unsecured).toBe(true)
  })
  it('maps a single connected-security name', () => {
    expect(classifySecurity(['wpa2Personal']).label).toBe('WPA2 Personal')
    expect(classifySecurity([]).label).toBe('Unknown')
  })
})

describe('signal helpers', () => {
  it('estimates distance with the log-distance model', () => {
    expect(estimateDistance(-52, '2.4')).toBe(3)
    expect(estimateDistance(-71, '2.4')).toBe(11)
    expect(estimateDistance(-30, '5')).toBe(1)
    expect(estimateDistance(-71, '2.4', 2)).toBeGreaterThan(estimateDistance(-71, '2.4', 3))
  })
  it('buckets quality and bars', () => {
    expect(quality(-44)).toBe('Excellent')
    expect(quality(-60)).toBe('Good')
    expect(quality(-70)).toBe('Fair')
    expect(quality(-80)).toBe('Weak')
    expect(signalLevel(-80)).toBe(1)
  })
  it('names Wi-Fi generations, including 6E on 6 GHz', () => {
    expect(phyInfo('11ax', '5')).toEqual({ standard: '802.11ax', generation: 'Wi-Fi 6' })
    expect(phyInfo('11ax', '6').generation).toBe('Wi-Fi 6E')
    expect(phyInfo(null, null).standard).toBeNull()
  })
})

describe('channel planning', () => {
  const nets = [
    { band: '2.4' as const, channel: 1, width: 20, rssi: -50 },
    { band: '2.4' as const, channel: 6, width: 20, rssi: -60 },
    { band: '5' as const, channel: 36, width: 80, rssi: -50 },
    { band: '5' as const, channel: 149, width: 80, rssi: -80 }
  ]
  it('spreads 2.4 GHz load over neighbouring channels and picks the quietest of 1/6/11', () => {
    const load = load24(nets)
    expect(load).toHaveLength(13)
    expect(load[2]).toBeGreaterThan(0)
    expect(load[10]).toBe(0)
    expect(recommend24(load)).toBe(11)
  })
  it('groups 5 GHz and avoids DFS on a tie', () => {
    const loads = load5(nets)
    expect(loads.map((l) => l.count)).toEqual([1, 0, 0, 1])
    expect(recommend5(loads).label).toBe('52–64')
    expect(recommend5(load5([])).label).toBe('36–48')
  })
})
