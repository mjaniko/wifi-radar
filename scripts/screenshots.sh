#!/bin/sh
# Captures every tab and the menu bar popover from the real app into docs/screenshots,
# with the public IP and home folder masked. Run `npm run build` first.
set -u
root="$(cd "$(dirname "$0")/.." && pwd)"
out="${1:-$root/docs/screenshots}"
mkdir -p "$out"

mask='(async () => {
  const s = await window.wifi.getState()
  const known = s.net.publicIp
  const priv = /^(10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/
  const hide = (t) =>
    (known ? t.split(known).join("•••.•••.•••.•••") : t)
      .replace(/\b\d{1,3}(\.\d{1,3}){3}\b/g, (ip) => (priv.test(ip) ? ip : "•••.•••.•••.•••"))
      .replace(/\/Users\/[^/\s]+/g, "~")
  const walk = () => {
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    let n
    while ((n = w.nextNode())) { const v = hide(n.nodeValue); if (v !== n.nodeValue) n.nodeValue = v }
  }
  walk()
  // React re-renders put real text back; mask again before the next paint.
  new MutationObserver(walk).observe(document.body, { subtree: true, childList: true, characterData: true })
  await new Promise((r) => setTimeout(r, 300))
})()'

shoot() {
  name=$1; shift
  for try in 1 2 3; do
    rm -f "$out/$name.png"
    (cd "$root" && env WIFI_RADAR_SCREENSHOT="$out/$name.png" WIFI_RADAR_SCREENSHOT_DELAY=40000 \
      WIFI_RADAR_SCREENSHOT_JS="$mask" "$@" npx electron . >/dev/null 2>&1)
    # Blank captures are tiny; retry those.
    [ "$(stat -f%z "$out/$name.png" 2>/dev/null || echo 0)" -gt 30000 ] && { echo "$name ok"; return; }
  done
  echo "$name failed"
}

for tab in radar devices security channels speed monitoring survey; do shoot "$tab" WIFI_RADAR_SCREENSHOT_TAB="$tab"; done
shoot menubar WIFI_RADAR_SCREENSHOT_PAGE=menubar
