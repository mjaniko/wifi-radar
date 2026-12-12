import { useState } from 'react'
import type { AppState } from '../../shared/types'
import { Sparkline, WifiIcon } from '../components/icons'
import { COLORS, dbm, duration } from '../lib/format'

function CopyButton({ value, label }: { value: string; label: string }) {
  const [done, setDone] = useState(false)
  return (
    <button
      className="copy"
      aria-label={`Copy ${label}`}
      title={`Copy ${label}`}
      onClick={() => {
        window.wifi.copy(value)
        setDone(true)
        setTimeout(() => setDone(false), 1200)
      }}
    >
      {done ? '✓' : '⧉'}
    </button>
  )
}

function AddressRow({ label, value, fallback, onEnable }: { label: string; value: string | null; fallback?: string; onEnable?: () => void }) {
  return (
    <div className="addr">
      <span>{label}</span>
      {value ? (
        <>
          <b className="mono">{value}</b>
          <CopyButton value={value} label={`${label.toLowerCase()} IP`} />
        </>
      ) : onEnable ? (
        <button className="link" onClick={onEnable}>Show</button>
      ) : (
        <b>{fallback ?? '—'}</b>
      )}
    </div>
  )
}

const pillClass = { Excellent: 'pill', Good: 'pill', Fair: 'pill fair', Weak: 'pill weak' } as const

function steadiness(values: number[], now: number, oldest: number | undefined): string {
  if (values.length < 6 || oldest === undefined) return 'Collecting signal history'
  const span = Math.max(...values) - Math.min(...values)
  const window = duration(now - oldest)
  return span <= 8 ? `Steady over the last ${window}` : `Varying by ${span} dB over the last ${window}`
}

export function Hero({ state, now }: { state: AppState; now: number }) {
  const c = state.connection
  const namesVisible = state.location === 'authorized'
  if (!c) {
    return (
      <section className="hero">
        <div className="hh">
          <span className="ico off">
            <WifiIcon color={COLORS.mute} size={26} lit={0} />
          </span>
          <div>
            <h2>{state.wifiOn ? 'Not connected' : 'Wi-Fi is off'}</h2>
            <p>{state.wifiOn ? 'Nearby networks are still scanned below.' : 'Turn Wi-Fi on in Control Center to scan.'}</p>
          </div>
        </div>
      </section>
    )
  }
  const recent = state.signal.slice(-60)
  const values = recent.map((s) => s.rssi)
  const name = c.ssid ?? (namesVisible ? 'Hidden network' : 'Your network')
  const parts = ['Connected', c.generation, c.band && `${c.band} GHz`, c.channel && `Channel ${c.channel}`, c.security?.label].filter(Boolean)
  return (
    <section className="hero" aria-label="Connected network">
      <div className="hh">
        <span className="ico">
          <WifiIcon color={COLORS.ok} size={26} />
        </span>
        <div>
          <h2>{name}</h2>
          <p>{parts.join(' · ')}</p>
        </div>
        <span className={pillClass[c.quality]}>{c.quality}</span>
      </div>
      <div className="stats">
        <div>
          <small>Signal strength</small>
          <div className="big g">
            {dbm(c.rssi)}
            <em>dBm</em>
            <Sparkline values={values} color={COLORS.ok} />
          </div>
          <small>{steadiness(values, now, recent[0]?.at)}</small>
        </div>
        <div>
          <small>Link rate</small>
          <div className="big">
            {c.txRate}
            <em>Mbps</em>
          </div>
          <small>{[c.standard, c.width && `${c.width} MHz`].filter(Boolean).join(' · ') || '—'}</small>
        </div>
        <div>
          <small>Signal-to-noise</small>
          <div className="big">
            {c.snr}
            <em>dB</em>
          </div>
          <small>Noise floor {dbm(c.noise)} dBm</small>
        </div>
        <div>
          <small>IP address (this Mac)</small>
          <div className="big">
            {state.net.ip ?? '—'}
            {state.net.ip && <CopyButton value={state.net.ip} label="this Mac's IP" />}
          </div>
          <AddressRow label="Router" value={state.net.router} />
          <AddressRow
            label="External"
            value={state.net.publicIp}
            fallback={state.settings.publicIp ? 'Looking up…' : undefined}
            onEnable={state.settings.publicIp ? undefined : () => void window.wifi.setSettings({ publicIp: true })}
          />
        </div>
      </div>
    </section>
  )
}
