import { bandFor, QUALITY_STATUS } from '../../../shared/levels'
import { quality } from '../../../shared/signal'
import { useState, type FormEvent } from 'react'
import type { JoinState, Network } from '../../../shared/types'
import { SignalBars, StatusIcon, WifiIcon } from '../../components/icons'
import { BAND_COLOR, COLORS, dbm, networkName } from '../../lib/format'

interface Props {
  join: JoinState
  networks: Network[]
  selected: string | null
  onSelect: (id: string) => void
  namesVisible: boolean
}

function ConnectBox({ n, join }: { n: Network; join: JoinState }) {
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  if (n.status === 'connected') return null
  if (!n.ssid) return <p className="join-note">This network hides its name, so it can’t be joined from here.</p>

  const mine = join.ssid === n.ssid
  const busy = join.running && mine
  const error = !join.running && mine ? join.error : null
  if (/Enterprise/.test(n.security.label)) {
    return (
      <div className="join">
        <button type="button" className="btn" onClick={() => window.wifi.openWifiSettings()}>
          Join in Wi-Fi Settings
        </button>
        <span className="join-note">This network signs in with a username and password, which macOS asks for itself.</span>
      </div>
    )
  }
  const secured = !n.security.unsecured && n.security.label !== 'Enhanced Open'
  const needsPassword = secured && (n.status !== 'saved' || (mine && join.needsPassword))
  const submit = (e: FormEvent) => {
    e.preventDefault()
    void window.wifi.connect(n.ssid!, needsPassword ? password : undefined, n.bssid ?? undefined)
    setPassword('')
  }
  return (
    <form className="join" onSubmit={submit}>
      {needsPassword && (
        <span className="pw">
          <input
            id={`pw-${n.id}`}
            type={show ? 'text' : 'password'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Wi-Fi password"
            minLength={8}
            maxLength={63}
            autoComplete="off"
            spellCheck={false}
            aria-label={`Password for ${n.ssid}`}
          />
          <button type="button" className="link" onClick={() => setShow(!show)}>
            {show ? 'Hide' : 'Show'}
          </button>
        </span>
      )}
      <button className="btn p" disabled={join.running || (needsPassword && password.length < 8)}>
        {busy ? 'Connecting…' : `Connect to ${n.ssid}`}
      </button>
      {n.security.unsecured && (
        <span className="join-note warn">
          <StatusIcon status="poor" /> Open network: others nearby can see what you send.
        </span>
      )}
      {n.status === 'saved' && !needsPassword && secured && <span className="join-note">Uses the password saved on this Mac; macOS may ask you to allow access to it.</span>}
      {needsPassword && <span className="join-note">Sent straight to macOS; Wi-Fi Radar doesn’t store it.</span>}
      {error && <span className="err">{error}</span>}
    </form>
  )
}

function Details({ n, namesVisible, join }: { n: Network; namesVisible: boolean; join: JoinState }) {
  const unsafe = n.security.unsecured
  return (
    <div onClick={(e) => e.stopPropagation()}>
    <dl className="dl" onClick={(e) => e.stopPropagation()}>
      <dt>Quality</dt>
      <dd>
        <StatusIcon status={QUALITY_STATUS[quality(n.rssi)]} /> {bandFor(n.rssi).capability} · {dbm(n.rssi)} dBm · SNR {n.rssi - n.noise} dB
      </dd>
      <dt>Channel</dt>
      <dd>
        {n.band} GHz, channel {n.channel}
        {n.width ? `, ${n.width} MHz wide` : ''}
      </dd>
      <dt>Security</dt>
      <dd style={{ color: unsafe ? COLORS.poor : undefined }}>
        {n.security.label}
        {unsafe ? ' — others nearby can read this traffic' : n.security.mixed ? ' (mixed mode)' : ''}
      </dd>
      <dt>Distance</dt>
      <dd>about {n.distanceM} m (estimated from signal)</dd>
      <dt>BSSID</dt>
      <dd className="mono">{n.bssid ?? (namesVisible ? 'Not reported' : 'Hidden by macOS')}</dd>
    </dl>
      <ConnectBox n={n} join={join} />
    </div>
  )
}

export function NetworkList({ networks, selected, onSelect, namesVisible, join }: Props) {
  if (!networks.length) return <div className="empty">No networks match.</div>
  return (
    <ul className="nl" role="listbox" aria-label="Nearby networks">
      {networks.map((n) => {
        const color = BAND_COLOR[n.band]
        const connected = n.status === 'connected'
        const open = n.id === selected
        const name = networkName(n, namesVisible)
        return (
          <li
            key={n.id}
            role="option"
            tabIndex={0}
            aria-selected={open}
            onClick={() => onSelect(n.id)}
            onKeyDown={(e) => {
              // Keys typed in the password field must not toggle the row.
              if (e.target !== e.currentTarget) return
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                onSelect(n.id)
              }
            }}
          >
            <div className="row">
              <span className={`bi${n.ssid ? '' : ' hidden'}`} style={{ borderColor: connected ? COLORS.accent : color, background: connected ? 'var(--accent-fill)' : undefined }}>
                <WifiIcon color={color} />
              </span>
              <span className="nm">
                {name.hidden ? <i>{name.text}</i> : name.text}
                {connected ? <span className="tag c">Connected</span> : n.status === 'saved' ? <span className="tag">Saved</span> : null}
                {n.security.unsecured && <span className="tag o">{n.security.label}</span>}
                <small>
                  {name.hidden && !namesVisible ? 'Name hidden by macOS' : `${n.band} GHz · CH ${n.channel}`}
                  {n.security.unsecured ? '' : ` · ${n.security.label}`}
                </small>
              </span>
              <span>
                <div className="db" style={{ color: COLORS[QUALITY_STATUS[quality(n.rssi)]] }}>
                  {dbm(n.rssi)} dBm
                </div>
                <SignalBars rssi={n.rssi} color={color} />
              </span>
            </div>
            {open && <Details n={n} namesVisible={namesVisible} join={join} />}
          </li>
        )
      })}
    </ul>
  )
}
