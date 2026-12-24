import json, dbus, sys

def pick_buds(objects):
    candidates = []
    for path, entry in objects.items():
        device = entry.get('org.bluez.Device1', {})
        if not device.get('Connected'):
            continue
        name = str(device.get('Alias') or device.get('Name') or 'Earbuds')
        model = (name + ' ' + str(device.get('Name', ''))).lower()
        nothing = 'nothing ear' in model or 'cmf buds' in model
        if not (nothing or 'buds' in model or 'airpods' in model or
                device.get('Icon') in ('audio-headset', 'audio-headphones') or
                (int(device.get('Class', 0)) & 0xffc) in (0x404, 0x418)):
            continue
        charge = entry.get('org.bluez.Battery1', {}).get('Percentage')
        candidates.append((nothing, dict(name=name, charge=charge), path, device.get('Address')))
    return max(candidates, key=lambda item: item[0], default=None)


def upower_charge(bus, path, address):
    service = 'org.freedesktop.UPower'
    root = bus.get_object(service, '/org/freedesktop/UPower', introspect=False)
    for key in root.EnumerateDevices(dbus_interface=service, timeout=.5):
        if 'DisplayDevice' in key:
            continue
        obj = bus.get_object(service, key, introspect=False)
        props = obj.GetAll(service+'.Device', dbus_interface='org.freedesktop.DBus.Properties', timeout=.5)
        if props.get('NativePath') == path or (address and props.get('Serial') == address):
            value = props.get('Percentage')
            if value is not None and 0 <= value <= 100:
                return round(value)


def radio():
    try:
        bus = dbus.SystemBus()
        tree = bus.get_object('org.bluez','/',introspect=False)
        objects = tree.GetManagedObjects(dbus_interface='org.freedesktop.DBus.ObjectManager',timeout=1)
    except dbus.DBusException:
        return dict(bt='Unavailable', earbuds=None)
    devices = []
    powered = False
    for entry in objects.values():
        powered |= bool(entry.get('org.bluez.Adapter1',{}).get('Powered'))
        device = entry.get('org.bluez.Device1',{})
        if device.get('Connected'):
            charge = entry.get('org.bluez.Battery1',{}).get('Percentage')
            devices.append(str(device.get('Alias','Device')) + (f' {charge}%' if charge is not None else ''))
    selected = pick_buds(objects)
    buds = None
    if selected:
        _, buds, path, address = selected
        if buds['charge'] is None:
            try:
                buds['charge'] = upower_charge(bus, path, address)
            except dbus.DBusException:
                pass
    return dict(bt=' · '.join(devices) or ('On · idle' if powered else 'Off'), earbuds=buds)


if '--radio' in sys.argv:
    print(json.dumps(radio()))
    sys.exit()

# The compact Bluetooth check exits before loading system monitors.
import os, subprocess, time, psutil, socket
from pathlib import Path

def link():
    try:
        lines = subprocess.check_output(['nmcli','-t','-e','no','-f','DEVICE,STATE,CONNECTION','device'],timeout=1, stderr=subprocess.DEVNULL, text=True,env=dict(os.environ,LC_ALL='C'))
        for line in lines.splitlines():
            dev,state,name = line.split(':',2)
            if dev != 'lo' and state == 'connected':
                return name,dev
        return 'Offline',None
    except Exception:
        return 'Unavailable',None

def agents():
    names = set()
    for proc in psutil.process_iter(['name','uids','cmdline']):
        info = proc.info
        if not info['uids'] or info['uids'].real != os.getuid():
            continue
        name = info['name'] or ''
        args = info['cmdline'] or []
        if name in ('node','bun') and len(args)>1:
            name = os.path.basename(args[1])
        if name in ('claude','codex','gemini','aider','opencode','cursor-agent','cagent','copilot'):
            names.add(name)
    return ', '.join(sorted(names)) or 'None detected'

def branch(cwd):
    root = Path(cwd)
    for directory in (root,*root.parents):
        if directory in (Path.home(),Path('/')):
            break
        dot=directory/'.git'
        head=dot/'HEAD'
        try:
            if dot.is_file():
                with dot.open() as f:line=f.readline(4096).strip()
                if line.startswith('gitdir: '):head=directory/line[8:]/'HEAD'
            if head.is_file():
                with head.open() as fp:
                    ref=fp.readline(256).strip()
                return dict(root=str(directory),label=directory.name+'   /   '+(ref[16:] if ref.startswith('ref: refs/heads/') else ref[:8]),ref=ref)
        except OSError:
            pass

def developer(dev):
    ports={}
    projects=[]
    top=(0,'—')
    try:
        for c in psutil.net_connections('tcp'):
            if c.status=='LISTEN' and c.pid:
                ports.setdefault(c.pid,set()).add(c.laddr.port)
    except (OSError,psutil.Error):
        pass
    services=[]
    for proc in psutil.process_iter(['name','uids','memory_info']):
        info=proc.info
        if not info['uids'] or info['uids'].real!=os.getuid():
            continue
        name=info['name'] or '?'
        if info['memory_info']:
            top=max(top,(info['memory_info'].rss,name))
        for port in ports.get(proc.pid,()):
            services.append((port,name))
        if proc.pid in ports or name in ('zsh','bash','node','bun','codex','claude','nvim','python3','go','cargo'):
            try:
                repo=branch(proc.cwd())
                if repo and repo not in projects:
                    projects.append(repo)
            except (OSError,psutil.Error):
                pass
    try:
        ip=next((a.address for a in psutil.net_if_addrs().get(dev,[]) if a.family==socket.AF_INET),'')
    except OSError:
        ip=''
    return dict(ports=sorted(set(services)),repos=projects,ip=ip,
                top=f'{top[1]}   ·   {top[0]/1048576:.0f} MiB')

network,dev=link()
extra=developer(dev) if '--dev' in sys.argv else {}
try:
    bat=psutil.sensors_battery()
except (OSError, ValueError, AttributeError):
    bat=None
battery='Unavailable'
if bat and 0 <= bat.percent <= 100:
    source='' if bat.power_plugged is None else (' · AC' if bat.power_plugged else ' · battery')
    battery=f'{bat.percent:.0f}%'+source
cpu=psutil.cpu_percent(.2)
# Linux guest times are already counted in user and nice.
ticks=psutil.cpu_times()
total=sum(ticks)-ticks.guest-ticks.guest_nice
busy=total-ticks.idle-ticks.iowait
interfaces=psutil.net_io_counters(pernic=True)
stamp=time.monotonic()
traffic={name:[v.bytes_recv,v.bytes_sent] for name,v in interfaces.items()
         if name != 'lo' and (not dev or name == dev)}
rx=sum(pair[0] for pair in traffic.values())
tx=sum(pair[1] for pair in traffic.values())
ram=psutil.virtual_memory()
disk=psutil.disk_usage(os.path.expanduser('~'))
try:
    temp=max((t.current for k,items in psutil.sensors_temperatures().items() if k in ('coretemp','k10temp','zenpower') for t in items),default=None)
except OSError:
    temp=None
print(json.dumps(dict(cpu=cpu,total=total,busy=busy,ram=ram.percent,used=round((ram.total-ram.available)/2**30,1),
    free=round(disk.free/2**30,1),disk=disk.percent,rx=rx,tx=tx,interfaces=sorted(traffic),
    temp=f'{temp:.0f}°C' if temp else '—',uptime=int((time.time()-psutil.boot_time())/60),
    time=stamp,battery=battery,
    **radio(),network=network,agents=agents(),**extra)))
