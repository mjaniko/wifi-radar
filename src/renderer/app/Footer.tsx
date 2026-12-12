import type { AppState } from '../../shared/types'
import { ago, rate } from '../lib/format'

export function Footer({ state, now, onTest }: { state: AppState; now: number; onTest: () => void }) {
  const last = state.speed.last
  return (
    <footer className="foot">
      <span className="t">↓ {rate(state.throughput.rxBps)}</span>
      <span className="t">↑ {rate(state.throughput.txBps)}</span>
      <span>·</span>
      <span>{ago(state.lastScanAt, now)}</span>
      {state.error && <span className="err" title={state.error}>· {state.error}</span>}
      <span className="r">{last ? `Last test: ${Math.round(last.downMbps)} / ${Math.round(last.upMbps)} Mbps` : 'No speed test yet'}</span>
      <button className="btn" onClick={onTest} disabled={state.speed.running}>
        {state.speed.running ? 'Testing…' : 'Test now'}
      </button>
    </footer>
  )
}
