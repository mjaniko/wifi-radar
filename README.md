<div align="center">

# 📡 Wi-Fi Radar

**See every Wi-Fi network around your Mac on a live radar, and find out what your own network is really doing.**

Signal, band, channel and security for every nearby network · who's on your Wi-Fi ·
which apps talk to the internet · speed tests · all in one native-feeling macOS app.

![macOS 13+](https://img.shields.io/badge/macOS-13%2B-black?logo=apple)
![Electron](https://img.shields.io/badge/Electron-45-47848F?logo=electron&logoColor=white)
![Swift](https://img.shields.io/badge/Swift-CoreWLAN-F05138?logo=swift&logoColor=white)
![License: GPL v3](https://img.shields.io/badge/License-GPLv3-blue.svg)

![Wi-Fi Radar showing nearby networks on a signal radar](docs/screenshots/radar.png)

</div>

## Why

macOS hides most Wi-Fi details behind an Option-click menu and a diagnostics tool. Wi-Fi Radar
puts them on one screen and explains them in plain words: "video calls OK", "crowded channel",
"this app listens for connections from your network".

## Features

| | |
| --- | --- |
| 📡 **Radar** | Every nearby network on rings of measured signal (−50 / −67 / −75 / −85 dBm), with band (2.4 / 5 / 6 GHz), SSID, estimated distance and security (Open, WEP, WPA, WPA2, WPA3). Connect from the list. |
| 💻 **Devices** | Who's on your network: router, this Mac and every device that answers, with first-seen times and names you can edit. |
| 🛡️ **Security** | Which programs are connected to the internet or listening on your network, and anything that looks like remote-access malware: unsigned code, odd folders, remote-control tools, open ports, login items. |
| 📶 **Channels** | How crowded each 2.4 and 5 GHz channel is, in plain language. |
| ⚡ **Speed** | Apple's `networkQuality` speed test with live download and upload numbers, plus history. |
| 📈 **Monitoring** | Signal, latency and throughput over time. |
| 🗺️ **Survey** | Walk around and record signal room by room. |
| ☰ **Menu bar** | Live speed in the menu bar and a popover with IPs and a quick speed test. |

The header always shows the connected network, its quality, this Mac's IP, the router and
your public IP (the public IP lookup can be turned off in Settings).

## Screenshots

<table>
<tr>
<td><img src="docs/screenshots/devices.png" alt="Devices tab"><br><b>Devices</b>: everything on your network</td>
<td><img src="docs/screenshots/security.png" alt="Security tab"><br><b>Security</b>: apps using the network, and what to check</td>
</tr>
<tr>
<td><img src="docs/screenshots/channels.png" alt="Channels tab"><br><b>Channels</b>: how crowded the air is</td>
<td><img src="docs/screenshots/speed.png" alt="Speed tab"><br><b>Speed</b>: live speed test</td>
</tr>
<tr>
<td><img src="docs/screenshots/monitoring.png" alt="Monitoring tab"><br><b>Monitoring</b>: signal and latency over time</td>
<td><img src="docs/screenshots/survey.png" alt="Survey tab"><br><b>Survey</b>: signal room by room</td>
</tr>
</table>

<p align="center"><img src="docs/screenshots/menubar.png" width="300" alt="Menu bar popover"><br><b>Menu bar</b> widget</p>

Screenshots are from a real Mac. The public IP is hidden.

## Before you start

| You need | Why |
| --- | --- |
| **macOS 13 or later** on Apple silicon or Intel | CoreWLAN scanning; macOS 14+ is what the Location flow was built for |
| **Xcode or the Command Line Tools** (`xcode-select --install`) | Builds the Swift scanner (`swift`, `codesign`) |
| **Node.js 22 or later** and npm | Electron, Vite and the build tools |
| **Wi-Fi turned on** | There's nothing to scan otherwise |
| **Location access for "Wi-Fi Radar Scanner"** | Since macOS 14, network names and BSSIDs are hidden without it (see below) |

No Apple Developer account is needed: everything is signed ad hoc on your machine.

## Run it

```sh
git clone https://github.com/mjaniko/wifi-radar.git
cd wifi-radar
npm install
npm run build:helper   # builds resources/bin/Wi-Fi Radar Scanner.app (Swift, CoreWLAN)
npm run dev            # starts the app with hot reload
```

No Wi-Fi or no scanner built? `WIFI_RADAR_MOCK=1 npm run dev` runs on sample networks.
This also happens automatically when the scanner hasn't been built. Sample runs keep their
history in a separate folder.

### Allow Location

The first scan asks macOS for Location access for **Wi-Fi Radar Scanner**. Allow it, or turn it
on later in **System Settings → Privacy & Security → Location Services**. Signal, band, channel
and security work without it; only names and BSSIDs need it.

Each rebuild of the scanner (`npm run build:helper`) gives it a new ad-hoc signature, and macOS
turns the switch off again. Rebuilding only the Electron side keeps the permission.

## Build it

```sh
npm run package   # dist/mac-arm64/Wi-Fi Radar.app
npm run dist      # the app plus a .dmg installer
open "dist/mac-arm64/Wi-Fi Radar.app"
```

Both commands build the scanner, then the Electron app, then package them with
electron-builder. Because the app is signed ad hoc, other Macs will need right-click → **Open**
the first time.

## All commands

| Command | Does |
| --- | --- |
| `npm run dev` | Run with hot reload |
| `npm run build:helper` | Build the Swift scanner app |
| `npm run build` | Build the Electron app into `out/` |
| `npm run preview` | Run the built app without packaging |
| `npm run package` | Build everything into `dist/mac-*/Wi-Fi Radar.app` |
| `npm run dist` | Same, plus a `.dmg` |
| `npm test` | Unit tests (Vitest) |
| `npm run typecheck` | TypeScript, main and renderer |
| `npm run lint` | ESLint |
| `npm run screenshots` | Retake the README screenshots from the real app, with your public IP hidden |

### Screenshots from the command line

The app can capture one tab and quit, which is how the images above were made:

```sh
WIFI_RADAR_SCREENSHOT=/tmp/radar.png WIFI_RADAR_SCREENSHOT_TAB=radar npx electron .
```

| Variable | Does |
| --- | --- |
| `WIFI_RADAR_SCREENSHOT` | Where to save the PNG |
| `WIFI_RADAR_SCREENSHOT_TAB` | `radar`, `devices`, `security`, `channels`, `speed`, `monitoring` or `survey` |
| `WIFI_RADAR_SCREENSHOT_PAGE=menubar` | Capture the menu bar popover instead |
| `WIFI_RADAR_SCREENSHOT_DELAY` | Milliseconds to wait before capturing (default 7000) |
| `WIFI_RADAR_SCREENSHOT_JS` | JavaScript to run in the page just before capturing, for example to hide your IP |
| `WIFI_RADAR_MOCK=1` | Use sample data |

## How it works

```
┌──────────────────────┐  JSON lines over a   ┌────────────────────────────┐
│ Wi-Fi Radar Scanner  │◀────Unix socket─────▶│ Electron main process      │
│ (Swift, CoreWLAN)    │                      │ engine: scans, devices,    │
│ scan · join · auth   │                      │ speed, ping, security, IPC │
└──────────────────────┘                      └─────────────┬──────────────┘
                                                            │ preload API
                                              ┌─────────────▼──────────────┐
                                              │ React UI: tabs + menu bar  │
                                              └────────────────────────────┘
```

| Part | Where | Does |
| --- | --- | --- |
| Scanner | `native/wifi-scanner` | Swift app using CoreWLAN: scan, cached scan, current connection, saved networks, join. It's a separate app so macOS can give it Location access |
| Engine | `src/main/services` | Polls the scanner, smooths signal, tracks devices, runs speed and ping tests, inspects connections, stores history |
| Menu bar | `src/main/tray` | Tray title with live speed and the popover window |
| Alerts | `src/main/notifications` | Joining an unsecured network, signal that stays weak |
| UI | `src/renderer` | Window, tabs, menu bar popover |
| Shared | `src/shared` | Types, security labels, signal levels, distance and channel maths |

## Good to know

- **Direction:** a Mac can't tell which direction a signal comes from, so positions around the
  radar are arbitrary. Only the distance from the centre (the measured dBm) means anything.
- **Distance** comes from a log-distance model and can be 50% off indoors.
- **Scanning is gentle:** a full Wi-Fi scan takes the card off your channel for a few seconds,
  which slows your own connection. The app mostly reads macOS's cached results and runs a full
  scan every minute on the Radar and Channels tabs, every 5 minutes elsewhere, and every
  15 minutes when only the menu bar is open.
- **Privacy:** everything stays on your Mac. The only outside request is the optional public IP
  lookup (api.ipify.org); speed tests use Apple's servers.
- **Security tab** finds signs of remote-access malware. It is not an antivirus.

## Tech

Electron · electron-vite · React 19 · TypeScript (strict) · Swift + CoreWLAN · Vitest · ESLint ·
electron-builder

## License

[GNU General Public License v3.0](LICENSE) or later. You can use, change and share it; if you
distribute a modified version, it has to stay under the GPL too, with its source.
