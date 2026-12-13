# Wi-Fi Radar: notes for Claude

macOS Electron app (Electron + electron-vite, React 19, TypeScript strict) with a Swift CoreWLAN
scanner. See README.md for what the app does.

## Rules

- Stay inside this folder. Do each feature in a git worktree under `.worktrees/<name>`
  on its own branch, fast-forward merge it into `main`, then remove the worktree.
- Before merging, run `npm test && npm run typecheck && npm run lint`, chained with `&&`
  so a failure stops the chain. Never use `;`, which lets a broken change through.
- Keep comments short (1–2 lines, explain why). Put the reasoning in commit messages.
- Don't run `sudo`. Give the user the command to run.
- Ask before anything that switches the Mac's live Wi-Fi network, because it can drop this session.

## Layout

- `native/wifi-scanner/`: Swift package. `scripts/build-helper.sh` builds a universal binary
  and wraps it as `resources/bin/Wi-Fi Radar Scanner.app` (gitignored, ad-hoc signed).
- `src/main/`: main process. `services/engine.ts` owns `AppState` and every timer.
  `helper.ts` is the socket client. `parse.ts` parses command output. `system.ts` holds the shell
  calls. `inspect.ts` builds the Security report. `mock.ts` is the sample data source.
- `src/preload/`: exposes `WifiApi` (declared in `src/shared/types.ts`).
- `src/renderer/`: `app/` (shell, header), `tabs/<Name>/`, `menubar/`, `components/`,
  `styles/tokens.css` (design tokens).
- `src/shared/`: code shared by both processes (types, levels, signal, security, channels).
- `tests/unit/`: Vitest. `docs/`: plan, feature tour and research pages.

## Things that bite

- **Location:** macOS hides SSIDs and BSSIDs without Location access, and only a separate app
  can get its own permission. That's why the scanner is an `.app` started with
  `open -g -n -a … --args --socket <path>`, not a child process.
- **Rebuilding the scanner** changes its ad-hoc signature, and macOS turns its Location switch off.
  Rebuild it only when Swift code changes, and warn the user. Electron-only rebuilds can
  reuse the existing bundle.
- **Scans are expensive:** a full CoreWLAN scan takes about 7 s off-channel and raises ping
  to the router. Use the `cached` command and keep within `SCAN_EVERY` in `engine.ts`.
  Don't add frequent full scans.
- **What macOS doesn't give an app:** the ARP/neighbour table comes back empty, so devices
  are keyed by IP. `networksetup -setairportnetwork` fails (−3900), so joins go through the
  scanner's `join` command.
- **Colours:** status colours always come with an icon and a word. Charts read CSS
  variables, so set colours through `style`, not SVG attributes.
- **Radar canvas:** it redraws only when its signature changes. Don't make it depend on
  values that change every tick, such as throughput.

## Running and checking

```sh
npm run dev                          # needs resources/bin built, else falls back to mock
WIFI_RADAR_MOCK=1 npm run dev        # sample data
npx electron-vite build && npx electron-builder --mac dir   # dist/mac-arm64/Wi-Fi Radar.app
```

Screenshots for visual checks: `WIFI_RADAR_SCREENSHOT=<png>` with `_TAB=<tab>`,
`_PAGE=menubar`, `_DELAY=<ms>` and `_JS=<script>`. The app captures the window and quits.
`_JS` runs just before the capture, and the capture is skipped if the script doesn't finish
within 5 s. Use it to mask the public IP before any screenshot leaves the machine, and use
`setTimeout` rather than `requestAnimationFrame`, which never fires in a hidden window.
