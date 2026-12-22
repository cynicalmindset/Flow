"""Run on a virtual X11 display in CI."""
import runpy
import sys
from pathlib import Path

flow = runpy.run_path(str(Path(sys.argv[1])/"flow"))
from gi.repository import Gtk, Gio, GLib
import launcher

app = Gtk.Application(application_id="io.github.cynicalmindset.Flow.Test",
                      flags=Gio.ApplicationFlags.NON_UNIQUE)
assert app.register(None)
panel = flow["Panel"](app)
panel.toggle.set_active(True)
panel.focus.clicked()
assert panel.deadline and panel.clock.get_text() == "25:00"
panel.focus.clicked()
assert panel.deadline is None
loop = GLib.MainLoop()
def ready():
    if panel.busy:
        return True
    loop.quit()
    return False
GLib.timeout_add(50, ready)
loop.run()
assert "RAM" in panel.stats.get_text()
panel.toggle.set_active(False)
panel.destroy()
search = launcher.Search()
search.entry.set_text("Files")
assert any(item.name == "Files" for item in search.results)
assert search.get_size_request()[0] > 0
GLib.timeout_add(200, lambda: search.destroy())
Gtk.main()
print("Desktop, focus timer, dashboard and search passed")
