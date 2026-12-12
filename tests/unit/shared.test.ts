import { describe, expect, it } from 'vitest'
import { classifySecurity } from '../../src/shared/security'
import { estimateDistance, phyInfo, quality, signalLevel } from '../../src/shared/signal'
import { BLOCKS_5, blockOf, load24, plan24, plan5, recommend24 } from '../../src/shared/channels'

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
  const n = (ssid: string, band: '2.4' | '5', channel: number, rssi: number, width = 20) => ({ ssid, band, channel, rssi, width })

  it('spreads 2.4 GHz load over neighbouring channels and picks the quietest of 1/6/11', () => {
    const load = load24([n('a', '2.4', 1, -50), n('b', '2.4', 6, -60)])
    expect(load).toHaveLength(13)
    expect(load[2]).toBeGreaterThan(0)
    expect(load[10]).toBe(0)
    expect(recommend24(load)).toBe(11)
  })

  it('treats every radio named like your network as yours, not as interference', () => {
    const nets = [n('Home', '2.4', 1, -47), n('Home', '2.4', 1, -88), n('Home', '5', 149, -52, 80), n('kreki', '2.4', 6, -81)]
    const p = plan24(nets, 'Home')
    expect(p.yourChannel).toBe(1)
    expect(p.neighbours.map((x) => x.ssid)).toEqual([])
    expect(p.crowding).toBe('Clear')
    expect(p.changeNeeded).toBe(false)
  })

  it('recommends moving only when another channel is clearly quieter', () => {
    const p = plan24([n('Home', '2.4', 6, -50), n('x', '2.4', 6, -45), n('y', '2.4', 5, -60)], 'Home')
    expect(p.crowding).toBe('Crowded')
    expect(p.changeNeeded).toBe(true)
    expect(p.bestSlot + 1).not.toBe(6)
    expect(p.neighbours.map((x) => x.ssid)).toEqual(['x', 'y'])
  })

  it('keeps your 5 GHz block when nothing is quieter, instead of suggesting a pointless move', () => {
    const p = plan5([n('Home', '5', 149, -52, 80)], 'Home')
    expect(p.yourSlot).toBe(blockOf(149))
    expect(p.bestSlot).toBe(p.yourSlot)
    expect(p.changeNeeded).toBe(false)
    expect(p.crowding).toBe('Clear')
  })

  it('suggests a quieter 5 GHz block, preferring non-DFS ones', () => {
    const p = plan5([n('Home', '5', 149, -50, 80), n('x', '5', 153, -40, 80)], 'Home')
    expect(p.changeNeeded).toBe(true)
    expect(BLOCKS_5[p.bestSlot]!.label).toBe('36–48')
  })

  it('has no plan for a band you are not on', () => {
    expect(plan5([n('x', '5', 36, -60)], 'Home')).toMatchObject({ yourChannel: null, crowding: null, changeNeeded: false })
  })
})
