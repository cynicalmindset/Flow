#!/bin/sh
set -eu
lib=$(dirname "$(find /usr/lib -name St-1.0.typelib -print -quit)")
if ! command -v cjs >/dev/null || [ ! -f "$lib/St-1.0.typelib" ]; then
    echo "Cinnamon libraries unavailable. Skipping native schema checks."
    exit 0
fi
paths="$lib:$lib/../muffin"
export GI_TYPELIB_PATH="$paths${GI_TYPELIB_PATH:+:$GI_TYPELIB_PATH}"
export LD_LIBRARY_PATH="$paths${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
for device in BAT1 BAT2 Headset; do
    mkdir "$tmp/$device"
    echo Battery > "$tmp/$device/type"
    echo 20 > "$tmp/$device/capacity"
    echo 100 > "$tmp/$device/energy_full"
done
echo Device > "$tmp/Headset/scope"
echo 80 > "$tmp/BAT2/capacity"
echo 300 > "$tmp/BAT2/energy_full"
echo Charging > "$tmp/BAT2/status"
cjs tests/cinnamon.js "$1" "$tmp"
