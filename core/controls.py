"""One JSON request on stdin. No credentials in process arguments or logs."""

import json
import pwd
import os
import subprocess
import sys
import time
import dbus

NM = "org.freedesktop.NetworkManager"
ROOT = "/org/freedesktop/NetworkManager"
DEVICE = NM + ".Device"
WIFI = DEVICE + ".Wireless"
BLUE = "org.bluez"
PROPS = "org.freedesktop.DBus.Properties"


class Unavailable(Exception):
    pass


def command(*args):
    return subprocess.check_output(
        args,
        text=True,
        timeout=5,
        stderr=subprocess.DEVNULL,
        env=dict(os.environ, LC_ALL="C"),
    ).strip()


def level(req):
    return max(0, min(100, int(req["value"])))


def audio(req):
    action = req["action"]
    if action == "volume":
        command("pactl", "set-sink-volume", "@DEFAULT_SINK@", f"{level(req)}%")
    elif action == "mute":
        command("pactl", "set-sink-mute", "@DEFAULT_SINK@", "toggle")
    sinks = json.loads(command("pactl", "-f", "json", "list", "sinks"))
    if action == "output":
        name = next(x["name"] for x in sinks if x["name"] == req["id"])
        command("pactl", "set-default-sink", name)
    default = command("pactl", "get-default-sink")
    current = next(x for x in sinks if x["name"] == default)
    volume = max(int(v["value"]) for v in current["volume"].values())
    return dict(
        volume=round(volume * 100 / 65536),
        muted=current["mute"],
        rows=[
            dict(id=x["name"], name=x["description"], active=x["name"] == default)
            for x in sinks
        ],
    )


def brightness(req):
    name = "org.cinnamon.SettingsDaemon.Power"
    obj = dbus.SessionBus().get_object(
        name, "/org/cinnamon/SettingsDaemon/Power", introspect=False
    )
    screen = dbus.Interface(obj, name + ".Screen")
    if req["action"] == "brightness":
        screen.SetPercentage(dbus.UInt32(max(1, level(req))), timeout=3)
    return int(screen.GetPercentage(timeout=3))


def props(bus, path, service=NM):
    return dbus.Interface(bus.get_object(service, path, introspect=False), PROPS)


def bt(req):
    bus = dbus.SystemBus()
    objects = dbus.Interface(
        bus.get_object(BLUE, "/", introspect=False),
        "org.freedesktop.DBus.ObjectManager",
    ).GetManagedObjects(timeout=3)
    adapter = next(p for p, v in objects.items() if BLUE + ".Adapter1" in v)
    devices = {
        p: v[BLUE + ".Device1"]
        for p, v in objects.items()
        if v.get(BLUE + ".Device1", {}).get("Paired") and p.startswith(adapter + "/")
    }
    if req["action"] == "power":
        props(bus, adapter, BLUE).Set(
            BLUE + ".Adapter1", "Powered", dbus.Boolean(req["value"], variant_level=1), timeout=4
        )
    if req["action"] in ("connect", "disconnect"):
        path = req["id"]
        if path not in devices:
            raise Unavailable("Device no longer paired")
        device = dbus.Interface(
            bus.get_object(BLUE, path, introspect=False), BLUE + ".Device1"
        )
        if req["action"] == "connect":
            device.Connect(timeout=12)
        else:
            device.Disconnect(timeout=6)
    if req["action"] != "read":
        return bt({"action": "read"})
    return dict(
        enabled=bool(objects[adapter][BLUE + ".Adapter1"]["Powered"]),
        rows=[
            dict(id=p, name=str(v["Alias"]), active=bool(v["Connected"]))
            for p, v in devices.items()
        ],
    )


def security(ap):
    flags = int(ap["WpaFlags"]) | int(ap["RsnFlags"])
    if flags & 0x100:
        return "wpa-psk"
    if flags & 0x400:
        return "sae"
    return "saved-only" if flags or int(ap["Flags"]) & 1 else "open"


def wifi(bus, manager, req):
    action = req["action"]
    root = props(bus, ROOT)
    if action == "power":
        root.Set(NM, "WirelessEnabled", dbus.Boolean(req["value"], variant_level=1), timeout=4)
    enabled = bool(root.Get(NM, "WirelessEnabled"))
    if not root.Get(NM, "WirelessHardwareEnabled"):
        raise Unavailable("Wi-Fi blocked by hardware")
    if not enabled:
        return dict(enabled=False, rows=[])
    dev = next(
        p for p in manager.GetDevices() if props(bus, p).Get(DEVICE, "DeviceType") == 2
    )
    device = bus.get_object(NM, dev, introspect=False)
    radio = dbus.Interface(device, WIFI)
    if action == "scan":
        try:
            radio.RequestScan(dbus.Dictionary({}, signature="sv"), timeout=3)
            time.sleep(1)
        except dbus.DBusException:
            pass  # NetworkManager rate limits scans. Use its current list.
    active = props(bus, dev).Get(WIFI, "ActiveAccessPoint")
    if action == "summary":
        rows = []
        if active != "/":
            ap = props(bus, active).GetAll(NM + ".AccessPoint", timeout=2)
            rows.append(dict(active=True, name=bytes(ap["Ssid"]).decode(errors="replace")))
        return dict(enabled=True, rows=rows)
    profiles = {}
    for path in props(bus, dev).Get(DEVICE, "AvailableConnections"):
        try:
            profile = dbus.Interface(
                bus.get_object(NM, path, introspect=False), NM + ".Settings.Connection"
            ).GetSettings(timeout=2)
            network = profile.get("802-11-wireless", {})
            if network.get("ssid"):
                key = profile.get("802-11-wireless-security", {}).get(
                    "key-mgmt", "open"
                )
                profiles[(bytes(network["ssid"]), str(key))] = path
        except dbus.DBusException:
            continue
    rows = {}
    for path in radio.GetAccessPoints():
        try:
            ap = props(bus, path).GetAll(NM + ".AccessPoint")
        except dbus.DBusException:
            continue
        ssid = bytes(ap["Ssid"])
        if not ssid:
            continue
        kind = security(ap)
        saved = profiles.get((ssid, kind))
        if kind == "saved-only":
            saved = next(
                (p for (s, k), p in profiles.items() if s == ssid and k != "open"), None
            )
        row = dict(
            id=str(path),
            name=ssid.decode(errors="replace"),
            active=path == active,
            strength=int(ap["Strength"]),
            security=kind,
            saved=bool(saved),
        )
        if action in ("connect", "disconnect") and path == req["id"]:
            if req.get("password") and req.get("name") != row["name"]:
                raise Unavailable("Network changed. Scan again.")
            if action == "disconnect":
                if path != active:
                    raise Unavailable("Connection changed. Refresh and try again.")
                dbus.Interface(device, DEVICE).Disconnect(timeout=6)
                return dict(message="Disconnected", rows=[], enabled=True)
            if saved:
                connection = manager.ActivateConnection(saved, dev, path, timeout=6)
            else:
                if kind == "saved-only":
                    raise Unavailable("This network requires an existing profile")
                settings = dbus.Dictionary({}, signature="sa{sv}")
                settings["connection"] = {
                    "permissions": dbus.Array(
                        ["user:" + pwd.getpwuid(os.getuid()).pw_name + ":"],
                        signature="s",
                    )
                }
                settings["802-11-wireless"] = {"ssid": dbus.ByteArray(ssid)}
                if kind != "open":
                    password = req.get("password", "")
                    if not password or "\x00" in password:
                        raise Unavailable("Enter the Wi-Fi password")
                    settings["802-11-wireless"]["security"] = "802-11-wireless-security"
                    settings["802-11-wireless-security"] = {
                        "key-mgmt": kind,
                        "psk": password,
                    }
                _, connection = manager.AddAndActivateConnection(
                    settings, dev, path, timeout=6
                )
            for _ in range(50):
                state = props(bus, connection).Get(
                    NM + ".Connection.Active", "State", timeout=2
                )
                if state == 2:
                    return dict(message="Connected", rows=[], enabled=True)
                if state >= 3:
                    break
                time.sleep(0.3)
            raise Unavailable("Connection not confirmed. Check password or signal.")
        key = (ssid, kind)
        if key not in rows or (row["active"], row["strength"]) > (
            rows[key]["active"],
            rows[key]["strength"],
        ):
            rows[key] = row
    if action in ("connect", "disconnect"):
        raise Unavailable("Network changed. Scan again.")
    return dict(
        enabled=True,
        rows=sorted(
            rows.values(), key=lambda r: (r["active"], r["strength"]), reverse=True
        ),
    )


def network(req):
    bus = dbus.SystemBus()
    manager = dbus.Interface(bus.get_object(NM, ROOT, introspect=False), NM)
    if req["page"] == "wifi":
        return wifi(bus, manager, req)
    rows = []
    for path in manager.GetDevices():
        device = props(bus, path).GetAll(DEVICE)
        if device["DeviceType"] != 1:
            continue
        name = str(device["Interface"])
        if req["action"] in ("connect", "disconnect") and name == req["id"]:
            command("nmcli", "--wait", "4", "device", req["action"], name)
            return network({"page": "wired", "action": "read"})
        rows.append(dict(name=name, id=name, active=device["State"] == 100))
    if req["action"] in ("connect", "disconnect"):
        raise Unavailable("Ethernet device changed. Refresh and try again.")
    return dict(rows=rows)


def run(req):
    page = req["page"]
    if page == "home":
        # One process per refresh. A missing service must not disable other controls.
        result = {}
        for key in ("sound", "light", "wifi", "bt"):
            try:
                result[key] = run(dict(page=key, action="summary" if key=="wifi" else "read"))
            except Exception:
                result[key] = dict(error="Unavailable")
        return result
    if page == "light":
        return dict(brightness=brightness(req))
    if page == "sound":
        return audio(req)
    if page == "bt":
        return bt(req)
    return network(req)


if __name__ == "__main__":
    try:
        print(json.dumps(run(json.load(sys.stdin))))
    except Unavailable as error:
        print(json.dumps(dict(error=str(error))))
    except dbus.DBusException as error:
        # Never expose service messages that could contain credentials.
        reason = (error.get_dbus_name() or "Unavailable").split(".")[-1]
        print(json.dumps(dict(error=f"Device service unavailable ({reason}).")))
    except subprocess.TimeoutExpired:
        print(json.dumps(dict(error="Device timed out. Refresh to check its state.")))
    except subprocess.CalledProcessError as error:
        service = "Audio server" if error.cmd[0] == "pactl" else "NetworkManager"
        print(json.dumps(dict(error=f"{service} did not accept the request.")))
    except StopIteration:
        print(json.dumps(dict(error="No matching device. Refresh or open Settings.")))
    except Exception:
        print(json.dumps(dict(error="Control unavailable. Open Settings to check the device.")))
