#!/usr/bin/python3
"""Flow Search. Browse local results and request a preview on demand."""
import datetime
import fcntl
import heapq
import itertools
import mimetypes
import os
from pathlib import Path
import re
import runpy
import shutil
import signal
import stat
import subprocess
import threading
from typing import NamedTuple

import gi
import app_history

gi.require_version("Gtk", "3.0")
gi.require_version("Gdk", "3.0")
from gi.repository import Gtk, Gdk, Gio, GLib, GdkPixbuf, Pango

BASE = Path(__file__).resolve().parent
HOME = Path.home()
REMOVER = "/usr/bin/cinnamon-remove-application"
IGNORE = {
    "node_modules",
    "dist",
    "target",
    "vendor",
    "build",
    "__pycache__",
    "venv",
    "anaconda3",
}


class Item(NamedTuple):
    name: str
    kind: str
    obj: object
    hint: str = ""


def file_item(p):
    return Item(
        p.name or "/",
        "Folder" if p.is_dir() else "File",
        p,
        str(p.parent).replace(str(HOME), "~", 1),
    )


def entries(p, limit=800):
    try:
        with os.scandir(p) as files:
            return sorted(
                itertools.islice(
                    (Path(f.path) for f in files if not f.name.startswith(".")), limit
                ),
                key=lambda f: (not f.is_dir(), f.name.casefold()),
            )
    except OSError:
        return []


def index_files():
    roots = [
        HOME / name
        for name in ("Desktop", "Documents", "Downloads", "Pictures", "Videos", "Music")
    ]
    result = [file_item(p) for p in entries(HOME, 150)]
    for root in roots:
        queue = [(root, 0)]
        count = 0
        for folder, depth in queue:
            if count >= 2400:
                break
            for p in entries(folder, 400):
                if p.name in IGNORE or p.is_symlink():
                    continue
                result.append(file_item(p))
                count += 1
                if depth < 3 and result[-1].kind == "Folder":
                    queue.append((p, depth + 1))
    return result


def rank(items, query):
    q = query.casefold().strip()

    def scored():
        for n, item in enumerate(items):
            name = item.name.casefold()
            if not q or name == q:
                score = 0
            elif name.startswith(q):
                score = 1
            elif q in name:
                score = 2
            elif all(w in name + " " + item.hint.casefold() for w in q.split()):
                score = 3
            elif len(q) > 2 and item.kind in ("App", "Project", "Window"):
                chars = iter(name)
                if not all(c in chars for c in q):
                    continue
                score = 4
            else:
                continue
            yield (score, n, item)

    return [r[2] for r in heapq.nsmallest(60, scored())]


SCOPES = {"All": None, "Apps": {"App"}, "Files": {"File", "Folder"},
          "Projects": {"Project"}, "Windows": {"Window"}}


def search(items, query, scope="All"):
    kinds = SCOPES[scope]
    if kinds:
        items = [item for item in items if item.kind in kinds]
    if query.startswith(("/", "~/")) or query == "~":
        expanded = os.path.expanduser(query)
        folder, part = os.path.split(expanded if query != "~" else expanded + "/")
        return rank([file_item(p) for p in entries(Path(folder))], part)
    if query.lower().startswith("files "):
        return rank([i for i in items if i.kind in ("File", "Folder")], query[6:])
    return rank(items, query)


def tree(folder):
    lines = []

    def walk(p, prefix, level):
        group = entries(p, 61)
        for i, f in enumerate(group):
            if len(lines) >= 45:
                return
            last = i == len(group) - 1
            directory = f.is_dir() and not f.is_symlink()
            lines.append(
                prefix
                + ("└─ " if last else "├─ ")
                + f.name
                + ("/" if directory else "")
            )
            if directory and level < 2 and f.name not in IGNORE:
                walk(f, prefix + ("   " if last else "│  "), level + 1)

    walk(folder, "", 0)
    return (
        "\n".join(lines) + ("\n…" if len(lines) >= 45 else "")
        if lines
        else "No visible items"
    )


def output(*argv):
    try:
        return subprocess.check_output(
            argv, stderr=subprocess.DEVNULL, timeout=3, text=True
        ).strip()
    except (OSError, subprocess.SubprocessError, UnicodeError):
        return ""


def package(app):
    desktop = app.get_filename()
    if not desktop:
        return "", ""
    flat = app.get_string("X-Flatpak")
    if flat and "/flatpak/" in desktop and re.fullmatch(r"[\w.-]+", flat):
        return flat, output("/usr/bin/flatpak", "info", "--show-version", flat)
    if not desktop.startswith("/usr/share/applications/"):
        return "", ""
    owner = output("/usr/bin/dpkg-query", "-S", desktop)
    name, _, path = owner.partition(": ")
    if path != desktop or not re.fullmatch(r"[a-z0-9.+-]+(?::[a-z0-9-]+)?", name):
        return "", ""
    info = output(
        "/usr/bin/dpkg-query", "-W", "-f=${Version}\t${Installed-Size}", name
    ).split("\t")
    if len(info) == 2 and info[1].isdigit():
        return name, info[0] + "   ·   " + GLib.format_size(int(info[1]) * 1024)
    return "", ""


def describe(item):
    obj = item.obj
    if item.kind == "App":
        pkg, version = package(obj)
        details = [
            app_history.summary(obj, pkg),
            obj.get_description(),
            version,
            "Package   " + (pkg or "Unmanaged launcher"),
            "Executable   " + (obj.get_executable() or "—"),
            obj.get_filename(),
        ]
        return "\n\n".join(x for x in details if x), None, pkg
    if item.kind not in ("Folder", "Project", "File"):
        return item.hint or item.kind, None, ""
    info = obj.stat()
    when = datetime.datetime.fromtimestamp(info.st_mtime, app_history.IST).strftime(
        "%d %b %Y, %I:%M %p"
    )
    directory = stat.S_ISDIR(info.st_mode)
    mime = mimetypes.guess_type(str(obj))[0] or "File"
    desc = (
        ("Folder" if directory else mime + "   ·   " + GLib.format_size(info.st_size))
        + "\nModified "
        + when
        + "\n"
        + str(obj)
    )
    picture = None
    if directory:
        desc += "\n\n" + tree(obj)
    elif stat.S_ISREG(info.st_mode):
        if mime == "application/pdf" and info.st_size < 100_000_000:
            data = subprocess.check_output(
                [
                    "/usr/bin/pdftoppm",
                    "-singlefile",
                    "-f",
                    "1",
                    "-scale-to",
                    "520",
                    "-png",
                    str(obj),
                ],
                timeout=4,
                stderr=subprocess.DEVNULL,
            )
            loader = GdkPixbuf.PixbufLoader.new_with_type("png")
            loader.write(data)
            loader.close()
            picture = loader.get_pixbuf().scale_simple(
                260,
                max(
                    1,
                    round(
                        260
                        * loader.get_pixbuf().get_height()
                        / loader.get_pixbuf().get_width()
                    ),
                ),
                GdkPixbuf.InterpType.BILINEAR,
            )
        elif (
            mime in ("image/jpeg", "image/png", "image/webp", "image/gif", "image/bmp")
            and info.st_size < 40_000_000
        ):
            fmt, w, h = GdkPixbuf.Pixbuf.get_file_info(str(obj))
            if fmt and w * h <= 60000000:
                picture = GdkPixbuf.Pixbuf.new_from_file_at_scale(
                    str(obj), 270, 208, True
                ).apply_embedded_orientation()
                desc += "\n%d × %d pixels" % (w, h)
        else:
            with obj.open("rb") as f:
                data = f.read(4096)
            if b"\x00" not in data:
                try:
                    desc += "\n\n" + data.decode("utf-8", errors="replace")[:2000]
                except UnicodeDecodeError:
                    pass
    return desc, picture, ""


def label(text, style=""):
    widget = Gtk.Label(label=text, xalign=0)
    widget.set_ellipsize(Pango.EllipsizeMode.END)
    widget.set_max_width_chars(40)
    if style:
        widget.set_name(style)
    return widget


ICONS = {
    "Files": "folder",
    "Open": "document-open",
    "Reveal": "folder-open",
    "Copy path": "edit-copy",
    "Browse": "go-next",
    "More": "view-more",
    "Uninstall…": "user-trash",
    "Copied": "object-select",
}


def set_icon(b, text):
    b.set_image(
        Gtk.Image.new_from_icon_name(ICONS[text] + "-symbolic", Gtk.IconSize.MENU)
    )
    b.set_always_show_image(True)
    b.set_tooltip_text(text)
    b.get_accessible().set_name(text)
    b.get_style_context().add_class("flow-icon")


def button(text, action):
    b = Gtk.Button()
    set_icon(b, text)
    b.connect("clicked", lambda *_: action())
    return b


class Search(Gtk.Window):
    def __init__(self):
        super().__init__(title="Flow Search")
        self.set_decorated(False)
        visual = self.get_screen().get_rgba_visual()
        if visual and self.get_screen().is_composited():
            self.set_visual(visual)
            self.set_name("flow-popup")
        self.set_keep_above(True)
        self.set_skip_taskbar_hint(True)
        self.set_resizable(False)
        self.set_type_hint(Gdk.WindowTypeHint.DIALOG)
        self.connect("destroy", lambda *_: Gtk.main_quit())
        self.connect("key-press-event", self.key)
        self.connect("focus-out-event", self.blur)
        self.dialog = False
        self.generation = 0
        self.pending = 0
        self.current = None
        self.pkg = ""
        self.follow = None
        self.items = sorted(
            [
                Item(a.get_display_name(), "App", a, a.get_executable() or "")
                for a in Gio.AppInfo.get_all()
                if a.should_show() and isinstance(a, Gio.DesktopAppInfo)
            ],
            key=lambda i: i.name.casefold(),
        )
        self.items += [
            Item("Files", "Browse", HOME, "Browse home folder"),
        ]
        if os.path.isfile("/usr/bin/rofi") and os.path.isfile("/usr/bin/gh"):
            self.items.append(Item("GitHub", "Browse", None, "Repositories, issues and pull requests"))
        try:
            if not self.get_display().__class__.__name__.startswith("X11"):
                raise ValueError("Window listing requires X11")
            gi.require_version("Wnck", "3.0")
            from gi.repository import Wnck

            screen = Wnck.Screen.get_default()
            screen.force_update()
            self.items.extend(
                Item(
                    w.get_name(),
                    "Window",
                    w,
                    w.get_application().get_name() if w.get_application() else "",
                )
                for w in screen.get_windows()
                if not w.is_skip_tasklist()
            )
        except (ValueError, ImportError, AttributeError):
            pass
        css = Gtk.CssProvider()
        css.load_from_path(str(BASE / "launcher.css"))
        Gtk.StyleContext.add_provider_for_screen(self.get_screen(), css, 600)
        display = Gdk.Display.get_default()
        monitor = display.get_primary_monitor() or display.get_monitor(0)
        seat = display.get_default_seat()
        pointer = seat.get_pointer() if seat else None
        if pointer and display.__class__.__name__.startswith("X11"):
            _, x, y = pointer.get_position()
            monitor = display.get_monitor_at_point(x, y) or monitor
        self.monitor = monitor.get_workarea()
        root = Gtk.Box(orientation=Gtk.Orientation.VERTICAL)
        root.set_name("shell")
        self.add(root)
        top = Gtk.Box(spacing=12, margin=14)
        root.pack_start(top, False, False, 0)
        top.pack_start(
            Gtk.Image.new_from_file(str(BASE / "flow-dots.svg")),
            False,
            False,
            0,
        )
        self.entry = Gtk.Entry()
        self.entry.set_placeholder_text("Apps, files or projects…")
        self.entry.set_tooltip_text("Ctrl+L · Browse files   /   Ctrl+Enter · Reveal")
        self.entry.connect("changed", self.changed)
        top.pack_start(self.entry, True, True, 0)
        self.clock_label = label("", "clock")
        top.pack_start(self.clock_label, False, False, 0)
        self.update_clock()
        GLib.timeout_add_seconds(1, self.update_clock)
        top.add(button("Files", self.home))
        self.scope = "All"
        self.filters = {}
        filters = Gtk.Box(spacing=4, homogeneous=True, name="scopes")
        root.pack_start(filters, False, False, 0)
        for index, name in enumerate(SCOPES):
            if name == "Windows" and not display.__class__.__name__.startswith("X11"):
                continue
            option = Gtk.ToggleButton(label=name)
            option.set_active(name == self.scope)
            option.set_tooltip_text(f"Ctrl+{index+1}")
            option.connect("clicked", lambda _, key=name: self.set_scope(key))
            filters.add(option)
            self.filters[name] = option
        self.body = Gtk.Box()
        self.body.set_margin_bottom(10)
        self.body.set_margin_start(10)
        self.body.set_margin_end(10)
        root.pack_start(self.body, True, True, 0)
        self.rows = Gtk.ListBox()
        self.rows.set_activate_on_single_click(False)
        self.rows.connect("row-selected", self.selected)
        self.rows.connect("row-activated", lambda *_: self.open_item())
        self.scroll = Gtk.ScrolledWindow()
        self.scroll.set_policy(Gtk.PolicyType.NEVER, Gtk.PolicyType.AUTOMATIC)
        self.scroll.add(self.rows)
        self.body.pack_start(self.scroll, True, True, 0)
        self.side = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=8, margin=12)
        self.side.set_name("preview")
        self.side.set_size_request(280, -1)
        self.body.pack_start(self.side, False, False, 0)
        self.title_label = label("", "title")
        self.side.pack_start(self.title_label, False, False, 0)
        pane = Gtk.ScrolledWindow()
        pane.set_policy(Gtk.PolicyType.NEVER, Gtk.PolicyType.AUTOMATIC)
        content = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=8)
        pane.add(content)
        self.side.pack_start(pane, True, True, 0)
        self.image = Gtk.Image()
        content.pack_start(self.image, False, False, 0)
        self.preview_scroll = pane
        self.desc = Gtk.Label(xalign=0, yalign=0, selectable=True)
        self.desc.set_line_wrap(True)
        self.desc.set_line_wrap_mode(Pango.WrapMode.WORD_CHAR)
        self.desc.set_max_width_chars(33)
        content.pack_start(self.desc, False, False, 0)
        self.actions = Gtk.Box(spacing=4)
        toolbar = Gtk.Box(spacing=6)
        toolbar.pack_start(self.actions, False, False, 0)
        self.side.pack_end(toolbar, False, False, 0)
        self.remove_btn = button("Uninstall…", self.remove_app)
        self.remove_btn.set_name("danger")
        toolbar.pack_end(self.remove_btn, False, False, 0)
        self.hints = Gtk.Label(name="hints", ellipsize=Pango.EllipsizeMode.END)
        root.pack_end(self.hints, False, False, 0)
        self.show_all()
        self.changed()
        self.entry.grab_focus()
        self.present()
        threading.Thread(target=self.load_files, daemon=True).start()

    def set_scope(self, scope):
        if getattr(self, "syncing_scope", False):
            return
        self.scope = scope
        self.syncing_scope = True
        try:
            for key, widget in self.filters.items():
                widget.set_active(key == scope)
        finally:
            self.syncing_scope = False
        if scope not in ("All", "Files") and self.entry.get_text().startswith(("/", "~/", "~")):
            self.entry.set_text("")
        self.entry.grab_focus()
        self.entry.set_position(-1)
        self.changed()

    def home(self):
        self.set_scope("Files")
        self.entry.set_text("~/")
        self.entry.grab_focus()
        self.entry.set_position(-1)

    def update_clock(self):
        now = datetime.datetime.now(app_history.IST)
        self.clock_label.set_text(now.strftime("%a %d %b  ·  %I:%M %p"))
        self.clock_label.set_tooltip_text(now.strftime("%A, %d %B %Y · %I:%M %p %Z"))
        return True

    def load_files(self):
        projects = runpy.run_path(str(BASE / "projects"))["projects"]
        found = [Item(Path(p).name, "Project", HOME / p, p) for p in projects()]
        GLib.idle_add(self.add_items, found + index_files())

    def add_items(self, items):
        self.items.extend(items)
        if (self.entry.get_text().strip() or self.scope != "All") and not self.dialog:
            self.changed()

    def layout(self):
        expanded = self.current is not None
        self.side.set_visible(expanded and (self.monitor.width < 1 or self.monitor.width >= 720))
        width = 798 if expanded else 546
        if self.monitor.width > 16:
            width = min(self.monitor.width - 16, width)
        self.set_size_request(width, -1)
        self.scroll.set_size_request(
            260, min(max(96, self.monitor.height - 240), 368 if expanded else 48 * min(5, max(1, len(self.results))))
        )
        self.move(
            self.monitor.x + (self.monitor.width - width) // 2,
            self.monitor.y + max(12, min(int(self.monitor.height * 0.2), self.monitor.height - 560)),
        )

    def changed(self, *_):
        query = self.entry.get_text()
        old = self.current
        self.current = None
        for row in self.rows.get_children():
            row.destroy()
        if query.startswith(("/", "~/")) and self.scope not in ("All", "Files"):
            self.set_scope("Files")
            return
        browsing = bool(query) or self.scope != "All"
        self.results = search(self.items, query, self.scope) if browsing else []
        for item in self.results:
            row = Gtk.ListBoxRow()
            row.set_size_request(-1, 48)
            row.item = item
            box = Gtk.Box(spacing=14, margin_start=14, margin_end=14)
            row.add(box)
            if item.kind == "App" and item.obj.get_icon():
                icon = Gtk.Image.new_from_gicon(item.obj.get_icon(), Gtk.IconSize.MENU)
            else:
                icon = Gtk.Image.new_from_icon_name(
                    {
                        "Folder": "folder-symbolic",
                        "Project": "folder-symbolic",
                        "Window": "window-new-symbolic",
                    }.get(item.kind, "text-x-generic-symbolic"),
                    Gtk.IconSize.MENU,
                )
            box.pack_start(icon, False, False, 0)
            box.pack_start(label(item.name), True, True, 0)
            box.pack_end(label(item.kind, "kind"), False, False, 0)
            row.set_tooltip_text(item.hint)
            self.rows.add(row)
        if browsing and not self.results:
            self.rows.add(label("    Nothing found. Try a shorter name.", "kind"))
        if self.results:
            hint = "↑ ↓   Select      Enter   Open      Ctrl+Enter   Reveal"
        elif query:
            hint = "Ctrl+L   Browse home      Esc   Close"
        else:
            hint = "Ctrl+L   Browse files      Esc   Close"
        self.hints.set_text(hint)
        self.rows.show_all()
        self.body.set_visible(browsing)
        if self.results:
            index = (
                self.results.index(old)
                if old in self.results and getattr(self, "previous", None) == query
                else 0
            )
            self.rows.select_row(self.rows.get_row_at_index(index))
        self.previous = query
        self.layout()

    def selected(self, box, row):
        self.generation += 1
        self.current = getattr(row, "item", None)
        if self.pending:
            GLib.source_remove(self.pending)
            self.pending = 0
        if not self.current:
            return
        self.pkg = ""
        self.remove_btn.hide()
        self.image.clear()
        self.title_label.set_text(self.current.name)
        self.preview_scroll.get_vadjustment().set_value(0)
        self.desc.set_text("Loading…")
        for child in self.actions.get_children():
            child.destroy()
        for name, action in [
            (
                "Open",
                self.open_folder if self.current.kind == "Folder" else self.open_item,
            ),
            ("Reveal", self.reveal),
            ("Copy path", self.copy_path),
        ]:
            if name == "Open" or self.path():
                self.actions.add(button(name, action))
        if self.current.kind == "App" and self.current.obj.list_actions():
            menu = Gtk.Menu()
            for action in self.current.obj.list_actions():
                option = Gtk.MenuItem(label=self.current.obj.get_action_name(action))
                option.connect(
                    "activate",
                    lambda _, a=action, app=self.current.obj: self.run_action(app, a),
                )
                menu.append(option)
            menu.show_all()
            more = Gtk.MenuButton()
            set_icon(more, "More")
            more.set_popup(menu)
            self.actions.add(more)
        if self.current.kind in ("Folder", "Project"):
            self.actions.add(button("Browse", self.browse))
        self.actions.show_all()
        self.pending = GLib.timeout_add(75, self.preview, self.generation, self.current)

    def preview(self, token, item):
        self.pending = 0

        def load():
            try:
                data = describe(item)
            except Exception:
                data = ("Preview unavailable. Open the item to inspect it.", None, "")
            GLib.idle_add(self.render, token, data)

        threading.Thread(target=load, daemon=True).start()

    def render(self, token, data):
        if token != self.generation:
            return
        text, pic, self.pkg = data
        self.desc.set_text(text)
        self.desc.set_name(
            "tree"
            if self.current and self.current.kind in ("Folder", "Project")
            else "description"
        )
        if pic:
            self.image.set_from_pixbuf(pic)
        supported = bool(self.pkg and os.path.isfile(REMOVER))
        self.remove_btn.set_visible(bool(self.current and self.current.kind == "App"))
        self.remove_btn.set_sensitive(supported)
        self.remove_btn.set_tooltip_text(
            "Uninstall… · Review in Linux Mint"
            if supported
            else "Uninstall unavailable for this launcher"
        )

    def path(self):
        if not self.current:
            return None
        item = self.current
        if isinstance(item.obj, Path):
            return item.obj
        if item.kind == "App" and item.obj.get_filename():
            return Path(item.obj.get_filename())

    def copy_path(self):
        if self.path():
            clip = Gtk.Clipboard.get(Gdk.SELECTION_CLIPBOARD)
            clip.set_text(str(self.path()), -1)
            clip.store()
            b = self.actions.get_children()[2]
            set_icon(b, "Copied")

            def reset():
                if b in self.actions.get_children():
                    set_icon(b, "Copy path")

            GLib.timeout_add(1200, reset)

    def reveal(self):
        if self.path():
            self.launch(["/usr/bin/xdg-open", str(self.path().parent)])

    def run_action(self, app, action):
        app.launch_action(action, None)
        self.destroy()

    def remove_app(self):
        if not self.pkg or not self.current or self.current.kind != "App":
            return
        item = self.current
        self.dialog = True
        d = Gtk.MessageDialog(
            transient_for=self,
            modal=True,
            message_type=Gtk.MessageType.WARNING,
            buttons=Gtk.ButtonsType.CANCEL,
            text="Review removal of " + item.name + "?",
        )
        d.format_secondary_text(
            "Package: "
            + self.pkg
            + "\nLinux Mint will show the removal options before making changes."
        )
        d.add_button("Review removal", Gtk.ResponseType.OK)
        d.set_default_response(Gtk.ResponseType.CANCEL)
        accepted = d.run() == Gtk.ResponseType.OK
        d.destroy()
        self.dialog = False
        if accepted and self.current == item:
            self.launch([REMOVER, item.obj.get_filename()])
        else:
            self.entry.grab_focus()

    def open_folder(self):
        if self.path():
            self.launch(["/usr/bin/xdg-open", str(self.path())])

    def browse(self):
        if self.path():
            self.entry.set_text(str(self.path()) + "/")
            self.entry.set_position(-1)

    def open_item(self):
        item = self.current
        if not item:
            return
        try:
            if item.kind == "App":
                item.obj.launch([], None)
            elif item.kind == "Window":
                item.obj.activate(Gtk.get_current_event_time())
            elif item.kind == "Project":
                return self.launch([shutil.which("zed") or "/usr/bin/xdg-open", str(item.obj)])
            elif item.kind == "Browse":
                if item.obj:
                    return self.browse()
                self.follow = "github"
            elif item.kind == "Folder":
                return self.browse()
            else:
                Gio.AppInfo.launch_default_for_uri(item.obj.as_uri(), None)
            self.destroy()
        except GLib.Error as e:
            self.entry.set_placeholder_text(e.message)

    def launch(self, args):
        subprocess.Popen(args, start_new_session=True)
        self.destroy()

    def key(self, _, event):
        key = event.keyval
        ctrl = event.state & Gdk.ModifierType.CONTROL_MASK
        if ctrl and Gdk.KEY_1 <= key <= Gdk.KEY_5:
            scope = list(SCOPES)[key - Gdk.KEY_1]
            if scope in self.filters:
                self.set_scope(scope)
        elif key == Gdk.KEY_Escape:
            self.destroy()
        elif (
            event.state & Gdk.ModifierType.MOD1_MASK
            and key == Gdk.KEY_Up
            and self.entry.get_text().startswith(("~/", "/"))
        ):
            self.entry.set_text(
                str(Path(self.entry.get_text()).expanduser().parent).rstrip("/") + "/"
            )
            self.entry.set_position(-1)
        elif key in (Gdk.KEY_Up, Gdk.KEY_Down) and self.results:
            row = self.rows.get_selected_row()
            pos = row.get_index() if row else 0
            pos = (pos + (1 if key == Gdk.KEY_Down else -1)) % len(self.results)
            row = self.rows.get_row_at_index(pos)
            self.rows.select_row(row)
            adj = self.scroll.get_vadjustment()
            adj.clamp_page(
                row.get_allocation().y,
                row.get_allocation().y + row.get_allocated_height(),
            )
        elif key in (Gdk.KEY_Return, Gdk.KEY_KP_Enter):
            if ctrl:
                self.reveal()
            else:
                self.open_item()
        elif ctrl and key == Gdk.KEY_l:
            self.home()
        elif (
            key == Gdk.KEY_BackSpace
            and self.entry.get_text().endswith("/")
            and self.entry.get_text() not in ("/", "~/")
            and self.entry.get_position() == len(self.entry.get_text())
            and not self.entry.get_selection_bounds()
        ):
            parent = Path(self.entry.get_text()).parent
            self.entry.set_text(str(parent).rstrip("/") + "/")
            self.entry.set_position(-1)
        else:
            return False
        return True

    def blur(self, *_):
        if not self.dialog:
            self.destroy()
        return False


def main():
    lock = Path(GLib.get_user_runtime_dir()) / "flow-launcher.lock"
    with lock.open("a+") as handle:
        try:
            fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            handle.seek(0)
            pid = handle.read().strip()
            if pid.isdigit():
                try:
                    args = Path("/proc", pid, "cmdline").read_bytes().split(b"\0")
                    if os.fsencode(str(BASE / "launcher.py")) in args:
                        os.kill(int(pid), signal.SIGTERM)
                except OSError:
                    pass
            return
        handle.seek(0)
        handle.truncate()
        handle.write(str(os.getpid()))
        handle.flush()
        try:
            window = Search()
        except Exception:
            import traceback

            traceback.print_exc()
            os.execv(str(BASE / "search-rofi"), [str(BASE / "search-rofi")])
        Gtk.main()
    if window.follow:
        os.execv(str(BASE / "search-rofi"), [str(BASE / "search-rofi"), window.follow])


if __name__ == "__main__":
    main()
