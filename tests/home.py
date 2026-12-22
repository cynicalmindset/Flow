import sys
from pathlib import Path
from datetime import datetime

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "core"))
import workdays, allowance

stamp = "2026-12-21T18:29:00+00:00"
events = [
    (1, "currentwindow", stamp, 180, "Zed"),
    (2, "afkstatus", stamp, 150, "not-afk"),
    (3, "currentwindow", stamp, 45, "Zed"),
]
now = datetime.fromisoformat("2026-12-22T09:00:00+05:30")
result = workdays.aggregate(events, now)
assert result["streak"] == 2
assert result["days"]["2026-12-21"]["seconds"] == 60
assert result["days"]["2026-12-22"]["dev"] == 90
assert workdays.aggregate([], now) == {"days": {}, "streak": 0}
assert (
    allowance.windows({"primary": {"usedPercent": 37, "windowDurationMins": 300}})[0][
        "left"
    ]
    == 63
)
assert (
    allowance.windows({"secondary": {"used_percent": 70, "window_minutes": 10080}})[0][
        "title"
    ]
    == "Weekly"
)
assert allowance.windows({"five_hour": {"used_percentage": 95, "resets_at": 1}}) == []
assert allowance.windows({"seven_day": {"used_percentage": 13}})[0]["left"] == 87
assert (
    allowance.agy_rows({"groups": [{"group": "Test", "remaining_percentage": 33}]})[0][
        "left"
    ]
    == 33
)
assert allowance.agy_rows({"remaining_count": 3})[0]["count"] == 3
print("IST midnight, overlaps, idle exclusion, streaks and quota windows passed")
