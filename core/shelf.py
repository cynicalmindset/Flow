#!/usr/bin/python3
"""Session-local references to files. Never move or delete the originals."""
import json
import os
import sys
from pathlib import Path
import gi
gi.require_version('Gtk', '3.0')
from gi.repository import Gtk, Gdk, GLib, Gio, Pango

cache = Path(GLib.get_user_runtime_dir()) / 'flow-shelf.json'

def merge(items, incoming):
    return list(dict.fromkeys(u for u in [*incoming, *items]
                              if u.startswith('file:///') and Gio.File.new_for_uri(u).get_path()))[:50]

class Shelf(Gtk.Window):
    def __init__(self, x, y):
        super().__init__(title='Flow • File shelf')
        self.set_decorated(False)
        self.set_keep_above(True)
        self.set_skip_taskbar_hint(True)
        self.set_type_hint(Gdk.WindowTypeHint.UTILITY)
        self.set_default_size(546, 350)
        self.set_resizable(False)
        self.move(x-273, y)
        self.connect('destroy', lambda *_: Gtk.main_quit())
        self.connect('key-press-event', self.key)
        try:
            self.items = merge([], json.loads(cache.read_text()))
        except (OSError, ValueError):
            self.items = []
        css = Gtk.CssProvider()
        css.load_from_data(b"""
        window { background:#0c0c0b; color:white; }
        button { background:#1a1a1a; color:#fff; border:none; border-radius:12px;
                 padding:9px 14px; box-shadow:none; text-shadow:none; }
        button:hover { background:#323232; }
        #drop { background:#1d1d1d; color:#f5f5f5; border:2px dotted #a6a69f;
                border-radius:18px; padding:20px; }
        """)
        Gtk.StyleContext.add_provider_for_screen(self.get_screen(), css, 600)
        layout = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=14, margin=18)
        self.add(layout)
        head = Gtk.Box(spacing=6)
        layout.pack_start(head, False, False, 0)
        self.previous = None
        self.title_label = Gtk.Label(xalign=0)
        head.pack_start(self.title_label, True, True, 0)
        self.undo_button = Gtk.Button(label='Undo')
        self.undo_button.set_tooltip_text('Undo the last shelf change (Ctrl+Z)')
        self.undo_button.connect('clicked', self.undo)
        head.add(self.undo_button)
        for title, action in [('Add', self.choose), ('Clear', lambda *_: self.update([])),
                              ('Close', lambda *_: self.destroy())]:
            button = Gtk.Button(label=title)
            button.connect('clicked', action)
            head.add(button)
        zone = Gtk.EventBox()
        label = Gtk.Label(label='Drop files here   ·   Drag a row out to share')
        label.set_name('drop')
        zone.add(label)
        zone.drag_dest_set(Gtk.DestDefaults.ALL, [], Gdk.DragAction.COPY)
        zone.drag_dest_add_uri_targets()
        zone.connect('drag-data-received', self.drop)
        layout.pack_start(zone, False, False, 0)
        scroll = Gtk.ScrolledWindow()
        scroll.set_policy(Gtk.PolicyType.NEVER, Gtk.PolicyType.AUTOMATIC)
        self.rows = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=5)
        scroll.add(self.rows)
        layout.pack_start(scroll, True, True, 0)
        layout.pack_start(Gtk.Label(label='Keeps up to 50 links this session. Originals stay in place.'), False, False, 0)
        self.render()

    def key(self, window, event):
        if event.keyval == Gdk.KEY_z and event.state & Gdk.ModifierType.CONTROL_MASK:
            self.undo()
            return True
        if event.keyval == Gdk.KEY_Escape:
            self.destroy()

    def choose(self, *_):
        dialog = Gtk.FileChooserDialog(title='Add files', transient_for=self, action=Gtk.FileChooserAction.OPEN)
        dialog.add_buttons('Cancel', Gtk.ResponseType.CANCEL, 'Add', Gtk.ResponseType.OK)
        dialog.set_select_multiple(True)
        if dialog.run() == Gtk.ResponseType.OK:
            self.update(merge(self.items, dialog.get_uris()))
        dialog.destroy()

    def drop(self, widget, context, x, y, data, info, timestamp):
        incoming = merge([], data.get_uris() or [])
        if incoming:
            self.update(merge(self.items, incoming))
        Gtk.drag_finish(context, bool(incoming), False, timestamp)

    def undo(self, *_):
        if self.previous is not None:
            items, self.previous = self.previous, None
            self.update(items, remember=False)

    def update(self, items, remember=True):
        if items == self.items:
            return
        if remember:
            self.previous = self.items[:]
        self.items = items
        self.render()
        try:
            GLib.file_set_contents(str(cache), json.dumps(items).encode())
            os.chmod(cache, 0o600)
        except (GLib.Error, OSError):
            self.title_label.set_text('Shelf • changes unsaved')

    def render(self):
        self.undo_button.set_sensitive(self.previous is not None)
        self.title_label.set_markup('<span foreground="#ff5147">⠿</span>  <b>File shelf</b>   ·   '+str(len(self.items)))
        for child in self.rows.get_children():
            child.destroy()
        if not self.items:
            self.rows.add(Gtk.Label(label='Your shelf is empty. Add a file or drop one above.', margin=20))
        for uri in self.items:
            file = Gio.File.new_for_uri(uri)
            row = Gtk.Box(spacing=6)
            source = Gtk.Button()
            name = Gtk.Label(label=file.get_basename() or '/', xalign=0)
            name.set_ellipsize(Pango.EllipsizeMode.MIDDLE)
            name.set_max_width_chars(36)
            source.add(name)
            source.set_tooltip_text(file.get_path())
            source.drag_source_set(Gdk.ModifierType.BUTTON1_MASK, [], Gdk.DragAction.COPY)
            source.drag_source_add_uri_targets()
            source.connect('drag-data-get', lambda w,c,d,i,t,u=uri: d.set_uris([u]))
            row.pack_start(source, True, True, 0)
            remove = Gtk.Button(label='×')
            remove.set_tooltip_text('Remove from shelf')
            remove.connect('clicked', lambda w,u=uri: self.update([v for v in self.items if v != u]))
            row.add(remove)
            self.rows.add(row)
        self.rows.show_all()

if __name__ == '__main__':
    shelf = Shelf(int(sys.argv[1]), int(sys.argv[2]))
    shelf.show_all()
    Gtk.main()
