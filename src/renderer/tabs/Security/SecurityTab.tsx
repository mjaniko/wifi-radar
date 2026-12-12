import { useCallback, useEffect, useState } from 'react'
import type { ConnectionsReport, Finding, NetProcess, Signer } from '../../../shared/types'
import { Hint } from '../../components/Hint'
import { StatusIcon } from '../../components/icons'

const REFRESH_MS = 15_000

function bytes(n: number | null): string {
  if (n === null) return '—'
  if (n < 1e3) return `${n} B`
  if (n < 1e6) return `${(n / 1e3).toFixed(0)} KB`
  if (n < 1e9) return `${(n / 1e6).toFixed(1)} MB`
  return `${(n / 1e9).toFixed(2)} GB`
}

const SIGNER_TEXT: Record<Signer['kind'], string> = { apple: 'Apple', developer: '', adhoc: 'No verified developer', unsigned: 'Unsigned', script: 'Script', unknown: 'Unknown signer' }

function SignerBadge({ s }: { s: Signer }) {
  const cls = s.kind === 'unsigned' ? 'bad' : s.kind === 'adhoc' || s.kind === 'unknown' || s.kind === 'script' ? 'mid' : 'ok'
  return <span className={`signer ${cls}`}>{s.kind === 'developer' ? s.name : SIGNER_TEXT[s.kind]}</span>
}

function FindingCard({ f }: { f: Finding }) {
  const status = f.severity === 'info' ? 'good' : f.severity
  return (
    <li className={`finding ${f.severity}`}>
      <StatusIcon status={status} size={14} />
      <div>
        <b>{f.title}</b>
        <span>{f.detail}</span>
      </div>
      {f.path && (
        <button className="btn" onClick={() => window.wifi.revealInFinder(f.path!)}>
          Reveal in Finder
        </button>
      )}
    </li>
  )
}

function ProcessRow({ p }: { p: NetProcess }) {
  const [open, setOpen] = useState(false)
  const out = p.conns.filter((c) => c.direction === 'outbound').length
  const inbound = p.conns.filter((c) => c.direction === 'inbound').length
  const listening = p.exposedPorts.length
  return (
    <li className={`proc${open ? ' open' : ''}`}>
      <button className="proc-row" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="proc-name">
          <b>{p.name}</b>
          <small>{p.path ?? `PID ${p.pid}`}</small>
        </span>
        <SignerBadge s={p.signer} />
        <span className="proc-c">
          {out > 0 && <span title="Connections this app opened">↗ {out}</span>}
          {inbound > 0 && <span title="Connections from other devices">↙ {inbound}</span>}
          {listening > 0 && <span className="listen" title="Ports open to your network">◉ {p.exposedPorts.join(', ')}</span>}
        </span>
        <span className="proc-b">
          ↓ {bytes(p.bytesIn)} <span>↑ {bytes(p.bytesOut)}</span>
        </span>
      </button>
      {open && (
        <ul className="conns">
          {p.conns.map((c, i) => (
            <li key={i}>
              <span className={`dir ${c.direction}`}>{c.direction === 'outbound' ? 'Out' : c.direction === 'inbound' ? 'In' : c.direction === 'listening' ? 'Listening' : 'Open'}</span>
              <span className="mono">{c.remote ?? c.local}</span>
              <span className="mute">{c.remoteHost ?? (c.direction === 'listening' ? 'waiting for connections' : '')}</span>
              <span className="mute">
                {c.proto}
                {c.state ? ` · ${c.state.toLowerCase()}` : ''}
              </span>
            </li>
          ))}
          {p.path && (
            <li className="conns-act">
              <button className="btn" onClick={() => window.wifi.revealInFinder(p.path!)}>
                Reveal in Finder
              </button>
            </li>
          )}
        </ul>
      )}
    </li>
  )
}

export function SecurityTab({ now }: { now: number }) {
  const [report, setReport] = useState<ConnectionsReport | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [showStartup, setShowStartup] = useState(false)
  const [showInfo, setShowInfo] = useState(false)

  const refresh = useCallback(async () => {
    setBusy(true)
    try {
      setReport(await window.wifi.inspectConnections())
      setError(null)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }, [])

  useEffect(() => {
    const first = setTimeout(() => void refresh(), 0)
    const t = setInterval(() => void refresh(), REFRESH_MS)
    return () => {
      clearTimeout(first)
      clearInterval(t)
    }
  }, [refresh])

  if (!report) {
    return (
      <div className="scan-wait">
        <span className="spin" />
        {error ? <span className="err">{error}</span> : 'Looking at which programs use the network. The first check takes a few seconds.'}
      </div>
    )
  }

  const serious = report.findings.filter((f) => f.severity !== 'info')
  const info = report.findings.filter((f) => f.severity === 'info')
  const worst = serious.some((f) => f.severity === 'poor') ? 'poor' : serious.length ? 'fair' : 'good'
  const verdict =
    worst === 'good'
      ? { cls: 'good', title: 'No warning signs found', text: 'Every program using the network is signed by Apple or a known developer, and nothing unusual starts at login.' }
      : { cls: worst === 'poor' ? 'bad' : 'act', title: `${serious.length} thing${serious.length === 1 ? '' : 's'} worth a look`, text: 'Check each one below. Most have innocent explanations, but these are the signs remote-access malware leaves.' }
  const age = Math.max(0, Math.round((now - report.at) / 1000))

  return (
    <div className="security">
      <div className={`verdict ${verdict.cls}`}>
        <span className="vicon" aria-hidden>
          {worst === 'good' ? '✓' : '!'}
        </span>
        <div>
          <h3>{verdict.title}</h3>
          <p>{verdict.text}</p>
        </div>
        <button className="btn" disabled={busy} onClick={() => void refresh()}>
          {busy ? 'Checking…' : 'Check again'}
        </button>
      </div>

      {serious.length > 0 && <ul className="findings">{serious.map((f, i) => <FindingCard key={i} f={f} />)}</ul>}
      {info.length > 0 && (
        <>
          <button className="link" onClick={() => setShowInfo(!showInfo)}>
            {showInfo ? 'Hide' : 'Show'} {info.length} note{info.length === 1 ? '' : 's'}
          </button>
          {showInfo && <ul className="findings">{info.map((f, i) => <FindingCard key={i} f={f} />)}</ul>}
        </>
      )}

      <section>
        <div className="ph">
          <h3>
            Apps using the network{' '}
            <Hint text="Programs with connections to other computers right now. ↗ connections they opened, ↙ connections from other devices, ◉ ports open to your network. Data counts are since each program started." />
          </h3>
          <span>
            {report.processes.length} programs · checked {age < 2 ? 'just now' : `${age} s ago`} · every 15 s
          </span>
        </div>
        <ul className="procs">{report.processes.map((p) => <ProcessRow key={p.pid} p={p} />)}</ul>
      </section>

      <section>
        <button className="link" onClick={() => setShowStartup(!showStartup)}>
          {showStartup ? 'Hide' : 'Show'} {report.startup.length} programs that start automatically
        </button>
        {showStartup && (
          <ul className="startup">
            {report.startup.map((s) => (
              <li key={s.file}>
                <span className="proc-name">
                  <b>{s.label}</b>
                  <small>{s.program ?? 'No program listed'}</small>
                </span>
                <span className="mute">{s.scope === 'user' ? 'At your login' : s.scope === 'all users' ? 'At any login' : 'At startup'}</span>
                <SignerBadge s={s.signer} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="note">
        Everything here is read from this Mac; nothing is sent anywhere. {report.partial ? 'System services that run as root hide their connections without an administrator password. ' : ''}A careful attacker can hide inside a legitimate app or normal web traffic, so a clean result lowers the risk but can’t rule it out.
      </p>
    </div>
  )
}
