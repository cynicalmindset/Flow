import contextlib, io, json, runpy, sys
from types import SimpleNamespace
from unittest.mock import patch
import psutil

mem = SimpleNamespace(total=8<<30, available=2<<30, used=4<<30, percent=75)
net = SimpleNamespace(bytes_recv=120, bytes_sent=30)
with patch.object(psutil, 'virtual_memory', return_value=mem), \
     patch.object(psutil, 'net_io_counters', return_value={'lo':net,'eth0':net,'tun0':net}), \
     patch.object(psutil, 'sensors_battery', side_effect=OSError), \
     patch('subprocess.check_output', return_value='eth0:connected:Office'), \
     contextlib.redirect_stdout(io.StringIO()) as output:
    runpy.run_path(sys.argv[1])
data = json.loads(output.getvalue())
assert (data['used'],data['ram']) == (6,75)
assert data['interfaces'] == ['eth0'] and (data['rx'],data['tx']) == (120,30)
assert data['battery'] == 'Unavailable'
assert 0 <= data['busy'] <= data['total']
print('Memory, interface selection and missing battery checks passed')
