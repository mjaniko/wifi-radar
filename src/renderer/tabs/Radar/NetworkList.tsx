import { bandFor, QUALITY_STATUS } from '../../../shared/levels'
import { quality } from '../../../shared/signal'
import type { Network } from '../../../shared/types'
import { SignalBars, StatusIcon, WifiIcon } from '../../components/icons'
import { BAND_COLOR, COLORS, dbm, networkName } from '../../lib/format'

interface Props {
  networks: Network[]
  selected: string | null
  onSelect: (id: string) => void
  namesVisible: boolean
}

function Details({ n, namesVisible }: { n: Network; namesVisible: boolean }) {
  const unsafe = n.security.unsecured
  return (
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
  )
}

export function NetworkList({ networks, selected, onSelect, namesVisible }: Props) {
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
            {open && <Details n={n} namesVisible={namesVisible} />}
          </li>
        )
      })}
    </ul>
  )
}
