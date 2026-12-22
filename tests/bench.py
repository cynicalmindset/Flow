"""Measure one helper process per sample, excluding child processes."""
import json, os, statistics, subprocess, sys, time
for mode in [['--radio'], []]:
    rss, elapsed = [], []
    for i in range(10):
        start = time.monotonic()
        p = subprocess.Popen(['/usr/bin/python3', sys.argv[1], *mode],stdout=subprocess.PIPE,stderr=subprocess.DEVNULL)
        _, status, usage = os.wait4(p.pid,0)
        p.returncode = os.waitstatus_to_exitcode(status)
        elapsed.append(1000*(time.monotonic()-start))
        assert p.returncode == 0
        with p.stdout:
            assert 'bt' in json.load(p.stdout)
        rss.append(usage.ru_maxrss/1024)
    print(mode or 'dashboard', round(statistics.median(rss),2),'MiB',round(statistics.median(elapsed)),'ms')
