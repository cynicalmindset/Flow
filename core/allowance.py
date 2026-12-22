"""Use provider CLI sessions. Never access password stores or browser cookies."""

import json
import os
import shutil
import sys
import subprocess
import time
import shlex
from pathlib import Path
from datetime import datetime
from zoneinfo import ZoneInfo

HOME = Path.home()
IST = ZoneInfo("Asia/Kolkata")
CACHE = HOME / ".cache/flow-claude-usage.json"
COMMANDS = {"claude": "claude", "codex": "codex", "agy": "agy"}
WEB = {
    "claude": "https://claude.ai/settings/usage",
    "codex": "https://chatgpt.com/codex/settings/usage",
    "agy": "https://antigravity.google/",
}


def binary(key):
    name = COMMANDS[key]
    found = shutil.which(name)
    if found:
        return found
    for p in [
        HOME / ".local/bin" / name,
        HOME / ".claude/local" / name,
        *sorted(HOME.glob(".nvm/versions/node/*/bin/" + name), reverse=True),
    ]:
        if p.is_file() and os.access(p, os.X_OK):
            return str(p)


def env_for(exe):
    return dict(
        os.environ, PATH=str(Path(exe).parent) + os.pathsep + os.environ.get("PATH", "")
    )


def row(title, left, reset=None):
    try:
        if isinstance(reset, str) and not reset.isdigit():
            reset = datetime.fromisoformat(reset.replace("Z", "+00:00")).timestamp()
        reset = int(reset or 0)
        if reset and reset < time.time():
            return None
        return dict(
            title=str(title)[:70],
            left=max(0, min(100, round(float(left), 1))),
            reset=reset,
        )
    except (ValueError, TypeError, OverflowError):
        return None


def windows(data):
    result = []
    for key, default in [
        ("primary", "Session"),
        ("secondary", "Weekly"),
        ("five_hour", "5 hours"),
        ("seven_day", "Weekly"),
    ]:
        w = data.get(key) or {}
        used = w.get("used_percentage", w.get("used_percent", w.get("usedPercent")))
        if used is None:
            continue
        mins = w.get("window_minutes", w.get("windowDurationMins"))
        title = {300: "5 hours", 10080: "Weekly", 1440: "Daily"}.get(
            mins, str(mins) + " min" if mins else default
        )
        item = row(title, 100 - float(used), w.get("resets_at", w.get("resetsAt")))
        if item:
            result.append(item)
    return result


def codex_cached():
    sessions = Path(os.environ.get("CODEX_HOME", HOME / ".codex")) / "sessions"
    for p in sorted(
        sessions.glob("*/*/*/*.jsonl"), key=lambda f: f.stat().st_mtime, reverse=True
    )[:4]:
        with p.open("rb") as f:
            f.seek(max(0, p.stat().st_size - 3000000))
            for line in reversed(f.readlines()):
                if b'"rate_limits":{' not in line or b'"token_count"' not in line:
                    continue
                try:
                    event = json.loads(line)
                except ValueError:
                    continue
                payload = event.get("payload", {})
                if (
                    event.get("type") != "event_msg"
                    or payload.get("type") != "token_count"
                ):
                    continue
                data = payload.get("rate_limits") or {}
                if data.get("limit_id") not in (None, "codex"):
                    continue
                ts = datetime.fromisoformat(
                    event["timestamp"].replace("Z", "+00:00")
                ).timestamp()
                return windows(data), ts
    return [], 0


def codex_buckets(result):
    buckets = result.get("rateLimitsByLimitId") or {}
    rows = windows(buckets.get("codex") or result.get("rateLimits") or {})
    for name, data in buckets.items():
        if name == "codex" or not data:
            continue
        for r in windows(data):
            r["title"] = (data.get("limitName") or name) + " · " + r["title"]
            rows.append(r)
    return rows


def codex_live(exe):
    # A read-only JSON-RPC exchange. Do not start a model turn.
    import selectors

    with subprocess.Popen(
        [exe, "app-server"],
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL,
        env=env_for(exe),
        cwd=HOME,
        bufsize=0,
    ) as proc:
        try:

            def send(**data):
                proc.stdin.write(
                    (json.dumps(dict(jsonrpc="2.0", **data)) + "\n").encode()
                )

            with selectors.DefaultSelector() as sel:
                sel.register(proc.stdout, selectors.EVENT_READ)
                send(
                    id=1,
                    method="initialize",
                    params={"clientInfo": {"name": "flow_notch", "version": "0.2.0"}},
                )
                deadline = time.monotonic() + 6
                buf = b""
                while time.monotonic() < deadline and sel.select(
                    max(0, deadline - time.monotonic())
                ):
                    chunk = os.read(proc.stdout.fileno(), 65536)
                    if not chunk:
                        break
                    buf += chunk
                    while b"\n" in buf:
                        line, buf = buf.split(b"\n", 1)
                        data = json.loads(line)
                        if data.get("id") == 1:
                            send(method="initialized")
                            send(id=2, method="account/rateLimits/read", params=None)
                        elif data.get("id") == 2:
                            return codex_buckets(data.get("result") or {})
        finally:
            if proc.poll() is None:
                proc.terminate()
            try:
                proc.wait(timeout=1)
            except subprocess.TimeoutExpired:
                proc.kill()
    return []


def agy_rows(data, group=""):
    result = []
    if isinstance(data, list):
        for entry in data:
            result.extend(agy_rows(entry, group))
    elif isinstance(data, dict):
        name = (
            data.get("group")
            or data.get("groupName")
            or data.get("display_name")
            or data.get("name")
            or data.get("model")
            or group
        )
        if not isinstance(name, str):
            name = group
        limit = data.get("limit") or data.get("label") or ""
        title = (
            " · ".join(str(x) for x in [name, limit] if x and isinstance(x, str))
            or "Quota"
        )
        left = data.get(
            "remaining_percentage",
            data.get("remainingPercent", data.get("remainingPercentage")),
        )
        fraction = data.get("remaining_fraction", data.get("remainingFraction"))
        if left is None and fraction is not None:
            left = float(fraction) * 100
        rem = data.get("remaining")
        if left is None and isinstance(rem, str) and rem.endswith("%"):
            left = rem[:-1]
        count = data.get("remaining_count", data.get("remainingCount"))
        if left is not None or count is not None:
            reset = (
                data.get("reset_time") or data.get("resetTime") or data.get("resets_at")
            )
            if data.get("reset_in_seconds") is not None:
                reset = time.time() + int(data["reset_in_seconds"])
            r = row(title, left if left is not None else 0, reset)
            if r and left is None:
                r["count"] = int(count)
                r["left"] = None
            if r:
                result.append(r)
        for v in data.values():
            if isinstance(v, (list, dict)):
                result.extend(agy_rows(v, title if title != "Quota" else group))
    return result


def report(key):
    exe = binary(key)
    rows = []
    stamp = time.time()
    status = "Sign in or refresh" if exe else "CLI not installed"
    if key == "codex":
        if exe:
            try:
                rows = codex_live(exe)
            except (OSError, ValueError, subprocess.SubprocessError):
                pass
        if not rows:
            rows, stamp = codex_cached()
            if rows:
                status = "Last session"
            else:
                status = "Sign in or refresh" if exe else status
        else:
            status = "Live"
    elif key == "claude" and CACHE.exists() and exe:
        rows = windows(json.loads(CACHE.read_text()))
        stamp = CACHE.stat().st_mtime
        if rows:
            status = "Claude Code"
    elif key == "agy" and exe:
        raw = subprocess.check_output(
            [exe, "usage", "--json"],
            env=env_for(exe),
            timeout=9,
            stderr=subprocess.DEVNULL,
        )
        rows = agy_rows(json.loads(raw))
        status = "Live" if rows else "Check CLI usage"
    return dict(status=status, rows=rows, stamp=stamp, installed=bool(exe))


def claude_line():
    data = json.load(sys.stdin).get("rate_limits") or {}
    clean = {
        k: {f: data[k][f] for f in ("used_percentage", "resets_at") if f in data[k]}
        for k in ("five_hour", "seven_day")
        if data.get(k)
    }
    if clean:
        CACHE.parent.mkdir(parents=True, exist_ok=True)
        tmp = CACHE.with_suffix("." + str(os.getpid()))
        tmp.write_text(json.dumps(clean))
        tmp.chmod(0o600)
        tmp.replace(CACHE)
    print(
        "  ·  ".join(f"{r['title']} {r['left']:g}% left" for r in windows(clean))
        or "Flow · awaiting limits"
    )


def action(key, task):
    exe = binary(key)
    if task == "web" or not exe:
        os.execlp("xdg-open", "xdg-open", WEB[key])
    args = [exe, "auth", "login"] if key == "claude" else [exe, "login"]
    if task == "session" and key == "claude":
        cmd = shlex.join(
            ["/usr/bin/python3", str(Path(__file__).resolve()), "statusline"]
        )
        args = [
            exe,
            "--settings",
            json.dumps({"statusLine": {"type": "command", "command": cmd}}),
        ]
    if task == "usage" and key == "agy":
        args = [exe, "usage"]
    os.execvpe(exe, args, env_for(exe))


if __name__ == "__main__":
    if sys.argv[1] == "statusline":
        claude_line()
    elif len(sys.argv) > 2:
        action(sys.argv[1], sys.argv[2])
    else:
        try:
            print(json.dumps(report(sys.argv[1])))
        except (OSError, ValueError, TypeError, KeyError, subprocess.SubprocessError):
            print(
                json.dumps(
                    dict(
                        status="Check connection",
                        rows=[],
                        installed=bool(binary(sys.argv[1])),
                    )
                )
            )
