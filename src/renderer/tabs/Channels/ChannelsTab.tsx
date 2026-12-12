import { useMemo } from 'react'
import { BLOCKS_5, blockOf, crowding, plan24, plan5, type BandPlan, type ChannelUser, type Crowding } from '../../../shared/channels'
import type { AppState } from '../../../shared/types'
import { Hint } from '../../components/Hint'
import { StatusIcon } from '../../components/icons'
import { dbm, networkName } from '../../lib/format'

const LEVEL_CLASS: Record<Crowding, string> = { Clear: 'ok', Busy: 'mid', Crowded: 'bad' }
const LEVEL_STATUS = { Clear: 'good', Busy: 'fair', Crowded: 'poor' } as const
const LEVEL_TEXT: Record<Crowding, string> = {
  Clear: 'Few or no neighbours overlap your channel.',
  Busy: 'Some neighbours overlap your channel; speed can dip when they are busy.',
  Crowded: 'Strong neighbours overlap your channel; expect slowdowns.'
}

interface Slot {
  label: string
  load: number
  users: ChannelUser[]
  mark?: string
}

function BandCard(props: {
  title: string
  tip: string
  plan: BandPlan
  slots: Slot[]
  slotName: (i: number) => string
  note: string
  namesVisible: boolean
}) {
  const { plan, slots, slotName } = props
  const yours = plan.yourSlot
  const level = plan.crowding
  return (
    <section className="band-card">
      <header>
        <h3>
          {props.title} <Hint text={props.tip} />
        </h3>
        {level ? (
          <span className={`level ${LEVEL_CLASS[level]}`}>
            <StatusIcon status={LEVEL_STATUS[level]} /> {level}
          </span>
        ) : (
          <span className="level off">Not used by your network</span>
        )}
      </header>

      <div className="facts">
        <div>
          <small>Your router</small>
          <b>{yours === null ? '—' : slotName(yours)}</b>
        </div>
        <div>
          <small>Best choice</small>
          <b className={plan.changeNeeded ? 'go' : ''}>{slotName(plan.bestSlot)}</b>
          {yours !== null && <em>{plan.changeNeeded ? 'Worth switching' : yours === plan.bestSlot ? 'You are already on it' : 'No real difference'}</em>}
        </div>
      </div>
      {level && <p className="mute small">{LEVEL_TEXT[level]}</p>}

      <div className="strip" role="list" aria-label={`${props.title} channels`}>
        {slots.map((s, i) => {
          const c = crowding(s.load)
          const who = s.users.length ? s.users.map((u) => networkName(u, props.namesVisible).text).join(', ') : 'nobody'
          return (
            <div
              key={s.label}
              role="listitem"
              className={`slot ${LEVEL_CLASS[c]}${i === yours ? ' yours' : ''}${i === plan.bestSlot && plan.changeNeeded ? ' best' : ''}`}
              title={`${slotName(i)}: ${c}. Overlapping: ${who}.`}
            >
              <span>{s.label}</span>
              {s.mark && <i>{s.mark}</i>}
            </div>
          )
        })}
      </div>

      <div className="neigh">
        <small>Sharing your channel</small>
        {yours === null ? (
          <p className="mute">Your network doesn't use this band.</p>
        ) : plan.neighbours.length ? (
          <ul>
            {plan.neighbours.slice(0, 4).map((n, i) => (
              <li key={`${n.id ?? n.ssid}-${i}`}>
                <span>{networkName(n, props.namesVisible).text}</span>
                <span className="mute">ch {n.channel}</span>
                <span className="mute">{dbm(n.rssi)} dBm</span>
              </li>
            ))}
            {plan.neighbours.length > 4 && <li className="mute">and {plan.neighbours.length - 4} more</li>}
          </ul>
        ) : (
          <p className="mute">Nobody else overlaps your channel.</p>
        )}
      </div>
      <p className="note">{props.note}</p>
    </section>
  )
}

export function ChannelsTab({ state }: { state: AppState }) {
  const conn = state.connection
  const yourSsid = conn?.ssid ?? null
  const namesVisible = state.location === 'authorized'
  const nets = state.networks
  const p24 = useMemo(() => plan24(nets, yourSsid), [nets, yourSsid])
  const p5 = useMemo(() => plan5(nets, yourSsid), [nets, yourSsid])
  const others = nets.filter((n) => n.status !== 'connected' && (yourSsid === null || n.ssid !== yourSsid))
  const six = others.filter((n) => n.band === '6').length

  const slots24: Slot[] = p24.load.map((load, i) => ({
    label: String(i + 1),
    load,
    users: others.filter((n) => n.band === '2.4' && Math.abs(n.channel - (i + 1)) <= (n.width >= 40 ? 4 : 2)),
    mark: [1, 6, 11].includes(i + 1) ? '•' : undefined
  }))
  const slots5: Slot[] = BLOCKS_5.map((b, i) => ({
    label: b.label,
    load: p5.load[i]!,
    users: others.filter((n) => n.band === '5' && blockOf(n.channel) === i),
    mark: b.dfs ? 'radar' : undefined
  }))

  const moves = [
    p24.changeNeeded && `2.4 GHz to channel ${p24.bestSlot + 1}`,
    p5.changeNeeded && `5 GHz to channels ${BLOCKS_5[p5.bestSlot]!.label}`
  ].filter(Boolean) as string[]

  const verdict = !conn
    ? { cls: 'idle', title: 'Connect to your Wi-Fi to get channel advice', text: 'The advice compares your router’s channel with the networks around you.' }
    : moves.length
      ? { cls: 'act', title: `Move ${moves.join(' and ')}`, text: 'Fewer neighbours use that channel, so your Wi-Fi gets less interference. You change the channel in your router’s settings.' }
      : { cls: 'good', title: 'Your Wi-Fi channels look good', text: 'No change needed: the networks around you barely overlap with yours.' }

  return (
    <div className="channels">
      <div className={`verdict ${verdict.cls}`}>
        <span className="vicon" aria-hidden>{verdict.cls === 'good' ? '✓' : verdict.cls === 'act' ? '!' : '?'}</span>
        <div>
          <h3>{verdict.title}</h3>
          <p>{verdict.text}</p>
        </div>
        {state.net.router && conn && (
          <button className={`btn${moves.length ? ' p' : ''}`} onClick={() => window.wifi.openRouterSettings()}>
            Open router settings
          </button>
        )}
      </div>

      <div className="two">
        <BandCard
          title="2.4 GHz"
          tip="Longer range, slower, and shared by most neighbours and smart-home devices. Only channels 1, 6 and 11 don't overlap each other."
          plan={p24}
          slots={slots24}
          slotName={(i) => `Channel ${i + 1}`}
          namesVisible={namesVisible}
          note="• marks channels 1, 6 and 11, the only ones that don’t overlap each other."
        />
        <BandCard
          title="5 GHz"
          tip="Faster with shorter range. Routers use wide 80 MHz blocks of four channels, shown here as one box each."
          plan={p5}
          slots={slots5}
          slotName={(i) => `Channels ${BLOCKS_5[i]!.label}`}
          namesVisible={namesVisible}
          note={`“radar” blocks are shared with weather radar, so a router may have to switch away from them briefly. 6 GHz: ${six ? `${six} network${six === 1 ? '' : 's'} nearby` : 'no other networks nearby'}.`}
        />
      </div>

      <div className="levels" aria-hidden>
        <span><i className="ok" />Clear</span>
        <span><i className="mid" />Busy</span>
        <span><i className="bad" />Crowded</span>
        <span><i className="yours" />Your router</span>
        <span className="mute">Hover a box to see who is on it.</span>
      </div>
    </div>
  )
}
