"""Exercise the shipped session helpers without changing desktop settings or user files."""
from pathlib import Path
import sys, runpy
from unittest.mock import MagicMock, patch
from types import SimpleNamespace

base = Path(sys.argv[1])
settings, shell, bus = MagicMock(), MagicMock(), MagicMock()
settings.get_strv.return_value = ['unrelated', 'flow@potato']
shell.GetRunningXletUUIDs.return_value = ['flow@potato']
with patch('gi.repository.Gio.Settings.new', return_value=settings), \
     patch('dbus.SessionBus', return_value=bus), \
     patch('dbus.Interface', return_value=shell), \
     patch('time.sleep'), patch.object(sys,'argv',['activate']):
    runpy.run_path(str(base/'activate'))
shell.ReloadXlet.assert_called_once_with('flow@potato','EXTENSION')
settings.set_strv.assert_not_called()

shelf = runpy.run_path(str(base/'shelf.py'),run_name='flow_shelf')['Shelf']
obj = SimpleNamespace(items=['file:///tmp/one'], previous=None, render=MagicMock())
obj.update = lambda *args, **kwargs: shelf.update(obj,*args,**kwargs)
with patch('gi.repository.GLib.file_set_contents'), patch('os.chmod'):
    obj.update([])
    assert not obj.items
    shelf.undo(obj)
    assert obj.items == ['file:///tmp/one'] and obj.previous is None
    obj.update(['file:///tmp/two'])
    shelf.undo(obj)
    assert obj.items == ['file:///tmp/one']
print('Flow-only activation and shelf undo passed')
