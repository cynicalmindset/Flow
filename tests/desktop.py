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
assert panel.deadline is None and panel.paused and panel.focus.get_label() == "Resume"
panel.focus.clicked()
assert panel.deadline and panel.paused is None
panel.end.clicked()
assert panel.presets.get_visible() and not panel.end.get_visible()
for option, minutes in zip(panel.presets.get_children(), (10, 25, 50)):
    option.set_active(True)
    panel.focus.clicked()
    assert panel.clock.get_text() == f"{minutes}:00"
    panel.end.clicked()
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
assert "Browse files" in search.hints.get_text()
search.home()
assert search.entry.get_text() == "~/" and search.entry.get_position() == 2
search.entry.set_text("this-is-an-impossible-result-123456789")
assert not search.results and "Browse home" in search.hints.get_text()
search.set_scope("All")
search.entry.set_text("Files")
assert "Select" in search.hints.get_text()
assert any(item.name == "Files" for item in search.results)
assert search.get_size_request()[0] > 0
GLib.timeout_add(200, lambda: search.destroy())
Gtk.main()
print("Desktop, focus timer, dashboard and search passed")
