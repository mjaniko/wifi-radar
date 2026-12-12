import type { AppEvent, Connection } from '../../shared/types'

export interface Alert {
  title: string
  body: string
}

const WEAK_DBM = -75
const RECOVER_DBM = -70
const WEAK_FOR_MS = 30_000

/** Decides which events deserve a macOS notification; fires the weak-signal alert once per episode. */
export class AlertPolicy {
  private weakSince: number | null = null
  private weakAlerted = false

  onEvent(e: AppEvent): Alert | null {
    if (e.kind === 'new-device') return { title: 'New device on your network', body: e.text }
    if (e.kind === 'connect' && e.warn) {
      return { title: 'Unsecured Wi-Fi', body: `${e.text}. Others nearby can read unencrypted traffic.` }
    }
    return null
  }

  onConnection(c: Connection | null, now: number): Alert | null {
    if (!c || c.rssi >= RECOVER_DBM) {
      this.weakSince = null
      this.weakAlerted = false
      return null
    }
    if (c.rssi >= WEAK_DBM) return null
    this.weakSince ??= now
    if (this.weakAlerted || now - this.weakSince < WEAK_FOR_MS) return null
    this.weakAlerted = true
    return { title: 'Weak Wi-Fi signal', body: `${c.ssid ?? 'Your network'} has been below ${WEAK_DBM} dBm for 30 seconds (now ${c.rssi} dBm).` }
  }
}
