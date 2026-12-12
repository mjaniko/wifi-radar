import type { Quality } from './types'

/**
 * Signal levels named by what still works, after common Wi-Fi guidance:
 * about −67 dBm for video calls, −75 for browsing, and unreliable below −85.
 */
export const CALL_DBM = -67
export const BROWSE_DBM = -75
export const UNRELIABLE_DBM = -85
export const EXCELLENT_DBM = -50

export interface SignalBand {
  /** Strongest and weakest dBm edge of the band. */
  hi: number
  lo: number
  quality: Quality
  capability: string
}

export const SIGNAL_BANDS: readonly SignalBand[] = [
  { hi: 0, lo: EXCELLENT_DBM, quality: 'Excellent', capability: 'Everything works' },
  { hi: EXCELLENT_DBM, lo: CALL_DBM, quality: 'Good', capability: 'Video calls OK' },
  { hi: CALL_DBM, lo: BROWSE_DBM, quality: 'Fair', capability: 'Browsing OK, calls may stutter' },
  { hi: BROWSE_DBM, lo: UNRELIABLE_DBM, quality: 'Weak', capability: 'Unreliable' },
  { hi: UNRELIABLE_DBM, lo: -200, quality: 'Weak', capability: 'Barely usable' }
]

export const bandFor = (rssi: number): SignalBand => SIGNAL_BANDS.find((b) => rssi > b.lo) ?? SIGNAL_BANDS[SIGNAL_BANDS.length - 1]!

/** good / fair / poor drive colour, icon and wording everywhere in the UI. */
export type Status = 'good' | 'fair' | 'poor'
export const QUALITY_STATUS: Record<Quality, Status> = { Excellent: 'good', Good: 'good', Fair: 'fair', Weak: 'poor' }
