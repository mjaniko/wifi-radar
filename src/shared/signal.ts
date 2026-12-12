import { BROWSE_DBM, CALL_DBM, EXCELLENT_DBM } from './levels'
import type { Band, Quality } from './types'

/** Typical RSSI one metre from an access point; higher bands lose more over the same distance. */
const REF_1M: Record<Band, number> = { '2.4': -40, '5': -46, '6': -48 }

/** Log-distance path-loss estimate. Indoors this is easily off by 50%, so callers say "about". */
export function estimateDistance(rssi: number, band: Band, exponent = 3): number {
  const metres = 10 ** ((REF_1M[band] - rssi) / (10 * exponent))
  return Math.max(1, Math.round(metres))
}

export function quality(rssi: number): Quality {
  if (rssi > EXCELLENT_DBM) return 'Excellent'
  if (rssi > CALL_DBM) return 'Good'
  if (rssi > BROWSE_DBM) return 'Fair'
  return 'Weak'
}

export function signalLevel(rssi: number): 1 | 2 | 3 | 4 {
  if (rssi > EXCELLENT_DBM) return 4
  if (rssi > CALL_DBM) return 3
  if (rssi > BROWSE_DBM) return 2
  return 1
}

/** 6 GHz reuses 5 GHz channel numbers, so this is only a fallback when CoreWLAN gives no band. */
export function bandFromChannel(channel: number): Band {
  return channel <= 14 ? '2.4' : '5'
}

const PHY: Record<string, { standard: string; generation: string | null }> = {
  '11a': { standard: '802.11a', generation: null },
  '11b': { standard: '802.11b', generation: null },
  '11g': { standard: '802.11g', generation: null },
  '11n': { standard: '802.11n', generation: 'Wi-Fi 4' },
  '11ac': { standard: '802.11ac', generation: 'Wi-Fi 5' },
  '11ax': { standard: '802.11ax', generation: 'Wi-Fi 6' },
  '11be': { standard: '802.11be', generation: 'Wi-Fi 7' }
}

export function phyInfo(phy: string | null, band: Band | null): { standard: string | null; generation: string | null } {
  const info = phy ? PHY[phy] : undefined
  if (!info) return { standard: null, generation: null }
  if (phy === '11ax' && band === '6') return { standard: info.standard, generation: 'Wi-Fi 6E' }
  return info
}
