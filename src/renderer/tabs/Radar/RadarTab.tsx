import { useEffect, useMemo, useRef, useState } from 'react'
import type { AppState, Network } from '../../../shared/types'
import { RadarCanvas } from './RadarCanvas'
import { NetworkList } from './NetworkList'

type Filter = 'all' | '2.4' | '5' | '6' | 'unsecured'
const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: '2.4', label: '2.4 GHz' },
  { id: '5', label: '5 GHz' },
  { id: '6', label: '6 GHz' },
  { id: 'unsecured', label: 'Unsecured' }
]

const matches = (n: Network, f: Filter, q: string) =>
  (f === 'all' || (f === 'unsecured' ? n.security.unsecured : n.band === f)) && (!q || (n.ssid ?? '').toLowerCase().includes(q) || (n.bssid ?? '').includes(q))

export function RadarTab({ state }: { state: AppState }) {
  const [filter, setFilter] = useState<Filter>('all')
  const [query, setQuery] = useState('')
  const [showFilters, setShowFilters] = useState(false)
  const [picked, setPicked] = useState<string | null>(null)
  const namesVisible = state.location === 'authorized'
  const loading = state.lastScanAt === null && state.networks.length === 0
  const wrap = useRef<HTMLDivElement>(null)
  const [side, setSide] = useState(0)

  // The radar is a square that fits whatever space the window leaves it, so the tab never scrolls.
  useEffect(() => {
    const el = wrap.current
    if (!el) return
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry!.contentRect
      setSide(Math.floor(Math.min(width, height, 720)))
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const shown = useMemo(() => state.networks.filter((n) => matches(n, filter, query.trim().toLowerCase())), [state.networks, filter, query])
  const connectedId = state.networks.find((n) => n.status === 'connected')?.id ?? null
  const selected = picked && shown.some((n) => n.id === picked) ? picked : connectedId
  const select = (id: string) => setPicked(id === selected && id !== connectedId ? connectedId : id)

  return (
    <div className="rgrid">
      <div className="rcol">
        <div className="ph">
          <h3>Signal radar</h3>
          <span>Rings show measured signal (dBm)</span>
        </div>
        <div className="rwrap" ref={wrap}>
          <RadarCanvas size={side} networks={shown} selected={selected} onSelect={select} namesVisible={namesVisible} lastScanAt={state.lastScanAt} />
          {loading && (
            <div className="scanning" role="status">
              <div>
                <span className="spin" />
                <b>Scanning nearby networks…</b>
                <small>The first scan takes up to 10 seconds.</small>
              </div>
            </div>
          )}
        </div>
        <div className="legend">
          <span><i style={{ borderColor: 'var(--accent)', background: 'var(--accent-fill)' }} />Connected</span>
          <span><i style={{ borderColor: 'var(--label)' }} />Saved</span>
          <span><i style={{ borderColor: 'var(--label-3)' }} />New</span>
          <span><i style={{ borderStyle: 'dashed' }} />Hidden name</span>
          <span><i style={{ borderColor: 'var(--poor)', background: 'var(--poor)' }} />Unsecured</span>
          <span style={{ color: 'var(--band-24)' }}>2.4 GHz</span>
          <span style={{ color: 'var(--band-5)' }}>5 GHz</span>
          <span style={{ color: 'var(--band-6)' }}>6 GHz</span>
        </div>
        <div className="legend">
          <span>Rings: −50 excellent · −67 video calls OK · −75 browsing OK · −85 unreliable</span>
          <span>Direction isn't measured</span>
        </div>
      </div>
      <div className="rcol">
        <div className="ph">
          <h3>Nearby networks</h3>
          <span style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            {loading ? 'Scanning…' : `${shown.length} found`}
            <button className="btn" onClick={() => void window.wifi.scanNow()}>Scan now</button>
            <button className="fbtn" aria-expanded={showFilters} aria-label="Filter networks" onClick={() => setShowFilters(!showFilters)}>
              <svg viewBox="0 0 24 24" aria-hidden><path d="M3 5h18l-7 8v6l-4-2v-4z" /></svg>
            </button>
          </span>
        </div>
        {showFilters && (
          <div className="chips">
            {FILTERS.map((f) => (
              <button key={f.id} aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>
                {f.label}
              </button>
            ))}
            {namesVisible && <input id="network-search" placeholder="Search name or BSSID" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search networks" />}
          </div>
        )}
        {loading ? (
          <ul className="nl skel" aria-hidden>
            {[0, 1, 2, 3, 4].map((i) => (
              <li key={i}>
                <div className="row">
                  <i className="dot" />
                  <span>
                    <i style={{ width: `${55 - i * 6}%` }} />
                    <i style={{ width: '38%', marginTop: 8, height: 9 }} />
                  </span>
                  <i style={{ width: 54 }} />
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <NetworkList networks={shown} selected={selected} onSelect={select} namesVisible={namesVisible} join={state.join} />
        )}
      </div>
    </div>
  )
}
