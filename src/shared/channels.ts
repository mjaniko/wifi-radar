import type { Band } from './types'

interface ChannelUser {
  band: Band
  channel: number
  width: number
  rssi: number
}

const strength = (rssi: number) => Math.max(0, rssi + 100)

/** Interference on 2.4 GHz channels 1–13; a 20 MHz network bleeds into two channels each side. */
export function load24(nets: readonly ChannelUser[]): number[] {
  return Array.from({ length: 13 }, (_, i) => {
    const ch = i + 1
    let sum = 0
    for (const n of nets) {
      if (n.band !== '2.4') continue
      const reach = n.width >= 40 ? 4 : 2
      const d = Math.abs(n.channel - ch)
      if (d <= reach) sum += strength(n.rssi) * (1 - d / (reach + 1))
    }
    return Math.round(sum)
  })
}

export function recommend24(load: readonly number[]): 1 | 6 | 11 {
  const options = [1, 6, 11] as const
  return options.reduce((best, ch) => ((load[ch - 1] ?? 0) < (load[best - 1] ?? 0) ? ch : best), options[0])
}

export interface ChannelGroup {
  label: string
  from: number
  to: number
  dfs: boolean
}

export const GROUPS_5: readonly ChannelGroup[] = [
  { label: '36–48', from: 36, to: 48, dfs: false },
  { label: '52–64', from: 52, to: 64, dfs: true },
  { label: '100–144', from: 100, to: 144, dfs: true },
  { label: '149–165', from: 149, to: 177, dfs: false }
]

export interface GroupLoad {
  group: ChannelGroup
  count: number
  load: number
}

export function load5(nets: readonly ChannelUser[]): GroupLoad[] {
  return GROUPS_5.map((group) => {
    const inGroup = nets.filter((n) => n.band === '5' && n.channel >= group.from && n.channel <= group.to)
    return { group, count: inGroup.length, load: inGroup.reduce((s, n) => s + strength(n.rssi), 0) }
  })
}

/** Prefers non-DFS groups on a tie, since DFS channels can force the router to move. */
export function recommend5(loads: readonly GroupLoad[]): ChannelGroup {
  const sorted = [...loads].sort((a, b) => a.load - b.load || Number(a.group.dfs) - Number(b.group.dfs))
  return (sorted[0] ?? loads[0]!).group
}
