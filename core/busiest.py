import json
import sys
import time
import psutil


def snapshot(roots):
    owners = dict(roots)
    rows = {}
    for p in psutil.process_iter():
        try:
            with p.oneshot():
                cpu = p.cpu_times()
                rows[p.pid] = (
                    p.ppid(),
                    p.create_time(),
                    cpu.user + cpu.system,
                    p.memory_info().rss,
                )
        except psutil.Error:
            continue
    result = {}
    for pid, (_, start, cpu, rss) in rows.items():
        parent = pid
        seen = set()
        while parent not in owners and parent in rows and parent not in seen:
            seen.add(parent)
            parent = rows[parent][0]
        if parent in owners:
            result[pid, start] = (owners[parent], cpu, rss)
    return result


def usage(groups):
    roots = {pid: i for i, group in enumerate(groups) for pid in group if pid > 0}
    before = snapshot(roots)
    start = time.monotonic()
    time.sleep(0.5)
    after = snapshot(roots)
    capacity = (time.monotonic() - start) * (psutil.cpu_count() or 1)
    memory = psutil.virtual_memory().total
    stats = {}
    for key, (owner, cpu, rss) in after.items():
        delta = max(0, cpu - before[key][1]) if key in before else 0
        row = stats.setdefault(owner, {"cpu": 0, "rss": 0})
        row["cpu"] += 100 * delta / capacity
        row["rss"] += rss
    scores = {i: row["cpu"] / 100 + row["rss"] / memory for i, row in stats.items()}
    return {"busiest": max(scores, key=scores.get, default=-1), "stats": stats}


def busiest(groups):
    return usage(groups)["busiest"]


if __name__ == "__main__":
    data = usage(json.loads(sys.argv[1]))
    print(json.dumps(data) if "--stats" in sys.argv else data["busiest"])
