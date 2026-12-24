// Validate native widget property names and actor assignments without a running desktop.
const {St,GLib,Clutter,Gio,GObject}=imports.gi;
const source=imports.byteArray.toString(GLib.file_get_contents(ARGV[0])[1]);

let checked=0;
function widget(type){
    const spec=new Map(type.list_properties().map(p=>[p.name,p]));

    return class extends Actor {
        constructor(options={}){
            super();
            this.type=type;
            const proxy=new Proxy(this,{set:(obj,key,value)=>{
                const p=spec.get(String(key).replace(/_/g,'-'));
                if(p){
                    checked++;
                    if(value instanceof Actor&&!GObject.type_is_a(value.type.$gtype,p.value_type))
                        throw TypeError(type.name+'.'+key+' cannot accept '+value.type.name);
                }
                obj[key]=value;
                return true;
            }});
            for(const [key,value] of Object.entries(options)){
                if(!spec.has(key.replace(/_/g,'-')))throw Error(type.name+' unknown property '+key);
                proxy[key]=value;
            }
            if(type===St.Entry)this.clutter_text=new Actor();
            return proxy;
        }
    };
}
class Actor {
    connect(){}
    set_accessible_name(){}
    set_size(){}
    set_position(){}
    add_child(){}
    queue_repaint(){}
    set_width(){}
    set_password_char(){}
}
const widgets={};
for(const kind of ['Button','DrawingArea','Label','Widget','Entry','Bin','BoxLayout'])
    widgets[kind]=widget(St[kind]);
const env={gi:{St:widgets,Clutter:{FixedLayout:widget(Clutter.FixedLayout)},GLib,Gio},byteArray:imports.byteArray,
    ui:{slider:{Slider:class extends Actor{constructor(){super();this.actor=new widgets.DrawingArea();}}}},misc:{}};
const {Flow,powerSnapshot}=new Function('imports',source+'\nreturn {Flow,powerSnapshot:typeof powerSnapshot==="function"?powerSnapshot:null}')(env);
const panel=Object.create(Flow.prototype);
Object.assign(panel,{s:1,root:new widgets.Widget(),body:new widgets.Widget(),fields:{},history:[],refresh(){},minutes:25,streak:0,end:0,paused:0,lastDay:0});
panel.build();
panel.focusTick(Date.now());
for(const page of panel.pagesOrder)panel.switchView(page);
panel.jobs=[{name:'Build',pct:10}];
panel.updateJobs();
panel.clips=['item'];
panel.drawClips();
if(checked<100)throw Error('Too few native properties checked');
if(ARGV[1]){
    const state=powerSnapshot(ARGV[1]);
    if(state.percent!==65||!state.connected||!state.charging)throw Error(JSON.stringify(state));
}
print('Cinnamon widget schema and assignment checks passed ('+checked+')');
