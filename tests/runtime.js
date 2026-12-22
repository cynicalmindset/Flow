const fs = require('fs'), vm = require('vm'), assert = require('assert');
let now=1000, callback;
const main={animations_enabled:true};
const importsMock={gi:{GLib:{TimeZone:{new:()=>null},get_monotonic_time:()=>now*1000}},
    ui:{main},misc:{util:{spawnCommandLineAsyncIO:(_,cb)=>{callback=cb;return {};}}}};
const FlowClass=vm.runInNewContext(fs.readFileSync(process.argv[2],'utf8')+'\nFlow;',
    {imports:importsMock,global:{get_pointer:()=>[0,0]}});
const f=Object.create(FlowClass.prototype);
Object.assign(f,{homeTick(){},fields:{cpu:{}},pip:{get_transformed_position:()=>[0,0],queue_repaint(){}},
    pipButton:{hover:true,translation_y:0},s:1,animateEscape(){}});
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
for(let i=0;i<100;i++){
    f.pipButton.hover=false; f.updatePip();
    f.pipButton.hover=true; f.updatePip();
    now+=150; f.updatePip();
    assert.equal(f.pip.translation_y,main.animations_enabled?-4:0);
    now+=150; f.updatePip();
    assert.equal(f.pip.translation_y,0);
    main.animations_enabled=!main.animations_enabled;
}
console.log('Malformed samples, late callback and 100 hover cycles passed');
