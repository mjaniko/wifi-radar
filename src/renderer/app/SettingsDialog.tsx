import { useEffect, useRef, useState } from 'react'
import type { Settings } from '../../shared/types'

const HOST_RE = /^[a-zA-Z0-9][a-zA-Z0-9.:-]{0,252}$/
const environment = (n: number) => (n <= 2.3 ? 'open space' : n <= 3.2 ? 'home' : 'office with walls')

export function SettingsDialog({ settings, onClose }: { settings: Settings; onClose: () => void }) {
  const [host, setHost] = useState(settings.pingHost)
  const ref = useRef<HTMLDivElement>(null)
  const set = (patch: Partial<Settings>) => void window.wifi.setSettings(patch)
  const hostOk = HOST_RE.test(host.trim())

  useEffect(() => {
    ref.current?.querySelector<HTMLElement>('input')?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="modal" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="settings-title" ref={ref}>
        <h2 id="settings-title">Settings</h2>
        <label className="field">
          <span>
            Show public IP
            <small>Asks api.ipify.org every 5 minutes. Off keeps everything on your Mac.</small>
          </span>
          <input type="checkbox" checked={settings.publicIp} onChange={(e) => set({ publicIp: e.target.checked })} />
        </label>
        <label className="field">
          <span>
            Notifications
            <small>Joining an Open or WEP network, or signal below −75 dBm for 30 s.</small>
          </span>
          <input type="checkbox" checked={settings.notifications} onChange={(e) => set({ notifications: e.target.checked })} />
        </label>
        <label className="field">
          <span>
            Internet ping host
            <small>{hostOk ? 'Pinged every 10 s for the latency figure.' : <span className="err">Use a hostname or IP address.</span>}</small>
          </span>
          <input
            type="text"
            value={host}
            spellCheck={false}
            onChange={(e) => setHost(e.target.value)}
            onBlur={() => hostOk && set({ pingHost: host.trim() })}
          />
        </label>
        <label className="field">
          <span>
            Distance model: {environment(settings.pathLossExponent)}
            <small>Path-loss exponent {settings.pathLossExponent.toFixed(1)}. Higher assumes more walls, so estimates shrink.</small>
          </span>
          <input
            type="range"
            min={2}
            max={4}
            step={0.1}
            value={settings.pathLossExponent}
            onChange={(e) => set({ pathLossExponent: Number(e.target.value) })}
          />
        </label>
        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button className="btn p" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  )
}
