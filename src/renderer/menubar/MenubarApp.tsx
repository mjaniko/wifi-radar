import { useState } from 'react'
import { WifiIcon } from '../components/icons'
import { clock, COLORS, dbm, rate } from '../lib/format'
import { useWifiState } from '../lib/useWifi'

const pillClass = { Excellent: 'pill', Good: 'pill', Fair: 'pill fair', Weak: 'pill weak' } as const

function CopyRow({ label, value }: { label: string; value: string | null }) {
  const [done, setDone] = useState(false)
  return (
    <div>
      <span>
        {label}
        <b>{value ?? '—'}</b>
      </span>
      {value && (
        <button
          aria-label={`Copy ${label}`}
          onClick={() => {
            window.wifi.copy(value)
            setDone(true)
            setTimeout(() => setDone(false), 1200)
          }}
        >
          {done ? '✓' : '⧉'}
        </button>
      )}
    </div>
  )
}

export function MenubarApp() {
  const state = useWifiState()
  if (!state) return null
  const c = state.connection
  const last = state.speed.last
  const name = c ? (c.ssid ?? (state.location === 'authorized' ? 'Hidden network' : 'Your network')) : state.wifiOn ? 'Not connected' : 'Wi-Fi is off'

  return (
    <div className="pop">
      <div className="hh">
        <span className="ico" style={{ display: 'grid', placeItems: 'center' }}>
          <WifiIcon color={c ? COLORS.accent : COLORS.label2} size={20} lit={c ? 3 : 0} />
        </span>
        <div>
          <h2>{name}</h2>
          <p>{c ? `${c.band} GHz · ch ${c.channel} · ${dbm(c.rssi)} dBm` : 'Open the app to see nearby networks'}</p>
        </div>
        {c && <span className={pillClass[c.quality]}>{c.quality}</span>}
      </div>
      <div className="ud">
        <div>
          Download<b>↓ {rate(state.throughput.rxBps)}</b>
        </div>
        <div>
          Upload<b>↑ {rate(state.throughput.txBps)}</b>
        </div>
      </div>
      <div className="ips">
        <CopyRow label="Local IP" value={state.net.ip} />
        {state.settings.publicIp ? (
          <CopyRow label="Public IP" value={state.net.publicIp} />
        ) : (
          <div>
            <span>
              Public IP<b>Off · turn on in Settings</b>
            </span>
          </div>
        )}
        <CopyRow label="Router" value={state.net.router} />
      </div>
      <div className="lt">
        {state.speed.running ? 'Speed test running…' : last ? `Last speed test · ${clock(last.at)}` : 'No speed test yet'}
        {last && !state.speed.running && (
          <b>
            {Math.round(last.downMbps)} ↓ / {Math.round(last.upMbps)} ↑ Mbps
          </b>
        )}
      </div>
      <ul className="menu">
        <li>
          <button disabled={state.speed.running} onClick={() => void window.wifi.runSpeedTest()}>
            Run speed test<kbd>⌘T</kbd>
          </button>
        </li>
        <li>
          <button onClick={() => window.wifi.openMain()}>
            Open Wi-Fi Radar<kbd>⌘O</kbd>
          </button>
        </li>
        <li>
          <button onClick={() => window.wifi.openSettings()}>
            Settings…<kbd>⌘,</kbd>
          </button>
        </li>
        <li>
          <button onClick={() => window.wifi.quit()}>
            Quit<kbd>⌘Q</kbd>
          </button>
        </li>
      </ul>
    </div>
  )
}
