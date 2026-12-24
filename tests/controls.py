"""Offline tests. Never touch the user's adapters or mixer."""

import json
import sys
import unittest
from pathlib import Path
from unittest.mock import MagicMock, patch

sys.path.insert(
    0,
    sys.argv.pop(1)
    if len(sys.argv) > 1
    else str(Path(__file__).resolve().parents[1] / "core"),
)
import controls as c


class Devices(unittest.TestCase):
    def check_power(self, args):
        message = c.dbus.lowlevel.MethodCallMessage(c.NM, c.ROOT, c.PROPS, "Set")
        message.append(*args)
        self.assertEqual(message.get_signature(), "ssv")
        self.assertIsInstance(message.get_args_list()[2], c.dbus.Boolean)

    def test_home_partial_failure(self):
        with patch.object(c, "audio", return_value=dict(volume=33)), \
             patch.object(c, "brightness", side_effect=OSError), \
             patch.object(c, "network", return_value=dict(rows=[])), \
             patch.object(c, "bt", return_value=dict(enabled=False)):
            data = c.run(dict(page="home", action="read"))
            self.assertEqual(data["sound"]["volume"], 33)
            self.assertFalse(data["bt"]["enabled"])
            self.assertIn("error", data["light"])

    def test_sound(self):
        sinks = [
            dict(
                name="usb",
                description="USB",
                volume={"left": {"value": 32768}},
                mute=False,
            )
        ]
        with patch.object(
            c, "command", side_effect=["", json.dumps(sinks), "usb"]
        ) as command:
            self.assertEqual(c.audio(dict(action="volume", value=135))["volume"], 50)
            command.assert_any_call(
                "pactl", "set-sink-volume", "@DEFAULT_SINK@", "100%"
            )
        with patch.object(
            c, "command", side_effect=[json.dumps(sinks), "", "usb"]
        ) as command:
            self.assertTrue(
                c.audio(dict(action="output", id="usb"))["rows"][0]["active"]
            )
            command.assert_any_call("pactl", "set-default-sink", "usb")
        with patch.object(
            c, "command", side_effect=["", json.dumps(sinks), "usb"]
        ) as command:
            c.audio(dict(action="mute"))
            command.assert_any_call(
                "pactl", "set-sink-mute", "@DEFAULT_SINK@", "toggle"
            )

    def test_screen(self):
        with (
            patch.object(c.dbus, "SessionBus"),
            patch.object(c.dbus, "Interface") as interface,
        ):
            interface.return_value.GetPercentage.return_value = 1
            self.assertEqual(c.brightness(dict(action="brightness", value=0)), 1)
            interface.return_value.SetPercentage.assert_called_once_with(1, timeout=3)

    def test_bluetooth(self):
        with (
            patch.object(c.dbus, "SystemBus"),
            patch.object(c.dbus, "Interface") as interface,
        ):
            service = interface.return_value
            service.GetManagedObjects.return_value = {
                "/dev": {c.BLUE + ".Adapter1": {"Powered": True}},
                "/dev/buds": {
                    c.BLUE + ".Device1": dict(
                        Paired=True, Connected=False, Alias="Buds"
                    )
                },
            }
            self.assertEqual(c.bt(dict(action="read"))["rows"][0]["name"], "Buds")
            c.bt(dict(action="connect", id="/dev/buds"))
            service.Connect.assert_called_once()
            c.bt(dict(action="power", value=False))
            service.Set.assert_called_once()
            self.check_power(service.Set.call_args.args)
            with self.assertRaises(c.Unavailable):
                c.bt(dict(action="connect", id="/unknown"))

    def test_wifi(self):
        def ap(name, flags, strength):
            return dict(
                Ssid=name,
                WpaFlags=0,
                RsnFlags=flags,
                Flags=int(bool(flags)),
                Strength=strength,
            )

        aps = {
            "/weak": ap(b"Office", 256, 32),
            "/fast": ap(b"Office", 256, 90),
            "/new": ap(b"Guest", 1024, 68),
            "/open": ap(b"Free", 0, 87),
        }
        manager = MagicMock()
        manager.GetDevices.return_value = ["/dev"]
        manager.AddAndActivateConnection.return_value = ("/profile", "/active")
        manager.ActivateConnection.return_value = "/active"
        values = dict(
            WirelessEnabled=True,
            WirelessHardwareEnabled=True,
            DeviceType=2,
            ActiveAccessPoint="/weak",
            AvailableConnections=["/saved"],
            State=2,
        )

        writes = []

        def properties(bus, path):
            obj = MagicMock()
            obj.Set.side_effect = lambda *args, **kwargs: writes.append(args)
            obj.Get.side_effect = lambda _, key, **kwargs: values[key]
            obj.GetAll.return_value = aps.get(path, {})
            return obj

        with (
            patch.object(c, "props", side_effect=properties),
            patch.object(c.dbus, "Interface") as iface,
        ):
            iface.return_value.GetAccessPoints.return_value = list(aps)
            iface.return_value.GetSettings.return_value = {
                "802-11-wireless": {"ssid": b"Office"},
                "802-11-wireless-security": {"key-mgmt": "wpa-psk"},
            }

            def send(action, **kwargs):
                return c.wifi(MagicMock(), manager, dict(action=action, **kwargs))

            self.assertEqual(send("summary")["rows"][0]["name"], "Office")
            send("power", value=True)
            self.check_power(writes[0])
            rows = send("read")["rows"]
            self.assertEqual(len(rows), 3)
            self.assertEqual(rows[0]["id"], "/weak")
            self.assertTrue(rows[0]["saved"])
            send("connect", id="/fast")
            manager.ActivateConnection.assert_called_once()
            send("disconnect", id="/weak")
            iface.return_value.Disconnect.assert_called_once()
            with self.assertRaises(c.Unavailable):
                send("disconnect", id="/fast")
            with self.assertRaises(c.Unavailable):
                send("connect", id="/new")
            result = send("connect", id="/new", password="test only", name="Guest")
            settings = manager.AddAndActivateConnection.call_args.args[0]
            self.assertEqual(settings["802-11-wireless-security"]["key-mgmt"], "sae")
            self.assertNotIn("test only", json.dumps(result))
            message = c.dbus.lowlevel.MethodCallMessage(
                c.NM, c.ROOT, c.NM, "AddAndActivateConnection"
            )
            message.append(settings, "/dev", "/new", signature="a{sa{sv}}oo")
            send("connect", id="/open")
            self.assertNotIn(
                "802-11-wireless-security",
                manager.AddAndActivateConnection.call_args.args[0],
            )
            values["WirelessEnabled"] = False
            self.assertEqual(send("read")["rows"], [])

    def test_wired(self):
        with (
            patch.object(c.dbus, "SystemBus"),
            patch.object(c.dbus, "Interface") as iface,
            patch.object(c, "command") as command,
        ):
            iface.return_value.GetDevices.return_value = ["/dev"]
            iface.return_value.GetAll.return_value = dict(
                DeviceType=1, Interface="eth0", State=100
            )
            c.network(dict(page="wired", action="disconnect", id="eth0"))
            command.assert_called_once_with(
                "nmcli", "--wait", "4", "device", "disconnect", "eth0"
            )


if __name__ == "__main__":
    unittest.main()
