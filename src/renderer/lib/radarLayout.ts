export interface Box {
  x: number
  y: number
  w: number
  h: number
}

export interface BlipInput {
  id: string
  /** Distance from centre in px; fixed because it encodes measured signal. */
  r: number
  size: number
}

export interface PlacedBlip extends BlipInput {
  a: number
  x: number
  y: number
}

export function hashAngle(id: string): number {
  let h = 7
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return ((h % 3600) / 3600) * Math.PI * 2
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))

export function overlapArea(a: Box, b: Box): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)
  return w > 0 && h > 0 ? w * h : 0
}

/**
 * Direction isn't measured, so only the angle is free: rotate blips apart until none overlap,
 * starting from last frame's angles so they don't jump between scans.
 */
export function layoutBlips(
  blips: readonly BlipInput[],
  cx: number,
  cy: number,
  prev: ReadonlyMap<string, number>,
  gap = 16,
  keepClear: { a: number; r: number; size: number } | null = null
): PlacedBlip[] {
  const P = blips.map((b) => ({ ...b, a: prev.get(b.id) ?? hashAngle(b.id) }))
  const others = keepClear ? [keepClear] : []
  for (let it = 0; it < 400; it++) {
    let moved = false
    for (let i = 0; i < P.length; i++) {
      const p = P[i]!
      const rest = [...P.slice(i + 1), ...others]
      for (const q of rest) {
        const dx = Math.cos(p.a) * p.r - Math.cos(q.a) * q.r
        const dy = Math.sin(p.a) * p.r - Math.sin(q.a) * q.r
        const need = p.size + q.size + gap
        const d = Math.hypot(dx, dy)
        if (d >= need) continue
        moved = true
        const step = ((need - d) / Math.max(30, Math.min(p.r, q.r))) * 0.5 * Math.sign(wrap(p.a - q.a) || 0.01)
        if (q === keepClear) p.a += 2 * step
        else {
          p.a += step
          q.a -= step
        }
      }
    }
    if (!moved) break
  }
  return P.map((p) => ({ ...p, x: cx + Math.cos(p.a) * p.r, y: cy + Math.sin(p.a) * p.r }))
}

export interface LabelInput {
  blip: PlacedBlip
  w: number
  h: number
  priority: number
}

/** Tries eight spots at three distances around each blip, keeping the one that covers least and points outward. */
export function placeLabels(labels: readonly LabelInput[], obstacles: readonly (Box & { id?: string })[], width: number, height: number, cx: number, cy: number): Map<string, Box> {
  const order = [...labels].sort((a, b) => b.priority - a.priority)
  const out = new Map<string, Box>()

  const choose = ({ blip: p, w, h }: LabelInput): Box => {
    const ux = p.x - cx
    const uy = p.y - cy
    const len = Math.hypot(ux, uy) || 1
    let best: Box = { x: p.x + p.size + 6, y: p.y - h / 2, w, h }
    let bestScore = Infinity
    for (const extra of [0, 14, 30]) {
      const g = p.size + 6 + extra
      const k = g * 0.75
      const spots = [[g, -h / 2], [-g - w, -h / 2], [-w / 2, -g - h], [-w / 2, g], [k, -k - h], [k, k], [-k - w, -k - h], [-k - w, k]] as const
      for (const [dx, dy] of spots) {
        const box = { x: p.x + dx, y: p.y + dy, w, h }
        let score = extra * 2
        for (const o of obstacles) if (o.id !== p.id) score += overlapArea(box, o) * 4
        for (const [id, o] of out) if (id !== p.id) score += overlapArea(box, o) * 20
        if (box.x < 0 || box.y < 0 || box.x + w > width || box.y + h > height) score += 1e5
        score -= (((box.x + w / 2 - p.x) * ux + (box.y + h / 2 - p.y) * uy) / len) * 0.5
        if (score < bestScore) {
          bestScore = score
          best = box
        }
      }
    }
    return best
  }

  for (const label of order) out.set(label.blip.id, choose(label))
  // A few passes let early labels move once they can see where later ones landed.
  for (let pass = 0; pass < 4; pass++) for (const label of order) out.set(label.blip.id, choose(label))
  return out
}
