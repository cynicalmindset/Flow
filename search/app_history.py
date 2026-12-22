"""Local app history. Read application names only, never window titles."""

import gzip
import re
import sqlite3
import time
from datetime import datetime, timezone
from functools import lru_cache
from pathlib import Path
from activity import DB
from zoneinfo import ZoneInfo

IST = ZoneInfo("Asia/Kolkata")


def key(name):
    return re.sub(r"[^a-z0-9]", "", (name or "").casefold())


@lru_cache(maxsize=1)
def installs():
    dates = {}
    for path in Path("/var/log").glob("dpkg.log*"):
        reader = gzip.open if path.suffix == ".gz" else open
        try:
            with reader(path, "rt", errors="replace") as f:
                for line in f:
                    if " install " not in line:
                        continue
                    fields = line.split()
                    if (
                        len(fields) >= 6
                        and fields[2] == "install"
                        and fields[4] == "<none>"
                    ):
                        pkg = fields[3].split(":")[0]
                        dates[pkg] = max(dates.get(pkg, ""), " ".join(fields[:2]))
        except (OSError, EOFError):
            continue
    return dates


def aggregate(events, now):
    changes = []
    for ident, kind, stamp, duration, value in events:
        dt = datetime.fromisoformat(stamp)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        start = dt.timestamp()
        end = min(now, start + duration)
        if end <= start:
            continue
        changes.extend([(start, 1, kind, ident, value), (end, 0, kind, ident, value)])
    states = {"afkstatus": {}, "currentwindow": {}}
    result = {}
    prev = 0
    for t, add, kind, ident, value in sorted(changes):
        active = next(reversed(states["afkstatus"].values()), None) == "not-afk"
        app = next(reversed(states["currentwindow"].values()), None)
        if active and app and t > prev:
            data = result.setdefault(key(app), [prev, 0, 0])
            data[1] = t
            data[2] += t - prev
        if add:
            states[kind][ident] = value
        else:
            states[kind].pop(ident, None)
        prev = t
    return result


@lru_cache(maxsize=1)
def history(minute):
    db = sqlite3.connect(DB.as_uri() + "?mode=ro", uri=True, timeout=0.5)
    try:
        rows = db.execute(
            """SELECT e.id,b.type,e.timestamp,e.duration,
            CASE WHEN b.type='currentwindow' THEN json_extract(e.datastr,'$.app')
            ELSE json_extract(e.datastr,'$.status') END
            FROM eventmodel e JOIN bucketmodel b ON b.key=e.bucket_id
            WHERE b.type IN ('currentwindow','afkstatus')"""
        )
        return aggregate(rows, time.time())
    finally:
        db.close()


def summary(app, pkg):
    aliases = {app.get_name(), app.get_display_name(), app.get_startup_wm_class()}
    desktop = (app.get_id() or "").removesuffix(".desktop")
    aliases.update([desktop, desktop.split(".")[-1]])
    exe = Path(app.get_executable() or "").name
    if exe not in (
        "env",
        "flatpak",
        "sh",
        "bash",
        "python3",
        "electron",
        "java",
        "xdg-open",
        "gio",
    ):
        aliases.add(exe)
    names = {key(a) for a in aliases if a}
    if "googlechrome" in names:
        names.add("googlechromestable")
    if "gnometerminal" in names:
        names.add("gnometerminalserver")
    found = []
    try:
        found = [
            v for k, v in history(int(time.time() / 60)).items() if k and k in names
        ]
    except (sqlite3.Error, OSError, ValueError, TypeError):
        pass
    installed = installs().get(pkg.split(":")[0])
    if installed:
        installed = (
            datetime.fromisoformat(installed)
            .astimezone(IST)
            .strftime("%d %b %Y, %I:%M %p")
        )
    lines = ["Installed   " + (installed or "Unknown")]
    if found:
        first = min(v[0] for v in found)
        last = max(v[1] for v in found)
        seconds = int(sum(v[2] for v in found))
        lines += [
            "Last used   "
            + datetime.fromtimestamp(last, IST).strftime("%d %b %Y, %I:%M %p"),
            "Active time   "
            + (f"{seconds//3600}h {seconds//60%60}m" if seconds >= 60 else "<1 min"),
            "First tracked   "
            + datetime.fromtimestamp(first, IST).strftime("%d %b %Y, %I:%M %p"),
        ]
    else:
        lines += ["Last used   No record", "Active time   No record"]
    return "\n".join(lines)
