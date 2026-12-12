import type { AppState, SpeedResult } from '../../../shared/types'
import { StatusIcon } from '../../components/icons'
import { dayTime } from '../../lib/format'

const EXPECTED_MS = 20_000

/** Responsiveness bands from the IETF responsiveness draft (round trips per minute under load). */
function rpmLabel(rpm: number | null): string {
  if (rpm === null) return 'Not measured'
  if (rpm >= 6000) return 'Excellent: no lag even when the line is busy'
  if (rpm >= 1000) return 'Good: calls and games stay smooth under load'
  if (rpm >= 300) return 'Fair: some lag on calls while something downloads'
  return 'Poor: calls and games freeze when the line is busy'
}

interface Use {
  name: string
  ok: boolean
  why: string
}

/** Rough everyday guide; thresholds are common streaming and calling requirements, not guarantees. */
function uses(r: SpeedResult): Use[] {
  const rpm = r.rpm ?? 0
  const lat = r.idleLatencyMs ?? 999
  return [
    { name: 'Web and email', ok: r.downMbps >= 5, why: 'needs about 5 Mbps down' },
    { name: 'HD video calls', ok: r.downMbps >= 4 && r.upMbps >= 3 && rpm >= 300, why: 'needs 3–4 Mbps each way and fair responsiveness' },
    { name: '4K streaming', ok: r.downMbps >= 25, why: 'needs about 25 Mbps down' },
    { name: 'Online gaming', ok: lat <= 60 && rpm >= 300, why: 'needs low latency (under 60 ms) more than speed' },
    { name: 'Large uploads and backups', ok: r.upMbps >= 50, why: 'comfortable from about 50 Mbps up' }
  ]
}

export function SpeedTab({ state, now }: { state: AppState; now: number }) {
  const { speed, connection } = state
  const r = speed.last
  const elapsed = speed.running && speed.startedAt ? Math.max(0, now - speed.startedAt) : 0
  const progress = speed.running ? Math.min(95, (elapsed / EXPECTED_MS) * 100) : r ? 100 : 0
  const maxDown = Math.max(connection?.txRate ?? 0, ...speed.history.map((h) => h.downMbps), 1)

  return (
    <div>
      <div className="sp">
        <div>
          <small>Download</small>
          <div className="big">{r ? Math.round(r.downMbps) : '—'}<em>Mbps</em></div>
        </div>
        <div>
          <small>Upload</small>
          <div className="big">{r ? Math.round(r.upMbps) : '—'}<em>Mbps</em></div>
        </div>
        <div>
          <small>Idle latency</small>
          <div className="big">{r?.idleLatencyMs ?? '—'}<em>ms</em></div>
        </div>
        <div>
          <small>Responsiveness</small>
          <div className="big">{r?.rpm ?? '—'}<em>RPM</em></div>
          <small>{r ? rpmLabel(r.rpm) : 'Round trips per minute while the line is busy'}</small>
        </div>
      </div>
      <div className="prog" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress)}>
        <span style={{ width: `${progress}%` }} />
      </div>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
        <button className="btn p" disabled={speed.running} onClick={() => void window.wifi.runSpeedTest()}>
          {speed.running ? 'Testing…' : 'Run speed test'}
        </button>
        <span className={speed.error ? 'err' : 'mute'}>
          {speed.error ? `Test failed: ${speed.error}` : speed.running ? `${speed.phase ?? 'Testing'} ${Math.round(elapsed / 1000)} s` : "Uses Apple's built-in networkQuality against Apple's test servers. Takes about 20 seconds."}
        </span>
      </div>
      {r && !speed.running && (
        <section className="uses" aria-label="What this connection can handle">
          <h3>What this connection can handle</h3>
          <ul>
            {uses(r).map((u) => (
              <li key={u.name} className={u.ok ? 'ok' : 'no'}>
                <StatusIcon status={u.ok ? 'good' : 'poor'} size={14} />
                <b>{u.name}</b>
                <span>{u.ok ? 'Yes' : 'Not reliably'} · {u.why}</span>
              </li>
            ))}
          </ul>
          <p className="note">A rough guide based on the last test, not a guarantee.</p>
        </section>
      )}
      <div className="ph" style={{ marginTop: 24 }}>
        <h3>Recent tests</h3>
        <span>Download, scaled to {connection ? `your ${connection.txRate} Mbps link rate` : 'the fastest test'}</span>
      </div>
      {speed.history.length ? (
        <div className="hist">
          {speed.history.slice(0, 10).map((h) => (
            <div key={h.at}>
              <span>{dayTime(h.at, now)}</span>
              <span><i style={{ width: `${Math.min(100, (h.downMbps / maxDown) * 100)}%` }} /></span>
              <span>{Math.round(h.downMbps)} ↓ / {Math.round(h.upMbps)} ↑</span>
            </div>
          ))}
        </div>
      ) : (
        <div className="empty">No tests yet. Results are kept for 90 days.</div>
      )}
    </div>
  )
}
