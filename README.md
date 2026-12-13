# Wi-Fi Radar

A macOS app that finds the Wi-Fi networks around you and draws them on a round signal radar,
with each network's band (2.4 / 5 / 6 GHz), name, estimated distance and security
(Open, WEP, WPA, WPA2, WPA3). It also has a menu bar widget.

## Tabs

| Tab | What it shows |
| --- | --- |
| Radar | Nearby networks on the radar (rings at −50 / −67 / −75 / −85 dBm) and a list with a Connect button |
| Devices | Devices on your network, found by IP (macOS hides most MAC addresses from apps) |
| Security | Programs with inbound or outbound connections, flagged if unsigned, in an odd folder, remote-access tools, open ports or login items |
| Channels | How crowded each channel is, and how clear your own channel is |
| Speed | A `networkQuality` speed test with live download and upload, plus history |
| Monitoring | Signal, latency and throughput over time |
| Survey | Record signal room by room |

The header shows the connected network, router IP, this Mac's IP and the public IP
(fetched from api.ipify.org; can be turned off in Settings).

## Run it

```sh
npm install
npm run build:helper   # builds resources/bin/Wi-Fi Radar Scanner.app (Swift, CoreWLAN)
npm run dev            # Electron with hot reload
```

`WIFI_RADAR_MOCK=1 npm run dev` uses sample networks instead of the scanner. This is also the
default when the scanner hasn't been built. Sample runs keep their history in a separate folder.

## Location permission

Since macOS 14, network names and BSSIDs stay hidden until the app has Location access.
The scanner runs as its own background app, "Wi-Fi Radar Scanner", so that macOS can grant it
access. Allow it when prompted, or turn it on in System Settings → Privacy & Security →
Location Services. Signal, band, channel and security work without it.

Each rebuild of the scanner gives it a new ad-hoc signature, and macOS then turns the switch
off again. Rebuilding only the Electron side keeps the permission.

## Package

```sh
npm run package   # dist/mac-arm64/Wi-Fi Radar.app (ad-hoc signed)
npm run dist      # also builds a .dmg
```

## Checks

```sh
npm test && npm run typecheck && npm run lint
```

To capture a screenshot of one tab and quit:

```sh
WIFI_RADAR_MOCK=1 WIFI_RADAR_SCREENSHOT=/tmp/shot.png WIFI_RADAR_SCREENSHOT_TAB=channels npx electron .
```

`WIFI_RADAR_SCREENSHOT_PAGE=menubar` captures the menu bar popover instead.
`_DELAY` waits longer before the capture, and `_JS` runs a script in the page first.

## How it fits together

| Part | Where | Does |
| --- | --- | --- |
| Scanner | `native/wifi-scanner` | Swift app using CoreWLAN: scan, cached scan, current connection, saved networks, join. Talks JSON lines over a Unix socket |
| Engine | `src/main/services` | Polls the scanner, smooths signal, tracks devices, runs speed and ping tests, inspects connections, stores history |
| Menu bar | `src/main/tray` | Tray title with live speed and the popover window |
| Alerts | `src/main/notifications` | Joining an unsecured network, signal that stays weak |
| UI | `src/renderer` | Window, tabs, menu bar popover |
| Shared | `src/shared` | Types, security labels, signal levels, distance and channel maths |

## Limits

- A Mac can't tell which direction a signal comes from, so positions around the radar are
  arbitrary. Only the distance from the centre (the measured dBm) means anything.
- Distances come from a log-distance model and can be 50% off indoors.
- A full Wi-Fi scan takes the card off your channel for a few seconds and slows your own
  connection. The app mostly reads macOS's cached scan results and runs a full scan only
  every minute on the Radar and Channels tabs, every 5 minutes on other tabs, and every
  15 minutes when the window is closed.
- The Security tab finds signs of remote-access malware. It is not an antivirus.
