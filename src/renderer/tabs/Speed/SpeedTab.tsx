import type { AppState, SpeedResult } from '../../../shared/types'
import { AreaChart } from '../../components/AreaChart'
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

type Level = { status: 'good' | 'fair' | 'poor'; word: string }

function rpmLevel(rpm: number | null): Level | null {
  if (rpm === null) return null
  if (rpm >= 1000) return { status: 'good', word: rpm >= 6000 ? 'Excellent' : 'Good' }
  if (rpm >= 300) return { status: 'fair', word: 'Fair' }
  return { status: 'poor', word: 'Poor' }
}

const RING = 2 * Math.PI * 96

const mbps = (bytesPerSec: number) => (bytesPerSec * 8) / 1e6
const fmt = (v: number) => (v < 10 ? v.toFixed(1) : String(Math.round(v)))

function Dial({ running, progress, seconds, hasResult }: { running: boolean; progress: number; seconds: number; hasResult: boolean }) {
  const left = Math.max(1, Math.round(EXPECTED_MS / 1000 - seconds))
  return (
    <div className={`dial${running ? ' running' : ''}`}>
      <svg viewBox="0 0 220 220" aria-hidden>
        <circle cx="110" cy="110" r="96" className="track" />
        <circle cx="110" cy="110" r="96" className="arc" strokeDasharray={RING} strokeDashoffset={RING * (1 - progress)} />
      </svg>
      <div className="dial-center">
        {running ? (
          <div className="dial-live" role="status" title="Apple picks the nearest server from its content network">
            <span className="live-dot">Live</span>
            <b>{seconds} s</b>
            <span>{seconds * 1000 < EXPECTED_MS ? `about ${left} s left` : 'finishing…'}</span>
          </div>
        ) : (
          <button className="go" onClick={() => void window.wifi.runSpeedTest()}>
            <b>{hasResult ? 'Test again' : 'Start'}</b>
            <span>about 20 s</span>
          </button>
        )}
      </div>
    </div>
  )
}

interface ResultProps {
  label: string
  arrow: string
  color: string
  link: number | null
  /** Final figure from networkQuality, shown when not testing. */
  value: number | null
  /** Per-second Mbps from the Wi-Fi interface while the test runs. */
  live: number[] | null
}

function Result({ label, arrow, color, link, value, live }: ResultProps) {
  const now = live ? (live[live.length - 1] ?? 0) : value
  const peak = live && live.length ? Math.max(...live) : null
  const share = now !== null && link ? Math.min(100, (now / link) * 100) : 0
  return (
    <div className={`res${live ? ' is-live' : ''}`}>
      <small>
        <span style={{ color }}>{arrow}</span> {label}
        {live && <span className="live-tag">live</span>}
      </small>
      <div className="res-num">
        {now === null ? <span className="skel-num" aria-label="Not measured yet" /> : fmt(now)}
        <em>Mbps</em>
      </div>
      <div className="res-bar" aria-hidden>
        <i style={{ width: `${share}%`, background: color }} />
      </div>
      {live ? (
        <>
          <AreaChart values={live.length > 1 ? live : [0, ...live]} min={0} color={color} height={44} label={`${label} speed during the test`} />
          <small className="mute">Peak {peak === null ? '—' : fmt(peak)} Mbps so far</small>
        </>
      ) : (
        <small className="mute">{value !== null && link ? `${Math.round(share)}% of your ${link} Mbps Wi-Fi link` : '\u00a0'}</small>
      )}
    </div>
  )
}

function HistoryBars({ tests }: { tests: SpeedResult[] }) {
  const max = Math.max(1, ...tests.map((t) => Math.max(t.downMbps, t.upMbps)))
  return (
    <div className="hbars" role="img" aria-label="Download and upload for each recent test">
      {tests.map((t) => (
        <div key={t.at} className="hbar" title={`${Math.round(t.downMbps)} ↓ / ${Math.round(t.upMbps)} ↑ Mbps`}>
          <i className="d" style={{ height: `${(t.downMbps / max) * 100}%` }} />
          <i className="u" style={{ height: `${(t.upMbps / max) * 100}%` }} />
        </div>
      ))}
    </div>
  )
}

export function SpeedTab({ state, now }: { state: AppState; now: number }) {
  const { speed, connection, throughput } = state
  const r = speed.last
  const running = speed.running
  const elapsed = running && speed.startedAt ? Math.max(0, now - speed.startedAt) : 0
  const progress = running ? Math.min(0.95, elapsed / EXPECTED_MS) : r ? 1 : 0
  // The Wi-Fi interface's own byte counters, sampled each second, show the test's traffic as it happens.
  const during = running && speed.startedAt ? throughput.history.filter((h) => h.at >= speed.startedAt!) : []
  const liveDown = running ? during.map((h) => mbps(h.rx)) : null
  const liveUp = running ? during.map((h) => mbps(h.tx)) : null
  const link = connection?.txRate ?? null
  const rpm = rpmLevel(r?.rpm ?? null)
  const past = speed.history.slice(0, 20)

  return (
    <div className="speed">
      <section className="sp-hero">
        <Dial running={running} progress={progress} seconds={Math.round(elapsed / 1000)} hasResult={!!r} />
        <div className="sp-results">
          <div className="sp-pair">
            <Result label="Download" arrow="↓" value={r?.downMbps ?? null} live={liveDown} color="var(--download)" link={link} />
            <Result label="Upload" arrow="↑" value={r?.upMbps ?? null} live={liveUp} color="var(--upload)" link={link} />
          </div>
          <div className="sp-mini">
            <div>
              <small>Idle latency{running ? ' · after the test' : ''}</small>
              <b>
                {running || !r?.idleLatencyMs ? <span className="skel-num sm" /> : r.idleLatencyMs}
                <em>ms</em>
              </b>
            </div>
            <div>
              <small>Responsiveness under load{running ? ' · after the test' : ''}</small>
              <b>
                {running || r?.rpm == null ? <span className="skel-num sm" /> : r.rpm}
                <em>RPM</em>
              </b>
              {rpm && !running && (
                <span className={`level ${rpm.status === 'good' ? 'ok' : rpm.status === 'fair' ? 'mid' : 'bad'}`}>
                  <StatusIcon status={rpm.status} /> {rpm.word}
                </span>
              )}
            </div>
          </div>
          <p className={speed.error ? 'err' : 'note'}>
            {speed.error
              ? `Test failed: ${speed.error}`
              : running
                ? 'Live figures are the traffic on your Wi-Fi each second; Apple’s networkQuality gives the final result.'
                : r
                  ? `${rpmLabel(r.rpm)}. Last tested ${dayTime(r.at, now)}${r.server ? ` against Apple server ${r.server}` : ''}.`
                  : 'Uses Apple’s built-in networkQuality against Apple’s test servers.'}
          </p>
        </div>
      </section>

      {r && !running && (
        <section className="sp-uses" aria-label="What this connection can handle">
          <h3>What this connection can handle</h3>
          <div className="chips-row">
            {uses(r).map((u) => (
              <span key={u.name} className={`use ${u.ok ? 'ok' : 'no'}`} title={u.why}>
                <StatusIcon status={u.ok ? 'good' : 'poor'} size={14} />
                {u.name}
              </span>
            ))}
          </div>
          <p className="note">A rough guide from the last test; hover a chip for the requirement.</p>
        </section>
      )}

      <section className="sp-history">
        <div className="ph">
          <h3>History</h3>
          <span>{past.length ? `Last ${past.length} test${past.length === 1 ? '' : 's'} · kept 90 days` : 'Kept for 90 days'}</span>
        </div>
        {past.length > 1 && <HistoryBars tests={[...past].reverse()} />}
        {past.length ? (
          <ul className="sp-rows">
            {past.slice(0, 6).map((h) => (
              <li key={h.at}>
                <span>{dayTime(h.at, now)}</span>
                <span><b>{Math.round(h.downMbps)}</b> ↓</span>
                <span><b>{Math.round(h.upMbps)}</b> ↑</span>
                <span className="mute">{h.idleLatencyMs ?? '—'} ms</span>
              </li>
            ))}
          </ul>
        ) : (
          <div className="empty">No tests yet. Press Start to run the first one.</div>
        )}
      </section>
    </div>
  )
}
