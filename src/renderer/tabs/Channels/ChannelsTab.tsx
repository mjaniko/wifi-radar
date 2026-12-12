import type { AppState } from '../../../shared/types'

export function ChannelsTab({ state }: { state: AppState }) {
  void state
  
  return <div className="empty">Channels arrives in the next milestone.</div>
}
