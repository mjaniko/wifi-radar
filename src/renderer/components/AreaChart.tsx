import { useEffect, useId, useRef, useState } from 'react'

interface Props {
  values: number[]
  color: string
  height: number
  /** Fixed scale bounds; default to the data range with some headroom. */
  min?: number
  max?: number
  width?: number
  marker?: 'dot' | 'diamond'
  label?: string
}

/** Line chart with a gradient-filled area and a marker on the latest value. */
export function AreaChart({ values, color, height, min, max, width: fixedWidth, marker = 'dot', label }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const [measured, setMeasured] = useState(0)
  const gid = useId().replace(/:/g, '')
  const width = fixedWidth ?? measured

  useEffect(() => {
    if (fixedWidth || !ref.current) return
    const el = ref.current
    const ro = new ResizeObserver(([e]) => setMeasured(Math.floor(e!.contentRect.width)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [fixedWidth])

  const pad = 5
  let body = null
  if (width > 0 && values.length > 1) {
    const lo = min ?? Math.min(...values)
    const hiRaw = max ?? Math.max(...values)
    const hi = hiRaw === lo ? lo + 1 : hiRaw + (max === undefined ? (hiRaw - lo) * 0.15 : 0)
    const x = (i: number) => (i / (values.length - 1)) * (width - pad * 2) + pad
    const y = (v: number) => pad + (1 - (Math.min(hi, Math.max(lo, v)) - lo) / (hi - lo)) * (height - pad * 2)
    const line = values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('')
    const area = `${line}L${x(values.length - 1).toFixed(1)},${height}L${x(0).toFixed(1)},${height}Z`
    const ex = x(values.length - 1)
    const ey = y(values[values.length - 1]!)
    body = (
      <>
        <defs>
          <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" style={{ stopColor: color, stopOpacity: 0.45 }} />
            <stop offset="100%" style={{ stopColor: color, stopOpacity: 0.02 }} />
          </linearGradient>
        </defs>
        <path d={area} fill={`url(#${gid})`} />
        <path d={line} fill="none" style={{ stroke: color }} strokeWidth={1.8} strokeLinejoin="round" strokeLinecap="round" />
        {marker === 'diamond' ? (
          <rect x={ex - 4} y={ey - 4} width={8} height={8} style={{ fill: color }} transform={`rotate(45 ${ex} ${ey})`} />
        ) : (
          <>
            <circle cx={ex} cy={ey} r={6} style={{ fill: color }} opacity={0.25} />
            <circle cx={ex} cy={ey} r={3} style={{ fill: color }} />
          </>
        )}
      </>
    )
  }
  return (
    <div ref={ref} className="area-chart" style={{ height, width: fixedWidth }} role={label ? 'img' : undefined} aria-label={label}>
      <svg width={width} height={height} aria-hidden>
        {body}
      </svg>
    </div>
  )
}
