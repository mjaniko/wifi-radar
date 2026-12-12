#!/bin/sh
# Builds the Swift Wi-Fi helper and copies it to resources/bin for Electron to spawn.
set -eu
root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root/native/wifi-scanner"
swift build -c release --arch arm64 --arch x86_64 >/dev/null 2>&1 || swift build -c release
bin="$(swift build -c release --show-bin-path)/wifi-scanner"
[ -x "$bin" ] || bin="$(find .build -path '*release/wifi-scanner' -type f -perm -u+x | head -1)"
mkdir -p "$root/resources/bin"
cp "$bin" "$root/resources/bin/wifi-scanner"
codesign --force --sign - "$root/resources/bin/wifi-scanner"
echo "helper: $root/resources/bin/wifi-scanner"
