import { useState } from 'react'
import type { AppState } from '../../../shared/types'
import { dayTime } from '../../lib/format'
import { SignalChart } from './SignalChart'

const HOUR = 3_600_000

export function MonitoringTab({ state, now }: { state: AppState; now: number }) {
  const [warningsOnly, setWarningsOnly] = useState(false)
  const midnight = new Date(now).setHours(0, 0, 0, 0)
  const drops = state.events.filter((e) => e.kind === 'disconnect' && now - e.at <= HOUR).length
  const roams = state.events.filter((e) => e.kind === 'roam' && e.at >= midnight).length
  const events = warningsOnly ? state.events.filter((e) => e.warn) : state.events
  const ms = (v: number | null) => (v === null ? '—' : `${Math.round(v)} ms`)
  const name = state.connection?.ssid ?? 'Connected network'

  return (
    <div>
      <div className="kv">
        <span><b>{ms(state.ping.routerMs)}</b>Ping to router</span>
        <span><b>{ms(state.ping.internetMs)}</b>Ping to {state.settings.pingHost}</span>
        <span><b>{drops}</b>Drops in the last hour</span>
        <span><b>{roams}</b>Roams today</span>
      </div>
      <div className="ph">
        <h3>Signal, last 30 minutes</h3>
        <span>{name} · dashed line is −70 dBm, where calls start to suffer</span>
      </div>
      <SignalChart samples={state.signal} now={now} />
      <div className="ph" style={{ marginTop: 20 }}>
        <h3>Events</h3>
        <span style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          Kept for 7 days
          <span className="chips" style={{ margin: 0 }}>
            <button aria-pressed={!warningsOnly} onClick={() => setWarningsOnly(false)}>All</button>
            <button aria-pressed={warningsOnly} onClick={() => setWarningsOnly(true)}>Warnings</button>
          </span>
        </span>
      </div>
      {events.length ? (
        <ul className="log">
          {events.slice(0, 100).map((e) => (
            <li key={`${e.at}-${e.kind}-${e.text}`}>
              <time>{dayTime(e.at, now)}</time>
              <span className={e.warn ? 'w' : ''}>{e.text}</span>
            </li>
          ))}
        </ul>
      ) : (
        <div className="empty">{warningsOnly ? 'No warnings in the last 7 days.' : 'Nothing has happened yet. Roams, drops and new networks show up here.'}</div>
      )}
    </div>
  )
}
