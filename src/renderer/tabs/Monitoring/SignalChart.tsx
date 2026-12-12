import { useEffect, useRef } from 'react'
import type { SignalSample } from '../../../shared/types'
import { CALL_DBM } from '../../../shared/levels'
import { dbm } from '../../lib/format'
import { token, withAlpha } from '../../lib/theme'

const WINDOW_MS = 30 * 60_000
// Saved history is sampled every 30 s, so only longer gaps mean the Mac was asleep or offline.
const GAP_MS = 45_000
const LO = -90
const HI = -30

function draw(cv: HTMLCanvasElement, samples: SignalSample[], now: number) {
  const ctx = cv.getContext('2d')
  const W = cv.clientWidth
  const H = cv.clientHeight
  if (!ctx || !W) return
  const dpr = window.devicePixelRatio || 1
  cv.width = W * dpr
  cv.height = H * dpr
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  const signal = token('signal')
  const L = 40
  const y = (v: number) => 8 + ((HI - Math.max(LO, Math.min(HI, v))) / (HI - LO)) * (H - 30)
  const x = (t: number) => L + ((t - (now - WINDOW_MS)) / WINDOW_MS) * (W - L - 6)

  ctx.font = '12px -apple-system, system-ui, sans-serif'
  ctx.lineWidth = 1
  ctx.strokeStyle = token('separator')
  ctx.fillStyle = token('label-2')
  ctx.textAlign = 'right'
  for (const v of [-40, -60, -80]) {
    ctx.beginPath()
    ctx.moveTo(L, y(v))
    ctx.lineTo(W, y(v))
    ctx.stroke()
    ctx.fillText(dbm(v), L - 6, y(v) + 4)
  }
  ctx.setLineDash([4, 4])
  ctx.strokeStyle = token('fair')
  ctx.beginPath()
  ctx.moveTo(L, y(CALL_DBM))
  ctx.lineTo(W, y(CALL_DBM))
  ctx.stroke()
  ctx.setLineDash([])
  ctx.textAlign = 'left'
  ctx.fillText('30 min ago', L, H - 4)
  ctx.textAlign = 'right'
  ctx.fillText('now', W - 6, H - 4)

  const pts = samples.filter((s) => s.at >= now - WINDOW_MS)
  // Split into runs so sleep/disconnect gaps show as gaps, not a false slope.
  const runs: SignalSample[][] = []
  pts.forEach((s, i) => {
    const prev = pts[i - 1]
    if (!prev || s.at - prev.at > GAP_MS) runs.push([s])
    else runs[runs.length - 1]!.push(s)
  })
  const base = H - 22
  const grad = ctx.createLinearGradient(0, 8, 0, base)
  grad.addColorStop(0, withAlpha(signal, 0.42))
  grad.addColorStop(1, withAlpha(signal, 0.02))
  for (const run of runs) {
    if (run.length < 2) continue
    ctx.beginPath()
    run.forEach((s, i) => (i ? ctx.lineTo(x(s.at), y(s.rssi)) : ctx.moveTo(x(s.at), y(s.rssi))))
    ctx.lineTo(x(run[run.length - 1]!.at), base)
    ctx.lineTo(x(run[0]!.at), base)
    ctx.closePath()
    ctx.fillStyle = grad
    ctx.fill()
    ctx.beginPath()
    run.forEach((s, i) => (i ? ctx.lineTo(x(s.at), y(s.rssi)) : ctx.moveTo(x(s.at), y(s.rssi))))
    ctx.strokeStyle = signal
    ctx.lineWidth = 1.8
    ctx.lineJoin = 'round'
    ctx.stroke()
  }
  const last = pts[pts.length - 1]
  if (last) {
    ctx.fillStyle = withAlpha(signal, 0.25)
    ctx.beginPath()
    ctx.arc(x(last.at), y(last.rssi), 6, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = signal
    ctx.beginPath()
    ctx.arc(x(last.at), y(last.rssi), 3, 0, Math.PI * 2)
    ctx.fill()
  }
}

export function SignalChart({ samples, now }: { samples: SignalSample[]; now: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const latest = useRef({ samples, now })
  useEffect(() => {
    latest.current = { samples, now }
    if (ref.current) draw(ref.current, samples, now)
  }, [samples, now])
  useEffect(() => {
    const cv = ref.current
    if (!cv) return
    const ro = new ResizeObserver(() => draw(cv, latest.current.samples, latest.current.now))
    ro.observe(cv)
    return () => ro.disconnect()
  }, [])
  return <canvas ref={ref} className="chart" role="img" aria-label="Signal of the connected network over the last 30 minutes" />
}
