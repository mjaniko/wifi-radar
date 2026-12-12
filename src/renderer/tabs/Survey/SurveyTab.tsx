import { useState, type FormEvent } from 'react'
import type { AppState, SurveySpot } from '../../../shared/types'
import { BROWSE_DBM, CALL_DBM, type Status } from '../../../shared/levels'
import { StatusIcon } from '../../components/icons'
import { COLORS, dbm } from '../../lib/format'

const status = (rssi: number): Status => (rssi > CALL_DBM ? 'good' : rssi > BROWSE_DBM ? 'fair' : 'poor')
const color = (rssi: number) => COLORS[status(rssi)]
const verdict = (rssi: number) => (rssi > CALL_DBM ? 'Good for calls' : rssi > BROWSE_DBM ? 'Browsing only' : 'Dead zone')

function toCsv(spots: SurveySpot[]): string {
  const q = (v: string) => `"${v.replace(/"/g, '""')}"`
  const rows = spots.map((s) => [q(s.name), q(new Date(s.at).toLocaleString()), q(s.ssid ?? ''), s.rssi, s.txRate, s.pingMs ?? ''].join(','))
  return ['Spot,Recorded,Network,Signal dBm,Link Mbps,Router ping ms', ...rows].join('\n')
}

export function SurveyTab({ state }: { state: AppState }) {
  const [name, setName] = useState('')
  const [sortBySignal, setSortBySignal] = useState(false)
  const [copied, setCopied] = useState(false)
  const conn = state.connection
  const spots = sortBySignal ? [...state.survey].sort((a, b) => b.rssi - a.rssi) : state.survey

  const record = (e: FormEvent) => {
    e.preventDefault()
    void window.wifi.recordSpot(name)
    setName('')
  }
  const copy = () => {
    window.wifi.copy(toCsv(spots))
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  return (
    <div>
      <p className="mute" style={{ marginTop: 0 }}>
        Walk to a spot, name it and record. The app saves the connected network's signal, link rate and router ping there, so you can compare rooms and find dead zones.
      </p>
      <form className="sform" onSubmit={record}>
        <input id="spot-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Spot name, e.g. Balcony" maxLength={40} aria-label="Spot name" autoComplete="off" />
        <button className="btn p" disabled={!conn}>
          {conn ? `Record here (${dbm(conn.rssi)} dBm)` : 'Connect to record'}
        </button>
      </form>
      {spots.length ? (
        <>
          <div className="ph">
            <h3>{spots.length} spot{spots.length === 1 ? '' : 's'}</h3>
            <span className="chips" style={{ margin: 0 }}>
              <button aria-pressed={!sortBySignal} onClick={() => setSortBySignal(false)}>Newest</button>
              <button aria-pressed={sortBySignal} onClick={() => setSortBySignal(true)}>Strongest</button>
              <button onClick={copy}>{copied ? 'Copied' : 'Copy as CSV'}</button>
            </span>
          </div>
          <div className="spots">
            {spots.map((s) => (
              <div className="spot" key={s.id}>
                <span>
                  {s.name}
                  <small>{s.ssid ?? 'Connected network'}</small>
                </span>
                <span><i style={{ width: `${Math.max(4, Math.min(100, ((s.rssi + 95) / 60) * 100))}%`, background: color(s.rssi) }} /></span>
                <span>{dbm(s.rssi)} dBm</span>
                <span>
                  <StatusIcon status={status(s.rssi)} /> {verdict(s.rssi)}
                  <small>{s.txRate} Mbps{s.pingMs !== null ? ` · ${Math.round(s.pingMs)} ms` : ''}</small>
                </span>
                <button className="x" aria-label={`Delete ${s.name}`} onClick={() => void window.wifi.deleteSpot(s.id)}>✕</button>
              </div>
            ))}
          </div>
        </>
      ) : (
        <div className="empty">No spots yet. Record one in each room to compare coverage.</div>
      )}
    </div>
  )
}
