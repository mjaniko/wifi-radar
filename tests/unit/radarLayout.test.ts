import { describe, expect, it } from 'vitest'
import { layoutBlips, overlapArea, placeLabels } from '../../src/renderer/lib/radarLayout'

// The nine networks from the plan mock-up, which overlapped before layout existed.
const rings = [-44, -52, -63, -66, -71, -74, -78, -80, -83]
const R = 220
const blips = rings.map((rssi, i) => ({ id: `net-${i}`, r: Math.max(46, ((-30 - rssi) / 62) * R), size: i === 0 ? 20 : 16 }))

describe('radar layout', () => {
  const placed = layoutBlips(blips, 300, 300, new Map(), 16, { a: Math.PI / 2, r: 22, size: 24 })

  it('keeps each blip at its signal radius', () => {
    placed.forEach((p, i) => expect(Math.hypot(p.x - 300, p.y - 300)).toBeCloseTo(blips[i]!.r, 5))
  })

  it('leaves no two blips overlapping', () => {
    for (let i = 0; i < placed.length; i++)
      for (let j = i + 1; j < placed.length; j++) {
        const a = placed[i]!
        const b = placed[j]!
        expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(a.size + b.size)
      }
  })

  it('is stable when fed its own angles', () => {
    const again = layoutBlips(blips, 300, 300, new Map(placed.map((p) => [p.id, p.a])))
    again.forEach((p, i) => expect(p.a).toBeCloseTo(placed[i]!.a, 6))
  })

  it('places labels that do not overlap each other or the canvas edge', () => {
    const obstacles = placed.map((p) => ({ id: p.id, x: p.x - p.size, y: p.y - p.size, w: p.size * 2, h: p.size * 2 }))
    const boxes = [...placeLabels(placed.map((blip, i) => ({ blip, w: 110, h: 34, priority: -i })), obstacles, 600, 600, 300, 300).values()]
    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i]!
      expect(b.x).toBeGreaterThanOrEqual(0)
      expect(b.x + b.w).toBeLessThanOrEqual(600)
      for (let j = i + 1; j < boxes.length; j++) expect(overlapArea(b, boxes[j]!)).toBe(0)
    }
  })
})
