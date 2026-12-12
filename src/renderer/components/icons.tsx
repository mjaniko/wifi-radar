import type { ReactNode } from 'react'
import { signalLevel } from '../../shared/signal'

export function WifiIcon({ color, size = 16, lit = 3 }: { color: string; size?: number; lit?: number }) {
  // Colours go through style so CSS variables work; SVG presentation attributes can't read them.
  const dim = 'var(--surface-3)'
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" strokeWidth={2.4} strokeLinecap="round" aria-hidden>
      <path d="M2 8.5a15 15 0 0 1 20 0" style={{ stroke: lit >= 3 ? color : dim }} />
      <path d="M5 12a10 10 0 0 1 14 0" style={{ stroke: lit >= 2 ? color : dim }} />
      <path d="M8.5 15.5a5 5 0 0 1 7 0" style={{ stroke: lit >= 1 ? color : dim }} />
      <circle cx="12" cy="19" r="1.4" style={{ fill: color }} />
    </svg>
  )
}

export function SignalBars({ rssi, color }: { rssi: number; color: string }) {
  const level = signalLevel(rssi)
  return (
    <span className="bars" aria-label={`${level} of 4 bars`}>
      {[5, 8, 11, 14].map((h, i) => (
        <i key={h} style={{ height: h, background: i < level ? color : undefined }} />
      ))}
    </span>
  )
}

const tabIcon = (d: ReactNode) => (
  <svg viewBox="0 0 24 24" aria-hidden>
    {d}
  </svg>
)

export const TabIcons = {
  radar: tabIcon(
    <>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="4" />
    </>
  ),
  devices: tabIcon(
    <>
      <rect x="3" y="5" width="12" height="9" rx="1" />
      <path d="M2 17h14M18 8h4v11h-4z" />
    </>
  ),
  security: tabIcon(<path d="M12 3l8 3v6c0 4.5-3.4 8.2-8 9-4.6-.8-8-4.5-8-9V6z" />),
  channels: tabIcon(<path d="M5 20v-6M10 20V9M15 20v-8M20 20V4" />),
  speed: tabIcon(<path d="M4 17a8 8 0 1 1 16 0M12 17l4-5" />),
  monitoring: tabIcon(
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M7 14l3-3 3 2 4-5" />
    </>
  ),
  survey: tabIcon(<path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14" />)
}


const STATUS_PATH = { good: 'M5 12.5l4.5 4.5L19 7.5', fair: 'M12 6v8M12 18v.01', poor: 'M7 7l10 10M17 7L7 17' } as const

/** Shape plus colour, so status never depends on colour alone. */
export function StatusIcon({ status, size = 12 }: { status: 'good' | 'fair' | 'poor'; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" aria-hidden className="status-icon">
      <path d={STATUS_PATH[status]} style={{ stroke: `var(--${status})` }} />
    </svg>
  )
}
