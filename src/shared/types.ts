export type Band = '2.4' | '5' | '6'
export type NetworkStatus = 'connected' | 'saved' | 'new'
export type Quality = 'Excellent' | 'Good' | 'Fair' | 'Weak'
export type LocationAuth = 'authorized' | 'denied' | 'restricted' | 'notDetermined' | 'unknown'

/** One access point as reported by the Swift helper. */
export interface RawNetwork {
  ssid: string | null
  bssid: string | null
  rssi: number
  noise: number
  channel: number
  band: Band | null
  width: number
  /** CWSecurity case names the access point supports, e.g. "wpa2Personal". */
  security: string[]
}

export interface RawConnection {
  interface: string
  powerOn: boolean
  ssid: string | null
  bssid: string | null
  rssi: number
  noise: number
  txRate: number
  phyMode: string | null
  channel: number | null
  band: Band | null
  width: number
  security: string | null
  txPower: number
}

export interface SecurityInfo {
  label: string
  /** 0 = open … 5 = WPA3 Enterprise; used for sorting and colour. */
  level: number
  unsecured: boolean
  mixed: boolean
}

export interface Network {
  id: string
  ssid: string | null
  bssid: string | null
  rssi: number
  noise: number
  channel: number
  band: Band
  width: number
  security: SecurityInfo
  status: NetworkStatus
  distanceM: number
  firstSeen: number
  lastSeen: number
}

export interface Connection {
  ssid: string | null
  bssid: string | null
  rssi: number
  noise: number
  snr: number
  txRate: number
  standard: string | null
  generation: string | null
  channel: number | null
  band: Band | null
  width: number
  security: SecurityInfo | null
  quality: Quality
  connectedSince: number
}

export interface NetInfo {
  interface: string
  ip: string | null
  router: string | null
  dns: string[]
  publicIp: string | null
}

export interface Throughput {
  rxBps: number
  txBps: number
}

export interface PingStats {
  routerMs: number | null
  internetMs: number | null
}

export interface SpeedResult {
  at: number
  downMbps: number
  upMbps: number
  idleLatencyMs: number | null
  rpm: number | null
}

export interface SpeedState {
  last: SpeedResult | null
  history: SpeedResult[]
  running: boolean
  startedAt: number | null
  phase: string | null
  error: string | null
}

export type EventKind =
  | 'connect'
  | 'disconnect'
  | 'roam'
  | 'new-network'
  | 'unsecured-nearby'
  | 'signal-dip'
  | 'speed-test'

export interface AppEvent {
  at: number
  kind: EventKind
  text: string
  warn: boolean
  /** Network id the event is about, when there is one. */
  ref?: string
}

export interface SignalSample {
  at: number
  rssi: number
}

export interface SurveySpot {
  id: string
  at: number
  name: string
  ssid: string | null
  rssi: number
  txRate: number
  pingMs: number | null
}

export interface Settings {
  publicIp: boolean
  pingHost: string
  notifications: boolean
  pathLossExponent: number
}

export interface AppState {
  source: 'helper' | 'mock'
  location: LocationAuth
  wifiOn: boolean
  networks: Network[]
  connection: Connection | null
  net: NetInfo
  throughput: Throughput
  ping: PingStats
  lastScanAt: number | null
  speed: SpeedState
  signal: SignalSample[]
  events: AppEvent[]
  survey: SurveySpot[]
  settings: Settings
  error: string | null
}

export type UiCommand = 'open-settings' | 'show-speed'

export interface WifiApi {
  getState(): Promise<AppState>
  onState(cb: (state: AppState) => void): () => void
  onCommand(cb: (cmd: UiCommand) => void): () => void
  scanNow(): Promise<void>
  runSpeedTest(): Promise<void>
  recordSpot(name: string): Promise<void>
  deleteSpot(id: string): Promise<void>
  setSettings(patch: Partial<Settings>): Promise<void>
  copy(text: string): void
  openMain(): void
  openSettings(): void
  openLocationSettings(): void
  openRouterSettings(): void
  requestLocation(): Promise<void>
  quit(): void
}
