"""Fetch public LeetCode schedules, retaining the most recent verified response."""
import json
import re
import time
from pathlib import Path
from urllib.request import Request, urlopen

CACHE = Path.home()/'.cache'/'flow-contests.json'

def normalize(rows, now):
    result = {}
    for row in rows:
        try:
            slug = row.get('titleSlug') or row.get('title_slug')
            start = int(row.get('startTime') or row.get('start_time'))
            duration = int(row['duration'])
            if not re.fullmatch('[a-z0-9-]+', slug) or duration <= 0 or start+duration <= now:
                continue
            result[slug] = dict(slug=slug, title=str(row['title'])[:100], start=start, duration=duration)
        except (TypeError, ValueError, KeyError, AttributeError):
            continue
    return sorted(result.values(),key=lambda e:e['start'])[:10]

def fetch(now):
    for query in ('topTwoContests','allContests',None):
        try:
            data = json.dumps({'query':'{ '+query+' { title titleSlug startTime duration } }'}).encode() if query else None
            url = 'https://leetcode.com/'+('graphql/' if query else 'contest/api/list/')
            request = Request(url,data,headers={'Content-Type':'application/json','Referer':'https://leetcode.com/contest/','User-Agent':'Flow Contest Tracker/1.0'})
            with urlopen(request,timeout=6) as response:
                obj = json.load(response)
            rows = obj['data'][query] if query else obj['contests']
            events = normalize(rows,now)
            if events:
                return events
        except (OSError,ValueError,KeyError,TypeError):
            continue
    return []

def schedule(now):
    events = fetch(now)
    if events:
        try:
            CACHE.parent.mkdir(exist_ok=True,parents=True)
            tmp = CACHE.with_suffix('.tmp')
            tmp.write_text(json.dumps(events))
            tmp.replace(CACHE)
        except OSError:
            pass
        return {'events':events,'cached':False}
    try:
        if 0<=now-int(CACHE.stat().st_mtime)<86400:
            events=[e for e in json.loads(CACHE.read_text()) if e['start']+e['duration']>now and re.fullmatch('[a-z0-9-]+',e['slug'])]
    except (OSError,ValueError,TypeError,KeyError):
        pass
    return {'events':events,'cached':True}

if __name__=='__main__':
    print(json.dumps(schedule(int(time.time()))))
