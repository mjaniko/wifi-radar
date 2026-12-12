import { useState } from 'react'
import type { AppState } from '../../shared/types'
import { Hint } from '../components/Hint'
import { AreaChart } from '../components/AreaChart'
import { bandFor, QUALITY_STATUS } from '../../shared/levels'
import { StatusIcon, WifiIcon } from '../components/icons'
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

const TIPS = {
  signal: 'How strongly your Mac hears the router, in dBm. Closer to 0 is better: above −67 video calls work well, below −75 the connection gets unreliable.',
  rate: 'The speed your Mac and the router agreed on over the air. Real internet speed is lower; run a speed test to measure it.',
  snr: 'How far the signal stands above background radio noise. Above 40 dB is excellent; below 20 dB causes slowdowns and drops.',
  ip: "This Mac's address on your local network. Other devices at home use it to reach this Mac.",
  router: "Your router's local address, also called the gateway. Open it in a browser to reach the router's settings.",
  external: 'The address websites see for your whole network, given by your internet provider. Looked up through api.ipify.org.',
  quality: 'Based on signal strength: Excellent above −50 dBm, Good above −67 (video calls OK), Fair above −75 (browsing OK), otherwise Weak.'
}

function AddressRow({ label, tip, value, fallback, onEnable }: { label: string; tip: string; value: string | null; fallback?: string; onEnable?: () => void }) {
  return (
    <div className="addr">
      <span>
        {label} <Hint text={tip} align="right" />
      </span>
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

export function Hero({ state, now, compact = false }: { state: AppState; now: number; compact?: boolean }) {
  const c = state.connection
  const namesVisible = state.location === 'authorized'
  if (!c) {
    return (
      <section className={`hero${compact ? ' compact' : ''}`}>
        <div className="hh">
          <span className="ico off">
            <WifiIcon color={COLORS.label2} size={compact ? 18 : 26} lit={0} />
          </span>
          <div>
            <h2>{state.lastScanAt === null ? 'Looking for your network…' : state.wifiOn ? 'Not connected' : 'Wi-Fi is off'}</h2>
            <p>
              {state.lastScanAt === null
                ? 'Starting the Wi-Fi scanner.'
                : state.wifiOn
                  ? 'Nearby networks are still scanned below.'
                  : 'Turn Wi-Fi on in Control Center to scan.'}
            </p>
          </div>
        </div>
      </section>
    )
  }
  const recent = state.signal.slice(-60)
  const values = recent.map((s) => s.rssi)
  const name = c.ssid ?? (namesVisible ? 'Hidden network' : 'Your network')
  const parts = ['Connected', c.generation, c.band && `${c.band} GHz`, c.channel && `Channel ${c.channel}`, c.security?.label].filter(Boolean)
  const status = QUALITY_STATUS[c.quality]
  const pill = (
    <span className={pillClass[c.quality]}>
      <StatusIcon status={status} /> {c.quality} <Hint text={TIPS.quality} align="right" />
    </span>
  )

  // Outside the Radar tab the header shrinks to one line so the tab's own content gets the room.
  if (compact) {
    return (
      <section className="hero compact" aria-label="Connected network">
        <span className="ico">
          <WifiIcon color={COLORS.accent} size={18} />
        </span>
        <b className="cname">{name}</b>
        {pill}
        <span className="cstat">
          <b style={{ color: COLORS.signal }}>{dbm(c.rssi)}</b> dBm
        </span>
        <span className="cstat">
          <b>{c.txRate}</b> Mbps
        </span>
        <span className="cstat">
          <b>{c.snr}</b> dB SNR
        </span>
        <span className="cstat ip">
          <b className="mono">{state.net.ip ?? '—'}</b>
          {state.net.ip && <CopyButton value={state.net.ip} label="this Mac's IP" />}
        </span>
      </section>
    )
  }

  return (
    <section className="hero" aria-label="Connected network">
      <div className="hh">
        <span className="ico">
          <WifiIcon color={COLORS.accent} size={26} />
        </span>
        <div>
          <h2>{name}</h2>
          <p>{parts.join(' · ')}</p>
        </div>
        {pill}
      </div>
      <div className="stats">
        <div>
          <small>Signal strength <Hint text={TIPS.signal} /></small>
          <div className="big g">
            {dbm(c.rssi)}
            <em>dBm</em>
            <AreaChart values={values} color={COLORS.signal} width={120} height={30} label="Signal over the last few minutes" />
          </div>
          <small>
            {bandFor(c.rssi).capability} · {steadiness(values, now, recent[0]?.at)}
          </small>
        </div>
        <div>
          <small>Link rate <Hint text={TIPS.rate} /></small>
          <div className="big">
            {c.txRate}
            <em>Mbps</em>
          </div>
          <small>{[c.standard, c.width && `${c.width} MHz`].filter(Boolean).join(' · ') || '—'}</small>
        </div>
        <div>
          <small>Signal-to-noise <Hint text={TIPS.snr} /></small>
          <div className="big">
            {c.snr}
            <em>dB</em>
          </div>
          <small>Noise floor {dbm(c.noise)} dBm</small>
        </div>
        <div>
          <small>IP address (this Mac) <Hint text={TIPS.ip} align="right" /></small>
          <div className="big ipbig">
            {state.net.ip ?? '—'}
            {state.net.ip && <CopyButton value={state.net.ip} label="this Mac's IP" />}
          </div>
          <AddressRow label="Router" tip={TIPS.router} value={state.net.router} />
          <AddressRow
            label="External"
            tip={TIPS.external}
            value={state.net.publicIp}
            fallback={state.settings.publicIp ? 'Looking up…' : undefined}
            onEnable={state.settings.publicIp ? undefined : () => void window.wifi.setSettings({ publicIp: true })}
          />
        </div>
      </div>
    </section>
  )
}
