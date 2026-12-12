import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import type { AppState } from '../../shared/types'
import { TabIcons } from '../components/icons'
import { useNow, useStored, useWifiState } from '../lib/useWifi'
import { RadarTab } from '../tabs/Radar/RadarTab'
import { DevicesTab } from '../tabs/Devices/DevicesTab'
import { SecurityTab } from '../tabs/Security/SecurityTab'
import { ChannelsTab } from '../tabs/Channels/ChannelsTab'
import { SpeedTab } from '../tabs/Speed/SpeedTab'
import { MonitoringTab } from '../tabs/Monitoring/MonitoringTab'
import { SurveyTab } from '../tabs/Survey/SurveyTab'
import { Footer } from './Footer'
import { Hero } from './Hero'
import { LocationBanner } from './LocationBanner'
import { SettingsDialog } from './SettingsDialog'

const TABS = ['radar', 'devices', 'security', 'channels', 'speed', 'monitoring', 'survey'] as const
type Tab = (typeof TABS)[number]
const LABELS: Record<Tab, string> = { radar: 'Radar', devices: 'Devices', security: 'Security', channels: 'Channels', speed: 'Speed', monitoring: 'Monitoring', survey: 'Survey' }

function panel(tab: Tab, state: AppState, now: number): ReactNode {
  switch (tab) {
    case 'radar':
      return <RadarTab state={state} />
    case 'devices':
      return <DevicesTab state={state} now={now} />
    case 'security':
      return <SecurityTab now={now} />
    case 'channels':
      return <ChannelsTab state={state} />
    case 'speed':
      return <SpeedTab state={state} now={now} />
    case 'monitoring':
      return <MonitoringTab state={state} now={now} />
    case 'survey':
      return <SurveyTab state={state} />
  }
}

export function App() {
  const state = useWifiState()
  const now = useNow()
  const [tab, setTab] = useStored<Tab>('tab', 'radar', TABS)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const tabsRef = useRef<HTMLDivElement>(null)
  const [ink, setInk] = useState<{ x: number; w: number } | null>(null)
  const ready = state !== null

  // The underline slides between tabs instead of jumping.
  useLayoutEffect(() => {
    const measure = () => {
      const el = tabsRef.current?.querySelector<HTMLElement>(`#tab-${tab}`)
      if (el) setInk({ x: el.offsetLeft, w: el.offsetWidth })
    }
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [tab, ready])

  useEffect(() => window.wifi.reportTab(tab), [tab])

  useEffect(
    () =>
      window.wifi.onCommand((cmd) => {
        if (cmd === 'open-settings') setSettingsOpen(true)
        if (cmd === 'show-speed') setTab('speed')
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  )

  if (!state) return <div className="app"><div className="titlebar"><span /><b>Network overview</b><span /></div></div>

  const runTest = () => {
    setTab('speed')
    void window.wifi.runSpeedTest()
  }
  const onTabKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
    const next = TABS[(TABS.indexOf(tab) + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length]!
    setTab(next)
    document.getElementById(`tab-${next}`)?.focus()
  }

  return (
    <div className="app">
      <header className="titlebar">
        <span />
        <b>Network overview</b>
        <span className={`live${state.wifiOn ? '' : ' off'}`}>{state.source === 'mock' ? 'Sample data' : state.wifiOn ? 'Live scan' : 'Wi-Fi off'}</span>
      </header>
      <div className="top">
        <LocationBanner status={state.source === 'mock' ? 'authorized' : state.location} />
        <Hero state={state} now={now} compact={tab !== 'radar'} />
        <div className="tabs" role="tablist" onKeyDown={onTabKey} ref={tabsRef}>
          {TABS.map((t) => (
            <button key={t} id={`tab-${t}`} role="tab" aria-selected={tab === t} aria-controls="tab-panel" tabIndex={tab === t ? 0 : -1} onClick={() => setTab(t)}>
              {TabIcons[t]}
              {LABELS[t]}
            </button>
          ))}
          <span style={{ marginLeft: 'auto' }} />
          <button onClick={() => setSettingsOpen(true)} aria-label="Settings">Settings</button>
          {ink && <span className="tab-ink" style={{ width: ink.w, transform: `translateX(${ink.x}px)` }} aria-hidden />}
        </div>
      </div>
      <main className="body">
        <section key={tab} className={`pane pane-anim${tab === 'radar' ? ' fill' : ''}`} id="tab-panel" role="tabpanel" aria-labelledby={`tab-${tab}`}>
          {panel(tab, state, now)}
        </section>
      </main>
      <Footer state={state} now={now} onTest={runTest} />
      {settingsOpen && <SettingsDialog settings={state.settings} onClose={() => setSettingsOpen(false)} />}
    </div>
  )
}
