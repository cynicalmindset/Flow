"""Exercise downloads over loopback, including a truncated package."""
import http.server, threading, urllib.request, tempfile, subprocess
from pathlib import Path
from functools import partial
version = Path('VERSION').read_text().strip()
names = {f'{pkg}_{version}_all.deb' for pkg in ('flow-notch','flow-search')}
class Handler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args): pass
try:
    server=http.server.ThreadingHTTPServer(('127.0.0.1',0),partial(Handler,directory='dist'))
except PermissionError:
    import os
    if os.environ.get('CI'): raise
    server=None
    print('Loopback blocked. Testing file URLs only.')
with tempfile.TemporaryDirectory() as tmp:
    base=Path('dist').resolve().as_uri()
    if server:
        base=f'http://127.0.0.1:{server.server_port}'
        threading.Thread(target=server.serve_forever,daemon=True).start()
    try:
        for name in names | {'SHA256SUMS'}:
            urllib.request.urlretrieve(f'{base}/{name}',Path(tmp,name))
    finally:
        if server:
            server.shutdown()
            server.server_close()
    assert {line.split()[1] for line in Path(tmp,'SHA256SUMS').read_text().splitlines()} == names
    def verify():
        return subprocess.run(['sha256sum','--quiet','-c','SHA256SUMS'],cwd=tmp,capture_output=True).returncode
    assert verify()==0
    for name in names:
        file=Path(tmp,name)
        assert subprocess.check_output(['dpkg-deb','-f',file,'Version'],text=True).strip()==version
        contents=file.read_bytes()
        file.write_bytes(contents[:-1])
        assert verify()!=0
        file.write_bytes(contents)
print('Both package transfers passed and truncated copies were rejected')
