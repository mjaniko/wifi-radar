import { useEffect, useRef } from 'react'
import { signalLevel } from '../../../shared/signal'
import type { Network } from '../../../shared/types'
import { BAND_COLOR, COLORS, dbm, networkName, statusLine } from '../../lib/format'
import { layoutBlips, placeLabels, type Box } from '../../lib/radarLayout'
import { prefersReducedMotion } from '../../lib/useWifi'

const RMAX = -30
const RMIN = -92
const RINGS = [-40, -55, -70, -85]
const MAC_CLEAR = { a: Math.PI / 2, r: 22, size: 24 }

interface Props {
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

function draw(cv: HTMLCanvasElement, p: Props, angles: Map<string, number>, pulse: number): Hit[] {
  const ctx = cv.getContext('2d')
  const W = cv.clientWidth
  if (!ctx || !W) return []
  const dpr = window.devicePixelRatio || 1
  if (cv.width !== Math.round(W * dpr)) cv.width = cv.height = Math.round(W * dpr)
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, W, W)
  const c = W / 2
  const R = c - Math.min(70, c * 0.2)

  const bg = ctx.createRadialGradient(c, c, 0, c, c, R)
  bg.addColorStop(0, '#1c2b36')
  bg.addColorStop(1, '#141a21')
  ctx.fillStyle = bg
  ctx.beginPath()
  ctx.arc(c, c, R, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = '#33404d'
  ctx.lineWidth = 1
  ctx.stroke()
  ctx.setLineDash([3, 5])
  for (const d of RINGS) {
    ctx.beginPath()
    ctx.arc(c, c, radiusFor(d, R), 0, Math.PI * 2)
    ctx.stroke()
  }
  ctx.setLineDash([])
  ctx.strokeStyle = '#252e38'
  ctx.beginPath()
  ctx.moveTo(c - R, c)
  ctx.lineTo(c + R, c)
  ctx.moveTo(c, c - R)
  ctx.lineTo(c, c + R)
  ctx.stroke()
  ctx.font = '12px -apple-system, system-ui, sans-serif'
  ctx.fillStyle = COLORS.mute
  ctx.textAlign = 'left'
  for (const d of RINGS) ctx.fillText(dbm(d), c + 5, c - radiusFor(d, R) + 14)

  if (pulse >= 0) {
    ctx.strokeStyle = `rgba(96,165,250,${0.5 * (1 - pulse)})`
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.arc(c, c, R * pulse, 0, Math.PI * 2)
    ctx.stroke()
  }
  ctx.fillStyle = '#f3f6f9'
  ctx.beginPath()
  ctx.arc(c, c, 7, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = COLORS.mute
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

  for (const b of blips) {
    const n = byId.get(b.id)!
    const connected = n.status === 'connected'
    const color = BAND_COLOR[n.band]
    ctx.globalAlpha = dimOthers && n.id !== p.selected && !connected ? 0.5 : 1
    ctx.fillStyle = connected ? '#1e3550' : '#161d25'
    ctx.beginPath()
    ctx.arc(b.x, b.y, b.size, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = connected ? COLORS.ok : n.status === 'new' && n.ssid ? '#4b5563' : color
    ctx.lineWidth = connected ? 3 : 2
    if (!n.ssid) ctx.setLineDash([3, 3])
    ctx.stroke()
    ctx.setLineDash([])
    if (n.id === p.selected) {
      ctx.strokeStyle = COLORS.ink
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.arc(b.x, b.y, b.size + 5, 0, Math.PI * 2)
      ctx.stroke()
    }
    const lit = signalLevel(n.rssi) - 1
    for (let i = 0; i < 3; i++) {
      ctx.strokeStyle = i < lit ? color : '#3a4350'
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
      ctx.fillStyle = COLORS.hot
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
    ctx.globalAlpha = dimOthers && n.id !== p.selected && !connected ? 0.5 : 1
    ctx.fillStyle = 'rgba(15,19,24,.86)'
    ctx.beginPath()
    ctx.roundRect(box.x, box.y, box.w, box.h, 6)
    ctx.fill()
    ctx.textAlign = 'left'
    ctx.fillStyle = COLORS.ink
    ctx.font = fontName(n)
    ctx.fillText(networkName(n, p.namesVisible).text, box.x + 5, box.y + 14)
    ctx.font = '12px -apple-system, system-ui, sans-serif'
    ctx.fillStyle = connected ? COLORS.ok : n.security.unsecured ? COLORS.hot : COLORS.mute
    ctx.fillText(statusLine(n, p.namesVisible), box.x + 5, box.y + 29)
    hits.push({ id: n.id, x: b.x, y: b.y, label: box })
  }
  ctx.globalAlpha = 1
  return hits
}

export function RadarCanvas(props: Props) {
  const ref = useRef<HTMLCanvasElement>(null)
  const angles = useRef(new Map<string, number>())
  const hits = useRef<Hit[]>([])
  const latest = useRef(props)
  const pulse = useRef(-1)

  useEffect(() => {
    latest.current = props
    if (ref.current) hits.current = draw(ref.current, props, angles.current, pulse.current)
  })

  useEffect(() => {
    const cv = ref.current
    if (!cv) return
    const ro = new ResizeObserver(() => {
      hits.current = draw(cv, latest.current, angles.current, pulse.current)
    })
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
      hits.current = draw(cv, latest.current, angles.current, pulse.current)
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

  return <canvas ref={ref} className="radar" onClick={onClick} role="img" aria-label="Radar: closer to the centre means a stronger signal" />
}
