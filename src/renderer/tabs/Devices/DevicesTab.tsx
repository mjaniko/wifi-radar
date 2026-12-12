import { useState, type KeyboardEvent } from 'react'
import type { AppState, Device } from '../../../shared/types'
import { Hint } from '../../components/Hint'
import { dayTime } from '../../lib/format'

const ROLE_LABEL = { router: 'Router', 'access-point': 'Wi-Fi access point', 'this-mac': 'This Mac' } as const
const DAY = 86_400_000

function ago(at: number, now: number): string {
  const m = Math.round((now - at) / 60_000)
  if (m < 1) return 'just now'
  if (m < 60) return `${m} min ago`
  const h = Math.round(m / 60)
  return h < 24 ? `${h} h ago` : `${Math.round(h / 24)} d ago`
}

function title(d: Device): string {
  return d.nickname ?? d.hostname ?? (d.role ? ROLE_LABEL[d.role] : d.privateAddress ? 'Phone, tablet or laptop' : 'Unknown device')
}

function subtitle(d: Device): string {
  const parts: string[] = []
  if (d.role && (d.nickname || d.hostname)) parts.push(ROLE_LABEL[d.role])
  if (d.nickname && d.hostname) parts.push(d.hostname)
  if (d.privateAddress && d.role !== 'this-mac') parts.push('private address')
  return parts.join(' · ')
}

function DeviceIcon({ d }: { d: Device }) {
  const path =
    d.role === 'router' || d.role === 'access-point'
      ? 'M4 15h16v4H4zM7 15V9m10 6V9M9 6a5 5 0 0 1 6 0'
      : d.role === 'this-mac'
        ? 'M4 5h16v10H4zM2 19h20'
        : d.privateAddress
          ? 'M8 3h8v18H8zM11 18h2'
          : 'M12 3a9 9 0 1 0 0.01 0M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18'
  return (
    <span className={`dev-ico ${d.presence}`}>
      <svg viewBox="0 0 24 24" aria-hidden>
        <path d={path} />
      </svg>
    </span>
  )
}

function Row({ d, now, baselineAt }: { d: Device; now: number; baselineAt: number }) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  // Devices from the very first discovery aren't new to the network, only to the app.
  // Devices from the very first discovery aren't new to the network, only to the app.
  const isNew = now - d.firstSeen < DAY && d.firstSeen > baselineAt + 60_000 && d.role === null
  const save = () => {
    void window.wifi.renameDevice(d.id, draft)
    setEditing(false)
  }
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') save()
    if (e.key === 'Escape') setEditing(false)
  }
  return (
    <li className={`dev ${d.presence}`}>
      <DeviceIcon d={d} />
      <div className="dev-name">
        {editing ? (
          <input
            autoFocus
            value={draft}
            maxLength={40}
            placeholder={d.hostname ?? 'Name this device'}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={onKey}
            onBlur={save}
            aria-label="Device name"
          />
        ) : (
          <b>
            {title(d)}
            {isNew && <span className="tag new">New</span>}
          </b>
        )}
        {subtitle(d) && <small>{subtitle(d)}</small>}
      </div>
      <span className="mono">{d.ip}</span>
      <span className={d.mac ? 'mono mute' : 'mute'}>{d.mac ?? 'Hidden by macOS'}</span>
      <span className={`pres ${d.presence}`}>
        {d.presence === 'online' ? 'Online' : d.presence === 'idle' ? 'Idle' : `Seen ${ago(d.lastSeen, now)}`}
      </span>
      <span className="mute" title={`First seen ${new Date(d.firstSeen).toLocaleString()}`}>
        {dayTime(d.firstSeen, now)}
      </span>
      <span className="dev-act">
        <button
          className="copy"
          aria-label={`Rename ${title(d)}`}
          title="Rename"
          onClick={() => {
            setDraft(d.nickname ?? '')
            setEditing(true)
          }}
        >
          ✎
        </button>
        {d.presence === 'offline' && (
          <button className="copy" aria-label={`Forget ${title(d)}`} title="Forget" onClick={() => void window.wifi.forgetDevice(d.id)}>
            ✕
          </button>
        )}
      </span>
    </li>
  )
}

export function DevicesTab({ state, now }: { state: AppState; now: number }) {
  const [showOffline, setShowOffline] = useState(false)
  const { devices, deviceScan } = state
  const here = devices.filter((d) => d.presence !== 'offline')
  const offline = devices.length - here.length
  const shown = showOffline ? devices : here
  const firstScan = deviceScan.lastAt === null
  const baselineAt = devices.reduce((m, d) => Math.min(m, d.firstSeen), Infinity)

  return (
    <div className="devices">
      <div className="ph">
        <h3>
          {firstScan ? 'Looking for devices…' : `${here.length} device${here.length === 1 ? '' : 's'} on your network`}{' '}
          <Hint text="Found by asking every address on your local network to reply, then reading your Mac's address table. Sleeping phones and devices that ignore pings can be missing. Nothing leaves your network." />
        </h3>
        <span style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          {deviceScan.error ? (
            <span className="err">{deviceScan.error}</span>
          ) : (
            deviceScan.lastAt && (
              <span title={deviceScan.stats ? `${deviceScan.stats.arpEntries} entries in your Mac's address table` : undefined}>
                {deviceScan.stats ? `${deviceScan.stats.answered} of ${deviceScan.stats.checked} addresses answered · ` : ''}
                Checked {ago(deviceScan.lastAt, now)}
              </span>
            )
          )}
          {offline > 0 && (
            <span className="chips" style={{ margin: 0 }}>
              <button aria-pressed={showOffline} onClick={() => setShowOffline(!showOffline)}>
                Show {offline} offline
              </button>
            </span>
          )}
          <button className="btn" disabled={deviceScan.running} onClick={() => void window.wifi.scanDevices()}>
            {deviceScan.running ? 'Scanning…' : 'Scan now'}
          </button>
        </span>
      </div>

      {firstScan ? (
        <div className="scan-wait">
          <span className="spin" />
          Checking every address on your network. This takes about 10 seconds.
        </div>
      ) : (
        <ul className="dev-list">
          <li className="dev head" aria-hidden>
            <span />
            <span>Device</span>
            <span>IP address</span>
            <span>Hardware address</span>
            <span>Status</span>
            <span>First seen</span>
            <span />
          </li>
          {shown.map((d) => (
            <Row key={d.id} d={d} now={now} baselineAt={baselineAt} />
          ))}
        </ul>
      )}
      {deviceScan.stats?.arpEntries === 0 && !firstScan && (
        <p className="note">
          macOS isn’t letting Wi-Fi Radar read hardware addresses, so devices are matched by IP address. Devices that don’t answer pings, like sleeping phones, may not appear until they wake.
        </p>
      )}
      <p className="note">
        Idle means the device is still registered but didn't answer, which is normal for sleeping phones. Private addresses are randomised by phones and laptops, so the maker can't be read from them. Click ✎ to name a device.
      </p>
    </div>
  )
}
