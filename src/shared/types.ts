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
  /** Bytes moved since the app started. */
  sessionRx: number
  sessionTx: number
  /** One sample per second for the last two minutes, oldest first. */
  history: { at: number; rx: number; tx: number }[]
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
  /** Apple CDN edge that served the test, chosen by Apple from where the request comes from. */
  server?: string | null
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
  | 'new-device'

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

export type DeviceRole = 'this-mac' | 'router' | 'access-point'
/** online: answered the last sweep; idle: still in the address table but silent (often a sleeping phone). */
export type Presence = 'online' | 'idle' | 'offline'

export interface Device {
  /** The hardware address when macOS reveals it, otherwise "ip:<address>". */
  id: string
  mac: string | null
  ip: string
  hostname: string | null
  nickname: string | null
  role: DeviceRole | null
  /** Randomised "private Wi-Fi address", typical of phones, tablets and laptops. */
  privateAddress: boolean
  presence: Presence
  firstSeen: number
  lastSeen: number
}

export interface SweepStats {
  checked: number
  answered: number
  arpEntries: number
}

export interface DeviceScanState {
  running: boolean
  lastAt: number | null
  error: string | null
  stats: SweepStats | null
}

export interface JoinState {
  ssid: string | null
  running: boolean
  error: string | null
  /** The last attempt showed a password is needed, even for a saved network. */
  needsPassword: boolean
}

export type SignerKind = 'apple' | 'developer' | 'adhoc' | 'unsigned' | 'script' | 'unknown'

export interface Signer {
  kind: SignerKind
  /** Developer name from the certificate, e.g. "Google LLC". */
  name: string | null
}

export type Direction = 'listening' | 'outbound' | 'inbound' | 'other'

export interface NetConn {
  proto: 'TCP' | 'UDP'
  local: string
  remote: string | null
  remoteHost: string | null
  state: string | null
  direction: Direction
}

export interface NetProcess {
  pid: number
  name: string
  path: string | null
  user: string | null
  signer: Signer
  bytesIn: number | null
  bytesOut: number | null
  conns: NetConn[]
  /** Ports this process accepts connections on from other devices, not just this Mac. */
  exposedPorts: number[]
}

export interface StartupItem {
  label: string
  file: string
  scope: 'user' | 'all users' | 'system'
  program: string | null
  signer: Signer
}

export interface Finding {
  severity: 'poor' | 'fair' | 'info'
  title: string
  detail: string
  path: string | null
}

export interface ConnectionsReport {
  at: number
  processes: NetProcess[]
  startup: StartupItem[]
  findings: Finding[]
  /** Processes owned by root don't show their sockets without admin rights. */
  partial: boolean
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
  devices: Device[]
  join: JoinState
  deviceScan: DeviceScanState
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
  scanDevices(): Promise<void>
  renameDevice(mac: string, nickname: string): Promise<void>
  forgetDevice(mac: string): Promise<void>
  connect(ssid: string, password?: string, bssid?: string): Promise<void>
  openWifiSettings(): void
  inspectConnections(): Promise<ConnectionsReport>
  reportTab(tab: string): void
  revealInFinder(path: string): void
  setSettings(patch: Partial<Settings>): Promise<void>
  copy(text: string): void
  openMain(): void
  openSettings(): void
  openLocationSettings(): void
  openRouterSettings(): void
  requestLocation(): Promise<void>
  quit(): void
}
