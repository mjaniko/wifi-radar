import type { AppState } from '../../../shared/types'

export function SurveyTab({ state }: { state: AppState }) {
  void state
  
  return <div className="empty">Survey arrives in the next milestone.</div>
}
