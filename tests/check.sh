#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
node --check core/extension.js
/usr/bin/python3 tests/home.py
/usr/bin/python3 tests/agent.py
rofi -rasi-validate search/search.rasi
for script in search/search search/search-rofi core/start packaging/build.sh; do sh -n "$script"; done
/usr/bin/python3 - <<'PY'
from pathlib import Path
import json
for root in ['core','search']:
    for p in Path(root).iterdir():
        if p.is_file() and (p.suffix=='.py' or p.read_bytes().startswith(b'#!/usr/bin/python3')):
            compile(p.read_text(),str(p),'exec')
assert json.loads(Path('core/metadata.json').read_text())['uuid']=='flow@potato'
PY
./packaging/build.sh
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
for p in dist/*_"$(cat VERSION)"_all.deb; do
    dpkg-deb -x "$p" "$tmp/$(dpkg-deb -f "$p" Package)"
done
core="$tmp/flow-notch/usr/share/cinnamon/extensions/flow@potato"
search="$tmp/flow-search/usr/share/flow-search"
test -x "$core/activate"
test -x "$search/search"
test ! -f "$core/launcher.py"
test ! -f "$search/extension.js"
"$core/activate" --help >/dev/null
HOME="$tmp" "$core/flow-job" -- /bin/true
PYTHONPATH="$search" /usr/bin/python3 - <<'PY'
import launcher
from pathlib import Path
launcher.Gtk.CssProvider().load_from_path(str(launcher.BASE/'launcher.css'))
assert launcher.rank([launcher.Item('Flow','App',None)],'flo')
PY
(cd dist && sha256sum -c SHA256SUMS)
node tests/runtime.js "$core/extension.js"
for mode in '' '--radio' '--dev'; do
    HOME="$tmp" timeout 10 /usr/bin/python3 "$core/pulse.py" $mode > "$tmp/sample"
    /usr/bin/python3 -c 'import json,sys; d=json.load(sys.stdin); assert "bt" in d and ("cpu" in d or sys.argv[1]=="--radio")' "$mode" < "$tmp/sample"
done
/usr/bin/python3 tests/download.py
./tests/portable.sh
