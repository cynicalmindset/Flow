"""Report only local Codex turn state, never chat text or tool arguments."""

import os
import re
import time
from datetime import datetime
from pathlib import Path

EVENT = re.compile(
    rb'^\{"timestamp"\s*:\s*"([^"]+)"[^\n]{0,130}?"type"\s*:\s*"event_msg",\s*"payload"\s*:\s*\{\s*"type"\s*:\s*"(task_started|task_complete|turn_aborted|turn_failed|task_failed)"',
    re.MULTILINE,
)


def latest(path):
    # Long tool outputs can span multiple blocks. Match only event headers.
    with path.open("rb") as f:
        end = f.seek(0, 2)
        suffix = b""
        while end:
            start = max(0, end - 65536)
            f.seek(start)
            block = f.read(end - start) + suffix
            events = list(EVENT.finditer(block))
            if events:
                stamp, kind = events[-1].groups()
                return (
                    datetime.fromisoformat(
                        stamp.decode().replace("Z", "+00:00")
                    ).timestamp(),
                    kind.decode(),
                )
            suffix = block[:320]
            end = start
    return 0, ""


def state(root=None, now=None):
    root = (
        root or Path(os.environ.get("CODEX_HOME", Path.home() / ".codex")) / "sessions"
    )
    now = time.time() if now is None else now
    found = []
    try:
        for p in root.glob("*/*/*/*.jsonl"):
            try:
                modified = p.stat().st_mtime
                if now - modified <= 1800:
                    found.append((modified, p))
            except OSError:
                continue
    except OSError:
        return "idle"
    last = (0, "")
    for _, path in sorted(found, reverse=True)[:16]:
        try:
            stamp, kind = latest(path)
        except (OSError, ValueError, UnicodeError):
            continue
        if kind == "task_started":
            return "working"
        last = max(last, (stamp, kind))
    if 0 <= now - last[0] < 20:
        if last[1] == "task_complete":
            return "done"
        if last[1] in {"turn_failed", "task_failed"}:
            return "failed"
    return "idle"
