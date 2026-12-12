import { useEffect, useRef } from 'react'
import { BROWSE_DBM, CALL_DBM, EXCELLENT_DBM, SIGNAL_BANDS, UNRELIABLE_DBM, type SignalBand } from '../../../shared/levels'
import { signalLevel } from '../../../shared/signal'
import type { Network } from '../../../shared/types'
import { BAND_TOKEN, dbm, networkName, statusLine } from '../../lib/format'
import { token, withAlpha } from '../../lib/theme'
import { layoutBlips, placeLabels, type Box } from '../../lib/radarLayout'
import { prefersReducedMotion } from '../../lib/useWifi'

const RMAX = -30
const RMIN = -92
const RINGS = [EXCELLENT_DBM, CALL_DBM, BROWSE_DBM, UNRELIABLE_DBM]
const MAC_CLEAR = { a: Math.PI / 2, r: 22, size: 24 }

/** One hue for signal: stronger bands are brighter, weaker ones fade out. */
const BAND_ALPHA = [0.22, 0.16, 0.11, 0.07, 0.035]
const bandLabel = (b: SignalBand) => (b.hi === 0 ? `Stronger than ${dbm(b.lo)} dBm` : b.lo < RMIN ? `Weaker than ${dbm(b.hi)} dBm` : `${dbm(b.hi)} to ${dbm(b.lo)} dBm`)

export interface Hover {
  band: number
  x: number
  y: number
}

const inBand = (rssi: number, b: SignalBand) => rssi <= b.hi && rssi > b.lo

interface Props {
  size: number
  networks: Network[]
  selected: string | null
  onSelect: (id: string) => void
  namesVisible: boolean
  lastScanAt: number | null
}

interface Hit {
  id: string
  x: number
  y: number
  label: Box
}

const radiusFor = (rssi: number, R: number) => Math.min(1, Math.max(0, (RMAX - rssi) / (RMAX - RMIN))) * R

function draw(cv: HTMLCanvasElement, p: Props, angles: Map<string, number>, pulse: number, hover: Hover | null): { hits: Hit[]; c: number; R: number } {
  const ctx = cv.getContext('2d')
  const W = cv.clientWidth
  if (!ctx || !W) return { hits: [], c: 0, R: 0 }
  const dpr = window.devicePixelRatio || 1
  if (cv.width !== Math.round(W * dpr)) cv.width = cv.height = Math.round(W * dpr)
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, W, W)
  const c = W / 2
  const R = c - Math.min(70, c * 0.2)
  const T = {
    signal: token('signal'), accent: token('accent'), label: token('label'), label2: token('label-2'), label3: token('label-3'),
    sep: token('separator'), s0: token('surface-0'), s1: token('surface-1'), s2: token('surface-2'), s3: token('surface-3'), poor: token('poor')
  }

  const bg = ctx.createRadialGradient(c, c, 0, c, c, R)
  bg.addColorStop(0, T.s2)
  bg.addColorStop(1, T.s1)
  ctx.fillStyle = bg
  ctx.beginPath()
  ctx.arc(c, c, R, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = T.sep
  ctx.lineWidth = 1
  ctx.stroke()
  SIGNAL_BANDS.forEach((b, i) => {
    const inner = radiusFor(b.hi, R)
    const outer = b.lo < RMIN ? R : radiusFor(b.lo, R)
    ctx.fillStyle = withAlpha(T.signal, hover?.band === i ? 0.32 : BAND_ALPHA[i]!)
    ctx.beginPath()
    ctx.arc(c, c, outer, 0, Math.PI * 2)
    if (inner > 0) ctx.arc(c, c, inner, 0, Math.PI * 2, true)
    ctx.fill()
  })
  ctx.setLineDash([3, 5])
  RINGS.forEach((d, i) => {
    const touchesHover = hover && (hover.band === i || hover.band === i + 1)
    ctx.strokeStyle = withAlpha(T.signal, touchesHover ? 1 : 0.45)
    ctx.lineWidth = touchesHover ? 1.5 : 1
    ctx.beginPath()
    ctx.arc(c, c, radiusFor(d, R), 0, Math.PI * 2)
    ctx.stroke()
  })
  ctx.setLineDash([])
  ctx.lineWidth = 1
  ctx.strokeStyle = withAlpha(T.sep, 0.6)
  ctx.beginPath()
  ctx.moveTo(c - R, c)
  ctx.lineTo(c + R, c)
  ctx.moveTo(c, c - R)
  ctx.lineTo(c, c + R)
  ctx.stroke()
  ctx.font = '12px -apple-system, system-ui, sans-serif'
  ctx.fillStyle = T.label2
  ctx.textAlign = 'left'
  for (const d of RINGS) ctx.fillText(dbm(d), c + 5, c - radiusFor(d, R) + 14)

  if (pulse >= 0) {
    ctx.strokeStyle = withAlpha(T.accent, 0.5 * (1 - pulse))
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.arc(c, c, R * pulse, 0, Math.PI * 2)
    ctx.stroke()
  }
  ctx.fillStyle = T.label
  ctx.beginPath()
  ctx.arc(c, c, 7, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = T.label2
  ctx.font = '500 12px -apple-system, system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText('Your Mac', c, c + 24)

  const blips = layoutBlips(
    p.networks.map((n) => {
      const size = n.status === 'connected' ? 20 : 16
      return { id: n.id, size, r: Math.max(30 + size, radiusFor(n.rssi, R)) }
    }),
    c,
    c,
    angles,
    16,
    MAC_CLEAR
  )
  angles.clear()
  for (const b of blips) angles.set(b.id, b.a)

  const byId = new Map(p.networks.map((n) => [n.id, n]))
  const fontName = (n: Network) => `${n.ssid ? '600' : 'italic 500'} 13px -apple-system, system-ui, sans-serif`
  const labels = blips.map((blip) => {
    const n = byId.get(blip.id)!
    ctx.font = fontName(n)
    let w = ctx.measureText(networkName(n, p.namesVisible).text).width
    ctx.font = '12px -apple-system, system-ui, sans-serif'
    w = Math.max(w, ctx.measureText(statusLine(n, p.namesVisible)).width) + 10
    const priority = (n.status === 'connected' ? 1000 : 0) + (n.id === p.selected ? 500 : 0) + n.rssi
    return { blip, w, h: 34, priority }
  })
  const obstacles: (Box & { id?: string })[] = [
    ...blips.map((b) => ({ id: b.id, x: b.x - b.size - 4, y: b.y - b.size - 4, w: 2 * b.size + 8, h: 2 * b.size + 8 })),
    { x: c - 34, y: c - 10, w: 68, h: 42 },
    ...RINGS.map((d) => ({ x: c + 2, y: c - radiusFor(d, R) + 2, w: 32, h: 16 }))
  ]
  const boxes = placeLabels(labels, obstacles, W, W, c, c)
  const dimOthers = p.selected !== null && byId.get(p.selected)?.status !== 'connected'
  const hovered = hover ? SIGNAL_BANDS[hover.band] : undefined
  const alpha = (n: Network) => {
    if (hovered) return inBand(n.rssi, hovered) ? 1 : 0.3
    return dimOthers && n.id !== p.selected && n.status !== 'connected' ? 0.5 : 1
  }

  for (const b of blips) {
    const n = byId.get(b.id)!
    const connected = n.status === 'connected'
    const color = token(BAND_TOKEN[n.band])
    ctx.globalAlpha = alpha(n)
    ctx.fillStyle = connected ? withAlpha(T.accent, 0.28) : T.s1
    ctx.beginPath()
    ctx.arc(b.x, b.y, b.size, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = connected ? T.accent : n.status === 'saved' ? T.label : T.label3
    ctx.lineWidth = connected ? 3 : 2
    if (!n.ssid) ctx.setLineDash([3, 3])
    ctx.stroke()
    ctx.setLineDash([])
    if (n.id === p.selected) {
      ctx.strokeStyle = T.label
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.arc(b.x, b.y, b.size + 5, 0, Math.PI * 2)
      ctx.stroke()
    }
    const lit = signalLevel(n.rssi) - 1
    for (let i = 0; i < 3; i++) {
      ctx.strokeStyle = i < lit ? color : T.s3
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.arc(b.x, b.y + b.size * 0.35, b.size * (0.25 + i * 0.22), Math.PI * 1.25, Math.PI * 1.75)
      ctx.stroke()
    }
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(b.x, b.y + b.size * 0.35, 1.8, 0, Math.PI * 2)
    ctx.fill()
    if (n.security.unsecured) {
      ctx.fillStyle = T.poor
      ctx.beginPath()
      ctx.arc(b.x + b.size * 0.72, b.y + b.size * 0.72, 5, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  const hits: Hit[] = []
  for (const b of blips) {
    const n = byId.get(b.id)!
    const box = boxes.get(b.id)!
    const connected = n.status === 'connected'
    ctx.globalAlpha = alpha(n)
    ctx.fillStyle = withAlpha(T.s0, 0.88)
    ctx.beginPath()
    ctx.roundRect(box.x, box.y, box.w, box.h, 6)
    ctx.fill()
    ctx.textAlign = 'left'
    ctx.fillStyle = T.label
    ctx.font = fontName(n)
    ctx.fillText(networkName(n, p.namesVisible).text, box.x + 5, box.y + 14)
    ctx.font = '12px -apple-system, system-ui, sans-serif'
    ctx.fillStyle = connected ? T.accent : n.security.unsecured ? T.poor : T.label2
    ctx.fillText(statusLine(n, p.namesVisible), box.x + 5, box.y + 29)
    hits.push({ id: n.id, x: b.x, y: b.y, label: box })
  }
  ctx.globalAlpha = 1

  if (hover && hovered) {
    const count = p.networks.filter((n) => inBand(n.rssi, hovered)).length
    const text = `${bandLabel(hovered)} · ${hovered.capability} · ${count} network${count === 1 ? '' : 's'}`
    ctx.font = '600 12px -apple-system, system-ui, sans-serif'
    const w = ctx.measureText(text).width + 20
    const x = Math.min(Math.max(4, hover.x + 14), W - w - 4)
    const y = Math.min(Math.max(4, hover.y + 14), W - 30)
    ctx.fillStyle = withAlpha(T.s0, 0.95)
    ctx.strokeStyle = T.signal
    ctx.beginPath()
    ctx.roundRect(x, y, w, 26, 6)
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = T.signal
    ctx.textAlign = 'left'
    ctx.fillText(text, x + 10, y + 17)
  }
  return { hits, c, R }
}

export function RadarCanvas(props: Props) {
  const ref = useRef<HTMLCanvasElement>(null)
  const angles = useRef(new Map<string, number>())
  const hits = useRef<Hit[]>([])
  const latest = useRef(props)
  const pulse = useRef(-1)
  const hover = useRef<Hover | null>(null)
  const geo = useRef({ c: 0, R: 0 })
  const render = (cv: HTMLCanvasElement) => {
    const out = draw(cv, latest.current, angles.current, pulse.current, hover.current)
    hits.current = out.hits
    geo.current = { c: out.c, R: out.R }
  }

  // The whole app state arrives several times a second; only redraw when something on the radar changed.
  const signature = `${props.size}|${props.selected}|${props.namesVisible}|${props.networks.map((n) => `${n.id}:${n.rssi}:${n.status}:${n.ssid ?? ''}`).join(',')}`
  useEffect(() => {
    latest.current = props
    if (ref.current) render(ref.current)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature])

  useEffect(() => {
    const cv = ref.current
    if (!cv) return
    const ro = new ResizeObserver(() => render(cv))
    ro.observe(cv)
    return () => ro.disconnect()
  }, [])

  // One expanding ring per completed scan, so motion always means fresh data.
  useEffect(() => {
    const cv = ref.current
    if (!cv || !props.lastScanAt || prefersReducedMotion()) return
    const start = performance.now()
    let frame = 0
    const step = (t: number) => {
      pulse.current = Math.min(1, (t - start) / 1200)
      render(cv)
      if (pulse.current < 1) frame = requestAnimationFrame(step)
      else pulse.current = -1
    }
    frame = requestAnimationFrame(step)
    return () => {
      cancelAnimationFrame(frame)
      pulse.current = -1
    }
  }, [props.lastScanAt])

  const onClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const x = e.clientX - rect.left
    const y = e.clientY - rect.top
    let best: Hit | undefined
    let bestD = 26
    for (const h of hits.current) {
      const d = Math.hypot(h.x - x, h.y - y)
      if (d < bestD) {
        bestD = d
        best = h
      }
    }
    best ??= hits.current.find((h) => x >= h.label.x && x <= h.label.x + h.label.w && y >= h.label.y && y <= h.label.y + h.label.h)
    if (best) props.onSelect(best.id)
  }

  const onMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const x = e.clientX - rect.left
    const y = e.clientY - rect.top
    const { c, R } = geo.current
    const d = Math.hypot(x - c, y - c)
    const band = d > R ? -1 : SIGNAL_BANDS.findIndex((b) => d < (b.lo < RMIN ? R + 1 : radiusFor(b.lo, R)))
    hover.current = band >= 0 ? { band, x, y } : null
    const overBlip = hits.current.some((h) => Math.hypot(h.x - x, h.y - y) < 22)
    e.currentTarget.style.cursor = overBlip ? 'pointer' : 'default'
    render(e.currentTarget)
  }
  const onLeave = (e: React.MouseEvent<HTMLCanvasElement>) => {
    hover.current = null
    render(e.currentTarget)
  }

  return <canvas ref={ref} className="radar" style={{ width: props.size, height: props.size }} onClick={onClick} onMouseMove={onMove} onMouseLeave={onLeave} role="img" aria-label="Radar: closer to the centre means a stronger signal" />
}
