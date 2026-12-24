#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
./packaging/portable.sh
name=flow-linux-$(cat VERSION)
(cd dist && sha256sum -c "$name.tar.gz.sha256")
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
export HOME="$tmp/test user" XDG_DATA_HOME="$tmp/test user/.local/share"
mkdir -p "$HOME"
tar -xzf "dist/$name.tar.gz" -C "$tmp"
"$tmp/$name/install"
app="$XDG_DATA_HOME/flow-desktop"
"$app/flow" --check
"$app/flow-job" -- /bin/true
"$tmp/$name/install"
test -x "$app/search"
test -s "$app/flow-dots.svg"
menu="$XDG_DATA_HOME/applications/io.github.cynicalmindset.Flow.desktop"
if command -v desktop-file-validate >/dev/null; then desktop-file-validate "$menu"; fi
/usr/bin/python3 - "$menu" "$app" <<'PYTEST'
import runpy, sys
from gi.repository import Gio, GLib
entry = Gio.DesktopAppInfo.new_from_filename(sys.argv[1])
assert entry and GLib.shell_parse_argv(entry.get_commandline())[1] == [sys.argv[2]+"/flow"]
flow = runpy.run_path(sys.argv[2]+"/flow")
assert flow["remaining"](1500, 0) == "25:00"
assert flow["remaining"](1500, 1501) == "00:00"
PYTEST
if DISPLAY= WAYLAND_DISPLAY= GDK_BACKEND=x11 "$app/flow" 2>"$tmp/error"; then exit 1; fi
grep -q 'graphical Linux desktop' "$tmp/error"
if [ "${FLOW_GUI_TEST:-0}" = 1 ]; then
    G_DEBUG=fatal-criticals timeout 20 xvfb-run -a /usr/bin/python3 tests/desktop.py "$app"
fi
"$app/install" --remove
test ! -e "$app"
test ! -e "$XDG_DATA_HOME/applications/io.github.cynicalmindset.Flow.desktop"
echo "Portable install, upgrade and removal passed"
