#!/bin/sh
# Builds the Swift Wi-Fi helper as "Wi-Fi Radar Scanner.app" in resources/bin, so macOS can grant it Location.
set -eu
root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root/native/wifi-scanner"
swift build -c release --arch arm64 --arch x86_64 >/dev/null 2>&1 || swift build -c release
bin="$(swift build -c release --show-bin-path)/wifi-scanner"
[ -x "$bin" ] || bin="$(find .build -path '*release/wifi-scanner' -type f -perm -u+x | head -1)"
app="$root/resources/bin/Wi-Fi Radar Scanner.app"
rm -rf "$app" "$root/resources/bin/wifi-scanner"
mkdir -p "$app/Contents/MacOS"
cp "$bin" "$app/Contents/MacOS/wifi-scanner"
cp Info.plist "$app/Contents/Info.plist"
codesign --force --sign - "$app"
echo "helper: $app"
