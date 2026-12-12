import type { AppState } from '../../../shared/types'

export function SpeedTab({ state, now }: { state: AppState; now: number }) {
  void state
  void now
  return <div className="empty">Speed arrives in the next milestone.</div>
}
