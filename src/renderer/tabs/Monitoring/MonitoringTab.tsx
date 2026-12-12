import { useState } from 'react'
import type { AppState } from '../../../shared/types'
import { AreaChart } from '../../components/AreaChart'
import { dayTime, rate } from '../../lib/format'
import { SignalChart } from './SignalChart'

const HOUR = 3_600_000

function bytes(n: number): string {
  if (n < 1e3) return `${n} B`
  if (n < 1e6) return `${(n / 1e3).toFixed(1)} KB`
  if (n < 1e9) return `${(n / 1e6).toFixed(1)} MB`
  return `${(n / 1e9).toFixed(2)} GB`
}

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
      <div className="tput">
        <div className="tcard down">
          <h4>Download</h4>
          <div className="trow">
            <span>{bytes(state.throughput.sessionRx)}</span>
            <span>{rate(state.throughput.rxBps)}</span>
          </div>
          <AreaChart values={state.throughput.history.map((s) => s.rx)} min={0} color="var(--download)" height={80} marker="diamond" label="Download speed over the last two minutes" />
        </div>
        <div className="tcard up">
          <h4>Upload</h4>
          <div className="trow">
            <span>{bytes(state.throughput.sessionTx)}</span>
            <span>{rate(state.throughput.txBps)}</span>
          </div>
          <AreaChart values={state.throughput.history.map((s) => s.tx)} min={0} color="var(--upload)" height={80} marker="diamond" label="Upload speed over the last two minutes" />
        </div>
      </div>
      <p className="note" style={{ marginTop: -4 }}>Totals since Wi-Fi Radar started · charts show the last 2 minutes.</p>
      <div className="ph">
        <h3>Signal, last 30 minutes</h3>
        <span>{name} · dashed line is −67 dBm, where video calls start to suffer</span>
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
