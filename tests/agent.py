from pathlib import Path
import json
import sys
import tempfile
import time
from datetime import datetime, timezone

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "core"))
from agent_state import state

with tempfile.TemporaryDirectory() as d:
    root = Path(d)
    folder = root / "2026/12/22"
    folder.mkdir(parents=True)
    p = folder / "a.jsonl"
    now = int(time.time())

    def event(kind, offset=0):
        stamp = datetime.fromtimestamp(now + offset, timezone.utc).isoformat()
        return (
            json.dumps(
                dict(
                    timestamp=stamp,
                    ordinal=2,
                    type="event_msg",
                    payload=dict(type=kind),
                ),
                separators=(",", ":"),
            )
            + "\n"
        )

    p.write_text(event("task_started") + "x" * 80000 + "\n")
    assert state(root, now) == "working"
    for kind, status in [
        ("task_complete", "done"),
        ("turn_aborted", "idle"),
        ("task_failed", "failed"),
    ]:
        p.write_text(event("task_started", -10) + event(kind))
        assert state(root, now) == status
        assert state(root, now + 21) == "idle"
    p.write_text(event("task_complete"))
    (folder / "b.jsonl").write_text(event("task_started"))
    assert state(root, now) == "working"
    assert state(root, now + 1900) == "idle"
print("Codex start, completion, cancellation, failure, concurrency and expiry passed")
