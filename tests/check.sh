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
test -s "$search/flow-dots.svg"
test ! -f "$core/launcher.py"
test ! -f "$search/extension.js"
"$core/activate" --help >/dev/null
HOME="$tmp" "$core/flow-job" -- /bin/true
PYTHONPATH="$search" /usr/bin/python3 - <<'PY'
import launcher
from pathlib import Path
launcher.Gtk.CssProvider().load_from_path(str(launcher.BASE/'launcher.css'))
assert launcher.rank([launcher.Item('Flow','App',None)],'flo')
items=[launcher.Item('Flow',kind,None) for kind in ('App','Window','File','Folder','Project')]
for scope,kinds in launcher.SCOPES.items():
    assert launcher.search(items,'flow',scope)==[i for i in items if not kinds or i.kind in kinds]

PY
(cd dist && sha256sum -c SHA256SUMS)
node tests/runtime.js "$core/extension.js"
sh tests/cinnamon.sh "$core/extension.js"
/usr/bin/python3 tests/session.py "$core"
/usr/bin/python3 tests/metrics.py "$core/pulse.py"
/usr/bin/python3 tests/controls.py "$core"
for mode in '' '--radio' '--dev'; do
    HOME="$tmp" timeout 10 /usr/bin/python3 "$core/pulse.py" $mode > "$tmp/sample"
    /usr/bin/python3 -c 'import json,sys; d=json.load(sys.stdin); assert "bt" in d and ("cpu" in d or sys.argv[1]=="--radio")' "$mode" < "$tmp/sample"
done
/usr/bin/python3 tests/download.py
./tests/portable.sh
