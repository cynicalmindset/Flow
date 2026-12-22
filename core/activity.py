"""Read ActivityWatch's local SQLite history without requesting window titles."""
from collections import Counter
from datetime import datetime, timedelta, timezone
from pathlib import Path
import json, sqlite3

DB=Path.home()/'.local/share/activitywatch/aw-server/peewee-sqlite.v2.db'
DEV={'code','code-oss','com.microsoft.vscode','vscodium','cursor','zed','neovide','vim','emacs',
     'alacritty','gnome-terminal','gnome-terminal-server','ghostty','kitty','wezterm','tilix','xterm',
     'docker desktop','postman','gitkraken','beekeeper studio','android-studio','antigravity','arduino ide'}
def is_dev(app):
    return app.lower() in DEV or app.lower().startswith(('jetbrains-','com.jetbrains.','dev.zed.','com.mitchellh.ghostty'))

def summarize(rows,edges,now):
    # Split at event boundaries. Overlaps count once, using the newest foreground event.
    changes=[]
    latest=0
    for ident,kind,start,length,value in rows:
        if kind not in ('afkstatus','currentwindow'): continue
        stop=min(now,start+length)
        if kind=='afkstatus': latest=max(latest,stop)
        if stop<=max(edges[0],start): continue
        changes.extend([(start,1,kind,ident,value),(stop,0,kind,ident,value)])
    state={'afkstatus':{},'currentwindow':{}}
    active=[0.]*(len(edges)-1)
    dev=active.copy()
    apps=[Counter() for _ in active]
    prev=edges[0]
    i=0
    for t,add,kind,ident,value in sorted(changes):
        afk=state['afkstatus']
        windows=state['currentwindow']
        if afk and next(reversed(afk.values()))=='not-afk':
            name=next(reversed(windows.values()),None)
            while prev<t and i<len(active):
                end=min(t,edges[i+1])
                dt=end-prev
                active[i]+=dt
                if name:
                    apps[i][name]+=dt
                    if is_dev(name): dev[i]+=dt
                prev=end
                if prev>=edges[i+1]: i+=1
        prev=max(prev,t)
        while i<len(active) and prev>=edges[i+1]: i+=1
        if add: state[kind][ident]=value
        else: state[kind].pop(ident,None)
    def result(start):
        counts=sum(apps[start:],Counter())
        return dict(active=sum(active[start:]),dev=sum(dev[start:]),apps=counts.most_common(3),
                    bars=active[start:] if start else [sum(active[k:k+24]) for k in range(0,168,24)])
    return dict(today=result(144),week=result(0),latest=latest)

def read():
    now=datetime.now()
    first=now.replace(hour=0,minute=0,second=0,microsecond=0)-timedelta(days=6)
    edges=[(first+timedelta(hours=i)).timestamp() for i in range(169)]
    db=sqlite3.connect(DB.as_uri()+'?mode=ro',uri=True,timeout=.5)
    try:
        db.execute('pragma query_only=ON')
        rows=db.execute("""SELECT e.id,b.type,e.timestamp,e.duration,
          CASE WHEN b.type='currentwindow' THEN json_extract(e.datastr,'$.app')
          ELSE json_extract(e.datastr,'$.status') END
          FROM eventmodel e JOIN bucketmodel b ON b.key=e.bucket_id
          WHERE b.type IN ('currentwindow','afkstatus') AND
          (julianday(e.timestamp)-2440587.5)*86400+e.duration>?""",(edges[0],))
        events=((ident,kind,datetime.fromisoformat(stamp).replace(tzinfo=timezone.utc).timestamp(),float(length),value)
                for ident,kind,stamp,length,value in rows)
        data=summarize(events,edges,now.timestamp())
        data['days']=[(first+timedelta(days=i)).strftime('%a') for i in range(7)]
        return data
    finally:
        db.close()
if __name__=='__main__':
    print(json.dumps(read()))
