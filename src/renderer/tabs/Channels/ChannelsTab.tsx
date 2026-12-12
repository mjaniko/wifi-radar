import { useMemo } from 'react'
import { load24, load5, recommend24, recommend5 } from '../../../shared/channels'
import type { AppState, Network } from '../../../shared/types'
import { networkName } from '../../lib/format'

const NON_OVERLAPPING = new Set([1, 6, 11])

export function ChannelsTab({ state }: { state: AppState }) {
  const namesVisible = state.location === 'authorized'
  const mine = state.networks.find((n) => n.status === 'connected')
  // Your own router shouldn't count as interference against itself.
  const others = useMemo(() => state.networks.filter((n) => n.status !== 'connected'), [state.networks])
  const l24 = useMemo(() => load24(others), [others])
  const l5 = useMemo(() => load5(others), [others])
  const max24 = Math.max(1, ...l24)
  const max5 = Math.max(1, ...l5.map((g) => g.count))
  const best24 = recommend24(l24)
  const best5 = recommend5(l5)
  const six = state.networks.filter((n) => n.band === '6')
  const names = (list: Network[]) => list.map((n) => networkName(n, namesVisible).text).join(', ')

  const onCh = (ch: number) => state.networks.filter((n) => n.band === '2.4' && Math.abs(n.channel - ch) <= (n.width >= 40 ? 4 : 2))

  let advice: string
  if (!mine) advice = 'Connect to your own network to get advice for its channel.'
  else if (mine.band === '2.4') advice = mine.channel === best24 ? `Your router is already on channel ${best24}, the quietest choice.` : `Your router uses channel ${mine.channel}. Moving it to channel ${best24} would meet less interference.`
  else if (mine.band === '5') {
    const inBest = mine.channel >= best5.from && mine.channel <= best5.to
    advice = inBest ? `Your router's channel ${mine.channel} is in the quietest 5 GHz group.` : `Your router uses channel ${mine.channel}. Channels ${best5.label} are quieter${best5.dfs ? ' (DFS: the router may need to switch if radar is detected)' : ''}.`
  } else advice = 'You are on 6 GHz, which has plenty of clean channels.'

  return (
    <div>
      <div className="two">
        <div>
          <div className="ph">
            <h3>2.4 GHz congestion</h3>
            <span>Each network spreads over neighbouring channels</span>
          </div>
          <div className="cols">
            {l24.map((v, i) => {
              const ch = i + 1
              const users = onCh(ch)
              return (
                <div key={ch} title={users.length ? names(users) : 'No networks'}>
                  <small>{v ? Math.round((v / max24) * 100) : 0}</small>
                  <b className={mine?.band === '2.4' && mine.channel === ch ? 'mine' : ''} style={{ height: `${Math.max(2, (v / max24) * 100)}%`, background: 'var(--b24)', opacity: NON_OVERLAPPING.has(ch) ? 1 : 0.5 }} />
                </div>
              )
            })}
          </div>
          <div className="clab">{l24.map((_, i) => <span key={i}>{i + 1}</span>)}</div>
          <p className="mute" style={{ fontSize: 12 }}>Only 1, 6 and 11 avoid overlapping each other (shown solid). Hover a column to see who is there.</p>
        </div>
        <div>
          <div className="ph">
            <h3>5 GHz channel groups</h3>
            <span>Networks per group</span>
          </div>
          <div className="cols">
            {l5.map((g) => (
              <div key={g.group.label} title={names(others.filter((n) => n.band === '5' && n.channel >= g.group.from && n.channel <= g.group.to)) || 'No networks'}>
                <small>{g.count}</small>
                <b className={mine?.band === '5' && mine.channel >= g.group.from && mine.channel <= g.group.to ? 'mine' : ''} style={{ height: `${Math.max(2, (g.count / max5) * 100)}%`, background: 'var(--b5)' }} />
              </div>
            ))}
          </div>
          <div className="clab">{l5.map((g) => <span key={g.group.label}>{g.group.label}{g.group.dfs ? '*' : ''}</span>)}</div>
          <p className="mute" style={{ fontSize: 12 }}>* DFS channels: shared with weather radar, so routers may have to move off them. 6 GHz: {six.length} network{six.length === 1 ? '' : 's'} nearby.</p>
        </div>
      </div>
      <div className="rec">
        Best channels for a router here: <b>2.4 GHz → channel {best24}</b>, <b>5 GHz → {best5.label}</b>. {advice}
        {mine && <span className="mute"> Your network is outlined in green.</span>}
      </div>
    </div>
  )
}
