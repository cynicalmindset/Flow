const fs = require('fs'), vm = require('vm'), assert = require('assert');
let now=1000, callback;
const main={animations_enabled:true};
const importsMock={mainloop:{},gi:{St:{},Clutter:{},GLib:{TimeZone:{new:()=>null},get_monotonic_time:()=>now*1000}},
    ui:{main},misc:{util:{spawnCommandLineAsyncIO:(_,cb)=>{callback=cb;return {};}}}};
const FlowClass=vm.runInNewContext(fs.readFileSync(process.argv[2],'utf8')+'\nFlow;',
    {imports:importsMock,global:{stage:{set_key_focus(){}},get_pointer:()=>[0,0]}});
const f=Object.create(FlowClass.prototype);
Object.assign(f,{homeTick(){},fields:{cpu:{}},s:1});
for(const data of ['', 'null','{}','{"battery":false}', 'broken']){
    f.sample();
    callback(data);
    assert.equal(f.fields.cpu.text,'—');
    assert.equal(f.job,null);
}
f.sample();
f.dead=true;
f.fields=null;
callback('broken');
f.dead=false;
console.log('Malformed samples and late callback passed');

// Exercise the notch controls without a display or access to real devices.
class Actor {
    // Clutter.Actor.content accepts Clutter.Content, never another actor.
    set content(value) { if(value instanceof Actor)throw TypeError('Expected Clutter.Content'); }
    constructor(props={}) { Object.assign(this,props); this.events={}; this.children=[]; }
    connect(name, cb) { this.events[name]=cb; }
    set_child(actor) { this.children=actor?[actor]:[]; }
    add_child(actor) { this.children.push(actor); }
    set_accessible_name(name) { this.accessible=name; }
    queue_repaint() {}
    set_position(x,y) { this.x=x;this.y=y; }
    set_width(w) { this.w=w; }
    set_size(w,h) { this.w=w;this.h=h; }
    click() { this.events.clicked(); }
    set_password_char(ch) { this.mask=ch; }
    set_text(t) { this.text=t; }
    get_text() { return this.text; }
}
Object.assign(importsMock.gi.St,{BoxLayout:Actor,Bin:Actor,DrawingArea:Actor,Widget:Actor,Button:Actor,Label:Actor,Entry:class extends Actor{
    constructor(props) { super(props);this.clutter_text=new Actor(); }
}});
importsMock.gi.Clutter.FixedLayout=Actor;
importsMock.ui.slider={Slider:class extends Actor {
    constructor(){super();this.actor=new Actor();}
    setValue(v){this.value=v;}
}};
let modal=false;
main.pushModal=()=>modal=true;
main.popModal=()=>modal=false;
const q=Object.create(FlowClass.prototype);
Object.assign(q,{s:1, body:new Actor(), view:'Home', homeSound:{}, homeBattery:{},
    switchView(name){this.view=name;}});
q.buildControls();
const replies={sound:{volume:32, muted:true, rows:[]},light:{brightness:55},
    wifi:{enabled:true, rows:Array.from({length:5},(_,i)=>({
        id:'ap'+i,name:'Network '+i,active:i===0,security:'wpa-psk',strength:80
    }))}};
let last, requests=[];
importsMock.gi.Gio={SubprocessFlags:{},Subprocess:{new(argv){
    return {communicate_utf8_async(input, _, cb){
        last=JSON.parse(input);requests.push(last);
        assert(!argv.join(' ').includes('sample phrase'));
        cb({communicate_utf8_finish:()=>[true,JSON.stringify(replies[last.page])]},null);
    }};
}}};
q.controls('sound');
q.controls('light');
q.controls('wifi');
assert.deepEqual(requests.map(r=>r.page),['sound','light','wifi']);
assert.equal(q.quickLevels.sound.slider.value,.32);
assert.equal(q.quickLevels.light.slider.value,.55);
assert.equal(q.muteButton.label,'Unmute');
q.nextQuick.click();
assert(q.quickRows[0].name.text.includes('Network 4'));
q.prevQuick.click();
q.quickRows[0].button.click();
assert(requests.some(r=>r.action==='disconnect' && r.id==='ap0'));
q.quickRows[1].button.click();
assert(modal && q.secret.clutter_text.mask);
q.secret.clutter_text.set_text('sample phrase');
q.endJoin(true);
assert(!modal && q.secret.clutter_text.text==='');
assert(requests.some(r=>r.action==='connect' && r.id==='ap1' && r.password==='sample phrase'));
q.radioButton.click();
assert.equal(last.action,'power');
assert.equal(last.value,false);
q.muteButton.click();
assert.equal(last.action,'mute');
console.log('Quick controls, pagination, Wi-Fi prompt and password clearing passed');

const intervalStats=vm.runInNewContext(fs.readFileSync(process.argv[2],'utf8')+'\nintervalStats;',
    {imports:importsMock});
const baseline={time:1,total:100,busy:30,interfaces:['eth0'],rx:100,tx:400};
const next={time:3,total:108,busy:32,cpu:4,interfaces:['eth0'],rx:2148,tx:4194704};
assert.equal(intervalStats(next,baseline).cpu,25);
assert.equal(intervalStats(next,baseline).traffic,'↓ 1 KiB/s     ↑ 2.0 MiB/s');
assert.equal(intervalStats(next,null).cpu,4);
for(const change of [{time:1},{time:8},{interfaces:['wifi']},{rx:0},{tx:0}])
    assert.equal(intervalStats({...next,...change},baseline).traffic,'Measuring…');
assert.equal(intervalStats({...next,interfaces:[]},baseline).traffic,'—');
console.log('CPU and network interval checks passed');

const deferred=[];
importsMock.gi.Gio.Subprocess.new=()=>({communicate_utf8_async(input,_,cb){
    const request=JSON.parse(input);
    requests.push(request);
    deferred.push(()=>cb({communicate_utf8_finish:()=>[true,JSON.stringify(replies[request.page])]},null));
}});
q.controls('sound');
q.controls('light');
assert.equal(q.quickPage,'light');
q.requestControl('sound',{action:'volume',value:15});
q.requestControl('sound',{action:'volume',value:35});
q.muteButton.click();
q.requestControl('sound',{action:'volume',value:55});
const start=requests.length;
while(deferred.length)deferred.shift()();
assert.deepEqual(requests.slice(start).map(r=>r.value??r.action),[35,'mute',55]);
assert(q.quickStatus.text.includes('55%'));
q.controls('wifi');
while(deferred.length)deferred.shift()();
q.nextControlRead=0;
q.sample();
q.radioButton.click();
while(deferred.length)deferred.shift()();
assert.equal(requests[requests.length-1].action,'power');
console.log('Brightness navigation, queued writes and background refresh passed');

q.controls('light');
while(deferred.length)deferred.shift()();
assert.equal(q.quickRows[2].detail.text,'70%');
q.quickRows[2].button.click();
assert.equal(requests[requests.length-1].value,70);
while(deferred.length)deferred.shift()();
importsMock.gi.Clutter.KEY_Right=1;
let focused=false;
q.quickTabs.wifi.grab_key_focus=()=>focused=true;
q.quickTabs.light.events['key-press-event'](null,{get_key_symbol:()=>1});
assert(focused && q.quickPage==='wifi');
while(deferred.length)deferred.shift()();
assert(q.quickRows[0].button.accessible.includes('Disconnect'));
q.quickRows[0].button.events['button-press-event']();
q.quickData.rows.shift();
q.paintControls(0);
const count=requests.length;
q.quickRows[0].button.click();
assert.equal(requests.length,count);
replies.wifi={error:'Adapter unavailable'};
q.requestControl('wifi');
deferred.shift()();
assert(!q.quickRows[0].button.visible && !q.quickRows[0].detail.visible);
assert.equal(q.quickStatus.text,'Adapter unavailable');
console.log('Control Center presets, tab navigation and stale device checks passed');

// Build Home with the same slider state as the detail panel.
q.view='Home';
q.buildHomeControls();
replies.home={wifi:{enabled:true,rows:[{active:true,name:'Desk'}]},
    bt:{enabled:false,rows:[]},wired:{rows:[]},sound:{volume:82,muted:false},light:{brightness:40}};
q.requestControl('home');
deferred.shift()();
assert.equal(q.homeDevices.wifi.info.text,'Desk');
assert.equal(q.homeDevices.bt.info.text,'Off');
assert.equal(q.quickLevels.light.home.slider.value,.4);
assert.equal(q.quickLevels.sound.slider.value,.82);
q.requestControl('home');
replies.wifi={enabled:false,rows:[]};
q.homeDevices.wifi.icon.click();
assert.equal(requests[requests.length-1].value,false);
deferred.pop()();
deferred.shift()();
assert.equal(q.homeDevices.wifi.info.text,'Off');
assert.equal(q.homeDevices.wifi.icon.style_class,'flow-radio');
q.homeDevices.bt.details.click();
assert.equal(q.quickPage,'bt');
replies.bt={enabled:true,rows:[]};
while(deferred.length)deferred.shift()();
const scaled=new importsMock.ui.slider.Slider();
Object.assign(scaled.actor,{width:240,get_transformed_size:()=>[120,20],get_transformed_position:()=>[50,10]});
scaled._moveHandle=x=>assert.equal(x,170);
q.bindLevel('sound',scaled,{},'Volume');
scaled._moveHandle(110,20);
console.log('Home sliders, scaled dragging, direct toggles and stale read protection passed');
let timers=[];
importsMock.mainloop.timeout_add=(delay,fn)=>timers.push(fn);
q.view='Home';
const sound=q.quickLevels.sound;
sound.home.slider.events['value-changed'](null,.22);
sound.home.slider.events['value-changed'](null,.44);
assert.equal(timers.length,1);
assert.equal(sound.info.text,'44%');
assert.equal(sound.home.info.text,'44%');
timers.shift()();
assert.equal(requests[requests.length-1].value,44);
replies.sound={volume:43,muted:false,rows:[]};
deferred.shift()();
assert.equal(sound.home.info.text,'43%');
assert.equal(sound.slider.value,.43);
console.log('Continuous slider feedback and device readback passed');

// Build every screen with its real actor geometry and page-switching code.
const panel=Object.create(FlowClass.prototype);
Object.assign(panel,{s:1,root:new Actor(),body:new Actor(),fields:{},history:[],refresh(){}});
panel.build();
for(const page of panel.pagesOrder){
    panel.switchView(page);
    assert.equal(panel.quick.visible,page==='Quick');
    assert.equal(panel.tabs[panel.tabs[page]?page:'Tools'].style_class,'flow-selected');
    for(const [name,view] of Object.entries(panel.views))assert.equal(view.visible,page===name);
    assert.equal(Object.values(panel.tabs).filter(b=>b.style_class==='flow-selected').length,1);
}
panel.jobs=[];
panel.updateJobs();
assert(panel.jobEmpty.visible&&!panel.jobNext.visible);
panel.jobs=Array.from({length:6},(_,i)=>({name:'Task '+(i+1),pct:i*10}));
panel.updateJobs();
assert(panel.jobNext.visible&&!panel.jobEmpty.visible);
panel.jobNext.click();
assert.equal(panel.jobRows[0].index.caption,'06');
assert.equal(panel.jobRows[0].value.text,'50%');
assert(!panel.jobRows[1].bg.visible);
panel.jobs.pop();
panel.updateJobs();
assert.equal(panel.jobOffset,0);
panel.clips=['alpha','beta'];
panel.drawClips();
assert(!panel.clipEmpty.visible&&panel.clipRows[1].button.visible);
panel.clips=[];
panel.drawClips();
assert(panel.clipEmpty.visible&&!panel.clipRows[1].button.visible);
panel.switchView('Home');
panel.moveMonth(-1);
assert.equal(panel.monthLabel.text.length,3);
panel.openProvider('claude');
assert(panel.providerPanel.visible);
panel.switchView('System');
assert(!panel.providerPanel.visible);
console.log('All notch pages, calendar, account overlay, job paging and clipboard states passed');

const artwork=vm.runInNewContext(fs.readFileSync(process.argv[2],'utf8')+'\n({paintMatrix,paintGraph,paintField})',
    {imports:importsMock});
let marks=0;
const canvas={setLineWidth(){},arcNegative(){},lineTo(){},stroke(){},rectangle(){},setSourceRGB(){},setSourceRGBA(){},newSubPath(){},fill(){},arc(x,y,r){
    assert(x>=0&&y>=0&&Number.isFinite(r)&&r>0);marks++;
}};
artwork.paintMatrix(canvas,'DEVELOPER',119,16);
assert(marks>80);
marks=0;
artwork.paintGraph(canvas,249,39,[0,.4,1],35,7);
assert.equal(marks,245);
artwork.paintField(canvas,620,472,0,false);
assert(marks>245);
console.log('Matrix lettering, CPU dots and particle field passed');

let savedState;
Object.assign(importsMock.gi.GLib,{
    get_user_data_dir:()=>'/mock',
    mkdir_with_parents(){},
    file_set_contents(_,value){savedState=value;},
    file_get_contents:()=>[true,savedState]
});
importsMock.byteArray={toString:v=>v};
Object.assign(panel,{minutes:25,end:1510000,paused:0,lastDay:0,streak:0});
panel.pauseFocus(10000);
assert.equal(panel.paused,1500000);
assert.equal(panel.end,0);
panel.loadFocus();
panel.focusTick(7400000);
assert.equal(panel.durationButton.label,'25:00');
assert.equal(panel.pauseButton.label,'Resume');
panel.pauseFocus(7400000);
assert.equal(panel.end,8900000);
panel.focusTick(7460000);
assert.equal(panel.durationButton.label,'24:00');
panel.toggleFocus();
assert.equal(panel.paused,0);
assert.equal(panel.end,0);
const cycle=vm.runInNewContext(fs.readFileSync(process.argv[2],'utf8')+'\ncycleWindow;', {imports:importsMock});
const [one,two,three]=[1,2,3].map(n=>({get_stable_sequence:()=>n}));
assert.equal(cycle([three,two,one],one),two);
assert.equal(cycle([two,one,three],two),three);
assert.equal(cycle([three,one,two],three),one);
assert.equal(cycle([],null),undefined);
panel.pages=3;panel.page=0;
panel.pageApps(-1);assert.equal(panel.page,2);
panel.pageApps(1);assert.equal(panel.page,0);
console.log('Pause persistence, resume, stop and stable multi-window cycling passed');

// Hit test the dashboard using its actual button bounds, including the top strip.
function hit(actor,x,y){
    if(actor.visible===false)return null;
    x-=actor.x||0;y-=actor.y||0;
    for(const child of [...actor.children].reverse()){
        const target=hit(child,x,y);
        if(target)return target;
    }
    if((actor.events.clicked||actor.reactive)&&actor.reactive!==false&&
       x>=0&&y>=0&&x<actor.w&&y<actor.h)return actor;
    return null;
}
const at=(x,y)=>hit(panel.body,x,y);
panel.switchView('Home');
panel.focusTick(7500000);
panel.renderLevel('sound',64,false);
panel.renderLevel('light',50);
panel.renderDevice('wifi',{enabled:true,rows:[]});
assert.strictEqual(at(54,141),panel.homeDevices.wifi.icon);
assert.strictEqual(at(143,141),panel.homeDevices.wifi.details);
assert.strictEqual(at(145,304),panel.quickLevels.sound.home.slider.actor);
assert.strictEqual(at(166,366),panel.quickLevels.light.home.slider.actor);
assert.strictEqual(at(230,278),panel.homeMute);
assert.strictEqual(at(485,210),panel.durationButton);
at(485,248).click();
assert(panel.durationMenu.visible);
at(421,191).click();
assert.equal(panel.minutes,15);
assert(!panel.durationMenu.visible);
assert.strictEqual(at(481,358),panel.stripButton);
at(238,69).click();
assert.equal(panel.view,'Calendar');
assert.strictEqual(at(550,126).label,'Today');
at(360,68).click();
assert.equal(panel.view,'Tools');
at(120,130).click();
assert.equal(panel.view,'System');
at(360,68).click();
assert.equal(panel.view,'Tools');
panel.quickPage='wifi';
panel.quickData={enabled:true,rows:[{name:'Desk',id:'desk',strength:90}]};
panel.switchView('Quick');
panel.paintControls(0);
assert.strictEqual(at(153,216),panel.quickRows[0].button);
assert.strictEqual(at(524,164),panel.radioButton);
assert.strictEqual(at(50,390),panel.scanButton);
panel.quickPage='light';
panel.quickData={brightness:55,rows:[]};
panel.paintControls(0);
assert.strictEqual(at(220,168),panel.quickLevels.light.slider.actor);
assert.strictEqual(at(50,390),panel.refreshQuick);
console.log('Home, timer menu, sliders, calendar, tools and control row hit targets passed');

main.layoutManager={primaryMonitor:{x:0,y:0,width:1440,height:900}};
const layout=Object.create(FlowClass.prototype);
Object.assign(layout,{s:1,p:0,small:208,view:'Home',palette:{visible:false}});
for(const k of ['root','particles','glance','body','row','pinButton','clock','batteryLabel','jobMeter']){
    layout[k]=new Actor();
    layout[k].set_scale=()=>{};
}
layout.row.get_preferred_width=()=>[0,340];
layout.place();
assert.deepEqual([layout.root.w,layout.root.h,layout.root.x],[208,32,616]);
assert(layout.glance.visible&&!layout.row.visible&&!layout.body.visible);
layout.p=1;
layout.place();
assert.deepEqual([layout.root.w,layout.root.h,layout.body.y],[644,390,-36]);
assert(!layout.glance.visible&&!layout.row.visible&&layout.body.visible);
layout.view='Tools';
layout.place();
assert(layout.row.visible&&layout.root.h===426);
console.log('Compact, Home and Tools layouts passed');

panel.switchView('Home');
at(368,68).click();
assert.equal(panel.view,'Apps');
panel.appOrder=Array.from({length:6},(_,i)=>({get_name:()=>'App '+i,create_icon_texture:()=>new Actor()}));
panel.appUsage=new Map([[panel.appOrder[0],{cpu:12.34,rss:1610612736}]]);
panel.renderRunningApps();
assert.equal(panel.homeApps.label,'Apps  6');
assert.equal(panel.runningRows[0].cpu.text,'12.3%');
assert.equal(panel.runningRows[0].ram.text,'1.50 GiB');
assert.equal(panel.runningRows[1].cpu.text,'—');
let selected;
panel.activateApp=app=>selected=app;
at(400,160).click();
assert.strictEqual(selected,panel.appOrder[0]);
at(574,384).click();
assert.equal(panel.runningRows[0].name.text,'App 5');
assert(!panel.runningRows[1].button.visible);
panel.appOrder.pop();
panel.renderRunningApps();
assert.equal(panel.runningPage,0);
assert(!panel.runningNext.visible);
console.log('Running app metrics, pagination, selection and removal passed');
panel.switchView('Home');
panel.jobs=[];
at(45,68).click();
assert.equal(panel.view,'System');
panel.switchView('Home');
at(99,68).click();
panel.renderRunningApps();
assert.equal(panel.view,'Apps');
assert(panel.runningRows[0].button.style_class.includes('flow-active-app'));
panel.switchView('Home');
at(150,68).click();
assert.equal(panel.view,'Apps');
panel.switchView('Home');
panel.jobs=[{name:'Build',pct:67}];
at(150,68).click();
assert.equal(panel.view,'Jobs');
console.log('Home battery, network, load and job shortcuts passed');

const compactCounters=vm.runInNewContext(fs.readFileSync(process.argv[2],'utf8')+'\ncompactCounters',{imports:importsMock});
const files={
    '/proc/stat':'cpu  25 0 5 60 10 0 0 0 12 3\ncpu0 22',
    '/proc/net/route':'Iface Destination Gateway Flags RefCnt Use Metric Mask\nwlan0 00000000 0 0003 0 0 600 00000000\neth0 00000000 0 0003 0 0 100 00000000',
    '/proc/net/dev':'lo: 100 0 0 0 0 0 0 0 400\nwlan0: 20 0 0 0 0 0 0 0 3\neth0: 1000 0 0 0 0 0 0 0 500'
};
const counters=t=>compactCounters(path=>files[path],t);
const first=counters(1);
assert.equal(first.total,100);
assert.equal(first.busy,30);
assert.equal(first.rx,1000);
assert.equal(first.tx,500);
files['/proc/stat']='cpu  30 0 5 75 10 0 0 0 12 3';
files['/proc/net/dev']='eth0: 5000 0 0 0 0 0 0 0 700';
const rates=intervalStats(counters(3),first);
assert.equal(rates.cpu,25);
assert.equal(rates.download,2000);
assert.equal(rates.upload,100);
files['/proc/net/route']='';
files['/proc/net/dev']='wlan0: 6000 0 0 0 0 0 0 0 800';
assert.equal(intervalStats(counters(3),first).download,null);
assert.equal(intervalStats(compactCounters(()=>'',4),first).cpu,null);
assert.equal(intervalStats({...first,time:3,rx:10},first).upload,null);
const compact=Object.create(FlowClass.prototype);
Object.assign(compact,{homeIcons:new Actor(),statusArt:new Actor(),tasksButton:new Actor(),power:{percent:62},jobs:[{pct:37}]});
compact.homeIcons.destroy_all_children=function(){this.children=[];};
const recent=panel.appOrder.slice(0,4);
compact.refreshMeters(recent,recent[3]);
assert.equal(compact.homeIcons.children.length,3);
assert.equal(compact.visibleApps[0],recent[3]);
assert.equal(compact.homeStats.percent,62);
assert.equal(compact.homeStats.job.pct,37);
compact.refreshMeters(recent.slice(0,2),recent[1]);
assert.equal(compact.visibleApps.length,2);
assert.equal(compact.visibleApps[0],recent[1]);
console.log('Compact CPU, network, route changes, jobs and app icons passed');
