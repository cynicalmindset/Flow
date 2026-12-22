"""Aggregate foreground activity by IST day, excluding idle and overlapping events."""

import json
import sqlite3
from collections import Counter
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo
from activity import DB, is_dev

IST = ZoneInfo("Asia/Kolkata")


def aggregate(rows, now):
    changes = []
    for ident, kind, stamp, length, value in rows:
        dt = datetime.fromisoformat(stamp)
        if not dt.tzinfo:
            dt = dt.replace(tzinfo=timezone.utc)
        begin = dt.timestamp()
        end = min(begin + float(length), now.timestamp())
        if end <= begin:
            continue
        changes.extend([(begin, 1, kind, ident, value), (end, 0, kind, ident, value)])
    state = {"afkstatus": {}, "currentwindow": {}}
    days = {}
    prev = 0
    for t, add, kind, ident, value in sorted(changes):
        app = next(reversed(state["currentwindow"].values()), None)
        if app and next(reversed(state["afkstatus"].values()), None) == "not-afk":
            while prev < t:
                dt = datetime.fromtimestamp(prev, IST)
                boundary = datetime.combine(
                    dt.date() + timedelta(days=1), datetime.min.time(), IST
                ).timestamp()
                end = min(t, boundary)
                data = days.setdefault(
                    dt.date().isoformat(), dict(seconds=0, dev=0, apps=Counter())
                )
                data["seconds"] += end - prev
                data["apps"][app] += end - prev
                if is_dev(app):
                    data["dev"] += end - prev
                prev = end
        prev = t
        if add:
            state[kind][ident] = value
        else:
            state[kind].pop(ident, None)
    for data in days.values():
        data["top"] = data.pop("apps").most_common(2)
    day = now.date()
    if day.isoformat() not in days:
        day -= timedelta(days=1)
    streak = 0
    while day.isoformat() in days:
        streak += 1
        day -= timedelta(days=1)
    return dict(days=days, streak=streak)


def read():
    db = sqlite3.connect(DB.as_uri() + "?mode=ro", uri=True, timeout=0.5)
    try:
        rows = db.execute(
            """SELECT e.id,b.type,e.timestamp,e.duration,
          CASE WHEN b.type='currentwindow' THEN json_extract(e.datastr,'$.app')
          ELSE json_extract(e.datastr,'$.status') END
          FROM eventmodel e JOIN bucketmodel b ON b.key=e.bucket_id
          WHERE b.type IN ('currentwindow','afkstatus')"""
        )
        return aggregate(rows, datetime.now(IST))
    finally:
        db.close()


if __name__ == "__main__":
    try:
        print(json.dumps(read()))
    except (OSError, sqlite3.Error, ValueError, TypeError):
        print('{"unavailable":true,"days":{}}')
