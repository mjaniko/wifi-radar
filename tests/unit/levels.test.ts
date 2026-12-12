import { describe, expect, it } from 'vitest'
import { bandFor, QUALITY_STATUS, SIGNAL_BANDS } from '../../src/shared/levels'
import { quality, signalLevel } from '../../src/shared/signal'

describe('signal levels', () => {
  it('names each range by what still works', () => {
    expect(bandFor(-45).capability).toBe('Everything works')
    expect(bandFor(-60).capability).toBe('Video calls OK')
    expect(bandFor(-70).capability).toBe('Browsing OK, calls may stutter')
    expect(bandFor(-80).capability).toBe('Unreliable')
    expect(bandFor(-90).capability).toBe('Barely usable')
  })
  it('keeps quality, bars and bands on the same edges', () => {
    for (const [rssi, q, bars] of [[-49, 'Excellent', 4], [-51, 'Good', 3], [-66, 'Good', 3], [-68, 'Fair', 2], [-74, 'Fair', 2], [-76, 'Weak', 1]] as const) {
      expect(quality(rssi)).toBe(q)
      expect(signalLevel(rssi)).toBe(bars)
      expect(bandFor(rssi).quality).toBe(q)
    }
  })
  it('covers every dBm value with exactly one band, strongest first', () => {
    for (let r = -100; r <= -20; r++) expect(SIGNAL_BANDS.filter((b) => r <= b.hi && r > b.lo)).toHaveLength(1)
  })
  it('maps quality to a colour-independent status', () => {
    expect(QUALITY_STATUS).toEqual({ Excellent: 'good', Good: 'good', Fair: 'fair', Weak: 'poor' })
  })
})
