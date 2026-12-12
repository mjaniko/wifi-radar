import type { WifiApi } from '../shared/types'

declare global {
  interface Window {
    wifi: WifiApi
  }
}
