import type { Band } from './types'

export interface ChannelUser {
  id?: string
  ssid: string | null
  band: Band
  channel: number
  width: number
  rssi: number
  status?: string
}

export type Crowding = 'Clear' | 'Busy' | 'Crowded'

const strength = (rssi: number) => Math.max(0, rssi + 100)

/** One neighbour at about −50 dBm scores 50, so a single strong network makes a channel busy. */
export const crowding = (load: number): Crowding => (load < 20 ? 'Clear' : load < 60 ? 'Busy' : 'Crowded')

/** A change is only worth it when it clearly beats the current channel. */
const WORTH_MOVING = 15

const reach24 = (n: ChannelUser) => (n.width >= 40 ? 4 : 2)

/** Interference on 2.4 GHz channels 1–13; a 20 MHz network bleeds into two channels each side. */
export function load24(nets: readonly ChannelUser[]): number[] {
  return Array.from({ length: 13 }, (_, i) => {
    const ch = i + 1
    let sum = 0
    for (const n of nets) {
      if (n.band !== '2.4') continue
      const d = Math.abs(n.channel - ch)
      if (d <= reach24(n)) sum += strength(n.rssi) * (1 - d / (reach24(n) + 1))
    }
    return Math.round(sum)
  })
}

export function recommend24(load: readonly number[]): 1 | 6 | 11 {
  const options = [1, 6, 11] as const
  return options.reduce((best, ch) => ((load[ch - 1] ?? 0) < (load[best - 1] ?? 0) ? ch : best), options[0])
}

export interface Block5 {
  label: string
  from: number
  to: number
  /** Shared with weather radar: the router may have to leave it at short notice. */
  dfs: boolean
}

/** The six 80 MHz blocks most routers choose between. */
export const BLOCKS_5: readonly Block5[] = [
  { label: '36–48', from: 36, to: 48, dfs: false },
  { label: '52–64', from: 52, to: 64, dfs: true },
  { label: '100–112', from: 100, to: 112, dfs: true },
  { label: '116–128', from: 116, to: 128, dfs: true },
  { label: '132–144', from: 132, to: 144, dfs: true },
  { label: '149–161', from: 149, to: 177, dfs: false }
]

export const blockOf = (channel: number) => BLOCKS_5.findIndex((b) => channel >= b.from && channel <= b.to)

export interface BandPlan {
  /** Interference score per channel (2.4 GHz) or per block (5 GHz). */
  load: number[]
  /** Your router's channel on this band, if you have one there. */
  yourChannel: number | null
  /** Index into `load` for your channel, and for the recommended one. */
  yourSlot: number | null
  bestSlot: number
  crowding: Crowding | null
  changeNeeded: boolean
  /** Other networks overlapping your channel, strongest first. */
  neighbours: ChannelUser[]
}

const isYours = (n: ChannelUser, ssid: string | null) => n.status === 'connected' || (ssid !== null && n.ssid === ssid)
const strongest = (list: ChannelUser[]) => list.reduce<ChannelUser | null>((a, b) => (!a || b.rssi > a.rssi ? b : a), null)

/** Networks named like yours count as yours (both radios of a router), never as interference. */
export function plan24(nets: readonly ChannelUser[], yourSsid: string | null): BandPlan {
  const band = nets.filter((n) => n.band === '2.4')
  const others = band.filter((n) => !isYours(n, yourSsid))
  const load = load24(others)
  const yours = strongest(band.filter((n) => isYours(n, yourSsid)))
  const best = recommend24(load)
  const yourSlot = yours ? yours.channel - 1 : null
  const here = yourSlot === null ? 0 : (load[yourSlot] ?? 0)
  return {
    load,
    yourChannel: yours?.channel ?? null,
    yourSlot,
    bestSlot: best - 1,
    crowding: yours ? crowding(here) : null,
    changeNeeded: yours !== null && here - (load[best - 1] ?? 0) >= WORTH_MOVING,
    neighbours: yours ? others.filter((n) => Math.abs(n.channel - yours.channel) <= reach24(n)).sort((a, b) => b.rssi - a.rssi) : []
  }
}

export function plan5(nets: readonly ChannelUser[], yourSsid: string | null): BandPlan {
  const band = nets.filter((n) => n.band === '5')
  const others = band.filter((n) => !isYours(n, yourSsid))
  const load = BLOCKS_5.map((_, i) => others.filter((n) => blockOf(n.channel) === i).reduce((s, n) => s + strength(n.rssi), 0))
  const yours = strongest(band.filter((n) => isYours(n, yourSsid)))
  const yourSlot = yours ? blockOf(yours.channel) : -1
  const ranked = BLOCKS_5.map((b, i) => ({ i, load: load[i]!, dfs: b.dfs })).sort((a, b) => a.load - b.load || Number(a.dfs) - Number(b.dfs) || a.i - b.i)
  const here = yourSlot >= 0 ? load[yourSlot]! : 0
  const changeNeeded = yourSlot >= 0 && here - ranked[0]!.load >= WORTH_MOVING
  return {
    load,
    yourChannel: yours?.channel ?? null,
    yourSlot: yourSlot >= 0 ? yourSlot : null,
    // Staying put beats moving to an equally quiet block.
    bestSlot: yourSlot >= 0 && !changeNeeded ? yourSlot : ranked[0]!.i,
    crowding: yourSlot >= 0 ? crowding(here) : null,
    changeNeeded,
    neighbours: yourSlot >= 0 ? others.filter((n) => blockOf(n.channel) === yourSlot).sort((a, b) => b.rssi - a.rssi) : []
  }
}
