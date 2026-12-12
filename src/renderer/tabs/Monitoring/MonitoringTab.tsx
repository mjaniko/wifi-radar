import type { AppState } from '../../../shared/types'

export function MonitoringTab({ state, now }: { state: AppState; now: number }) {
  void state
  void now
  return <div className="empty">Monitoring arrives in the next milestone.</div>
}
