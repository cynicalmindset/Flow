import json
import re
import subprocess
import os
import sys


def run(cmd):
    try:
        return subprocess.check_output(
            cmd,
            stderr=subprocess.DEVNULL,
            text=True,
            timeout=4,
            env=dict(os.environ, GH_PROMPT_DISABLED="1", GH_HOST="github.com"),
        ).strip()
    except (OSError, subprocess.SubprocessError, UnicodeError):
        return None


def ci(root):
    git = ["/usr/bin/git", "-C", root]
    remote = run(git + ["config", "--get", "remote.origin.url"]) or ""
    match = re.fullmatch(
        r"(?:https://github\.com/|git@github\.com:|ssh://git@github\.com/)([\w.-]+/[\w.-]+?)(?:\.git)?/?",
        remote,
    )
    if not match:
        return "No GitHub origin"
    sha = run(git + ["rev-parse", "--verify", "HEAD"])
    if not sha or not re.fullmatch("[a-f0-9]{40,64}", sha):
        return "No commit"
    data = run(
        [
            "/usr/bin/gh",
            "run",
            "list",
            "--repo",
            match[1],
            "--commit",
            sha,
            "--limit",
            "30",
            "--json",
            "status,conclusion",
        ]
    )
    if data is None:
        return "Unavailable"
    try:
        rows = json.loads(data)
    except ValueError:
        return "Unavailable"
    if not rows:
        return "No runs for HEAD"
    results = [r.get("conclusion") or r.get("status") for r in rows]
    if any(
        r in ("failure", "timed_out", "action_required", "startup_failure")
        for r in results
    ):
        return "Failed"
    if any(
        r in ("in_progress", "queued", "waiting", "pending", "requested")
        for r in results
    ):
        return "Running"
    if "cancelled" in results:
        return "Cancelled"
    return (
        "Passed"
        if all(r in ("success", "skipped", "neutral") for r in results)
        and "success" in results
        else "No passing run"
    )


if __name__ == "__main__":
    if sys.argv[1] == "docker":
        out = run(["/usr/bin/docker", "ps", "--format", "{{.Names}}"])
        print(json.dumps(None if out is None else out.splitlines()))
    else:
        print(ci(sys.argv[1]))
