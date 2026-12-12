# Wi-Fi Radar

A macOS app that scans nearby Wi-Fi networks and shows them on a signal radar, with tabs for
channel congestion, speed tests, monitoring and a room-by-room survey, plus a menu bar widget.

## Run it

```sh
npm install
npm run build:helper   # builds the Swift CoreWLAN helper into resources/bin
npm run dev            # Electron with hot reload
```

`WIFI_RADAR_MOCK=1 npm run dev` uses sample networks instead of the helper (also the default
when the helper hasn't been built). Sample runs keep their history in a separate folder.

## Package

```sh
npm run package   # dist/mac-arm64/Wi-Fi Radar.app (ad-hoc signed)
npm run dist      # also a .dmg
```

On first launch, click **Allow Location** in the banner. Since macOS 14, network names and
BSSIDs stay hidden until the app has Location access; signal, band, channel and security work
without it.

## Checks

```sh
npm test && npm run typecheck && npm run lint
WIFI_RADAR_MOCK=1 WIFI_RADAR_SCREENSHOT=/tmp/shot.png WIFI_RADAR_SCREENSHOT_TAB=channels npx electron .
```

The screenshot variables capture a tab (or `WIFI_RADAR_SCREENSHOT_PAGE=menubar`) and quit.

## How it fits together

| Part | Where | Does |
| --- | --- | --- |
| Swift helper | `native/wifi-scanner` | CoreWLAN scan, current connection, saved networks; JSON lines over stdio |
| Engine | `src/main/services` | Polls the helper, smooths signal, matches the connected AP, events, history |
| Menu bar | `src/main/tray` | Tray title with live speed and the popover window |
| Alerts | `src/main/notifications` | Unsecured joins and sustained weak signal |
| UI | `src/renderer` | Window shell, five tabs, popover |
| Shared | `src/shared` | Types, security classification, distance and channel maths |

What it can't do: a Mac has no direction finding, so radar angles are arbitrary (only the
distance from the centre, the measured dBm, means anything), and distances are estimates
from a log-distance model that can be off by 50% indoors.

Development happens in git worktrees under `.worktrees/`, one per feature branch.
