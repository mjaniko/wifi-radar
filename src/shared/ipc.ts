export const IPC = {
  getState: 'wifi:get-state',
  state: 'wifi:state',
  command: 'wifi:command',
  scanNow: 'wifi:scan-now',
  speedTest: 'wifi:speed-test',
  recordSpot: 'wifi:record-spot',
  deleteSpot: 'wifi:delete-spot',
  setSettings: 'wifi:set-settings',
  copy: 'wifi:copy',
  openMain: 'wifi:open-main',
  openSettings: 'wifi:open-settings',
  openLocationSettings: 'wifi:open-location-settings',
  openRouterSettings: 'wifi:open-router-settings',
  requestLocation: 'wifi:request-location',
  quit: 'wifi:quit'
} as const
