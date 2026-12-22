const {St, Cinnamon, Clutter, GLib} = imports.gi;
const Main = imports.ui.main;
const Manager = imports.ui.appletManager;
const Loop = imports.mainloop;
const Util = imports.misc.util;
let path, flow;
const indiaZone=GLib.TimeZone.new('Asia/Kolkata');
function init(meta) { path = meta.path; }
function enable() { flow = new Flow(); }
function disable() { if (flow) flow.destroy(); flow = null; }

function applets(uuid) {
    return Manager.filterDefinitionsByUUID(uuid).map(d => d.applet).filter(Boolean);
}
function duration(t) {
    return [Math.floor(t/3600), Math.floor(t/60)%60, t%60].slice(t>=3600?0:1)
        .map(n=>String(n).padStart(2,'0')).join(':');
}
function batterySummary() {
    const read=name=>imports.byteArray.toString(
        GLib.file_get_contents('/sys/class/power_supply/BAT0/'+name)[1]).trim();
    try {
        const percent=read('capacity');
        const charging=read('status')==='Charging';
        return (charging?'↯ ':'')+percent+'%';
    } catch (_) {
        return 'Bat —';
    }
}
function speed(bytes) {
    let n = Math.max(0,bytes)/1024;
    return n>=1024 ? (n/1024).toFixed(1)+' MB/s' : Math.round(n)+' KB/s';
}
// Vector artwork uses logical units, independent of the desktop scale.
function paintSymbol(c,id,hex) {
    const rgb=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255);
    c.setSourceRGB(...rgb);
    c.setLineCap(1); c.setLineJoin(1); c.setLineWidth(1.95);
    const line=(x,y,...points)=>{
        c.moveTo(x,y);
        for(let i=0;i<points.length;i+=2) c.lineTo(points[i],points[i+1]);
        c.stroke();
    };
    const circle=(x,y,r)=>{c.arc(x,y,r,0,Math.PI*2);c.fill();};
    const rect=(x,y,w,h,r)=>{
        c.arc(x+w-r,y+r,r,-Math.PI/2,0);
        c.arc(x+w-r,y+h-r,r,0,Math.PI/2);
        c.arc(x+r,y+h-r,r,Math.PI/2,Math.PI);
        c.arc(x+r,y+r,r,Math.PI,Math.PI*1.5);
        c.closePath();
    };
    switch(id) {
    case 0:
        line(2,12,6,12,9,4,14,20,17,12,22,12);break;
    case 1:
        c.moveTo(2,9);for(const p of [[6,9],[11,5],[11,19],[6,15],[2,15]])c.lineTo(...p);
        c.fill();
        for(const r of [6,10]) {c.arc(11,12,r,-.79,.79);c.stroke();}break;
    case 2:
        rect(1,6,19,12,3);c.stroke();rect(3.5,8.5,11,7,1);c.fill();line(22.5,10.5,22.5,13.5);break;
    case 3:
        line(6,6.5,17.5,16.5,12,21.5,12,2.5,17.5,7.5,6,17.5);break;
    case 4:
        c.moveTo(2,15);c.lineTo(5,6);c.lineTo(19,6);c.lineTo(22,15);c.lineTo(22,19);c.lineTo(2,19);c.closePath();c.stroke();
        line(2,14,8,14,9.5,16,14.5,16,16,14,22,14);break;
    case 5:
        rect(5,5,14,16,2.5);c.stroke();rect(8,2,8,5,2);c.fill();
        line(9,11,15,11);line(9,15,13,15);break;
    case 6:
        for(const r of [6,10,14]) {c.arc(12,19,r,-2.36,-.78);c.stroke();}
        circle(12,19,1.65);break;
    case 7:
        line(14,3,5,12,13,21,19,21);line(11,12,21,12);line(9,8,13,5,19,8);break;
    case 8:
        for(let i=0;i<8;i++){
            const a=i*Math.PI/4;
            line(12+Math.cos(a)*7,12+Math.sin(a)*7,12+Math.cos(a)*9.5,12+Math.sin(a)*9.5);
        }
        for(const r of [7,3]) {c.arc(12,12,r,0,Math.PI*2);c.stroke();}break;
    case 9:
        c.moveTo(18,3);c.curveTo(1,3,0,24,18,21);c.curveTo(8,15,12,7,18,3);c.fill();
        line(18,8,18,14);line(15,11,21,11);break;
    }
}
// Pip is drawn on a 16 × 14 pixel grid.
function drawPip(cr,mood,frame,lookX=0,lookY=0) {
    const pixel=(x,y,w=1,h=1)=>{cr.rectangle(x,y,w,h);cr.fill();};
    const sleeping=mood==='sleep', angry=mood==='angry', wake=mood==='wake';
    const busy=mood==='busy', hello=mood==='hello'||wake, focus=mood==='focus'||sleeping;
    if(sleeping){
        const rise=frame%24<12 ? .5 : 0;
        cr.setSourceRGB(.94,.94,.94);
        pixel(1,3+rise,7,1);pixel(0,4+rise,9,4-rise);
        pixel(1,8,2);pixel(6,8,2);
        const z=frame%24<12?0:-1;
        pixel(7,z,2,.5);pixel(7.5,z+.5,1,.5);pixel(7,z+1,2,.5);
        cr.setSourceRGB(0,0,0);
        pixel(1.5,6,2,.5);pixel(5.5,6,2,.5);
        return;
    }
    const t=frame%80;
    const phase=frame%(busy?6:hello?10:focus?24:16);
    // Half-grid offsets are a single physical pixel at normal display scale.
    const stride=busy?6:hello?10:focus?24:16;
    const wave=Math.sin(phase*2*Math.PI/stride);
    const sway=angry?(frame%2 ? .5 : -.5):Math.round(wave+(focus?0:lookX))/2;
    const lift=hello?Math.round(4*Math.max(0,wave))/2:
        busy?Math.round(2*Math.abs(wave))/2:0;
    const breathe=busy||hello?0:Math.round(Math.cos(phase*4*Math.PI/stride))/2;
    const glance=lookX;
    cr.translate(sway,1-lift);
    cr.setSourceRGB(.94,.94,.94);
    pixel(1,breathe,7);
    pixel(0,1+breathe,9,4-breathe);
    pixel(1,5,7);
    const tap=focus?0:busy?1:.5;
    pixel(1,6,2,2-(wave>.5?tap:0));
    pixel(6,6,2,2-(wave<-.5?tap:0));
    cr.setSourceRGB(0,0,0);
    if(angry){
        for(const x of [1,6]){
            pixel(x,2+breathe+(x===1?0:1),1,1);
            pixel(x+1,2+breathe+(x===1?1:0),1,1);
        }
        pixel(4,4.5,1,.5);
        return;
    }
    if(wake){pixel(2,1.5,1,2.5);pixel(6,1.5,1,2.5);pixel(4,4.5,1,1);return;}
    const blink=t===8||t===38||t===40;
    const eyes=focus||blink?1:2;
    for(const x of [2,6])pixel(x+glance,2+breathe+lookY*.5+(blink ? .5 : 0),1,eyes);
}

class Flow {
    addPip() {
        this.pip=new St.DrawingArea();
        this.pip.set_size(24*this.s,28*this.s);
        this.pip.connect('repaint',actor=>{
            const cr=actor.get_context();
            try {
                const [w,h]=actor.get_surface_size();
                cr.scale(w/24,h/28);
                cr.translate(3,5);
                cr.scale(2,2);
                drawPip(cr,this.pipMood,this.pipFrame||0,this.lookX,this.lookY);
            } finally {cr.$dispose();}
        });
        this.pipButton=new St.Button({child:this.pip,reactive:true,track_hover:true});
        if(this.pipButton.set_accessible_name)this.pipButton.set_accessible_name('Flow command palette');
        this.pipButton.connect('clicked',()=>this.showPalette());
        this.pipState=null;
        this.row.add_child(this.pipButton);
        this.updatePip();
    }
    pipFailure() {
        this.grumpyUntil=GLib.get_monotonic_time()/1000+3500;
    }
    updatePip() {
        if(!this.pip)return;
        const now=GLib.get_monotonic_time()/1000;
        const [x,y]=global.get_pointer();
        if(x!==this.pipX||y!==this.pipY){
            if(this.pipMood==='sleep')this.wakeUntil=now+1200;
            this.pipMoved=now;
            this.pipX=x;this.pipY=y;
        }
        const [px,py]=this.pip.get_transformed_position();
        const dx=x-px-12*this.s,dy=y-py-14*this.s;
        this.lookX=Math.round(Math.max(-1,Math.min(1,dx/(180*this.s)))*2)/2;
        this.lookY=Math.abs(dy)<12*this.s?0:Math.sign(dy);
        this.overPip=this.pipButton.hover;
        const mood=now<this.grumpyUntil?'angry':now<this.wakeUntil?'wake':
            now-this.pipMoved>=60000?'sleep':this.overPip?'hello':
            this.jobs?.length?'busy':this.end?'focus':'idle';
        const frame=Math.floor(now/100);
        const state=[mood,frame,this.lookX,this.lookY].join('/');
        if(state===this.pipState)return;
        this.pipState=state;
        this.pipMood=mood;
        this.pipFrame=frame;
        this.pip.queue_repaint();
    }

    symbol(id,color,x,y,size) {
        const area=this.put(new St.DrawingArea(),x,y,size,size);
        area.connect('repaint',actor=>{
            const cr=actor.get_context();
            try {
                const [w,h]=actor.get_surface_size();
                cr.scale(w/24,h/24);
                paintSymbol(cr,id,color);
            } finally {cr.$dispose();}
        });
        return area;
    }
    constructor() {
        this.s = global.ui_scale || 1;
        this.p = this.velocity = this.page = this.leave = 0;
        this.fields = {};
        this.history = [];
        this.dev=false;
        this.root = new St.Widget({reactive:true,clip_to_allocation:true,
            layout_manager:new Clutter.FixedLayout(),
            style_class:'flow-shell'});
        this.body = new St.Widget({layout_manager:new Clutter.FixedLayout(),opacity:0});
        this.root.add_child(this.body);
        this.body.set_size(620*this.s,472*this.s);
        this.row = new St.BoxLayout({style:'spacing:9px;'});
        this.root.add_child(this.row);
        this.root.connect('key-press-event',(_,e)=>{
            if(this.palette?.visible && e.get_key_symbol()===Clutter.KEY_Escape){this.closePalette();return true;}
            return false;
        });
        this.root.connect('scroll-event',(_,e)=>{
            let delta = e.get_scroll_direction()===Clutter.ScrollDirection.UP ? -1:1;
            this.page = (this.page+delta+this.pages)%this.pages;
            this.refresh();
            return true;
        });
        this.loadFocus();
        this.build();
        Main.layoutManager.addChrome(this.root,{affectsStruts:false});
        try { this.refresh(); }
        catch(error) { this.destroy(); throw error; }
        this.setupShortcuts();
        if(Main.xdndHandler) {
            this.dragStart=Main.xdndHandler.connect('drag-begin',()=>{this.dragging=true;});
            this.dragEnd=Main.xdndHandler.connect('drag-end',()=>{this.dragging=false;});
        }
        this.poll=Loop.timeout_add(50,()=>{this.hover();this.updatePip();if(this.jobs?.length)this.drawJobBar();return true;});
        this.tick = Loop.timeout_add(1000,()=>{
            this.readClip();
            this.refresh();
            if(this.open) this.sample();
            return true;
        });
    }
    put(actor,x,y,w,h) {
        actor.set_position(x*this.s,y*this.s);
        actor.set_size(w*this.s,h*this.s);
        (this.layer||this.body).add_child(actor);
        return actor;
    }
    label(text,x,y,w,size,color,weight=600) {
        return this.put(new St.Label({text,style:'font-size:'+size+'px;color:'+color+';font-weight:'+weight+';'}),x,y,w,size+10);
    }
    button(title,x,y,w,h,action,cls='flow-action') {
        let b=this.put(new St.Button({label:title,style_class:cls}),x,y,w,h);
        b.connect('clicked',action);
        return b;
    }
    copy(value) {
        if(!value) return;
        St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD,String(value));
        this.feedback='Copied  ·  '+value;
        this.until=Date.now()+2000;
        this.hint.text=this.feedback;
    }
    switchView(name) {
        this.durationMenu.visible=false;
        if(name!=='Home')this.holdUntil=Date.now()+2500;
        this.view=name;
        this.detailsChrome.visible=name!=='Home';
        this.dev=name==='Developer';
        this.tracking=name==='Activity';
        for(const [key,panel] of Object.entries(this.views)) {
            panel.visible=key===name;
            this.tabs[key].style_class=key===name?'flow-selected':'flow-tab';
        }
        this.refresh();
        if(this.open) this.sample();
    }
    openShelf() {
        if(this.shelfJob) return;
        const m=Main.layoutManager.primaryMonitor;
        this.shelfJob=Util.spawnCommandLineAsyncIO('',(out,err,code)=>{
            this.shelfJob=null;
            if(!this.dead && code!==0) Main.notify('Flow','Could not open the file shelf');
        },{argv:['/usr/bin/python3',path+'/shelf.py',String(Math.round(m.x+m.width/2)),String(m.y+44*this.s)]});
    }
    readClip(manual=false) {
        if(!manual && !this.recordClips) return;
        St.Clipboard.get_default().get_text(St.ClipboardType.CLIPBOARD,(_,value)=>{
            if(this.dead || (!manual && !this.recordClips) || !value) return;
            if(value.length>65536) {
                if(manual) this.clipStatus.text='Text exceeds 64K characters';
                return;
            }
            if(!manual && value===this.lastClip) return;
            this.lastClip=value;
            this.clips=[value,...this.clips.filter(v=>v!==value)].slice(0,5);
            this.drawClips();
        });
    }
    drawClips() {
        this.clipStatus.text=this.clips.length+' of 5   ·   In memory only';
        this.record.label=this.recordClips?'Pause history':'Enable history';
        this.clipInfo.text=this.clips.length+' saved'+(this.recordClips?' · On':'');
        this.clipRows.forEach((row,i)=>{
            row.visible=i<this.clips.length;
            if(row.visible) row.label=this.clips[i].replace(/\s+/g,' ').slice(0,72);
        });
        this.emptyClips.visible=!this.clips.length;
    }
    build() {
        const primaryInk='#f5f5f5', white='#fafafa', dim='#a6a6a6', secondaryInk='#f5f5f5';
        this.detailsChrome=this.put(new St.Widget({layout_manager:new Clutter.FixedLayout(),visible:false}),0,0,620,472);
        this.layer=this.detailsChrome;
        this.focus=this.label('',20,56,105,13,white);
        this.zone=this.label('',530,57,88,11,dim);
        this.views={}; this.tabs={};
        this.view='Home';
        ['Home','System','Developer','Activity','Clips','Jobs'].forEach((name,i)=>{
            this.tabs[name]=this.button(name,[125,184,252,342,412,468][i],49,[57,66,88,68,54,54][i],30,
                ()=>this.switchView(name),i?'flow-tab':'flow-selected');
            this.layer=null;
            const panel=this.put(new St.Widget({layout_manager:new Clutter.FixedLayout()}),0,0,620,472);
            panel.visible=i===0;
            this.views[name]=panel;
            this.layer=this.detailsChrome;
        });
        this.overview=this.views.System;
        this.tools=this.views.Developer;
        this.activity=this.views.Activity;
        this.layer=this.views.Home;
        const launch=cmd=>()=>Util.spawnCommandLine(cmd);
        const control=(i,title,detail,action)=>{
            const x=54+(i%3)*175, y=55+Math.floor(i/3)*80;
            const button=this.put(new St.Button({style_class:'flow-control'}),x,y,162,67);
            button.connect('clicked',action);
            this.put(new St.Bin({style:'background-color:#2a2a2a;border-radius:16px;'}),x+13,y+18,31,31);
            this.symbol(i,white,x+18.5,y+23.5,20);
            this.label(title,x+56,y+13,98,13,white,600);
            return this.label(detail,x+56,y+34,96,12,dim,400);
        };
        this.focusInfo=control(0,'Activity','Today',()=>this.switchView('Activity'));
        control(1,'Sound','Audio output',launch('cinnamon-settings sound'));
        this.homeBattery=control(2,'Battery','Power settings',launch('cinnamon-settings power'));
        this.homeBt=control(3,'Bluetooth','Devices',launch('blueman-manager'));
        control(4,'File shelf','Drag & drop',()=>this.openShelf());
        this.clipInfo=control(5,'Clipboard','',()=>this.switchView('Clips'));
        this.homeNet=control(6,'Network','Connections',launch('nm-connection-editor'));
        this.contestInfo=control(7,'LeetCode','Checking…',()=>{
            const suffix=this.contest?this.contest.slug+'/':'';
            Util.spawn(['xdg-open','https://leetcode.com/contest/'+suffix]);
        });
        control(8,'Settings','Cinnamon',launch('cinnamon-settings'));
        this.put(new St.Widget({style_class:'flow-control'}),54,295,512,56);
        this.symbol(9,'#f5f5f5',71,311,24);
        this.stripTitle=this.label('Focus session',110,302,135,13,white,600);
        this.stripDetail=this.label('25 minutes',110,323,135,12,dim,400);
        this.stripButton=this.button('Start',463,306,87,34,()=>this.toggleFocus(),'flow-start');
        this.button('Tools',381,306,70,34,()=>this.switchView('System'),'flow-tools');
        this.progress=this.put(new St.Widget({style:'background-color:#f5f5f5;border-radius:1px;'}),110,345,1,2);
        this.durationButton=this.button('25 min  ▾',261,306,108,34,()=>{
            this.durationMenu.visible=!this.durationMenu.visible;
            this.choices.forEach(([m,b])=>b.label=(m===this.minutes?'✓  ':'')+m+' min');
        },'flow-tools');
        this.durationMenu=this.put(new St.Widget({layout_manager:new Clutter.FixedLayout(),reactive:true,
            style:'background-color:#202020;border:1px solid #484848;border-radius:14px;',visible:false}),257,99,116,197);
        this.layer=this.durationMenu;
        this.choices=[15,25,30,45,60,90].map((m,i)=>[m,this.button(m+' min',6,6+i*31,104,29,()=>{
            this.minutes=m;
            this.durationMenu.visible=false;
            this.saveFocus();
            this.refresh();
        },'flow-tab')]);
        this.layer=this.views.Jobs;
        this.jobTitle=this.label('',34,104,432,14,white);
        this.button('Next  ›',500,95,88,34,()=>this.jobOffset=((this.jobOffset||0)+1)%Math.max(1,Math.ceil(this.jobs.length/5)));
        this.jobRows=Array.from({length:5},(_,i)=>this.label('',36,146+42*i,545,14,white));
        this.layer=this.views.Clips;
        this.clips=[];
        this.clipStatus=this.label('',22,101,175,12,dim);
        this.button('Save current',207,92,127,33,()=>this.readClip(true));
        this.record=this.button('',342,92,146,33,()=>{this.recordClips=!this.recordClips;this.drawClips();});
        this.button('Clear',496,92,104,33,()=>{this.clips=[];this.drawClips();});
        this.emptyClips=this.label('Save copied text here or enable history to capture it automatically.',67,216,518,14,dim);
        this.clipRows=Array.from({length:5},(_,i)=>this.button('',20,134+i*45,580,40,()=>{
            St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD,this.clips[i]);
            this.clipStatus.text='Copied to clipboard';
        }));
        this.drawClips();
        this.layer=this.overview;
        const tile=(x,y,w,h,fn)=>{
            let a=this.put(new St.Button({style_class:'flow-tile',reactive:!!fn}),x,y,w,h);
            if(fn) a.connect('clicked',fn);
        };
        const field=(key,x,y,w,size=14,color=white)=>this.fields[key]=this.label('…',x,y,w,size,color);
        const monitor=launch('gnome-system-monitor');
        tile(20,96,277,122,monitor);
        this.label('PROCESSOR',36,108,145,10,primaryInk);
        field('temp',226,107,58,12,dim);
        field('cpu',35,123,230,30);
        this.bars=Array.from({length:35},(_,i)=>this.put(new St.Widget({
            style:'border-radius:2px;background-color:'+(i<26?'#f5f5f5':'#f5f5f5')+';'
        }),37+i*7,201,4,2));
        this.meters={};
        for(let [key,title,y,color] of [['ram','MEMORY',96,secondaryInk],['disk','STORAGE',161,'#f5f5f5']]) {
            tile(307,y,293,57,key==='ram'?monitor:launch('nemo'));
            this.label(title,322,y+11,87,10,color);
            field(key,410,y+8,177,14);
            this.put(new St.Widget({style:'background-color:#393939;border-radius:2px;'}),322,y+39,261,4);
            this.meters[key]=this.put(new St.Widget({style:'background-color:'+color+';border-radius:2px;'}),322,y+39,1,4);
        }
        const card=(key,title,x,y,w,action,color=dim)=>{
            tile(x,y,w,60,action);
            this.label(title,x+14,y+9,w-26,10,color);
            field(key,x+14,y+26,w-26);
        };
        card('network','NETWORK',20,228,211,launch('nm-connection-editor'));
        card('traffic','DOWNLOAD    /    UPLOAD',241,228,359,null,secondaryInk);
        card('bt','BLUETOOTH',20,298,202,launch('blueman-manager'));
        card('battery','LAPTOP',232,298,158,launch('cinnamon-settings power'));
        card('agents','AGENT PROCESSES',400,298,200,monitor,primaryInk);
        this.layer=this.tools;
        this.portIndex=this.repoIndex=0;
        card('ip','LOCAL IPv4   ·   COPY',20,96,186,()=>this.copy(this.ip),secondaryInk);
        card('uptime','UPTIME',216,96,142,null);
        card('top','LARGEST PROCESS  /  RSS',368,96,232,monitor);
        tile(20,166,580,77);
        this.label('GIT   /   LOCAL WORKTREES',35,177,283,10,primaryInk);
        field('repo',35,196,453,16);
        this.button('Next  ›',499,184,85,39,()=>{this.repoIndex++;this.renderDev();});
        tile(20,253,580,105);
        this.label('YOUR TCP LISTENERS   ·   CLICK TO COPY PORT',35,265,397,10,secondaryInk);
        this.button('More  ›',500,260,83,27,()=>{this.portIndex++;this.renderDev();});
        this.ports=[0,1,2].map(i=>this.button('—',35+i*185,297,176,44,()=>this.copy(this.shown[i]?.[0])));
        this.shown=[];
        this.containerIndex=0;
        this.layer=this.activity;
        this.week=false;
        this.todayButton=this.button('Today',20,94,89,29,()=>{this.week=false;this.drawActivity();},'flow-selected');
        this.weekButton=this.button('7 days',111,94,89,29,()=>{this.week=true;this.drawActivity();},'flow-tab');
        this.tracker=this.label('Reading ActivityWatch…',222,101,368,11,dim);
        const stat=(title,x,color)=>{
            tile(x,133,186,68);
            this.label(title,x+14,143,161,10,color);
            return this.label('—',x+14,158,161,22,white);
        };
        this.activeTime=stat('ACTIVE TIME',20,primaryInk);
        this.devTime=stat('DEV TOOLS',217,secondaryInk);
        this.share=stat('DEV SHARE',414,'#f5f5f5');
        tile(20,211,276,147);
        tile(306,211,294,147);
        this.chartTitle=this.label('ACTIVE BY HOUR',34,224,245,10,primaryInk);
        this.label('MOST USED',320,224,253,10,secondaryInk);
        this.hist=Array.from({length:24},()=>this.put(new St.Widget({style:'background-color:#f5f5f5;border-radius:3px;'}),34,317,7,2));
        this.ticks=Array.from({length:7},()=>this.label('',34,329,34,10,dim));
        this.rank=[0,1,2].map(i=>{
            let y=246+i*35;
            let name=this.label('',320,y,172,12,white);
            let total=this.label('',499,y,88,12,dim);
            this.put(new St.Widget({style:'background-color:#383838;border-radius:2px;'}),320,y+21,260,3);
            let bar=this.put(new St.Widget({style:'background-color:#f5f5f5;border-radius:2px;'}),320,y+21,1,3);
            return {name,total,bar};
        });
        this.layer=this.detailsChrome;
        this.notice=this.label('',22,370,577,12,white);
        this.hint=this.label('',22,390,577,11,dim);
        this.button('Search',20,417,98,36,()=>this.launchSearch());
        this.zed=this.button('Zed',126,417,71,36,()=>this.launchZed());
        this.button('Terminal',205,417,103,36,launch('x-terminal-emulator'));
        this.beast=this.button('Beast  ·  …',450,417,150,36,()=>this.power(true));
        this.layer=this.tools;
        this.label('DOCKER',22,368,110,10,dim);
        this.dockerLabel=this.button('Checking…',20,383,291,28,()=>{this.containerIndex++;this.dockerText();});
        this.label('GITHUB ACTIONS  ·  HEAD',332,368,241,10,dim);
        this.ciLabel=this.label('No repository',333,386,255,13,white);
        this.layer=this.detailsChrome;
        this.pomo=this.button('Focus  25m',316,417,126,36,()=>this.toggleFocus());
        this.buildPalette();
        this.usageTip=new St.Label({visible:false,reactive:false,style:'background-color:#202020;color:#fafafa;border:1px solid #454545;border-radius:12px;padding:9px 16px;font-size:13px;font-weight:600;'});
        this.root.add_child(this.usageTip);
        this.jobBand=new St.Button({visible:false,style:'font-size:11px;color:#dddddd;'});
        this.jobBand.connect('clicked',()=>{this.closePalette();this.switchView('Jobs');});
        this.root.add_child(this.jobBand);
        this.jobTrack=new St.Widget({visible:false,layout_manager:new Clutter.FixedLayout(),style:'background-color:#363636;border-radius:2px;'});
        this.jobFill=new St.Widget({style:'background-color:white;border-radius:2px;'});
        this.jobTrack.add_child(this.jobFill);
        this.root.add_child(this.jobTrack);
    }
    loadFocus() {
        this.minutes=25;
        this.streak=0;
        this.end=0;
        this.lastDay=0;
        this.stateFile=GLib.get_user_data_dir()+'/flow/focus.json';
        try {
            const state=JSON.parse(imports.byteArray.toString(GLib.file_get_contents(this.stateFile)[1]));
            if([15,25,30,45,60,90].includes(state.minutes)) this.minutes=state.minutes;
            if(Number.isInteger(state.lastDay)) this.lastDay=state.lastDay;
            if(Number.isInteger(state.streak)) this.streak=state.streak;
            if(Number.isFinite(state.end) && state.end>0) this.end=state.end;
            this.alerted=state.alerted;
        } catch (_) {}
    }
    saveFocus() {
        try {
            GLib.mkdir_with_parents(GLib.get_user_data_dir()+'/flow',448);
            const {minutes,streak,lastDay,end,alerted}=this;
            GLib.file_set_contents(this.stateFile,JSON.stringify({minutes,streak,lastDay,end,alerted}));
        } catch (err) {global.logError(err);}
    }
    dayIndex(ms) {
        return Math.floor((ms+330*60000)/86400000);
    }
    focusTick(now) {
        if(this.end && now>=this.end) {
            const day=this.dayIndex(this.end);
            if(day!==this.lastDay) this.streak=day===this.lastDay+1?this.streak+1:1;
            this.lastDay=day;
            this.end=0;
            this.saveFocus();
            Main.notify('Flow',this.minutes+' minutes complete · '+this.streak+'-day streak');
        }
        const count=this.dayIndex(now)-this.lastDay>1?0:this.streak;
        this.stripTitle.text=this.end?'Deep focus':'Focus';
        this.stripDetail.text=count+'-day streak';
        this.durationButton.label=this.end?duration(Math.ceil((this.end-now)/1000)):this.minutes+' min  ▾';
        this.durationButton.reactive=!this.end;
        this.stripButton.label=this.end?'Stop':'Start';
        this.progress.visible=!!this.end;
        if(this.end) this.progress.set_width(Math.max(1,Math.round(125*this.s*(1-(this.end-now)/(this.minutes*60000)))));
        this.pomo.label=this.end?'Stop   '+duration(Math.ceil((this.end-now)/1000)):'Focus  '+this.minutes+'m';
    }
    toggleFocus() {
        this.durationMenu.visible=false;
        this.end=this.end?0:Date.now()+this.minutes*60000;
        this.saveFocus();
        this.refresh();
    }
    updateContests() {
        const now=Math.floor(Date.now()/1000);
        if(!this.contestJob && now>=(this.nextCheck||0)) {
            this.nextCheck=now+900;
            this.contestJob=Util.spawnCommandLineAsyncIO('',out=>{
                this.contestJob=null;
                if(this.dead) return;
                try {
                    const data=JSON.parse(out);
                    this.events=data.events;
                    this.cached=data.cached;
                } catch (_) {this.cached=true;}
                if(this.cached) this.nextCheck=Math.floor(Date.now()/1000)+300;
            },{argv:['/usr/bin/timeout','23','/usr/bin/python3',path+'/contests.py']});
        }
        const event=(this.events||[]).find(e=>e.start+e.duration>now);
        this.contest=event;
        if(!event) {
            this.contestInfo.text=this.contestJob?'Checking…':'View schedule';
            return;
        }
        const left=event.start-now;
        const when=GLib.DateTime.new_from_unix_utc(event.start).to_timezone(indiaZone).format('%a %d · %I:%M %p');
        this.contestInfo.text=(this.cached?'~ ':'')+(left<=0?'Live now':left<=3600?'In '+Math.ceil(left/60)+' min':when);
        if(!this.cached && left>0 && left<=1800 && this.alerted!==event.slug+event.start) {
            this.alerted=event.slug+event.start;
            this.saveFocus();
            Main.notify('LeetCode',event.title+' · '+when+' · Starts in '+Math.ceil(left/60)+' min');
        }
    }
    buildPalette() {
        this.layer=null;
        this.palette=this.put(new St.Widget({layout_manager:new Clutter.FixedLayout(),visible:false,
            reactive:true,style:'background-color:#000000;'}),0,44,620,320);
        this.layer=this.palette;
        this.query=this.put(new St.Entry({hint_text:'Search apps, commands and copied text',style_class:'flow-query'}),55,8,454,42);
        this.button('×',515,8,48,42,()=>this.closePalette());
        this.results=Array.from({length:5},(_,i)=>this.button('',55,61+i*43,508,39,()=>this.choose(this.results[i].resultIndex)));
        this.label('↑ ↓   Select        Enter   Run        Esc   Close',66,286,484,12,'#ababab');
        this.palette.connect('key-press-event',(_,event)=>{
            if(event.get_key_symbol()!==Clutter.KEY_Escape)return false;
            this.closePalette();return true;
        });
        this.query.clutter_text.connect('text-changed',()=>{this.selection=0;this.filterPalette();});
        this.query.clutter_text.connect('key-press-event',(_,e)=>{
            const k=e.get_key_symbol();
            if(k===Clutter.KEY_Escape)this.closePalette();
            else if(k===Clutter.KEY_Return||k===Clutter.KEY_KP_Enter)this.choose(this.selection);
            else if(k===Clutter.KEY_Down||k===Clutter.KEY_Up){
                this.selection=(this.selection+(k===Clutter.KEY_Down?1:-1)+this.matches.length)%Math.max(1,this.matches.length);
                this.filterPalette();
            } else return false;
            return true;
        });
        this.layer=null;
    }
    showPalette() {
        if(this.palette.visible){this.closePalette();return;}
        if(!Main.pushModal(this.root))return;
        try {
        this.palette.visible=true;
        this.switchView('Home');
        this.views.Home.visible=false;
        this.selection=0;
        this.apps=imports.gi.Gio.AppInfo.get_all().filter(a=>a.should_show()).map(a=>[a.get_display_name(),()=>a.launch([],null),'App']);
        this.query.clutter_text.set_text('');
        this.filterPalette();
        this.hover();
        global.stage.set_key_focus(this.query.clutter_text);
        } catch(error) {this.closePalette();global.logError(error);}
    }
    closePalette() {
        if(!this.palette.visible)return;
        this.palette.visible=false;
        Main.popModal(this.root);
        this.views.Home.visible=true;
        this.query.clutter_text.set_text('');
        this.apps=[];
        this.matches=[];
        for(let row of this.results)row.label='';
    }
    filterPalette() {
        if(!this.palette.visible)return;
        const q=this.query.clutter_text.get_text().trim().toLowerCase();
        const commands=[
            ['Search files and apps',()=>this.launchSearch()],
            ['Clipboard history',()=>this.switchView('Clips')],
            ['Developer · Git, Docker and CI',()=>this.switchView('Developer')],
            ['Downloads and jobs',()=>this.switchView('Jobs')],
            ['Open file shelf',()=>this.openShelf()],
            ['System monitor',()=>this.switchView('System')],
            ['Activity',()=>this.switchView('Activity')],
            ['Terminal',()=>Util.spawnCommandLine('x-terminal-emulator')],
            [this.end?'Stop focus':'Start focus',()=>this.toggleFocus()],
            ...this.clips.map(value=>[value.replace(/\s+/g,' '),()=>St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD,value),'Copy']),
            ...(this.apps||[])];
        this.matches=commands.filter(([name])=>name.toLowerCase().includes(q));
        if(q)this.matches.sort((a,b)=>Number(b[0].toLowerCase().startsWith(q))-Number(a[0].toLowerCase().startsWith(q)));
        const start=Math.max(0,this.selection-4);
        this.results.forEach((b,i)=>{
            const item=this.matches[start+i];
            b.label=item?((item[2]||'Flow')+'     '+item[0].slice(0,55)):i===0?'No matches':'';
            b.visible=!!item||i===0;
            b.style_class=start+i===this.selection?'flow-selected':'flow-action';
            b.resultIndex=start+i;
        });
    }
    choose(index) {
        const item=this.matches[index];
        if(!item)return;
        this.closePalette();
        try {item[1]();} catch(e){Main.notify('Flow','Unable to open selection');}
    }
    readJobs() {
        if(this.jobsProcess || Date.now()<(this.nextJobs||0))return;
        this.nextJobs=Date.now()+3000;
        this.jobsProcess=Util.spawnCommandLineAsyncIO('',out=>{
            this.jobsProcess=null;
            if(this.dead)return;
            try {
                const report=JSON.parse(out);
                this.background=report.jobs;
                if(report.failure && report.failure!==this.lastFailure && Date.now()-report.failure<10000){
                    this.lastFailure=report.failure;
                    this.pipFailure();
                }
            } catch(e){this.background=[];}
        },{argv:['/usr/bin/timeout','5','/usr/bin/python3',path+'/jobs.py','--report']});
    }
    trackJobs(apps) {
        this.readJobs();
        const jobs=[];
        for(const app of apps){
            const pct=Math.max(0,...app.get_windows().map(w=>Number(w.progress)||0));
            if(pct>0 && pct<=100)jobs.push({name:app.get_name(),pct});
        }
        jobs.push(...(this.background||[]));
        this.jobs=jobs;
        this.jobBand.visible=!!jobs.length;
        const format=j=>{
            const elapsed=j.start?duration(Math.max(0,Math.floor(Date.now()/1000-j.start))):'';
            return [j.name.slice(0,34),j.detail,j.pct!=null?Math.floor(j.pct)+'%':elapsed].filter(Boolean).join('   ·   ');
        };
        if(jobs.length){
            const first=jobs[0];
            this.jobBand.label=format(first)+(jobs.length>1?'   +'+(jobs.length-1):'');
        }
        this.jobOffset=Math.min(this.jobOffset||0,Math.max(0,Math.ceil(jobs.length/5)-1));
        this.jobTitle.text=jobs.length?jobs.length+' active   ·   Page '+(this.jobOffset+1):'No active downloads or jobs';
        this.jobRows.forEach((b,i)=>{
            const job=jobs[this.jobOffset*5+i];
            b.text=job?format(job):'';
        });
    }
    drawJobBar() {
        const job=this.jobs?.[0];
        this.jobTrack.visible=!!job;
        if(!job)return;
        const w=this.root.width-52*this.s;
        const fraction=job.pct==null ? .23 : job.pct/100;
        const x=job.pct==null?(1+Math.sin(Date.now()/440))*.5*(1-fraction)*w:0;
        this.jobTrack.set_position(26*this.s,(this.root.height-8*this.s));
        this.jobTrack.set_size(w,3*this.s);
        this.jobFill.set_position(Math.round(x),0);
        this.jobFill.set_size(Math.max(1,Math.round(w*fraction)),3*this.s);
    }
    devExtras(repo) {
        const now=Date.now();
        if(!this.dev)return;
        if(!this.dockerJob && now>=(this.dockerAt||0)){
            this.dockerAt=now+10000;
            this.dockerJob=Util.spawnCommandLineAsyncIO('',out=>{
                this.dockerJob=null;
                if(this.dead)return;
                try {this.containers=JSON.parse(out);} catch(e){this.containers=null;}
                this.dockerText();
            },{argv:['/usr/bin/python3',path+'/devstatus.py','docker']});
        }
        const key=repo?repo.root+'@'+repo.ref:'';
        if(key!==this.ciKey){
            this.ciKey=key;this.ciAt=0;
            this.ciLabel.text=key?'Checking…':'No repository';
        }
        if(!key||this.ciJob||now<this.ciAt)return;
        this.ciAt=now+60000;
        this.ciJob=Util.spawnCommandLineAsyncIO('',out=>{
            this.ciJob=null;
            if(!this.dead && this.ciKey===key){
                const status=out.trim()||'Unavailable';
                this.ciLabel.text=status;
                if(!this.failedChecks)this.failedChecks=new Set();
                if(status==='Failed' && !this.failedChecks.has(key)){
                    this.failedChecks.add(key);
                    this.pipFailure();
                } else if(status==='Passed'||status==='Running')this.failedChecks.delete(key);
            }
        },{argv:['/usr/bin/timeout','10','/usr/bin/python3',path+'/devstatus.py',repo.root]});
    }
    dockerText() {
        const c=this.containers;
        this.dockerLabel.label=!c?'Unavailable':!c.length?'None running':c.length+' running · '+c[this.containerIndex%c.length];
    }
    setupShortcuts() {
        this.shortcuts=[];
        let manager=Main.keybindingManager;
        if(!manager) return;
        for(let [id,combo,action] of [
            ['flow-palette','<Super>k',()=>this.showPalette()],
            ['flow-search-left','Super_L',()=>this.launchSearch()],
            ['flow-search-right','Super_R',()=>this.launchSearch()],
            ['flow-zed','<Super><Shift>z',()=>this.launchZed()],
            ['flow-beast','<Super><Shift>b',()=>this.power(true)]
        ]) {
            if(id.startsWith('flow-search-') && !GLib.find_program_in_path('flow-search'))continue;
            if(manager.addHotKey(id,combo,action)) this.shortcuts.push(id);
            else Main.notify('Flow','Shortcut already in use: '+combo);
        }
    }
    launchSearch() {
        const search=GLib.find_program_in_path('flow-search');
        if(search)Util.spawn([search]);
        else this.showPalette();
    }
    launchZed() {
        const editor=GLib.find_program_in_path('zed');
        if(editor)Util.spawn([editor]);
        else Main.notify('Flow','Zed is not installed or is missing from PATH.');
    }
    power(toggle=false) {
        if(this.powerJob) {
            if(toggle&&!this.changingPower) this.pendingPower=true;
            return;
        }
        if(!toggle&&Date.now()<(this.nextPower||0)) return;
        this.changingPower=toggle;
        this.nextPower=Date.now()+5000;
        if(toggle) this.beast.label='Switching…';
        this.powerJob=Util.spawnCommandLineAsyncIO('',(out,err)=>{
            this.powerJob=null;
            if(this.dead) return;
            let data;
            try {data=JSON.parse(out);} catch(e) {data={error:'Power service did not respond.'};}
            let on=data.profile==='performance';
            this.beast.style_class=on?'flow-boost':'flow-action';
            this.beast.label=data.error?'Beast  ·  Retry':!data.supported?'Unavailable':
                on?(data.limited?'Beast  ·  Limited':'Beast  ·  ON'):'Beast  ·  OFF';
            if(toggle) Main.notify('Flow  ·  Power',data.error||
                (on?(data.limited?'Performance limited: '+data.limited:'Performance enabled'):'Restored '+data.profile));
            if(this.pendingPower) {this.pendingPower=false;this.power(true);}
        },{argv:['/usr/bin/timeout','8',path+'/beast',toggle?'toggle':'status','--json']});
    }
    readActivity() {
        if(this.activityJob||Date.now()<(this.nextRead||0)) return;
        this.nextRead=Date.now()+15000;
        this.activityJob=Util.spawnCommandLineAsyncIO('',(out,err,code)=>{
            this.activityJob=null;
            if(this.dead) return;
            try {this.stats=JSON.parse(out);} catch(e) {this.stats=null;}
            this.drawActivity();
        },{argv:['/usr/bin/timeout','5','/usr/bin/python3',path+'/activity.py']});
    }
    drawActivity() {
        const week=this.week, stats=this.stats;
        this.todayButton.style_class=week?'flow-tab':'flow-selected';
        this.weekButton.style_class=week?'flow-selected':'flow-tab';
        const d=stats&&(week?stats.week:stats.today);
        const fmt=t=>t>0&&t<60?'<1m':(t>=3600?Math.floor(t/3600)+'h ':'')+Math.floor(t/60)%60+'m';
        this.tracker.text=!stats?'ActivityWatch unavailable':!stats.latest?'No activity recorded this week':
            Date.now()/1000-stats.latest>180?'ActivityWatch  ·  Last update '+fmt(Date.now()/1000-stats.latest)+' ago':'ActivityWatch  ·  Away time excluded';
        this.activeTime.text=d?fmt(d.active):'—';
        this.devTime.text=d?fmt(d.dev):'—';
        this.share.text=d&&d.active?Math.round(100*d.dev/d.active)+'%':'—';
        this.chartTitle.text=week?'ACTIVE BY DAY':'ACTIVE BY HOUR';
        let bars=d?d.bars:[], peak=week?Math.max(3600,...bars):3600;
        this.hist.forEach((bar,i)=>{
            bar.visible=i<bars.length;
            if(!bar.visible) return;
            let h=Math.max(2,Math.round(74*bars[i]/peak));
            bar.opacity=bars[i]>0?255:45;
            bar.set_position((week?39+i*35:36+i*10)*this.s,(319-h)*this.s);
            bar.set_size((week?24:7)*this.s,h*this.s);
        });
        this.ticks.forEach((tick,i)=>{
            tick.text=week?(stats?stats.days[i]:''):['00','06','12','18','24','',''][i];
            tick.set_position((week?36+i*35:34+i*58)*this.s,328*this.s);
        });
        this.rank.forEach(({name,total,bar},i)=>{
            let pair=d&&d.apps[i];
            name.text=pair?({'com.microsoft.VSCode':'VS Code','Brave-browser-nightly':'Brave Nightly'}[pair[0]]||pair[0]):i===0?'No app data':'';
            total.text=pair?fmt(pair[1]):'';
            bar.visible=!!pair;
            if(pair) bar.set_size(Math.max(1,Math.round(260*this.s*pair[1]/d.active)),3*this.s);
        });
    }
    renderDev() {
        let d=this.details;
        if(!d) return;
        let f=this.fields;
        this.ip=d.ip;
        f.ip.text=d.ip||'Unavailable';
        f.uptime.text=Math.floor(d.uptime/60)+'h  '+d.uptime%60+'m';
        f.top.text=d.top;
        const repo=d.repos[this.repoIndex%Math.max(1,d.repos.length)];
        f.repo.text=repo?.label||'No project detected';
        this.devExtras(repo);
        let offset=3*(this.portIndex%Math.max(1,Math.ceil(d.ports.length/3)));
        this.shown=d.ports.slice(offset,offset+3);
        this.ports.forEach((b,i)=>{
            let item=this.shown[i];
            b.label=item?':'+item[0]+'   '+item[1].slice(0,12):i===0?'None detected':'—';
            b.reactive=!!item;
        });
    }
    clearUsageHover() {
        if(this.usageDelay) Loop.source_remove(this.usageDelay);
        this.usageDelay=0;
        this.hoverApp=null;
        this.usageTip.visible=false;
        this.preview=null;
        this.focus.text=this.current||'Desktop';
    }
    beginUsageHover(app) {
        this.clearUsageHover();
        this.hoverApp=app;
        this.preview=app.get_name();
        this.focus.text=this.preview;
        this.nextUsage=0;
        this.usageDelay=Loop.timeout_add(3000,()=>{
            this.usageDelay=0;
            if(!this.dead && this.hoverApp===app){
                this.usageTip.visible=true;
                this.renderUsage();
            }
            return false;
        });
    }
    renderUsage() {
        if(!this.usageTip.visible || !this.hoverApp)return;
        const data=this.appUsage?.get(this.hoverApp);
        const name=this.hoverApp.get_name().slice(0,25);
        const ram=data && data.rss>=1073741824 ? (data.rss/1073741824).toFixed(2)+' GiB' :
            Math.round((data?.rss||0)/1048576)+' MiB';
        this.usageTip.text=name+'     ·     '+(data?
            'CPU  '+data.cpu.toFixed(1)+'%      RAM  '+ram:'Usage unavailable');
        const width=Math.min(this.root.width-32*this.s,this.usageTip.get_preferred_width(-1)[1]);
        this.usageTip.set_size(width,40*this.s);
        this.usageTip.set_position(Math.round((this.root.width-width)/2),44*this.s);
    }
    updateBusiest(apps) {
        if(this.usageJob || GLib.get_monotonic_time() < (this.nextUsage || 0)) return;
        this.nextUsage=GLib.get_monotonic_time()+(this.hoverApp?1000000:5000000);
        const groups=apps.map(app=>app.get_windows().map(w=>w.get_pid()));
        this.usageJob=Util.spawnCommandLineAsyncIO('',(out,err,code)=>{
            this.usageJob=null;
            if(this.dead) return;
            let report={};
            try {if(code===0)report=JSON.parse(out);} catch(_) {}
            this.appUsage=new Map(apps.map((app,i)=>[app,report.stats?.[i]]));
            this.busiest=apps[report.busiest];
            this.renderUsage();
            for(const [app,dot] of this.dots) dot.visible=app===this.busiest;
        },{argv:['/usr/bin/timeout','4','/usr/bin/python3',path+'/busiest.py',JSON.stringify(groups),'--stats']});
    }
    refresh() {
        let apps=Cinnamon.AppSystem.get_default().get_running().filter(a=>a.get_windows().some(w=>!w.skip_taskbar));
        let focus=apps.find(a=>a.get_windows().includes(global.display.focus_window));
        let timers=applets('cinnamon-timer@jake1164').filter(a=>a.state==='running')
            .map(a=>duration(a.timerDuration)).join('  ');
        this.focusTick(Date.now());
        this.updateContests();
        if(this.end) timers=(timers+'  '+this.durationButton.label).trim();
        const local=GLib.DateTime.new_now(indiaZone);
        this.focusInfo.text=local.format('%d %b %Y');
        if(timers.length>19) timers='… '+timers.trim().split(/\s+/).slice(-1)[0];
        let capacity=Math.max(1,Math.floor((205-(timers?timers.length*10+30:0))/37));
        this.pages=Math.max(1,Math.ceil(apps.length/capacity));
        this.page%=this.pages;
        let visible=apps.slice(this.page*capacity,(this.page+1)*capacity);
        let key=JSON.stringify([visible.map(a=>a.get_id()||a.get_name()),visible.indexOf(focus),!!timers]);
        if(key!==this.key) {
            this.key=key;
            this.clearUsageHover();
            this.row.destroy_all_children();
            if(!visible.length&&!timers) {
                const handle=new St.Button({style_class:'flow-handle',reactive:true});
                handle.set_size(54*this.s,28*this.s);
                const line=new St.Widget({style:'background-color:#f5f5f5;border-radius:2px;'});
                line.set_size(40*this.s,4*this.s);
                const center=new St.Bin({child:line,x_align:St.Align.MIDDLE,y_align:St.Align.MIDDLE});
                handle.set_child(center);
                handle.connect('clicked',()=>this.launchSearch());
                this.row.add_child(handle);
            }
            this.dots=new Map();
            for(let app of visible) {
                const icon=app.create_icon_texture(20);
                icon.opacity=app===focus?255:145;
                if(app!==focus) icon.add_effect(new Clutter.DesaturateEffect({factor:1}));
                const stack=new St.Widget({layout_manager:new Clutter.FixedLayout()});
                stack.set_size(20*this.s,20*this.s);
                stack.add_child(icon);
                const dot=new St.Widget({style:'background-color:#ff454f;border-radius:4px;border:1px solid #1a1a1a;'});
                dot.set_size(8*this.s,8*this.s);
                dot.set_position(13*this.s,-1*this.s);
                stack.add_child(dot);
                dot.visible=app===this.busiest;
                this.dots.set(app,dot);
                let b=new St.Button({style_class:'flow-icon',child:stack});
                b.connect('clicked',()=>{
                    let windows=app.get_windows().filter(w=>!w.skip_taskbar);
                    let target=windows.find(w=>w!==global.display.focus_window)||windows[0];
                    if(target) Main.activateWindow(target);
                });
                b.track_hover=true;
                b.connect('notify::hover',()=>{
                    if(b.hover)this.beginUsageHover(app);
                    else if(this.hoverApp===app)this.clearUsageHover();
                });
                this.row.add_child(b);
            }
            this.timer=new St.Label({style:'padding:4px 6px;color:#f5f5f5;font-size:14px;font-weight:bold;'});
            if(timers) this.row.add_child(this.timer);
            else this.timer.destroy();
            this.clock=new St.Label({style:'padding:5px 7px 5px 11px;color:#fafafa;font-size:13px;font-weight:600;'});
            this.row.add_child(this.clock);
            this.batteryLabel=new St.Label({style_class:'flow-charge'});
            this.row.add_child(this.batteryLabel);
            this.addPip();
            this.preview=null;
        }
        this.trackJobs(apps);
        if(apps.length) this.updateBusiest(apps);
        if(!this.nextBatteryRead || GLib.get_monotonic_time()>=this.nextBatteryRead) {
            this.batteryText=batterySummary();
            this.nextBatteryRead=GLib.get_monotonic_time()+5*1000000;
        }
        this.batteryLabel.text=this.batteryText;
        const low=/^(?:[0-9]|1[0-5])%$/.test(this.batteryText);
        this.batteryLabel.style_class=low?'flow-charge-low':'flow-charge';
        if(timers) this.timer.text=timers;
        this.current=focus?focus.get_name():'Desktop';
        this.focus.text=this.preview||this.current;
        this.clock.text=local.format('%a %d %b  ·  %I:%M %p');
        this.zone.text=local.format('%Y  ·  %Z');
        let tray=applets('notifications@cinnamon.org')[0];
        let notes=tray&&tray.notifications;
        this.notice.text=!notes?'Notifications unavailable':notes.length?
            '●  '+notes.length+'   '+String(notes[notes.length-1].title||'New notification').replace(/\s+/g,' '):'No pending notifications';
        this.hint.text=Date.now()<this.until?this.feedback:apps.length+' apps   ·   '+(this.pages>1?'Scroll for more apps':this.dev?'Projects from local processes':'Click an icon to cycle windows');
        if(this.view==='Clips') {
            this.notice.text='Click an entry to copy it. Clear removes saved entries only.';
            this.hint.text='History can include passwords and private text. Pause before copying sensitive information.';
        } else if(this.view==='Home' && Date.now()>=(this.until||0)) {
            this.hint.text='Drag files to the notch to open the shelf';
        }
        if(this.tracking) {
            this.notice.text='Dev tools include editors and terminals';
            this.hint.text='App usage only   ·   Stored locally';
        }
        this.notice.visible=this.hint.visible=!this.dev;
        this.small=Math.max(this.jobs.length?390:144,this.row.get_preferred_width(-1)[1]/this.s+44);
        this.place();
    }
    place() {
        let m=Main.layoutManager.primaryMonitor, s=this.s;
        const home=this.view==='Home';
        const width=home?560:620;
        let w=Math.round((this.small+(width-this.small)*this.p)*s);
        let h=Math.round((44+(home?325:428)*this.p)*s);
        const jobHeight=this.jobs?.length?32*s:0;
        this.root.set_size(w,h+jobHeight);
        this.jobBand.set_position(20*s,h-3*s);
        this.jobBand.set_size(w-40*s,24*s);
        this.drawJobBar();
        this.root.set_position(Math.round(m.x+(m.width-w)/2),m.y);
        const rowWidth=this.row.get_preferred_width(-1)[1];
        const extra=Math.max(0,w-rowWidth-44*s);
        this.row.set_position(Math.round((w-rowWidth-extra)/2),8*s);
        this.clock.translation_x=Math.round(extra);
        this.batteryLabel.translation_x=Math.round(extra);
        this.pipButton.translation_x=Math.round(extra);
        this.body.set_position(Math.round((w-620*s)/2),Math.round((this.p-1)*24*s));
        const fade=Math.max(0,Math.min(1,(this.p-.38)/.62));
        this.body.opacity=Math.round(255*fade*fade*(3-2*fade));
        this.body.visible=fade>0;
    }
    hover() {
        let [x,y]=global.get_pointer(), r=this.root, margin=(this.open?30:16)*this.s;
        let near=x>=r.x-margin && x<=r.x+r.width+margin && y>=r.y && y<=r.y+r.height+margin;
        if(this.dragging && !this.palette.visible && near && y<=r.y+r.height) this.openShelf();
        if(this.palette.visible||Date.now()<(this.holdUntil||0))near=true;
        if(this.shelfJob && !this.palette.visible) near=false;
        if(near) this.leave=0;
        else if(++this.leave<4) return;
        if(near===!!this.open) return;
        this.open=near;
        if(!near) this.durationMenu.visible=false;
        if(near) {this.history=[];this.sample();}
        if(this.frame) return;
        let previous=GLib.get_monotonic_time();
        this.frame=Loop.timeout_add(16,()=>{
            let target=this.open?1:0;
            const now=GLib.get_monotonic_time();
            const dt=Math.min(.06,(now-previous)/1e6);
            previous=now;
            // Critically damped spring keeps its velocity when the pointer reverses.
            const omega=target?24:30;
            const offset=this.p-target, speed=this.velocity+omega*offset;
            const decay=Math.exp(-omega*dt);
            this.p=Math.max(0,Math.min(1,target+(offset+speed*dt)*decay));
            this.velocity=(this.velocity-omega*speed*dt)*decay;
            const done=Math.abs(target-this.p)<.002 && Math.abs(this.velocity)<.06;
            if(done) {this.p=target;this.velocity=0;this.frame=0;
                if(!target && this.view!=='Home') this.switchView('Home');
            }
            this.place();
            return !done;
        });
    }
    sample() {
        this.power();
        if(this.tracking) {this.readActivity();return;}
        if(this.job) return;
        this.job=Util.spawnCommandLineAsyncIO('',(out,err,code)=>{
            this.job=null;
            if(this.dead) return;
            let d;
            try { d=JSON.parse(out); } catch(e) {
                for(let field of Object.values(this.fields)) field.text='—';
                return;
            }
            let f=this.fields, old=this.last;
            this.last=d;
            if(d.ports) {this.details=d;this.renderDev();}
            this.history.push(d.cpu);
            this.history=this.history.slice(-35);
            this.bars.forEach((bar,i)=>{
                let v=this.history[i+this.history.length-35]||0;
                let h=Math.round(2+v*.34);
                bar.set_size(4*this.s,h*this.s);
                bar.set_position((37+i*7)*this.s,(203-h)*this.s);
            });
            for(let k of ['ram','disk']) this.meters[k].set_size(Math.max(1,Math.round(2.61*d[k]*this.s)),4*this.s);
            f.cpu.text=Math.round(d.cpu)+'%';
            this.homeNet.text=d.network;
            this.homeBt.text=d.bt;
            this.homeBattery.text=d.battery.replace(' · battery',' · Battery');
            f.temp.text=d.temp;
            f.ram.text=d.ram+'%  ·  '+d.used+' GiB';
            f.disk.text=d.disk+'%  ·  '+d.free+' GiB free';
            for(let k of ['battery','network','bt','agents']) f[k].text=d[k];
            let dt=old?d.time-old.time:0;
            f.traffic.text=dt>0&&dt<5?'↓ '+speed((d.rx-old.rx)/dt)+'     ↑ '+speed((d.tx-old.tx)/dt):'Measuring…';
        },{argv:['/usr/bin/timeout','5','/usr/bin/python3',path+'/pulse.py'].concat(this.dev?['--dev']:[])});
    }
    destroy() {
        if(this.palette?.visible)this.closePalette();
        this.dead=true;
        this.clearUsageHover();
        for(const task of [this.jobsProcess,this.dockerJob,this.ciJob])if(task)task.cancellable.cancel();
        if(this.contestJob) this.contestJob.cancellable.cancel();
        if(this.dragStart) Main.xdndHandler.disconnect(this.dragStart);
        if(this.dragEnd) Main.xdndHandler.disconnect(this.dragEnd);
        if(this.shelfJob) this.shelfJob.cancellable.cancel();
        if(this.usageJob) this.usageJob.cancellable.cancel();
        for(let id of this.shortcuts||[]) Main.keybindingManager.removeHotKey(id);
        if(this.powerJob) this.powerJob.cancellable.cancel();
        for(let id of [this.poll,this.tick,this.frame]) if(id) Loop.source_remove(id);
        if(this.activityJob) this.activityJob.cancellable.cancel();
        if(this.job) this.job.cancellable.cancel();
        Main.layoutManager.removeChrome(this.root);
        this.root.destroy();
    }
}
