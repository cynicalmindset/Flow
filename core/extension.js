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
function powerSnapshot(directory='/sys/class/power_supply') {
    const Gio=imports.gi.Gio;
    let entries,connected=false,charging=false;
    const batteries=[];
    try {
        entries=Gio.File.new_for_path(directory).enumerate_children(
            'standard::name',Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS,null);
        let entry;
        while((entry=entries.next_file(null))){
            const base=directory+'/'+entry.get_name()+'/';
            const read=key=>{
                try{return imports.byteArray.toString(GLib.file_get_contents(base+key)[1]).trim();}
                catch(_){return '';}
            };
            const type=read('type');
            if(read('scope')==='Device'||read('present')==='0')continue;
            if(/^(Mains|USB.*|Wireless)$/.test(type)&&read('online')==='1')connected=true;
            if(type!=='Battery')continue;
            const cap=read('capacity');
            if(!/^\d+$/.test(cap)||Number(cap)>100)continue;
            charging=charging||read('status')==='Charging';
            batteries.push({percent:Number(cap),full:Number(read('energy_full'))});
        }
    }catch(_){/* Some desktops have no power supplies. */}
    finally{if(entries)entries.close(null);}
    const weighted=batteries.every(b=>b.full>0);
    let total=0,amount=0;
    for(const b of batteries){
        const weight=weighted?b.full:1;
        total+=weight;amount+=b.percent*weight;
    }
    return {connected:connected||charging,charging,percent:total?Math.round(amount/total):null};
}
function cycleWindow(windows,focus) {
    if(!windows.includes(focus))return windows[0];
    const ordered=windows.slice().sort((a,b)=>a.get_stable_sequence()-b.get_stable_sequence());
    return ordered[(ordered.indexOf(focus)+1)%ordered.length];
}
function speed(bytes) {
    let n = Math.max(0,bytes)/1024;
    return n>=1024 ? (n/1024).toFixed(1)+' MiB/s' : Math.round(n)+' KiB/s';
}
function intervalStats(d,old) {
    const dt=old?d.time-old.time:0;
    let cpu=d.cpu, traffic='Measuring…',download=null,upload=null;
    if(dt>0 && dt<5) {
        const total=d.total-old.total, busy=d.busy-old.busy;
        if(total>0 && busy>=0 && busy<=total)
            cpu=100*busy/total;
        if(d.interfaces.length && JSON.stringify(d.interfaces)===JSON.stringify(old.interfaces)
            && d.rx>=old.rx && d.tx>=old.tx){
            download=(d.rx-old.rx)/dt;
            upload=(d.tx-old.tx)/dt;
            traffic='↓ '+speed(download)+'     ↑ '+speed(upload);
        }
    }
    return {cpu,download,upload,traffic:d.interfaces.length?traffic:'—'};
}
// Read only kernel counters on the existing one-second tick.
function compactCounters(read,time){
    const sample={time,cpu:null,interfaces:[],rx:0,tx:0};
    const ticks=read('/proc/stat').split('\n',1)[0].trim().split(/\s+/).slice(1,9).map(Number);
    if(ticks.length===8&&ticks.every(Number.isFinite)){
        sample.total=ticks.reduce((a,b)=>a+b,0);
        sample.busy=sample.total-ticks[3]-ticks[4];
    }
    const routes=read('/proc/net/route').trim().split('\n').map(line=>line.split(/\s+/))
        .filter(r=>r[1]==='00000000'&&(parseInt(r[3],16)&1)&&r[7]==='00000000')
        .sort((a,b)=>Number(a[6])-Number(b[6]));
    const primary=routes[0]?.[0];
    for(const line of read('/proc/net/dev').split('\n')){
        const [name,values]=line.trim().split(':');
        if(!values||name==='lo'||(primary&&name!==primary))continue;
        const fields=values.trim().split(/\s+/).map(Number);
        if(!Number.isFinite(fields[0])||!Number.isFinite(fields[8]))continue;
        sample.interfaces.push(name);
        sample.rx+=fields[0];
        sample.tx+=fields[8];
    }
    sample.interfaces.sort();
    return sample;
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
        c.arc(12,12,4.5,0,Math.PI*2);c.stroke();
        for(let i=0;i<8;i++){
            const a=i*Math.PI/4;
            line(12+Math.cos(a)*7.5,12+Math.sin(a)*7.5,12+Math.cos(a)*10,12+Math.sin(a)*10);
        }
        break;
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
        rect(2,4,20,16,3);c.stroke();
        for(const x of [6,10,14,18])line(x,8,x,11);
        line(8,20,8,16,16,16,16,20);break;
    case 9:
        c.moveTo(18,3);c.curveTo(1,3,0,24,18,21);c.curveTo(8,15,12,7,18,3);c.fill();
        line(18,8,18,14);line(15,11,21,11);break;
    }
}
function drawBuds(cr,charge) {
    cr.setSourceRGB(.16,.16,.17);
    cr.rectangle(0,7,1,14);cr.fill();
    cr.setLineWidth(1.5);
    cr.arc(18,14,9,0,2*Math.PI);cr.stroke();
    cr.setSourceRGB(.94,.94,.94);
    if(charge!=null){
        cr.arc(18,14,9,-Math.PI/2,Math.PI*(charge/50-.5));cr.stroke();
    }
    for(const side of [-1,1]){
        cr.arc(18+side*3,12,2.1,0,2*Math.PI);cr.fill();
        cr.rectangle(17+side*4,12,2,6);cr.fill();
    }
}

function paintQuotaRing(cr,left) {
    const tau=Math.PI*2;
    cr.setLineWidth(2);
    cr.setLineCap(1);
    cr.setSourceRGB(.25,.25,.25);
    cr.arc(13,13,11,0,tau);cr.stroke();
    if(left==null)return;
    if(left<=10)cr.setSourceRGB(1,.32,.32);
    else cr.setSourceRGB(.94,.94,.94);
    cr.arc(13,13,11,-Math.PI/2,-Math.PI/2+tau*Math.max(.01,Math.min(1,left/100)));
    cr.stroke();
}

function paintProgress(cr,percent,now) {
    const circle=Math.PI*2;
    const start=-Math.PI/2+(percent==null?(now%1400)/1400*circle:0);
    cr.setLineCap(1);
    cr.setLineWidth(2.5);
    cr.setSourceRGB(.22,.21,.21);
    cr.arc(14,14,10.5,0,circle);cr.stroke();
    cr.setSourceRGB(.96,.96,.96);
    const fraction=percent==null ? .29:Math.max(0,Math.min(100,percent))/100;
    if(fraction>0){cr.arc(14,14,10.5,start,start+fraction*circle);cr.stroke();}
    cr.setLineWidth(1.5);
    cr.moveTo(14,9.5);cr.lineTo(14,18);cr.stroke();
    cr.moveTo(10.5,14.5);cr.lineTo(14,18);cr.lineTo(17.5,14.5);cr.stroke();
}

// Five columns per glyph. Keep names, actions and long strings in the system font.
const matrixGlyphs={
 A:'7e1111117e',B:'7f49494936',C:'3e41414122',D:'7f4141221c',E:'7f49494941',
 F:'7f09090901',G:'3e41495172',H:'7f0808087f',I:'00417f4100',J:'2040413f01',
 K:'7f08142241',L:'7f40404040',M:'7f020c027f',N:'7f0408107f',O:'3e4141413e',
 P:'7f09090906',Q:'3e4151215e',R:'7f09192946',S:'4649494931',T:'01017f0101',
 U:'3f4040403f',V:'1f2040201f',W:'7f2018207f',X:'6314081463',Y:'0304780403',
 Z:'6151494543','0':'3e5149453e','1':'00427f4000','2':'4261514946','3':'2141454b31',
 '4':'1814127f10','5':'2745454539','6':'3c4a494930','7':'0171090503','8':'3649494936',
 '9':'064949291e',':':'0000360000','%':'2313086462','-':'0808080808'
};
function particle(c,x,y,r) {
    c.newSubPath();
    c.arc(x,y,r,0,2*Math.PI);
}
function paintMatrix(c,text,w,h){
    const step=Math.min(h/7,w/Math.max(1,text.length*6-1));
    c.setSourceRGB(.965,.96,.94);
    [...text].forEach((letter,i)=>{
        const glyph=matrixGlyphs[letter];
        if(!glyph)return;
        for(let col=0;col<5;col++){
            const bits=parseInt(glyph.slice(col*2,col*2+2),16);
            for(let row=0;row<7;row++)if(bits&(1<<row))
                particle(c,(6*i+col+.5)*step,h/2+(row-3)*step,step*.407);
        }
    });
    c.fill();
}
function paintField(c,w,h,time){
    const phase=time*Math.PI/2;
    for(const side of [-1,1]){
        for(let i=0;i<11;i++){
            const a=i*2.4+side*1.7;
            const lift=(1+Math.sin(phase*(1+i%2)+a))/2;
            const inset=14+i*4.25+1.4*Math.cos(phase+a);
            const x=side<0?inset:w-inset;
            const y=h-5-(i%3)*3.5-lift*5;
            c.setSourceRGBA(1,.16+.18*lift,.22+.14*lift,.32+.68*lift);
            particle(c,x,y,1.05+.65*lift);c.fill();
        }
    }
}
function paintMeters(c,m,time){
    const tau=2*Math.PI;
    c.save();
    c.setLineWidth(2.3);
    c.setLineCap(1);
    const ring=(fraction)=>{
        c.arc(151,16,8,0,tau);c.setSourceRGB(.24,.24,.26);c.stroke();
        if(fraction>0){
            if(fraction<=.15&&!m.charging)c.setSourceRGB(1,.24,.28);
            else c.setSourceRGB(.98,.98,.98);
            c.arc(151,16,8,-Math.PI/2,tau*fraction-Math.PI/2);c.stroke();
        }
    };
    if(m.percent!=null){
        ring(m.percent/100);
        if(m.charging){
            c.setSourceRGB(1,.36,.27);
            c.moveTo(152,10);c.lineTo(147,17);c.lineTo(151,17);
            c.lineTo(150,22);c.lineTo(155,15);c.lineTo(151,15);c.closePath();c.fill();
        }else if(m.percent<=15){
            c.setSourceRGB(1,.24,.28);c.arc(151,16,2,0,tau);c.fill();
        }
    }
    // The arrows fill logarithmically so small transfers remain visible.
    for(const [x,rate,dir] of [[178,m.download,1],[189,m.upload,-1]]){
        c.save();c.translate(x,16);c.scale(1,dir);
        const arrow=()=>{
            c.moveTo(0,-7);c.lineTo(0,7);c.moveTo(-4,3);c.lineTo(0,7);c.lineTo(4,3);c.stroke();
        };
        c.setLineWidth(2);
        c.setSourceRGBA(1,1,1,rate==null ? .16:.36);arrow();
        if(rate>0){
            const fill=Math.min(1,.14+Math.log2(1+rate/1024)*.86/16);
            c.rectangle(-6,-8,12,16*fill);c.clip();c.setSourceRGB(1,1,1);arrow();
        }
        c.restore();
    }
    // Chip outline and an interior gauge proportional to total CPU capacity.
    c.setSourceRGBA(1,1,1,m.cpu==null ? .28:.86);c.setLineWidth(1.5);
    c.rectangle(207.5,9.5,13,13);
    for(const d of [-4,0,4]){
        for(const side of [-1,1]){
            c.moveTo(214+d,16+side*7);c.lineTo(214+d,16+side*9);
            c.moveTo(214+side*7,16+d);c.lineTo(214+side*9,16+d);
        }
    }
    c.stroke();
    if(m.cpu>0){
        const height=Math.max(1,9*m.cpu/100);
        if(m.cpu>=80)c.setSourceRGB(1,.22,.25);
        c.rectangle(209.5,20.5-height,9,height);c.fill();
    }
    if(m.job){
        c.setLineWidth(2);c.setSourceRGBA(1,1,1,.24);c.moveTo(237,27);c.lineTo(293,27);c.stroke();
        const known=Number.isFinite(m.job.pct);
        const x=known?237:237+42*(1-Math.cos(time*Math.PI))/2;
        const length=known?56*Math.max(0,Math.min(100,m.job.pct))/100:14;
        c.setSourceRGB(1,.27,.3);c.moveTo(x,27);c.lineTo(x+length,27);c.stroke();
    }
    c.restore();
}
function paintGraph(c,w,h,values,count,rows,columns=1){
    const pitch=w/count,dy=h/rows;
    for(let i=0;i<count;i++){
        const value=values[i+values.length-count];
        const lit=value>0?Math.max(1,Math.round(Math.min(1,value)*rows)):0;
        for(let j=0;j<rows;j++){
            if(j>=lit)c.setSourceRGB(.21,.21,.21);
            else if(i===count-1)c.setSourceRGB(1,.32,.27);
            else c.setSourceRGB(.92,.92,.9);
            for(let k=0;k<columns;k++)
                particle(c,(i+.5)*pitch+(k-(columns-1)/2)*dy,h-(j+.5)*dy,Math.min(dy,pitch)*.33);
            c.fill();
        }
    }
}

class Flow {
    readPower() {
        const now=GLib.get_monotonic_time();
        if(now<(this.nextPowerRead||0))return;
        this.nextPowerRead=now+3000000;
        const power=powerSnapshot();
        this.power=power;
        this.setPluggedIn(power.connected);
        this.batteryText=power.percent===null?'':(power.charging?'↯ ':'')+power.percent+'%';
        this.batteryLow=!power.connected&&power.percent!==null&&power.percent<=15;
    }
    setPluggedIn(on) {
        if(this.onExternalPower===on)return;
        this.onExternalPower=on;

        this.root.style_class=on?'flow-shell flow-powered':'flow-shell';
        this.particles.queue_repaint();
    }

    buildLock() {
        this.pinned=false;
        const icon=new St.DrawingArea();
        icon.set_size(18*this.s,18*this.s);
        icon.connect('repaint',actor=>{
            const c=actor.get_context();
            try {
                const [w,h]=actor.get_surface_size();
                c.scale(w/18,h/18);
                const ink=this.pinned?0.05:0.8;
                c.setSourceRGB(ink,ink,ink);
                c.setLineWidth(1.7);
                c.setLineCap(1);
                c.moveTo(5.5,8);c.lineTo(5.5,6);
                c.arc(9,6,3.5,Math.PI,2*Math.PI);
                if(this.pinned)c.lineTo(12.5,8);
                c.stroke();
                c.rectangle(3.5,8,11,8);c.fill();
                c.setSourceRGB(1-ink,1-ink,1-ink);
                c.rectangle(8.25,10,1.5,4);c.fill();
            } finally {c.$dispose();}
        });
        this.pinButton=new St.Button({child:icon,reactive:true,visible:false,style_class:'flow-tools'});
        this.pinButton.set_size(30*this.s,28*this.s);
        const describe=()=>{
            if(this.pinButton.set_accessible_name)this.pinButton.set_accessible_name(this.pinned?'Unlock notch':'Keep notch open');
        };
        describe();
        this.pinButton.connect('clicked',()=>{
            this.pinned=!this.pinned;
            this.pinButton.style_class=this.pinned?'flow-start':'flow-tools';
            this.holdUntil=0;
            describe();
            icon.queue_repaint();
        });
        this.root.add_child(this.pinButton);
    }
    addBuds() {
        this.buds=new St.BoxLayout({visible:false,reactive:true,style:'spacing:4px;'});
        this.buds.connect('button-release-event',()=>{this.closePalette();this.controls('bt');return true;});
        this.budsIcon=new St.DrawingArea();
        this.budsIcon.set_size(28*this.s,28*this.s);
        this.budsIcon.connect('repaint',actor=>{
            const cr=actor.get_context();
            try {
                cr.scale(this.s,this.s);
                drawBuds(cr,this.earbuds?.charge);
            } finally {cr.$dispose();}
        });
        this.budsText=new St.Label({style:'padding:5px 0;color:#eeeeee;font-size:13px;font-weight:600;'});
        this.buds.add_child(this.budsIcon);
        this.buds.add_child(this.budsText);
        this.row.add_child(this.buds);
        this.showBuds(this.earbuds);
    }
    showBuds(device) {
        this.earbuds=device;
        this.buds.visible=!!device;
        if(!device)return;
        this.budsText.text=device.charge==null?'—':device.charge+'%';
        this.buds.set_accessible_name(device.name+' battery '+this.budsText.text);
        this.budsIcon.queue_repaint();
    }
    readBuds() {
        if(this.budsJob)return;
        this.budsJob=Util.spawnCommandLineAsyncIO('',out=>{
            this.budsJob=null;
            if(this.dead)return;
            let data;
            try {data=JSON.parse(out);} catch(e){return;}
            this.showBuds(data.earbuds);
        },{argv:['/usr/bin/timeout','4','/usr/bin/python3',path+'/pulse.py','--radio']});
    }

    artwork(x,y,w,h,draw) {
        const area=this.put(new St.DrawingArea({reactive:false}),x,y,w,h);
        area.connect('repaint',actor=>{
            const c=actor.get_context();
            try {
                const [width,height]=actor.get_surface_size();
                c.scale(width/w,height/h);
                draw(c,w,h);
            } finally {c.$dispose();}
        });
        return area;
    }
    matrix(text,x,y,w,h) {
        const area=this.artwork(x,y+(h-Math.min(12,h))/2,w,Math.min(12,h),(c,width,height)=>paintMatrix(c,area.caption,width,Math.min(12,height)));
        area.setCaption=value=>{
            if(value===area.caption)return;
            area.caption=value;
            area.set_accessible_name(value);
            area.queue_repaint();
        };
        area.setCaption(text);
        return area;
    }
    symbol(id,color,x,y,size) {
        const area=this.put(new St.DrawingArea({reactive:false}),x,y,size,size);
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
        this.open=false;
        this.root = new St.Widget({reactive:true,clip_to_allocation:true,
            layout_manager:new Clutter.FixedLayout(),
            style_class:'flow-shell'});
        this.particles=new St.DrawingArea({visible:false,reactive:false});
        this.particles.connect('repaint',area=>{
            const c=area.get_context();
            try {
                const [w,h]=area.get_surface_size();
                c.scale(this.s,this.s);
                paintField(c,w/this.s,h/this.s,Main.animations_enabled?
                    GLib.get_monotonic_time()/1000000:0);
            } finally {c.$dispose();}
        });
        this.root.add_child(this.particles);
        this.glance=new St.Label({style_class:'flow-glance',reactive:false});
        this.root.add_child(this.glance);
        this.body = new St.Widget({layout_manager:new Clutter.FixedLayout(),opacity:0});
        this.root.add_child(this.body);
        this.body.set_size(620*this.s,426*this.s);
        this.row = new St.BoxLayout({style:'spacing:9px;'});
        this.root.add_child(this.row);
        this.readPower();
        this.buildLock();
        this.root.connect('key-press-event',(_,e)=>{
            if(e.get_key_symbol()!==Clutter.KEY_Escape)return false;
            if(this.palette?.visible){this.closePalette();return true;}
            if(this.durationMenu.visible){this.durationMenu.visible=false;return true;}
            if(this.providerPanel.visible){this.providerPanel.visible=false;return true;}
            if(this.view==='Quick'&&!this.joinBox.visible){this.switchView(this.quickBack||'Home');return true;}
            if(!this.tabs[this.view]){this.switchView('Tools');return true;}
            return false;
        });
        this.row.reactive=true;
        this.row.connect('scroll-event',(_,e)=>{
            if(this.pages<2||this.palette.visible)return false;
            const direction=e.get_scroll_direction();
            if(direction!==Clutter.ScrollDirection.UP&&direction!==Clutter.ScrollDirection.DOWN)return false;
            this.pageApps(direction===Clutter.ScrollDirection.UP?-1:1);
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
        this.poll=Loop.timeout_add(50,()=>{
            const pointer=global.get_pointer();
            this.hover(pointer);
            if(this.statusArt.mapped&&Main.animations_enabled&&this.jobs?.length&&this.jobs[0].pct==null)
                this.statusArt.queue_repaint();
            if(!this.open&&Main.animations_enabled&&this.particles.mapped&&
               GLib.get_monotonic_time()>=(this.nextParticles||0)){
                this.nextParticles=GLib.get_monotonic_time()+50000;
                this.particles.queue_repaint();
            }
            if(this.jobRing && this.jobs?.length && this.jobs[0].pct==null)this.jobRing.queue_repaint();
            return true;
        });
        this.tick = Loop.timeout_add(1000,()=>{
            if(!this.nextRadio||Date.now()>=this.nextRadio){
                this.nextRadio=Date.now()+10000;
                this.readBuds();
            }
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
        return this.put(new St.Label({text,reactive:false,style:'font-size:'+size+'px;color:'+color+';font-weight:'+weight+';'}),x,y,w,size+10);
    }
    button(title,x,y,w,h,action,cls='flow-action') {
        let b=this.put(new St.Button({label:title,style_class:cls,can_focus:true}),x,y,w,h);
        b.connect('clicked',action);
        return b;
    }
    copy(value) {
        if(!value) return;
        St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD,String(value));
        this.feedback='Copied  ·  '+value;
        this.until=Date.now()+2000;
        this.hint.text=this.feedback;
        if(this.dev)Main.notify('Flow','Copied to clipboard');
    }
    bindLevel(key,slider,info,title) {
        const level=this.quickLevels[key];
        slider.actor.style_class='slider flow-level';
        slider.actor.can_focus=true;
        slider.actor.set_accessible_name(title);
        // Cinnamon 6.6 measures dragging in stage pixels against an unscaled track.
        const move=slider._moveHandle;
        if(move)slider._moveHandle=function(x,y){
            const [left]=this.actor.get_transformed_position();
            const [width]=this.actor.get_transformed_size();
            if(width>0)move.call(this,left+(x-left)*this.actor.width/width,y);
        };
        slider.actor.reactive=false;
        slider.connect('drag-begin',()=>{this.quickDrag=true;});
        slider.connect('drag-end',()=>{this.quickDrag=false;});
        slider.connect('value-changed',(_,v)=>{
            const value=Math.max(key==='light'?1:0,Math.round(v*100));
            this.renderLevel(key,value);
            level.requested=value;
            if(level.timer)return;
            level.timer=Loop.timeout_add(85,()=>{
                level.timer=0;
                this.requestControl(key,{action:key==='sound'?'volume':'brightness',value:level.requested});
                return false;
            });
        });
    }
    renderLevel(key,value,muted) {
        const level=this.quickLevels[key], valid=Number.isFinite(value);
        if(muted!==undefined)level.muted=muted;
        for(const item of [level,level.home]){
            if(!item)continue;
            item.slider.actor.reactive=valid;
            item.slider.setValue(valid?value/100:0);
            item.info.text=valid?value+'%':'—';
        }
        if(key==='sound'){
            for(const button of [this.muteButton,this.homeMute]){
                if(!button)continue;
                button.reactive=valid;
                button.label=valid&&level.muted?'Unmute':'Mute';
                button.style_class=valid&&level.muted?'flow-accent':'flow-soft';
            }
        }
    }
    renderDevice(key,data) {
        const tile=this.homeDevices?.[key];
        if(!tile)return;
        const active=data.rows?.find(row=>row.active);
        const enabled=data.enabled;
        tile.info.text=data.error?'Unavailable · View details':active?active.name:enabled?'On · Not connected':'Off';
        tile.icon.style_class=enabled?'flow-radio-on':'flow-radio';
        tile.details.set_accessible_name(tile.title+' · '+tile.info.text+' · Details');
        tile.icon.reactive=!data.error&&typeof enabled==='boolean';
        tile.enabled=enabled;
        tile.icon.set_accessible_name((enabled?'Turn off ':'Turn on ')+tile.title);
    }
    buildHomeControls() {
        this.homeDevices={};
        this.put(new St.Widget({reactive:false,style_class:'flow-surface'}),20,105,336,132);
        for(const [key,title,id,y] of [['wifi','Wi-Fi',6,112],['bt','Bluetooth',3,171]]){
            const icon=this.button('',35,y+9,40,40,()=>{
                const tile=this.homeDevices[key];
                if(!tile.icon.reactive||this.quickWork[key])return;
                tile.icon.reactive=false;
                tile.info.text=tile.enabled?'Turning off…':'Turning on…';
                this.requestControl(key,{action:'power',value:!tile.enabled});
            },'flow-radio');
            icon.reactive=false;
            icon.set_accessible_name(title);
            this.symbol(id,'#ffffff',45,y+19,20);
            const details=this.button('',81,y,268,58,()=>this.controls(key),'flow-detail');
            details.set_accessible_name(title+' details');
            this.label(title,92,y+7,205,14,'#ffffff');
            this.label('›',322,y+13,20,21,'#bababa',400);
            const info=this.label('Checking…',92,y+29,216,12,'#bcbcbc',400);
            this.homeDevices[key]={icon,details,info,title};
        }
        this.put(new St.Widget({reactive:false,style:'background-color:#333332;'}),92,170,240,1);
        this.put(new St.Widget({reactive:false,style_class:'flow-surface'}),20,251,336,147);
        for(const [key,title,id,y] of [['sound','Sound',1,260],['light','Brightness',2,326]]){
            const details=this.button('',32,y,151,32,()=>this.controls(key),'flow-detail');
            details.set_accessible_name(key==='sound'?'Audio outputs':'Brightness presets');
            this.symbol(id,'#efefec',41,y+7,18);
            this.label(title+'   ›',68,y+5,112,13,'#f4f4f1');
            const slider=new imports.ui.slider.Slider(0);
            this.put(slider.actor,31,y+29,313,36);
            const info=this.label('…',290,y+6,50,12,'#c9c9c6',400);
            info.style+='text-align:right;';
            this.quickLevels[key].home={slider,info};
            this.bindLevel(key,slider,info,title);
        }
        this.homeMute=this.button('Mute',205,262,72,29,()=>this.requestControl('sound',{action:'mute'}),'flow-soft');
        this.homeMute.reactive=false;
    }
    buildFocusCard() {
        this.put(new St.Widget({reactive:false,style_class:'flow-focus-card'}),370,105,230,293);
        this.focusFraction=0;
        this.orbit=this.artwork(389,119,192,192,(c,w,h)=>{
            const angle=-Math.PI/2;
            for(let band=0;band<4;band++){
                const count=band===0?60:90;
                for(let i=0;i<count;i++){
                    const a=angle+2*Math.PI*i/count;
                    const r=74+band*5+Math.sin(a*3+band)*band*1.7;
                    const wave=(1+Math.cos(a*3+band*.64))/2;
                    const elapsed=i/count<this.focusFraction;
                    if(band===0){
                        if(elapsed)c.setSourceRGB(1,.23,.29);
                        else c.setSourceRGBA(.99,.98,.95,i%5===0 ? .94 : .44);
                    }else c.setSourceRGBA(1,.25,.30,(.18+.4*wave)*(1-band*.22));
                    particle(c,w/2+Math.cos(a)*r,h/2+Math.sin(a)*r,
                        band===0?(i%5===0?2.1:1.36):.55+.53*wave);
                    c.fill();
                }
            }
            const a=angle+2*Math.PI*this.focusFraction;
            c.setSourceRGB(1,.25,.30);
            particle(c,w/2+Math.cos(a)*74,h/2+Math.sin(a)*74,4);c.fill();
        });
        this.stripTitle=this.label('FOCUS',418,171,134,11,'#bcbbb8');
        this.stripTitle.style+='text-align:center;';
        const chooseDuration=()=>{
            this.durationMenu.visible=!this.durationMenu.visible;
            this.choices.forEach(([m,b])=>b.label=(m===this.minutes?'✓ ':'')+m+' min');
        };
        this.durationButton=this.button('',414,192,142,47,chooseDuration,'flow-time');
        this.stripDetail=this.label('',415,241,140,11,'#c3bfba',400);
        this.stripDetail.style+='text-align:center;';
        this.editDuration=this.button('',414,239,142,30,chooseDuration,'flow-transparent');
        this.editDuration.set_accessible_name('Choose focus duration');
        this.stripButton=this.button('Start focus',388,337,194,43,()=>this.toggleFocus(),'flow-start');
        this.pauseButton=this.button('Pause',388,337,98,43,()=>this.pauseFocus(),'flow-start');
        this.pauseButton.visible=false;
        this.durationMenu=this.put(new St.Widget({layout_manager:new Clutter.FixedLayout(),reactive:true,
            style_class:'flow-duration',visible:false}),381,119,208,204);
        this.layer=this.durationMenu;
        this.label('Duration',15,14,122,14,'#ffffff');
        this.button('×',157,8,38,34,()=>this.durationMenu.visible=false,'flow-soft');
        this.choices=[15,25,30,45,60,90].map((m,i)=>[m,this.button(m+' min',12+(i%2)*95,52+Math.floor(i/2)*48,89,41,()=>{
            this.minutes=m;
            this.durationMenu.visible=false;
            this.saveFocus();
            this.refresh();
        },'flow-soft')]);
        this.layer=this.views.Home;
    }
    buildControls() {
        this.layer=null;
        this.quick=this.put(new St.Widget({visible:false,reactive:false,layout_manager:new Clutter.FixedLayout()}),0,0,620,426);
        this.layer=this.quick;
        this.quickWork={};
        this.quickReading={};
        this.quickQueued={};
        this.quickLevels??={sound:{pending:[]},light:{pending:[]}};
        this.quickTabs={};
        this.refreshQuick=this.button('Refresh',20,370,102,36,()=>this.controls(this.quickPage));
        this.button('Settings  ↗',132,370,115,36,()=>{
            const page=this.quickPage;
            if(page==='bt' && GLib.find_program_in_path('blueman-manager'))
                Util.spawn(['blueman-manager']);
            else Util.spawn(['cinnamon-settings',({sound:'sound',light:'power',bt:'bluetooth'})[page]||'network']);
        });

        for(const [key,title,y] of [['sound','Volume',151],['light','Brightness',151]]){
            const group=this.put(new St.Widget({reactive:false,layout_manager:new Clutter.FixedLayout()}),0,0,620,192);
            this.layer=group;
            this.symbol(key==='light'?2:1,'#f3f2ed',36,y+9,20);
            const slider=new imports.ui.slider.Slider(0);
            const info=this.label('…',433,y+9,61,13,'#f5f5fa');
            this.label(title,65,y+9,99,13,'#ffffff');
            this.put(slider.actor,159,y,263,37);
            Object.assign(this.quickLevels[key],{slider,info,group});
            this.bindLevel(key,slider,info,title);
            this.layer=this.quick;
        }
        this.muteButton=this.button('Mute',506,152,94,34,()=>this.requestControl('sound',{action:'mute'}));
        this.muteButton.reactive=false;

        this.put(new St.Widget({style_class:'flow-segments'}),20,99,580,41);
        const pages=['wifi','bt','wired','sound','light'];
        pages.forEach((key,i)=>{
            this.quickTabs[key]=this.button(['Wi-Fi','Bluetooth','Ethernet','Output','Display'][i],23+i*115,103,114,33,()=>this.controls(key));
            this.quickTabs[key].connect('key-press-event',(_,event)=>{
                const symbol=event.get_key_symbol();
                if(symbol!==Clutter.KEY_Left&&symbol!==Clutter.KEY_Right)return false;
                const next=pages[(i+(symbol===Clutter.KEY_Right?1:-1)+pages.length)%pages.length];
                this.controls(next);
                this.quickTabs[next].grab_key_focus();
                return true;
            });
        });
        this.radioButton=this.button('',484,151,116,35,()=>this.requestControl(this.quickPage,{action:'power',value:!this.quickData.enabled}));
        this.quickStatus=this.label('',26,158,448,12,'#d0cfca');
        this.quickRows=Array.from({length:4},(_,i)=>{
            const y=196+43*i;
            const button=this.button('',20,y,580,38,()=>{
                const row=this.quickData.rows?.[this.quickIndex+i];
                if(button.pressedId===undefined||button.pressedId===row?.id)this.pickControl(i);
                else this.quickStatus.text='Device list changed. Select the device again.';
                delete button.pressedId;
            });
            button.connect('button-press-event',()=>{
                button.pressedId=this.quickData.rows?.[this.quickIndex+i]?.id;
                return false;
            });
            const name=this.label('',36,y+9,272,13,'#ffffff');
            const detail=this.label('',317,y+10,155,12,'#c8c9d1',400);
            const action=this.label('',476,y+10,108,12,'#f3f2ed');
            action.style+='text-align:right;';
            for(const label of [name,detail,action])label.reactive=false;
            return {button,name,detail,action};
        });
        this.prevQuick=this.button('‹ Prev',435,370,79,36,()=>this.paintControls(this.quickIndex-4));
        this.nextQuick=this.button('Next ›',521,370,79,36,()=>this.paintControls(this.quickIndex+4));
        this.scanButton=this.button('Scan Wi-Fi',20,370,102,36,()=>this.requestControl('wifi',{action:'scan'}));
        this.joinBox=this.put(new St.Widget({layout_manager:new Clutter.FixedLayout(),reactive:true,
            visible:false,style:'background-color:#101010;border-radius:18px;'}),20,151,580,252);
        this.layer=this.joinBox;
        this.joinName=this.label('',22,22,535,15,'#ffffff');
        this.secret=this.put(new St.Entry({hint_text:'Wi-Fi password',style_class:'flow-query'}),22,66,535,46);
        this.secret.clutter_text.set_password_char('•');
        this.button('Cancel',265,143,133,40,()=>this.endJoin());
        this.button('Connect',410,143,147,40,()=>this.endJoin(true),'flow-start');
        this.secret.clutter_text.connect('key-press-event',(_,e)=>{
            const key=e.get_key_symbol();
            if(key===Clutter.KEY_Escape)this.endJoin();
            else if(key===Clutter.KEY_Return||key===Clutter.KEY_KP_Enter)this.endJoin(true);
            else return false;
            return true;
        });
        this.layer=null;
    }
    endJoin(connect=false) {
        if(!this.joinBox?.visible)return;
        const password=connect?this.secret.clutter_text.get_text():'';
        this.secret.clutter_text.set_text('');
        this.joinBox.visible=false;
        Main.popModal(this.joinBox);
        if(connect)this.requestControl('wifi',{action:'connect',id:this.joinTarget.id,name:this.joinTarget.name,password});
        this.joinTarget=null;
    }
    controls(page) {
        const fresh=this.view!=='Quick';
        if(fresh)this.quickBack=this.view;
        this.endJoin();
        this.quickPage=page;
        this.quickIndex=0;
        this.nextControlRead=Date.now()+3000;
        this.switchView('Quick');
        this.quickData={rows:[]};
        this.paintControls(0);
        this.quickStatus.text='Checking…';
        this.requestControl(page);
    }
    requestControl(page,request={action:'read'},silent=false) {
        if(this.dead)return;
        const Gio=imports.gi.Gio;
        const level=this.quickLevels[page];
        if(this.quickWork[page]){
            if(level&&request.action!=='read'){
                const queue=level.pending;
                if(['volume','brightness'].includes(request.action) &&
                   queue[queue.length-1]?.action===request.action)queue.pop();
                queue.push(request);
            }else if(this.quickReading[page]&&request.action!=='read'&&!this.quickQueued[page]){
                this.quickQueued[page]=request;
            }else if(request.action!=='read'){
                this.quickStatus.text='Device busy. Wait for the current request to finish.';
            }
            return;
        }
        this.controlVersions??={};
        const versions=page==='home'?{...this.controlVersions}:null;
        if(!versions)this.controlVersions[page]=(this.controlVersions[page]||0)+1;
        const current=()=>this.view==='Quick'&&this.quickPage===page;
        if(current()&&!silent){
            const messages={read:'Checking…',scan:'Scanning for networks…',connect:'Connecting…',disconnect:'Disconnecting…'};
            this.quickStatus.text=messages[request.action]||'Applying…';
        }
        const finish=data=>{
            delete this.quickWork[page];
            delete this.quickReading[page];
            const queued=this.quickQueued[page];
            delete this.quickQueued[page];
            if(this.dead)return;
            if(queued){
                this.requestControl(page,queued);
                return;
            }
            if(level?.pending.length){
                this.requestControl(page,level.pending.shift());
                return;
            }
            if(page==='home'){
                for(const key of ['sound','light','wifi','bt']){
                    if(this.quickWork[key]||versions[key]!==this.controlVersions[key])continue;
                    const item=data[key]||failure;
                    const target=this.quickLevels[key];
                    if(!target)this.renderDevice(key,item);
                    else if(!target.timer&&!this.quickDrag)
                        this.renderLevel(key,key==='sound'?item.volume:item.brightness,item.muted);
                }
                return;
            }
            if(level&&!level.timer&&!this.quickDrag)
                this.renderLevel(page,page==='sound'?data.volume:data.brightness,data.muted);
            if((!level&&typeof data.enabled==='boolean')||page==='wired'||data.error)this.renderDevice(page,data);
            if(this.view==='Home'&&data.error&&request.action!=='read')
                Main.notify('Flow',data.error);
            if(this.view!=='Quick')return;
            if(data.error&&!current()&&request.action!=='read'){
                Main.notify('Flow',data.error);
                return;
            }
            if(data.error){
                if(current()){
                    this.quickData={rows:[],error:data.error};
                    this.paintControls(0);
                }
                if(current()||request.action!=='read')this.quickStatus.text=data.error;
                return;
            }
            if(!current())return;
            if(page==='light'){
                this.quickData={brightness:data.brightness,rows:[20,40,70,100].map((value,i)=>({
                    id:value,name:['Dim','Reading','Bright','Maximum'][i],active:value===data.brightness
                }))};
                this.paintControls(0);
                return;
            }
            if(page==='wifi'&&['connect','disconnect'].includes(request.action)){
                this.requestControl('wifi');
                return;
            }
            if(silent&&data.rows&&this.quickData.rows){
                // Keep the user's target in place while signal strength fluctuates.
                const order=new Map(this.quickData.rows.map((row,i)=>[row.id,i]));
                data.rows.sort((a,b)=>(order.get(a.id)??Infinity)-(order.get(b.id)??Infinity));
            }
            this.quickData=data;
            this.paintControls(this.quickIndex);
        };
        const failure={error:'Control unavailable. Check the device and try again.'};
        try {
            const task=Gio.Subprocess.new(['/usr/bin/timeout','22','/usr/bin/python3',path+'/controls.py'],
                Gio.SubprocessFlags.STDIN_PIPE|Gio.SubprocessFlags.STDOUT_PIPE|Gio.SubprocessFlags.STDERR_SILENCE);
            this.quickWork[page]=task;
            this.quickReading[page]=request.action==='read';
            task.communicate_utf8_async(JSON.stringify({...request,page}),null,(proc,result)=>{
                let data;
                try {data=JSON.parse(proc.communicate_utf8_finish(result)[1]);}catch(e){}
                finish(data||failure);
            });
        }catch(e){finish(failure);}
    }
    paintControls(index) {
        const page=this.quickPage, data=this.quickData, rows=data.rows||[];
        for(const [key,button] of Object.entries(this.quickTabs))
            button.style_class=page===key?'flow-segment-on':'flow-segment';
        const level=this.quickLevels[page];
        for(const [key,entry] of Object.entries(this.quickLevels))entry.group.visible=page===key&&!data.error;
        this.muteButton.visible=page==='sound'&&!data.error;
        this.quickStatus.visible=!level||!!data.error;
        this.radioButton.visible=typeof data.enabled==='boolean';
        this.radioButton.label=data.enabled?'On  ·  Turn off':'Off  ·  Turn on';
        this.radioButton.style_class=data.enabled?'flow-accent':'flow-action';
        this.scanButton.visible=page==='wifi'&&!!data.enabled;
        this.refreshQuick.visible=!this.scanButton.visible;
        this.quickIndex=index>=rows.length||index<0?0:index;
        this.prevQuick.visible=this.quickIndex>0;
        this.nextQuick.visible=this.quickIndex+4<rows.length;
        const title={light:'Display brightness',wifi:'Wi-Fi networks',bt:'Paired devices',sound:'Audio outputs',wired:'Ethernet connections'}[page];
        this.quickStatus.text=page==='light'&&rows.length?'Brightness presets  ·  '+data.brightness+'%':
            data.enabled===false?(page==='bt'?'Bluetooth':'Wi-Fi')+' is off':rows.length?
            title+'  ·  '+(rows.length>4?(this.quickIndex+1)+'–'+Math.min(this.quickIndex+4,rows.length)+' of ':'')+rows.length:
            page==='wifi'?'No networks found. Scan again.':page==='bt'?'No paired devices. Pair one in Settings.':title+'  ·  None found';
        this.quickRows.forEach(({button,name,detail,action},i)=>{
            const row=rows[this.quickIndex+i];
            for(const actor of [button,name,detail,action])actor.visible=!!row&&data.enabled!==false;
            if(!row)return;
            const choice=page==='sound'||page==='light';
            name.text=(row.active?'✓  ':'')+String(row.name).replace(/\s+/g,' ');
            detail.text=page==='wifi'?row.strength+'%  ·  '+(row.saved?'Saved':row.security==='open'?'Open':'Secured'):
                page==='light'?row.id+'%':row.active&&!choice?'Connected':'';
            action.text=choice?(row.active?'Selected':page==='light'?'Apply':'Use output'):
                row.active?'Disconnect':page==='wifi'&&!row.saved&&row.security!=='open'?'Join…':'Connect';
            button.style_class=row.active?'flow-device-on':'flow-device';
            button.reactive=!(choice&&row.active);
            button.set_accessible_name([name.text,detail.text,action.text].join(' '));
        });
    }
    pickControl(index) {
        const page=this.quickPage;
        if(this.quickWork[page]&&!this.quickReading[page]&&!this.quickLevels[page])return;
        const row=this.quickData.rows?.[this.quickIndex+index];
        if(!row)return;
        if(page==='light'){
            this.requestControl('light',{action:'brightness',value:row.id});
            return;
        }
        if(page==='wifi'&&!row.active&&!row.saved&&row.security!=='open'){
            if(row.security==='saved-only'){
                this.quickStatus.text='This network needs a preconfigured profile.';
                return;
            }
            this.joinBox.visible=true;
            if(!Main.pushModal(this.joinBox)){this.joinBox.visible=false;this.quickStatus.text='Cannot open password entry. Try Settings.';return;}
            this.joinTarget=row;
            this.joinName.text='Join  '+row.name;
            global.stage.set_key_focus(this.secret.clutter_text);
            return;
        }
        this.requestControl(page,{action:page==='sound'?'output':row.active?'disconnect':'connect',id:row.id});
    }
    switchView(name) {
        if(name!=='Quick')this.endJoin();
        this.quick.visible=name==='Quick';
        this.durationMenu.visible=false;
        if(name!=='Home')this.holdUntil=Date.now()+2500;
        this.providerPanel.visible=false;
        if(name!=='Apps')this.loadSelection=null;
        if(name==='Apps'&&this.view!==name)this.nextUsage=0;
        this.view=name;
        this.navigation.visible=name!=='Home'&&!this.palette.visible;
        const section=this.tabs[name]?name:'Tools';
        for(const [key,b] of Object.entries(this.tabs))b.style_class=key===section?'flow-selected':'flow-tab';
        this.tabs.Tools.label=section==='Tools'&&name!=='Tools'?'‹  Tools':'Tools';
        this.hint.visible=['Clips','Jobs','Activity','System'].includes(name);
        this.dev=name==='Developer';
        this.tracking=name==='Activity';
        for(const [key,panel] of Object.entries(this.views)) {
            panel.visible=key===name;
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
        this.clipStatus.text=this.clips.length+' / 5   ·   In memory';
        this.record.label=this.recordClips?'Pause history':'Enable history';
        this.clipInfo.text=this.clips.length+' saved'+(this.recordClips?' · On':'');
        this.clipRows.forEach(({button,number,preview,action},i)=>{
            button.visible=number.visible=preview.visible=action.visible=i<this.clips.length;
            preview.text=button.visible?this.clips[i].replace(/\s+/g,' ').slice(0,80):'';
            button.set_accessible_name('Copy clipboard item '+(i+1));
        });
        this.clearClips.visible=!!this.clips.length;
        this.clipEmpty.visible=this.emptyClips.visible=!this.clips.length;
    }
    buildHomeExtras() {
        const white='#fafafa',dim='#b6b6b6';
        const panel=(x,y,w,h)=>this.put(new St.Widget({reactive:false,style_class:'flow-surface'}),x,y,w,h);
        this.layer=this.views.Calendar;
        this.homeTasks={};
        this.providers={};
        this.monthShift=0;
        this.workData={days:{}};
        this.todayKey=this.istDay();
        this.selectedDay=this.todayKey;
        panel(20,105,296,293);
        this.button('‹',31,115,34,34,()=>this.moveMonth(-1),'flow-tab');
        this.monthLabel=this.label('',85,120,72,16,white);
        this.monthYear=this.label('',144,122,68,14,dim,400);
        this.nextMonth=this.button('›',263,115,34,34,()=>this.moveMonth(1),'flow-tab');
        ['M','T','W','T','F','S','S'].forEach((d,i)=>this.label(d,48+i*37,159,20,11,dim));
        this.cells=Array.from({length:42},(_,i)=>{
            const b=this.button('',36+(i%7)*37,186+Math.floor(i/7)*33,32,29,()=>{
                this.selectedDay=b.day;
                this.paintCalendar();
            },'flow-day');
            return b;
        });
        panel(330,105,270,216);
        this.dayLabel=this.label('',349,124,158,12,dim);
        this.dayTime=this.label('',349,159,236,20,white);
        this.dayDev=this.label('',349,194,236,12,dim,400);
        this.dayApps=[0,1].map(i=>this.label('',349,223+i*25,234,12,white,400));
        this.streakLabel=this.label('',349,286,232,12,dim,400);
        this.button('Today',512,116,74,34,()=>this.showMonth(),'flow-soft');
        panel(330,334,270,64);
        this.label('AI usage',348,355,101,13,white);
        this.paintCalendar();
        for(const [i,key,title,letter] of [[0,'claude','Claude','C'],[1,'codex','GPT · Codex','G'],[2,'agy','Antigravity','A']]){
            const x=456+i*44;
            const ring=this.put(new St.DrawingArea(),x+2,353,26,26);
            const p=this.providers[key]={key,title,ring,rows:[]};
            ring.connect('repaint',actor=>{
                const cr=actor.get_context();
                try{
                    const [w,h]=actor.get_surface_size();
                    cr.scale(w/26,h/26);
                    paintQuotaRing(cr,p.remaining);
                } finally {cr.$dispose();}
            });
            const btn=this.button(letter,x,351,30,30,()=>this.openProvider(key),'flow-ring');
            p.button=btn;
            if(btn.set_accessible_name)btn.set_accessible_name(title+' usage');
            btn.connect('enter-event',()=>{
                this.ringHover=p;
                this.showRingHint(p);
                return false;
            });
            btn.connect('leave-event',()=>{
                if(this.ringHover===p){this.ringHover=null;this.ringHint.visible=false;}
                return false;
            });
        }
        this.ringHint=this.put(new St.Label({visible:false,style_class:'flow-ring-hint'}),340,301,250,32);
        this.providerPanel=this.put(new St.Widget({layout_manager:new Clutter.FixedLayout(),reactive:true,
            visible:false,style:'background-color:#141414;border-radius:16px;'}),54,104,512,296);
        this.layer=this.providerPanel;
        this.matrix('USAGE',20,14,78,14);
        this.providerName=this.label('',110,10,337,15,white);
        this.button('×',457,9,36,29,()=>this.providerPanel.visible=false,'flow-tools');
        this.providerNote=this.label('',20,36,475,11,dim);
        this.limitLines=Array.from({length:3},(_,i)=>({
            name:this.label('',20,62+41*i,366,13,white),
            left:this.label('',400,62+41*i,95,13,white),
            reset:this.label('',20,79+41*i,465,11,dim,400)
        }));
        this.providerHint=this.label('',20,191,386,11,dim,400);
        this.providerPage=this.button('More',415,184,76,29,()=>{
            this.limitPage=(this.limitPage+1)%Math.max(1,Math.ceil(this.provider.rows.length/3));
            this.paintProvider();
        },'flow-tools');
        this.loginBtn=this.button('Sign in',20,222,120,36,()=>this.providerAction('login'),'flow-start');
        this.extraBtn=this.button('Usage',151,222,192,36,()=>this.providerAction(this.provider.key==='claude'?'session':this.provider.key==='agy'?'usage':'web'));
        this.button('Refresh',354,222,136,36,()=>this.loadHome(this.provider.key,true));
        this.label('Sign-in stays with the provider. Flow never asks for your password.',20,269,475,10,dim,400);
        this.layer=this.views.Home;
    }
    istDay() {
        return new Date(Date.now()+19800000).toISOString().slice(0,10);
    }
    monthStart() {
        const [y,m]=this.todayKey.split('-').map(Number);
        return new Date(Date.UTC(y,m-1+this.monthShift,1));
    }
    moveMonth(offset) {
        this.monthShift=Math.min(0,this.monthShift+offset);
        this.selectedDay=this.monthShift===0?this.todayKey:this.monthStart().toISOString().slice(0,10);
        this.paintCalendar();
    }
    paintCalendar() {
        const start=this.monthStart(), days=this.workData.days;
        const names=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
        this.monthLabel.text=names[start.getUTCMonth()];
        this.monthYear.text=String(start.getUTCFullYear());
        this.nextMonth.reactive=this.monthShift<0;
        this.nextMonth.opacity=this.nextMonth.reactive?255:80;
        const shift=(start.getUTCDay()+6)%7;
        this.cells.forEach((b,i)=>{
            const date=new Date(start.getTime()+(i-shift)*86400000);
            b.day=date.toISOString().slice(0,10);
            b.visible=date.getUTCMonth()===start.getUTCMonth();
            b.label=String(date.getUTCDate());
            b.reactive=b.day<=this.todayKey;
            b.opacity=b.reactive?255:65;
            const hours=(days[b.day]?.seconds||0)/3600;
            b.style_class='flow-day '+(b.day===this.selectedDay?'flow-picked':hours>=6?'flow-long':hours>=2?'flow-medium':hours?'flow-short':'flow-empty');
        });
        const info=days[this.selectedDay];
        const date=new Date(this.selectedDay+'T00:00:00Z');
        const fmt=s=>s<60?'<1m':Math.floor(s/3600)+'h '+Math.floor(s/60)%60+'m';
        this.streakLabel.text=this.workData.unavailable?'ActivityWatch offline':this.workData.streak==null?'Reading activity…':this.workData.streak+'-day active streak';
        this.dayLabel.text=date.getUTCDate()+' '+names[date.getUTCMonth()]+' '+date.getUTCFullYear()+'  ·  IST';
        this.dayTime.text=info?fmt(info.seconds)+' active':'No activity yet';

        this.dayDev.text=info?'Developer tools   '+(info.dev?fmt(info.dev):'0m'):this.workData.unavailable?'Connect ActivityWatch':'Select a day with recorded time';
        this.dayApps.forEach((a,i)=>{
            const pair=info?.top[i];
            a.text=pair?pair[0].slice(0,23)+'   ·   '+fmt(pair[1]):'';
        });
    }
    loadHome(key,force=false) {
        const p=this.providers[key];
        if(this.homeTasks[key] || (!force && Date.now()<(p?p.next:this.workNext)))return;
        if(p){p.next=Date.now()+120000;p.status='Checking…';if(this.provider===p)this.paintProvider();}
        else this.workNext=Date.now()+60000;
        const arg=p?[path+'/allowance.py',key]:[path+'/workdays.py'];
        this.homeTasks[key]=Util.spawnCommandLineAsyncIO('',out=>{
            delete this.homeTasks[key];
            if(this.dead)return;
            let data;
            try {data=JSON.parse(out);} catch(_){}
            if(!p){
                this.workData=data||{unavailable:true,days:{}};
                this.paintCalendar();return;
            }
            const result=data||{status:'Unavailable',rows:[]};
            p.status=result.status;p.rows=result.rows;p.stamp=result.stamp;p.installed=result.installed;
            this.paintLimits(p);
            if(this.provider===p)this.paintProvider();
        },{argv:['/usr/bin/timeout','14','/usr/bin/python3',...arg]});
    }
    showMonth() {
        this.monthShift=0;this.selectedDay=this.todayKey;this.paintCalendar();
    }
    showRingHint(p) {
        const message=p.remaining==null?(p.status||'Checking…'):p.remaining+'% left';
        this.ringHint.text=p.title+'   ·   '+message;
        this.ringHint.visible=true;
    }
    paintLimits(p) {
        const percentages=p.rows.filter(r=>Number.isFinite(r.left)).map(r=>r.left);
        p.remaining=percentages.length?Math.min(...percentages):null;
        p.ring.queue_repaint();
        if(this.ringHover===p)this.showRingHint(p);
        if(p.button.set_accessible_name)p.button.set_accessible_name(p.title+' · '+(p.remaining==null?p.status:p.remaining+'% left'));
    }
    limitTime(seconds) {
        return seconds?GLib.DateTime.new_from_unix_utc(Math.floor(seconds)).to_timezone(indiaZone).format('%d %b %I:%M %p'):'';
    }
    openProvider(key) {
        this.durationMenu.visible=false;
        this.provider=this.providers[key];
        this.limitPage=0;
        this.providerPanel.visible=true;
        this.paintProvider();
    }
    paintProvider() {
        const p=this.provider;
        this.providerName.text=p.title;
        this.providerNote.text=(p.status||'Checking…')+(p.rows.length?'   ·   '+this.limitTime(p.stamp)+' IST':'');
        this.limitLines.forEach((line,i)=>{
            const r=p.rows[this.limitPage*3+i];
            line.name.text=r?r.title:!i?(p.installed===false?'Install the provider CLI to sync usage.':'No usage windows reported yet.'):'';
            line.left.text=r?(r.left==null?r.count:r.left+'%')+' left':'';
            line.reset.text=r?(r.reset?'Resets '+this.limitTime(r.reset)+' IST':'Reset time not reported'):'';
        });
        this.providerPage.visible=p.rows.length>3;
        this.loginBtn.label=p.installed===false?'Open web':'Sign in';
        this.extraBtn.visible=p.installed!==false;
        this.extraBtn.label=p.key==='claude'?'Start Claude + sync':p.key==='agy'?'CLI usage':'Usage dashboard';
        this.providerHint.text=p.installed===false?({claude:'Requires Claude Code',codex:'Requires Codex CLI',agy:'Requires Antigravity CLI'})[p.key]:
            p.key==='claude'?'Sync updates after a response in the linked Claude session.':
            p.key==='codex'?'Codex limits only. ChatGPT model caps are separate.':'Limits vary by model group and plan.';
    }
    providerAction(task) {
        const p=this.provider;
        const args=['/usr/bin/python3',path+'/allowance.py',p.key,p.installed===false?'web':task];
        if(task==='web'||p.installed===false)Util.spawn(args);
        else Util.spawn(['x-terminal-emulator','-e',...args]);
        p.next=0;
        this.providerPanel.visible=false;
    }
    homeTick() {
        if(this.view!=='Calendar'||this.palette.visible)return;
        const today=this.istDay();
        if(today!==this.todayKey){
            this.todayKey=this.selectedDay=today;this.monthShift=0;this.workNext=0;
            this.paintCalendar();
        }
        this.loadHome('work');
        for(const p of Object.values(this.providers)){
            if(p.rows.some(r=>r.reset&&r.reset*1000<=Date.now())){
                p.rows=p.rows.filter(r=>!r.reset||r.reset*1000>Date.now());
                p.next=0;this.paintLimits(p);
                if(p===this.provider)this.paintProvider();
            }
            this.loadHome(p.key);
        }
    }
    buildNavigation() {
        this.layer=null;
        // Bound the navigation container to its own strip so it cannot cover controls.
        this.navigation=this.put(new St.Widget({visible:false,reactive:false,layout_manager:new Clutter.FixedLayout()}),0,48,620,42);
        this.layer=this.navigation;
        const nav=['Home','Quick','Calendar','Tools','Apps'];
        const open=key=>key==='Quick'?this.controls(this.quickPage||'wifi'):this.switchView(key);
        nav.forEach((key,i)=>{
            const button=this.tabs[key]=this.button(['Home','Controls','Calendar','Tools','Apps'][i],
                [20,106,206,306,405][i],2,[80,94,94,94,78][i],38,()=>open(key),i?'flow-tab':'flow-selected');
            button.connect('key-press-event',(_,event)=>{
                const symbol=event.get_key_symbol();
                if(symbol!==Clutter.KEY_Left&&symbol!==Clutter.KEY_Right)return false;
                const next=nav[(i+(symbol===Clutter.KEY_Right?1:-1)+nav.length)%nav.length];
                open(next);
                this.tabs[next].grab_key_focus();
                return true;
            });
        });
        this.button('Search  ↗',490,2,110,38,()=>this.launchSearch(),'flow-soft');
        this.layer=this.views.Tools;
        const item=(i,title,subtitle,action)=>{
            const x=20+(i%2)*298,y=105+Math.floor(i/2)*74;
            const button=this.button('',x,y,282,63,action,'flow-launch');
            button.set_accessible_name(title);
            this.label(title,x+16,y+9,218,14,'#fafaf8');
            this.label('›',x+253,y+16,16,20,'#a7a7a5',400);
            return this.label(subtitle,x+16,y+32,226,12,'#bababa',400);
        };
        item(0,'System','CPU, memory and storage',()=>this.switchView('System'));
        item(1,'Activity','Today and this week',()=>this.switchView('Activity'));
        this.clipInfo=item(2,'Clipboard','Saved text',()=>this.switchView('Clips'));
        this.jobInfo=item(3,'Jobs','Builds and downloads',()=>this.switchView('Jobs'));
        item(4,'File shelf','Collect and drag files',()=>this.openShelf());
        item(5,'Developer','Projects, ports and containers',()=>this.switchView('Developer'));
        this.contestInfo=item(6,'LeetCode','View schedule',()=>{
            const suffix=this.contest?this.contest.slug+'/':'';
            Util.spawn(['xdg-open','https://leetcode.com/contest/'+suffix]);
        });
        item(7,'Commands','Apps and shortcuts   ·   Super K',()=>this.showPalette());
        this.layer=null;
    }
    build() {
        const primaryInk='#f5f5f5', white='#fafafa', dim='#a6a6a6', secondaryInk='#f5f5f5';
        this.views={};this.tabs={};this.view='Home';
        this.pagesOrder=['Home','Quick','Calendar','Tools','Apps','System','Developer','Activity','Clips','Jobs'];
        for(const name of this.pagesOrder){
            if(name==='Quick')continue;
            this.views[name]=this.put(new St.Widget({reactive:false,layout_manager:new Clutter.FixedLayout(),
                visible:name==='Home'}),0,0,620,426);
        }
        this.overview=this.views.System;
        this.tools=this.views.Developer;
        this.activity=this.views.Activity;
        this.layer=this.views.Home;
        const launch=cmd=>()=>Util.spawnCommandLine(cmd);
        this.quickLevels={sound:{pending:[]},light:{pending:[]}};
        const system=this.button('',20,50,65,38,()=>this.switchView('System'),'flow-detail');
        system.set_accessible_name('Battery and network details');
        const cpu=this.button('',85,50,34,38,()=>this.openLoad(),'flow-detail');
        cpu.set_accessible_name('Show busiest app');
        this.tasksButton=this.button('',119,50,68,38,()=>{
            this.jobOffset=0;
            this.switchView(this.jobs?.length?'Jobs':'Apps');
        },'flow-detail');
        this.statusArt=this.artwork(20,53,167,32,c=>{
            c.translate(-132,0);
            paintMeters(c,this.homeStats||{},Main.animations_enabled?GLib.get_monotonic_time()/1e6:0);
        });
        this.homeIcons=this.put(new St.BoxLayout({reactive:false,style:'spacing:4px;'}),125,61,56,16);
        this.homeDate=this.button('Today',191,50,144,38,()=>{this.switchView('Calendar');this.showMonth();},'flow-tab');
        this.homeApps=this.button('Apps',337,50,76,38,()=>this.switchView('Apps'),'flow-soft');
        this.button('Tools',416,50,60,38,()=>this.switchView('Tools'),'flow-tab');
        this.button('Search',479,50,70,38,()=>this.launchSearch(),'flow-soft');
        this.buildHomeControls();
        this.buildFocusCard();
        this.buildHomeExtras();
        this.buildRunningApps();
        this.layer=this.views.Jobs;
        this.jobTitle=this.label('',24,102,450,14,white);
        this.jobNext=this.button('Next  ›',505,94,95,34,()=>{this.jobOffset=(this.jobOffset+1)%Math.max(1,Math.ceil(this.jobs.length/5));this.updateJobs();});
        this.jobEmpty=this.matrix('IDLE',287,204,54,13);
        this.jobHelp=this.label('Builds and downloads appear here when they start.',137,248,398,13,dim,400);
        this.jobRows=Array.from({length:5},(_,i)=>{
            const y=137+i*45;
            const bg=this.put(new St.Widget({style_class:'flow-control'}),20,y,580,39);
            const index=this.matrix('01',35,y+12,30,15);
            const name=this.label('',78,y+8,401,13,white);
            const value=this.label('',493,y+8,94,13,white);
            const progress=this.artwork(357,y+14,118,11,(c,w,h)=>{
                paintGraph(c,w,h,Array.from({length:16},(_,j)=>j<Math.round(progress.pct*.16)?1:0),16,1);
            });
            return {bg,index,name,value,progress};
        });
        this.layer=this.views.Clips;
        this.clips=[];
        this.clipStatus=this.label('',22,101,175,12,dim);
        this.button('Save current',207,92,127,33,()=>this.readClip(true));
        this.record=this.button('',342,92,146,33,()=>{this.recordClips=!this.recordClips;this.drawClips();});
        this.clearClips=this.button('Clear',496,92,104,33,()=>{this.clips=[];this.drawClips();});
        this.clipEmpty=this.matrix('EMPTY',282,204,64,13);
        this.emptyClips=this.label('Choose Save current to keep a copy of your clipboard.',131,248,435,13,dim,400);
        this.clipRows=Array.from({length:5},(_,i)=>{
            const y=137+i*45;
            const button=this.button('',20,y,580,39,()=>{
                if(!this.clips[i])return;
                St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD,this.clips[i]);
                this.clipStatus.text='Copied to clipboard';
            });
            const number=this.matrix('0'+(i+1),35,y+12,30,15);
            const preview=this.label('',78,y+8,421,13,white,400);
            const action=this.label('Copy',535,y+9,51,12,dim);
            return {button,number,preview,action};
        });
        this.layer=this.overview;
        const tile=(x,y,w,h,fn)=>{
            let a=this.put(new St.Button({style_class:'flow-tile',reactive:!!fn}),x,y,w,h);
            if(fn) a.connect('clicked',fn);
        };
        const field=(key,x,y,w,size=14,color=white)=>this.fields[key]=this.label('…',x,y,w,size,color);
        const monitor=launch('gnome-system-monitor');
        tile(20,96,277,122,monitor);
        this.matrix('CPU',36,108,45,14);
        field('temp',226,107,58,12,dim);
        field('cpu',35,123,230,30);
        this.cpuGraph=this.artwork(34,166,249,39,(c,w,h)=>
            paintGraph(c,w,h,this.history,35,7));
        this.meters={};
        for(let [key,title,y,color] of [['ram','MEMORY',96,secondaryInk],['disk','STORAGE',161,'#f5f5f5']]) {
            tile(307,y,293,57,key==='ram'?monitor:launch('nemo'));
            this.label(title,322,y+11,87,10,color);
            field(key,399,y+9,190,13);
            this.put(new St.Widget({style:'background-color:#393939;border-radius:2px;'}),322,y+39,261,4);
            this.meters[key]=this.put(new St.Widget({style:'background-color:'+color+';border-radius:2px;'}),322,y+39,1,4);
        }
        const card=(key,title,x,y,w,action,color=dim)=>{
            tile(x,y,w,60,action);
            this.label(title,x+14,y+9,w-26,10,color);
            field(key,x+14,y+26,w-26);
        };
        card('network','NETWORK',20,228,211,()=>this.controls('wifi'));
        card('traffic','DOWNLOAD    /    UPLOAD',241,228,359,null,secondaryInk);
        card('bt','BLUETOOTH',20,298,202,()=>this.controls('bt'));
        card('battery','LAPTOP',232,298,158,()=>this.controls('light'));
        card('agents','AGENT PROCESSES',400,298,200,monitor,primaryInk);
        this.layer=this.tools;
        this.portIndex=this.repoIndex=0;
        card('ip','LOCAL IPv4   ·   COPY',20,96,186,()=>this.copy(this.ip),secondaryInk);
        card('uptime','UPTIME',216,96,142,null);
        card('top','LARGEST PROCESS  /  RSS',368,96,232,monitor);
        tile(20,166,580,77);
        this.matrix('GIT',35,177,40,14);
        this.label('LOCAL WORKTREES',89,175,260,11,primaryInk);
        field('repo',35,196,453,16);
        this.repoNext=this.button('Next  ›',499,184,85,39,()=>{this.repoIndex++;this.renderDev();});
        tile(20,253,580,105);
        this.matrix('TCP',35,268,41,14);
        this.label('LISTENERS   /   CLICK TO COPY PORT',89,266,370,11,secondaryInk);
        this.portNext=this.button('More  ›',500,260,83,27,()=>{this.portIndex++;this.renderDev();});
        this.ports=[0,1,2].map(i=>this.button('—',35+i*185,297,176,44,()=>this.copy(this.shown[i]?.[0])));
        this.shown=[];
        this.repoNext.visible=this.portNext.visible=false;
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
        this.matrix('APPS',320,224,60,13);
        this.activityValues=[];
        this.activityGraph=this.artwork(33,246,249,76,(c,w,h)=>
            paintGraph(c,w,h,this.activityValues,this.week?7:24,12,this.week?4:1));
        this.ticks=Array.from({length:7},()=>this.label('',34,329,34,10,dim));
        this.rank=[0,1,2].map(i=>{
            let y=246+i*35;
            let name=this.label('',320,y,172,12,white);
            let total=this.label('',499,y,88,12,dim);
            this.put(new St.Widget({style:'background-color:#383838;border-radius:2px;'}),320,y+21,260,3);
            let bar=this.put(new St.Widget({style:'background-color:#f5f5f5;border-radius:2px;'}),320,y+21,1,3);
            return {name,total,bar};
        });
        this.layer=null;
        this.hint=this.label('',24,372,575,12,dim,400);
        this.hint.visible=false;
        this.layer=this.tools;
        this.label('DOCKER',22,364,110,10,dim);
        this.dockerLabel=this.button('Checking…',20,381,291,28,()=>{this.containerIndex++;this.dockerText();});
        this.label('GITHUB ACTIONS  ·  HEAD',332,364,241,10,dim);
        this.ciLabel=this.label('No repository',333,386,255,13,white);
        this.buildControls();
        this.buildNavigation();
        this.drawClips();
        this.buildPalette();
        this.usageTip=new St.Label({visible:false,reactive:false,style:'background-color:#202020;color:#fafafa;border:1px solid #454545;border-radius:12px;padding:9px 16px;font-size:13px;font-weight:600;'});
        this.root.add_child(this.usageTip);
    }
    loadFocus() {
        this.minutes=25;
        this.streak=0;
        this.end=0;
        this.paused=0;
        this.lastDay=0;
        this.stateFile=GLib.get_user_data_dir()+'/flow/focus.json';
        try {
            const state=JSON.parse(imports.byteArray.toString(GLib.file_get_contents(this.stateFile)[1]));
            if([15,25,30,45,60,90].includes(state.minutes)) this.minutes=state.minutes;
            if(Number.isInteger(state.lastDay)) this.lastDay=state.lastDay;
            if(Number.isInteger(state.streak)) this.streak=state.streak;
            if(Number.isFinite(state.end) && state.end>0) this.end=state.end;
            if(!this.end&&Number.isFinite(state.paused)&&state.paused>0&&state.paused<=this.minutes*60000)
                this.paused=state.paused;
            this.alerted=state.alerted;
        } catch (_) {}
    }
    saveFocus() {
        try {
            GLib.mkdir_with_parents(GLib.get_user_data_dir()+'/flow',448);
            const {minutes,streak,lastDay,end,paused,alerted}=this;
            GLib.file_set_contents(this.stateFile,JSON.stringify({minutes,streak,lastDay,end,paused,alerted}));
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
        const active=!!(this.end||this.paused);
        const left=this.paused||Math.max(0,this.end-now);
        const label=duration(Math.ceil(left/1000));
        this.stripTitle.text=this.paused?'PAUSED':this.end?'FOCUSING':'FOCUS';
        this.stripDetail.text=active?count+'-day streak':'Change duration  ›';
        this.durationButton.label=active?label:duration(this.minutes*60);
        this.durationButton.reactive=!active;
        this.editDuration.visible=!active;
        this.durationButton.set_accessible_name(active?label:'Change duration, '+this.minutes+' minutes');
        this.stripButton.label=active?'Stop':'Start focus';
        this.stripButton.style_class=active?'flow-soft':'flow-start';
        this.stripButton.set_position((active?494:388)*this.s,337*this.s);
        this.stripButton.set_width((active?88:194)*this.s);
        this.pauseButton.visible=active;
        this.pauseButton.label=this.paused?'Resume':'Pause';
        const fraction=active?Math.max(0,Math.min(1,1-left/(this.minutes*60000))):0;
        if(fraction!==this.focusFraction){
            this.focusFraction=fraction;
            this.orbit.queue_repaint();
        }
    }
    pauseFocus(now=Date.now()) {
        if(this.end&&now>=this.end){this.focusTick(now);return;}
        if(this.end){this.paused=this.end-now;this.end=0;}
        else if(this.paused){this.end=now+this.paused;this.paused=0;}
        else return;
        this.saveFocus();
        this.refresh();
    }
    toggleFocus() {
        this.durationMenu.visible=false;
        this.end=(this.end||this.paused)?0:Date.now()+this.minutes*60000;
        this.paused=0;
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
            reactive:true,style:'background-color:#0c0c0c;'}),0,44,620,320);
        this.layer=this.palette;
        this.query=this.put(new St.Entry({hint_text:'Search apps, commands and copied text',style_class:'flow-query'}),55,8,454,42);
        this.button('×',515,8,48,42,()=>this.closePalette());
        this.results=Array.from({length:5},(_,i)=>this.button('',55,61+i*43,508,39,()=>this.choose(this.results[i].resultIndex)));
        this.matrix('FLOW',56,289,70,14);
        this.label('↑ ↓   Select        Enter   Run        Esc   Close',160,286,404,12,'#bdbdbd');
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
        this.endJoin();
        if(this.palette.visible){this.closePalette();return;}
        if(!Main.pushModal(this.root))return;
        try {
        this.palette.visible=true;
        this.paletteBack=this.view;
        this.navigation.visible=false;
        this.hint.visible=this.quick.visible=false;
        for(const panel of Object.values(this.views))panel.visible=false;
        this.place();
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
        this.navigation.visible=true;
        if(!this.dead)this.switchView(this.paletteBack||'Home');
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
            ['Wi-Fi networks',()=>this.controls('wifi')],
            ['Ethernet connections',()=>this.controls('wired')],
            ['Volume and audio outputs',()=>this.controls('sound')],
            ['Brightness and display presets',()=>this.controls('light')],
            ['Bluetooth devices',()=>this.controls('bt')],
            ['System monitor',()=>this.switchView('System')],
            ['Activity',()=>this.switchView('Activity')],
            ['Terminal',()=>Util.spawnCommandLine('x-terminal-emulator')],
            ['Zed editor',()=>this.launchZed()],
            ['Calendar',()=>this.switchView('Calendar')],
            [this.end||this.paused?'Stop focus':'Start focus',()=>this.toggleFocus()],
            ...(this.end||this.paused?[[this.paused?'Resume focus':'Pause focus',()=>this.pauseFocus()]]:[]),
            ...this.clips.map(value=>[value.replace(/\s+/g,' '),()=>St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD,value),'Copy']),
            ...(this.apps||[])];
        const words=q.split(/\s+/);
        this.matches=commands.filter(([name])=>{
            const lower=name.toLowerCase();
            return words.every(word=>lower.includes(word));
        });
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
        this.nextJobs=Date.now()+2000;
        this.jobsProcess=Util.spawnCommandLineAsyncIO('',out=>{
            this.jobsProcess=null;
            if(this.dead)return;
            try {
                const jobs=JSON.parse(out);
                this.background=Array.isArray(jobs)?jobs:[];
            } catch(e){this.background=[];}
        },{argv:['/usr/bin/timeout','5','/usr/bin/python3',path+'/jobs.py']});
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
        this.updateMeter();
        this.updateJobs();
    }
    updateJobs() {
        const jobs=this.jobs||[];
        this.jobOffset=Math.min(this.jobOffset||0,Math.max(0,Math.ceil(jobs.length/5)-1));

        this.jobInfo.text=jobs.length?jobs.length+' active   ·   '+jobs[0].name:'Builds and downloads';
        this.jobNext.visible=jobs.length>5;
        this.jobEmpty.visible=this.jobHelp.visible=!jobs.length;
        this.jobTitle.text=jobs.length?jobs.length+' active'+(jobs.length>5?
            '   ·   Page '+(this.jobOffset+1)+' of '+Math.ceil(jobs.length/5):''):'No active downloads or jobs';
        this.jobRows.forEach(({bg,index,name,value,progress},i)=>{
            const n=this.jobOffset*5+i, job=jobs[n];
            bg.visible=index.visible=name.visible=value.visible=!!job;
            progress.visible=Number.isFinite(job?.pct);
            if(!job)return;
            if(progress.pct!==job.pct){
                progress.pct=job.pct;
                progress.queue_repaint();
            }
            name.set_width((progress.visible?267:400)*this.s);
            index.setCaption(String(n+1).padStart(2,'0'));
            name.text=[job.name,job.detail].filter(Boolean).join('   ·   ');
            value.text=job.pct!=null?Math.floor(job.pct)+'%':job.start?duration(Math.max(0,Math.floor(Date.now()/1000-job.start))):'Running';
        });
    }
    addMeter() {
        const strip=new St.BoxLayout({style:'spacing:4px;'});
        this.jobRing=new St.DrawingArea();
        this.jobRing.set_size(28*this.s,28*this.s);
        this.jobRing.connect('repaint',actor=>{
            const cr=actor.get_context();
            try {
                const [w,h]=actor.get_surface_size();
                cr.scale(w/28,h/28);
                paintProgress(cr,this.jobs?.[0]?.pct,Date.now());
            } finally {cr.$dispose();}
        });
        strip.add_child(this.jobRing);
        this.jobValue=new St.Label({style:'padding:6px 0px;font-size:12px;font-weight:600;color:#eeeeee;'});
        strip.add_child(this.jobValue);
        this.jobMeter=new St.Button({child:strip,visible:false,reactive:true});
        this.jobMeter.connect('clicked',()=>{this.closePalette();this.switchView('Jobs');});
        this.row.add_child(this.jobMeter);
    }
    updateMeter() {
        if(!this.jobMeter)return;
        const job=this.jobs[0];
        this.jobMeter.visible=!!job;
        if(!job)return;
        const elapsed=job.start?duration(Math.max(0,Math.floor(Date.now()/1000-job.start))):'';
        const value=job.pct==null?(job.detail||elapsed):Math.floor(job.pct)+'%';
        this.jobValue.text=String(value||'Running').slice(0,10)+(this.jobs.length>1?' +'+(this.jobs.length-1):'');
        if(this.jobMeter.set_accessible_name)this.jobMeter.set_accessible_name(job.name+' '+value);
        this.jobRing.queue_repaint();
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
            }
        },{argv:['/usr/bin/timeout','10','/usr/bin/python3',path+'/devstatus.py',repo.root]});
    }
    dockerText() {
        const c=this.containers;
        this.dockerLabel.reactive=!!c&&c.length>1;
        this.dockerLabel.label=!c?'Unavailable':!c.length?'None running':c.length+' running · '+c[this.containerIndex%c.length];
    }
    searchPath() {
        const local=path+'/search';
        return GLib.file_test(local,GLib.FileTest.IS_EXECUTABLE)?local:GLib.find_program_in_path('flow-search');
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
        ]) {
            if(id.startsWith('flow-search-') && !this.searchPath())continue;
            if(manager.addHotKey(id,combo,action)) this.shortcuts.push(id);
            else Main.notify('Flow','Shortcut already in use: '+combo);
        }
    }
    launchSearch() {
        const search=this.searchPath();
        if(search)Util.spawn([search]);
        else this.showPalette();
    }
    launchZed() {
        const local=GLib.get_home_dir()+'/.local/bin/zed';
        const editor=GLib.file_test(local,GLib.FileTest.IS_EXECUTABLE)?local:GLib.find_program_in_path('zed');
        if(editor)Util.spawn([editor]);
        else Main.notify('Flow','Zed is not installed or is missing from PATH.');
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
        this.activityValues=bars.map(v=>v/peak);
        this.activityGraph.queue_repaint();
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
        this.repoNext.visible=d.repos.length>1;
        this.portNext.visible=d.ports.length>3;
        const repo=d.repos[this.repoIndex%Math.max(1,d.repos.length)];
        f.repo.text=repo?.label||'No project detected';
        this.devExtras(repo);
        let offset=3*(this.portIndex%Math.max(1,Math.ceil(d.ports.length/3)));
        this.shown=d.ports.slice(offset,offset+3);
        this.ports.forEach((b,i)=>{
            let item=this.shown[i];
            b.label=item?':'+item[0]+'   '+item[1].slice(0,12):i===0?'None detected':'—';
            b.visible=!!item||i===0;
            b.reactive=!!item;
        });
    }
    openLoad() {
        const apps=this.appOrder||[];
        const peak=key=>apps.reduce((best,a)=>{
            const data=this.appUsage?.get(a);
            return data&&(!best||data[key]>this.appUsage.get(best)[key])?a:best;
        },null);
        const cpu=peak('cpu');
        this.loadSelection=cpu&&this.appUsage.get(cpu).cpu>=1?cpu:peak('rss');
        this.runningPage=Math.floor(Math.max(0,apps.indexOf(this.loadSelection))/this.runningRows.length);
        this.switchView('Apps');
    }
    buildRunningApps() {
        this.layer=this.views.Apps;
        this.runningPage=0;
        this.runningTitle=this.label('Running apps',32,108,260,14,'#f5f5f5');
        this.label('CPU',330,109,88,12,'#afafb4').style+='text-align:right;';
        this.label('Memory',438,109,108,12,'#afafb4').style+='text-align:right;';
        this.runningRows=[];
        for(let i=0;i<5;i++){
            const y=140+i*45;
            const row={};
            row.button=this.button('',20,y,580,42,()=>this.activateApp(row.app),'flow-detail');
            row.icon=this.put(new St.Bin({reactive:false}),34,y+10,22,22);
            row.name=this.label('',70,y+9,245,13,'#f5f5f5');
            row.cpu=this.label('',320,y+9,98,13,'#dedee2',500);
            row.ram=this.label('',430,y+9,116,13,'#dedee2',500);
            row.cpu.style+='text-align:right;';
            row.ram.style+='text-align:right;';
            row.arrow=this.label('›',570,y+6,18,17,'#929296');
            this.runningRows.push(row);
        }
        this.runningNote=this.label('',32,378,395,12,'#afafb4',400);
        this.runningPrev=this.button('‹',444,370,42,36,()=>{this.runningPage--;this.renderRunningApps();},'flow-soft');
        this.runningIndex=this.label('',490,377,60,12,'#dedee2');
        this.runningIndex.style+='text-align:center;';
        this.runningNext=this.button('›',554,370,42,36,()=>{this.runningPage++;this.renderRunningApps();},'flow-soft');
        this.runningPrev.set_accessible_name('Previous apps');
        this.runningNext.set_accessible_name('Next apps');
    }
    activateApp(app) {
        if(!app)return;
        const windows=app.get_windows().filter(w=>!w.skip_taskbar);
        const target=cycleWindow(windows,global.display.focus_window);
        if(target)Main.activateWindow(target);
    }
    formatMemory(bytes) {
        return bytes>=1073741824?(bytes/1073741824).toFixed(2)+' GiB':Math.round(bytes/1048576)+' MiB';
    }
    renderRunningApps() {
        const apps=this.appOrder||[];
        this.homeApps.label='Apps  '+apps.length;
        if(this.view!=='Apps')return;
        const size=this.runningRows.length,pages=Math.max(1,Math.ceil(apps.length/size));
        this.runningPage=Math.max(0,Math.min(pages-1,this.runningPage));
        this.runningTitle.text='Running apps   ·   '+apps.length;
        this.runningIndex.text=(this.runningPage+1)+' / '+pages;
        this.runningIndex.visible=pages>1;
        this.runningPrev.visible=this.runningPage>0;
        this.runningNext.visible=this.runningPage<pages-1;
        this.runningNote.text=!apps.length?'No apps with open windows':!this.appUsage?'Measuring usage…':
            'CPU share and resident memory include child processes';
        this.runningRows.forEach((row,i)=>{
            const app=apps[this.runningPage*size+i];
            for(const actor of [row.button,row.icon,row.name,row.cpu,row.ram,row.arrow])actor.visible=!!app;
            if(row.app!==app){
                row.app=app;
                row.icon.set_child(app?app.create_icon_texture(22):null);
            }
            if(!app)return;
            const data=this.appUsage?.get(app);
            row.button.style_class=app===this.loadSelection?'flow-detail flow-active-app':'flow-detail';
            row.name.text=app.get_name();
            row.cpu.text=data?data.cpu.toFixed(1)+'%':'—';
            row.ram.text=data?this.formatMemory(data.rss):'—';
            row.button.set_accessible_name(row.name.text+', CPU '+row.cpu.text+', memory '+row.ram.text);
        });
    }
    clearUsageHover() {
        if(this.usageDelay) Loop.source_remove(this.usageDelay);
        this.usageDelay=0;
        this.hoverApp=null;
        this.usageTip.visible=false;

    }
    beginUsageHover(app) {
        this.clearUsageHover();
        this.hoverApp=app;

        this.nextUsage=0;
        this.usageDelay=Loop.timeout_add(900,()=>{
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
        const ram=data?this.formatMemory(data.rss):'';
        this.usageTip.text=name+'     ·     '+(data?
            'CPU  '+data.cpu.toFixed(1)+'%      RAM  '+ram:'Usage unavailable');
        const width=Math.min(this.root.width-32*this.s,this.usageTip.get_preferred_width(-1)[1]);
        this.usageTip.set_size(width,40*this.s);
        this.usageTip.set_position(Math.round((this.root.width-width)/2),44*this.s);
    }
    updateBusiest(apps) {
        if(this.usageJob || GLib.get_monotonic_time() < (this.nextUsage || 0)) return;
        this.nextUsage=GLib.get_monotonic_time()+(this.hoverApp||this.view==='Apps'||(this.open&&this.view==='Home')?950000:5000000);
        const groups=apps.map(app=>app.get_windows().map(w=>w.get_pid()));
        this.usageJob=Util.spawnCommandLineAsyncIO('',(out,err,code)=>{
            this.usageJob=null;
            if(this.dead) return;
            let report={};
            try {if(code===0)report=JSON.parse(out);} catch(_) {}
            this.appUsage=new Map(apps.map((app,i)=>[app,report.stats?.[i]]));
            this.busiest=apps[report.busiest];
            this.renderRunningApps();
            this.renderUsage();
            for(const [app,dot] of this.dots) dot.visible=app===this.busiest;
        },{argv:['/usr/bin/timeout','4','/usr/bin/python3',path+'/busiest.py',JSON.stringify(groups),'--stats']});
    }
    pageApps(delta) {
        if(!this.pages||this.pages<2)return;
        this.page=(this.page+delta+this.pages)%this.pages;
        this.refresh();
    }
    refreshMeters(apps,focus) {
        const read=file=>{
            try{return imports.byteArray.toString(GLib.file_get_contents(file)[1]);}
            catch(_){return '';}
        };
        const now=GLib.get_monotonic_time()/1e6;
        if(!this.counters||now-this.counters.time>=.8){
            const sample=compactCounters(read,now);
            this.rates=intervalStats(sample,this.counters);
            this.counters=sample;
        }
        this.homeStats={...this.power,...this.rates,job:this.jobs?.[0]};
        const recent=(this.recentApps||[]).filter(a=>apps.includes(a)&&a!==focus);
        if(focus)recent.unshift(focus);
        for(const app of apps)if(!recent.includes(app))recent.push(app);
        this.recentApps=recent;
        const shown=recent.slice(0,3);
        if(!this.visibleApps||shown.length!==this.visibleApps.length||shown.some((app,i)=>app!==this.visibleApps[i])){
            this.visibleApps=shown;
            this.homeIcons.destroy_all_children();
            for(const app of shown){
                const icon=app.create_icon_texture(16);
                icon.reactive=false;
                this.homeIcons.add_child(icon);
            }
        }
        this.tasksButton.set_accessible_name(this.jobs?.length?'Show active jobs':'Show running apps');
        this.statusArt.queue_repaint();
    }
    refresh() {
        const running=Cinnamon.AppSystem.get_default().get_running().filter(a=>a.get_windows().some(w=>!w.skip_taskbar));
        // Keep targets in place when Cinnamon reorders apps on focus changes.
        const apps=(this.appOrder||[]).filter(app=>running.includes(app));
        for(const app of running)if(!apps.includes(app))apps.push(app);
        if(apps.length!==this.appOrder?.length||apps.some((app,i)=>app!==this.appOrder[i]))this.nextUsage=0;
        this.appOrder=apps;
        this.renderRunningApps();
        let focus=apps.find(a=>a.get_windows().includes(global.display.focus_window));
        let timers=applets('cinnamon-timer@jake1164').filter(a=>a.state==='running')
            .map(a=>duration(a.timerDuration)).join('  ');
        this.focusTick(Date.now());
        this.updateContests();
        if(this.end||this.paused) timers=(timers+'  '+(this.paused?'Ⅱ ':'')+this.durationButton.label).trim();
        const local=GLib.DateTime.new_now(indiaZone);

        if(timers.length>19) timers='… '+timers.trim().split(/\s+/).slice(-1)[0];
        const compactBudget=276-(this.earbuds?78:0)-(this.jobs?.length?108:0);
        let capacity=Math.max(1,Math.floor((compactBudget-(timers?timers.length*10+30:0))/37));
        this.pages=Math.max(1,Math.ceil(apps.length/capacity));
        if(focus&&focus!==this.lastFocus)this.page=Math.floor(apps.indexOf(focus)/capacity);
        this.lastFocus=focus;
        this.page=Math.min(this.page,this.pages-1);
        let visible=apps.slice(this.page*capacity,(this.page+1)*capacity);
        let key=JSON.stringify([visible.map(a=>a.get_id()||a.get_name()),visible.indexOf(focus),!!timers,this.pages,this.page]);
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
                let b=new St.Button({style_class:app===focus?'flow-icon flow-active-app':'flow-icon',child:stack,can_focus:true});
                b.set_accessible_name(app.get_name());
                b.connect('clicked',()=>this.activateApp(app));
                b.track_hover=true;
                b.connect('notify::hover',()=>{
                    if(b.hover)this.beginUsageHover(app);
                    else if(this.hoverApp===app)this.clearUsageHover();
                });
                this.row.add_child(b);
            }
            if(this.pages>1){
                const more=new St.Button({style_class:'flow-pager',label:(this.page+1)+'/'+this.pages+'  ›',can_focus:true});
                more.set_accessible_name('Next app page, '+(this.page+1)+' of '+this.pages);
                more.connect('clicked',()=>this.pageApps(1));
                this.row.add_child(more);
            }
            if(timers){
                this.timer=new St.Button({style_class:'flow-timer',can_focus:true});
                this.timer.connect('clicked',()=>{this.closePalette();this.switchView('Home');});
                this.row.add_child(this.timer);
            }
            this.clock=new St.Button({label:'',style_class:'flow-small-clock',can_focus:true});
            this.clock.connect('clicked',()=>{this.closePalette();this.switchView('Calendar');this.showMonth();});
            this.row.add_child(this.clock);
            this.batteryLabel=new St.Label({reactive:true,style_class:'flow-charge'});
            this.batteryLabel.connect('button-release-event',()=>{this.closePalette();this.controls('light');return true;});
            this.row.add_child(this.batteryLabel);
            this.addBuds();
            this.addMeter();
        }
        this.trackJobs(apps);
        if(apps.length) this.updateBusiest(apps);
        this.readPower();
        this.refreshMeters(apps,focus);
        this.batteryLabel.visible=!!this.batteryText;
        this.batteryLabel.text=this.batteryText;
        this.batteryLabel.style_class=this.batteryLow?'flow-charge-low':'flow-charge';
        if(timers) this.timer.label=timers;

        this.clock.label=local.format('%I:%M %p');
        this.clock.set_accessible_name(local.format('Calendar, %a %d %b, %I:%M %p'));
        const hints={
            Clips:'Click to copy. History stays in memory until you clear it or reload Flow.',
            Activity:'Active time excludes idle periods. Usage stays on this computer.',
            Jobs:'Flow tracks supported downloads, builds and wrapped commands.',
            System:'Select a card for device settings or more detail.'
        };
        this.hint.text=Date.now()<this.until?this.feedback:(hints[this.view]||'');
        const limit=Main.layoutManager.primaryMonitor.width/this.s-16;
        this.small=Math.min(limit,208);
        this.glance.text=this.clock.label;
        this.homeDate.label=this.clock.label+(this.batteryText?'   '+this.batteryText:'');
        this.place();
    }
    place() {
        let m=Main.layoutManager.primaryMonitor, s=this.s;
        const palette=this.palette.visible;
        const home=!palette&&this.view==='Home';
        const fullWidth=palette?560:644,fullHeight=home?346:382;
        const factor=Math.max(.1,Math.min(1,(m.width-16)/(fullWidth*s),
            ((m.height||900)-52-44*s)/((palette?325:fullHeight)*s)));
        const width=fullWidth*factor;
        this.body.set_scale(factor,factor);
        let w=Math.round((this.small+(width-this.small)*this.p)*s);
        let h=Math.round((32+(12+(palette?325:fullHeight)*factor)*this.p)*s);
        w=Math.min(m.width-16,Math.max(w,Math.round(this.small*s+40*s*this.p)));
        this.root.set_size(w,h);
        this.particles.visible=this.glance.visible=this.p<.28;
        if(this.particles.visible){
            this.particles.set_size(w,32*s);
            this.particles.set_position(0,h-32*s);
            this.glance.set_size(82*s,22*s);
            this.glance.set_position(Math.round((w-82*s)/2),5*s);
            this.glance.opacity=this.particles.opacity=Math.round(255*(1-this.p/.28));
        }
        this.row.visible=!home&&this.p>.72;
        this.root.set_position(Math.round(m.x+(m.width-w)/2),m.y);
        const rowWidth=this.row.get_preferred_width(-1)[1];
        const available=Math.max(1,w-(36+36*this.p)*s);
        const rowScale=Math.min(1,available/Math.max(1,rowWidth));
        this.row.set_scale(rowScale,rowScale);
        this.pinButton.visible=this.p>.93;
        this.pinButton.set_scale(home?factor:1,home?factor:1);
        this.pinButton.set_position(home?w/2+259*s*factor:w-48*s,(home?44-25*factor:8)*s);
        const statusOffset=Math.max(0,available-rowWidth);
        this.row.set_position(Math.round(18*s),Math.round((22-14*rowScale)*s));
        this.clock.translation_x=Math.round(statusOffset);
        this.batteryLabel.translation_x=Math.round(statusOffset);
        if(this.buds)this.buds.translation_x=Math.round(statusOffset);
        this.jobMeter.translation_x=Math.round(statusOffset);
        // A small lift as the dashboard settles, using the existing spring.
        const lift=Main.animations_enabled && this.open?4*Math.sin(Math.PI*this.p):0;
        this.body.set_position(Math.round((w-620*s*factor)/2),Math.round((44*(1-factor)-(home?36*factor:0)+(this.p-1)*24-lift)*s));
        const fade=Math.max(0,Math.min(1,(this.p-.38)/.62));
        this.body.opacity=Math.round(255*fade*fade*(3-2*fade));
        this.body.visible=fade>0;
    }
    hover(pointer=global.get_pointer()) {
        let [x,y]=pointer, r=this.root, margin=(this.open?30:4)*this.s;
        let near=x>=r.x-margin && x<=r.x+r.width+margin && y>=r.y && y<=r.y+r.height+margin;
        if(this.dragging && !this.palette.visible && near && y<=r.y+r.height) this.openShelf();
        if(this.quickDrag||this.joinBox.visible||this.pinned||this.palette.visible||Date.now()<(this.holdUntil||0))near=true;
        if(this.shelfJob && !this.palette.visible && !this.pinned) near=false;
        if(near) this.leave=0;
        else if(++this.leave<4) return;
        if(near===!!this.open) return;
        this.open=near;

        if(!Main.animations_enabled){
            this.p=near?1:0;
            this.velocity=0;
            if(this.frame){Loop.source_remove(this.frame);this.frame=0;}
            if(!near&&this.view!=='Home')this.switchView('Home');
            this.place();
        }
        if(!near){this.durationMenu.visible=false;this.providerPanel.visible=false;}
        if(near) {this.history=[];this.nextHomeRead=0;this.sample();}
        if(this.frame||!Main.animations_enabled) return;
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
        if(this.palette?.visible)return;
        if(this.view==='Quick'){
            if(!this.quickDrag&&!this.joinBox.visible&&Date.now()>=this.nextControlRead){
                this.nextControlRead=Date.now()+3000;
                const key=this.quickPage;
                if(!this.quickWork[key]&&!this.quickLevels[key]?.timer)
                    this.requestControl(key,{action:'read'},true);
            }
            return;
        }
        this.homeTick();
        if(this.view==='Home'){
            if(!this.palette.visible&&!this.quickDrag&&Date.now()>=(this.nextHomeRead||0)){
                this.nextHomeRead=Date.now()+3000;
                this.requestControl('home',{action:'read'},true);
            }
            return;
        }
        if(this.tracking) {this.readActivity();return;}
        if(['Calendar','Tools','Jobs','Clips'].includes(this.view))return;
        if(this.job) return;
        this.job=Util.spawnCommandLineAsyncIO('',(out,err,code)=>{
            this.job=null;
            if(this.dead) return;
            let d;
            try {
                d=JSON.parse(out);
                if(!d || typeof d.battery!=='string' ||
                    !Array.isArray(d.interfaces) ||
                    !['temp','network','bt','agents'].every(k=>typeof d[k]==='string') ||
                    !['cpu','ram','disk'].every(k=>Number.isFinite(d[k]) && d[k]>=0 && d[k]<=100) ||
                    !['used','free','time','rx','tx','busy','total'].every(k=>Number.isFinite(d[k]) && d[k]>=0))
                    throw new Error('Incomplete sample');
            } catch(e) {
                this.last=null;this.history=[];this.cpuGraph?.queue_repaint();
                for(let meter of Object.values(this.meters||{})) meter.set_size(0,4*this.s);
                for(let field of Object.values(this.fields)) field.text='—';
                return;
            }
            let f=this.fields, stats=intervalStats(d,this.last);
            this.last=d;
            if(d.ports) {this.details=d;this.renderDev();}
            this.history.push(stats.cpu);
            this.history=this.history.slice(-35);
            this.cpuGraph.queue_repaint();
            for(let k of ['ram','disk']) this.meters[k].set_size(Math.max(1,Math.round(2.61*d[k]*this.s)),4*this.s);
            f.cpu.text=Math.round(stats.cpu)+'%';
            this.showBuds(d.earbuds);
            f.temp.text=d.temp;
            f.ram.text=d.ram+'%  ·  '+d.used+' GiB';
            f.disk.text=d.disk+'%  ·  '+d.free+' GiB free';
            for(let k of ['battery','network','bt','agents']) f[k].text=d[k];
            f.traffic.text=stats.traffic;
        },{argv:['/usr/bin/timeout','5','/usr/bin/python3',path+'/pulse.py'].concat(this.dev?['--dev']:[])});
    }
    destroy() {
        this.dead=true;
        if(this.palette?.visible)this.closePalette();
        this.endJoin();
        for(const level of Object.values(this.quickLevels||{}))if(level.timer)Loop.source_remove(level.timer);
        for(const proc of Object.values(this.quickWork||{}))try{proc.force_exit();}catch(e){}
        for(const task of Object.values(this.homeTasks||{}))task.cancellable.cancel();
        this.clearUsageHover();
        for(const task of [this.jobsProcess,this.dockerJob,this.ciJob])if(task)task.cancellable.cancel();
        if(this.contestJob) this.contestJob.cancellable.cancel();
        if(this.dragStart) Main.xdndHandler.disconnect(this.dragStart);
        if(this.dragEnd) Main.xdndHandler.disconnect(this.dragEnd);
        if(this.shelfJob) this.shelfJob.cancellable.cancel();
        if(this.usageJob) this.usageJob.cancellable.cancel();
        for(let id of this.shortcuts||[]) Main.keybindingManager.removeHotKey(id);
        for(let id of [this.poll,this.tick,this.frame]) if(id) Loop.source_remove(id);
        if(this.activityJob) this.activityJob.cancellable.cancel();
        if(this.job) this.job.cancellable.cancel();
        if(this.budsJob)this.budsJob.cancellable.cancel();
        Main.layoutManager.removeChrome(this.root);
        this.root.destroy();
    }
}
