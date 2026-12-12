import type { LocationAuth } from '../../shared/types'

function askForLocation() {
  // Chromium's geolocation request is what makes macOS show the prompt for this app.
  navigator.geolocation?.getCurrentPosition(
    () => {},
    () => {},
    { timeout: 10_000 }
  )
  void window.wifi.requestLocation()
}

export function LocationBanner({ status }: { status: LocationAuth }) {
  if (status === 'authorized' || status === 'unknown') return null
  const denied = status === 'denied' || status === 'restricted'
  return (
    <div className="banner" role="status">
      <p>
        <b>macOS is hiding network names.</b>{' '}
        {denied
          ? 'Location access is off for Wi-Fi Radar. Turn it on in System Settings to see SSIDs and BSSIDs.'
          : 'Allow Location access to see SSIDs and BSSIDs. Signal, band, channel and security already work.'}
      </p>
      {!denied && (
        <button className="btn p" onClick={askForLocation}>
          Allow Location
        </button>
      )}
      <button className="btn" onClick={() => window.wifi.openLocationSettings()}>
        Open System Settings
      </button>
    </div>
  )
}
