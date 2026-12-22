"""Collect job progress and Codex event state without returning private content."""

import os
import time
import json
import sys
import re
import stat
from pathlib import Path
import psutil
import sqlite3

HOME = Path.home()
RUNTIME = HOME / ".cache" / "flow-jobs"
BUILD = {
    "make",
    "gmake",
    "ninja",
    "cmake",
    "gradle",
    "gradlew",
    "mvn",
    "rustc",
    "gcc",
    "g++",
    "clang",
    "clang++",
    "ld",
    "meson",
    "webpack",
    "vite-build",
}
DOWNLOAD = {
    "wget",
    "wget2",
    "curl",
    "aria2c",
    "yt-dlp",
    "youtube-dl",
    "rsync",
    "rclone",
    "scp",
    "hf",
    "huggingface-cli",
    "ollama",
    "pip",
    "pip3",
}
PART = re.compile(
    r"\.(?:crdownload|part|partial|incomplete|download|aria2|opdownload|filepart|!qb|tdl|tempdownload)(?:[-.]\d+)?$",
    re.I,
)


def size(n):
    for suffix in ["B", "KB", "MB", "GB", "TB"]:
        if n < 1024:
            return f"{n:.1f} {suffix}" if n >= 10 or suffix != "B" else f"{n} B"
        n /= 1024
    return "1 PB+"


def browser_total(path):
    # Only read the byte total for this specific live Chromium download.
    for base in (
        "google-chrome",
        "chromium",
        "BraveSoftware/Brave-Browser",
        "microsoft-edge",
        "vivaldi",
    ):
        for db in (HOME / ".config" / base).glob("*/History"):
            try:
                conn = sqlite3.connect(db.as_uri() + "?mode=ro", uri=True, timeout=0.05)
                try:
                    row = conn.execute(
                        "SELECT total_bytes FROM downloads WHERE current_path=? AND state=0 AND total_bytes>0 LIMIT 1",
                        (path,),
                    ).fetchone()
                    if row:
                        return row[0]
                finally:
                    conn.close()
            except sqlite3.Error:
                continue
    return 0


def collect():
    now = time.time()
    rows = []
    seen = set()
    tracked = set()
    for entry in RUNTIME.glob("*.json"):
        try:
            record = json.loads(entry.read_text())
            pid = record["pid"]
            if (
                not psutil.pid_exists(pid)
                or psutil.Process(pid).create_time() > record["start"] + 2
            ):
                continue
            tracked.add(pid)
            pct = None
            detail = ""
            if record.get("file"):
                file = Path(record["file"])
                n = file.stat().st_size if file.is_file() else 0
                seen.add(str(file))
                detail = size(n)
                if record.get("total"):
                    pct = min(100, 100 * n / record["total"])
            rows.append(
                dict(name=record["name"], start=record["start"], pct=pct, detail=detail)
            )
        except (OSError, ValueError, KeyError, psutil.Error):
            pass

    def partial(path):
        if path in seen or not PART.search(path):
            return False
        try:
            f = Path(path)
            info = f.stat()
            if now - info.st_mtime > 90 or not stat.S_ISREG(info.st_mode):
                return False
            label = next(
                (
                    p.name[8:].replace("--", "/")
                    for p in f.parents
                    if p.name.startswith("models--")
                ),
                PART.sub("", f.name),
            )
            seen.add(path)
            n = min(info.st_size, info.st_blocks * 512)
            total = browser_total(path) if path.endswith(".crdownload") else 0
            rows.append(
                dict(
                    name="↓ " + label,
                    detail=size(n),
                    pct=min(100, 100 * n / total) if total else None,
                )
            )
            return True
        except OSError:
            return False

    procs = []
    # Also catch programs writing directly to a destination without a partial suffix.
    tcp = set()
    for table in ("/proc/net/tcp", "/proc/net/tcp6"):
        try:
            with open(table) as f:
                for line in f:
                    parts = line.split()
                    if (
                        len(parts) > 9
                        and parts[3] == "01"
                        and parts[2].split(":")[0]
                        not in ("0100007F", "00000000000000000000000001000000")
                    ):
                        tcp.add("socket:[" + parts[9] + "]")
        except OSError:
            pass
    for p in psutil.process_iter(["name", "uids", "create_time", "ppid"]):
        try:
            if p.info["uids"].real != os.getuid() or p.pid in tracked:
                continue
            name = p.info["name"] or ""
            start = p.info["create_time"]
            kind = None
            if name in BUILD:
                kind = "Build"
            if name in DOWNLOAD:
                kind = "Transfer"
            if name in (
                "npm",
                "pnpm",
                "yarn",
                "cargo",
                "go",
                "docker",
                "ollama",
                "git",
                "uv",
                "bun",
                "python",
                "python3",
            ) or name.startswith("npm "):
                args = p.cmdline()[1:5]
                if any(
                    a in ("build", "test", "compile", "check", "install", "run-script")
                    for a in args
                ):
                    kind = "Build"
                elif any(
                    a in ("pull", "clone", "fetch", "download", "push") for a in args
                ):
                    kind = "Transfer"
                elif name == "ollama":
                    kind = None
            if name.startswith(("npm run build", "npm run test", "npm install")):
                kind = "Build"
            has_file = False
            output = None
            connected = False
            candidate = None
            for fd in Path("/proc", str(p.pid), "fd").iterdir():
                try:
                    dest = os.readlink(fd)
                    if dest in tcp:
                        connected = True
                    if (
                        kind is None
                        and dest.startswith(str(HOME) + "/")
                        and "/." not in dest
                        and not dest.endswith((".log", ".sqlite", ".db", ".lock"))
                        and not PART.search(dest)
                    ):
                        try:
                            info = os.stat(dest)
                            if (
                                stat.S_ISREG(info.st_mode)
                                and info.st_size > 0
                                and now - info.st_mtime < 5
                            ):
                                meta = (
                                    fd.parent.parent / "fdinfo" / fd.name
                                ).read_text()
                                flags = int(meta.split("flags:")[1].split()[0], 8)
                                if flags & os.O_ACCMODE:
                                    candidate = (Path(dest).name, info.st_size)
                        except (OSError, ValueError, IndexError):
                            pass
                    if (
                        kind == "Transfer"
                        and dest.startswith("/")
                        and not dest.startswith(("/dev/", "/proc/", "/sys/"))
                    ):
                        try:
                            flags = int(
                                (fd.parent.parent / "fdinfo" / fd.name)
                                .read_text()
                                .split("flags:")[1]
                                .split()[0],
                                8,
                            )
                            info = os.stat(dest)
                            if (
                                flags & os.O_ACCMODE
                                and stat.S_ISREG(info.st_mode)
                                and now - info.st_mtime < 60
                            ):
                                output = (Path(dest).name, info.st_size)
                        except (OSError, ValueError, IndexError):
                            pass
                    if dest.startswith("/") and PART.search(dest):
                        has_file = partial(dest) or dest in seen or has_file
                except OSError:
                    continue
            if connected and candidate and not has_file:
                rows.append(
                    dict(
                        name="Transfer · " + candidate[0],
                        detail=size(candidate[1]),
                        pct=None,
                    )
                )
            if kind and now - start >= 3 and not has_file:
                title = "↓ " + output[0] if output else kind + " · " + name
                procs.append(
                    (
                        p.pid,
                        p.info["ppid"],
                        dict(
                            name=title,
                            start=start,
                            pct=None,
                            detail=size(output[1]) if output else "",
                        ),
                    )
                )
        except (psutil.Error, OSError, AttributeError, TypeError):
            continue
    parents = tracked | {p[0] for p in procs}
    rows.extend(row for pid, ppid, row in procs if ppid not in parents)
    return rows[:30]


if __name__ == "__main__":
    jobs = collect()
    if "--report" in sys.argv:
        from agent_state import state
        try:
            failure = int((RUNTIME / "last-failure").stat().st_mtime * 1000)
        except OSError:
            failure = 0
        print(json.dumps(dict(jobs=jobs, failure=failure, agent=state())))
    else:
        print(json.dumps(jobs))
