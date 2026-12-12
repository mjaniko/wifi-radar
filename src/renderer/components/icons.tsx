import type { ReactNode } from 'react'
import { signalLevel } from '../../shared/signal'

export function WifiIcon({ color, size = 16, lit = 3 }: { color: string; size?: number; lit?: number }) {
  const dim = '#3a4350'
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" strokeWidth={2.4} strokeLinecap="round" aria-hidden>
      <path d="M2 8.5a15 15 0 0 1 20 0" stroke={lit >= 3 ? color : dim} />
      <path d="M5 12a10 10 0 0 1 14 0" stroke={lit >= 2 ? color : dim} />
      <path d="M8.5 15.5a5 5 0 0 1 7 0" stroke={lit >= 1 ? color : dim} />
      <circle cx="12" cy="19" r="1.4" fill={color} />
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

export function Sparkline({ values, color, width = 100, height = 26 }: { values: number[]; color: string; width?: number; height?: number }) {
  if (values.length < 2) return <svg width={width} height={height} aria-hidden />
  const lo = Math.min(...values) - 2
  const hi = Math.max(...values) + 2
  const pts = values.map((v, i) => `${((i / (values.length - 1)) * width).toFixed(1)},${(height - ((v - lo) / (hi - lo)) * height).toFixed(1)}`)
  return (
    <svg width={width} height={height} aria-hidden>
      <polyline points={pts.join(' ')} fill="none" stroke={color} strokeWidth={1.6} strokeLinejoin="round" />
    </svg>
  )
}
