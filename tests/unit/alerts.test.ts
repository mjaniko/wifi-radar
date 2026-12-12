import { describe, expect, it } from 'vitest'
import { AlertPolicy } from '../../src/main/notifications/alerts'
import type { Connection } from '../../src/shared/types'

const c = (rssi: number) => ({ ssid: 'Home', rssi }) as Connection

describe('AlertPolicy', () => {
  it('alerts when joining an unsecured network only', () => {
    const p = new AlertPolicy()
    expect(p.onEvent({ at: 0, kind: 'connect', text: 'Connected to Cafe', warn: true })?.title).toBe('Unsecured Wi-Fi')
    expect(p.onEvent({ at: 0, kind: 'connect', text: 'Connected to Home', warn: false })).toBeNull()
    expect(p.onEvent({ at: 0, kind: 'unsecured-nearby', text: 'x', warn: true })).toBeNull()
  })
  it('fires the weak-signal alert once after 30 s and re-arms only after recovery', () => {
    const p = new AlertPolicy()
    expect(p.onConnection(c(-80), 0)).toBeNull()
    expect(p.onConnection(c(-78), 29_000)).toBeNull()
    expect(p.onConnection(c(-79), 30_000)?.title).toBe('Weak Wi-Fi signal')
    expect(p.onConnection(c(-80), 60_000)).toBeNull()
    expect(p.onConnection(c(-72), 61_000)).toBeNull()
    expect(p.onConnection(c(-80), 62_000)).toBeNull()
    expect(p.onConnection(c(-60), 63_000)).toBeNull()
    expect(p.onConnection(c(-80), 64_000)).toBeNull()
    expect(p.onConnection(c(-80), 94_000)?.title).toBe('Weak Wi-Fi signal')
  })
})
