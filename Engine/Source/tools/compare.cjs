'use strict';
const {point,grid}=require('./reference.cjs'),fs=require('node:fs'),assert=require('node:assert/strict'),{spawnSync}=require('node:child_process');
const exe=process.argv[2]||'target/release/roomtone-engine.exe',base=require('../examples/screen.json'),studio=require('../examples/studio.json'),dir=process.argv[3]||'evidence';
const input=[],labels=[];
const pick=(label,b,edit)=>{let a=structuredClone(b);a.grid=null;edit(a);labels.push(label);input.push(a)};
for(const v of require('../reference/cases.json'))pick('scalar',base,a=>{
 a.room.size=v.slice(0,3);a.sources[0].pos=v.slice(3,6);a.receivers[0].pos=v.slice(6,9);a.room.temperature_c=v[9];a.algorithms=['direct@1'];a.screens=[]
});
pick('screen12',base,a=>{a.grid=base.grid});pick('free',base,a=>a.screens=[]);
for(const y of [6,5.999999,6.000001])pick('grazing',base,a=>{a.sources[0].pos[1]=a.receivers[0].pos[1]=y});
for(const v of [-39,-15,0,15,85,90])pick('rotated',base,a=>{a.screens[0].yaw=v;if(v===90)a.screens[0].size[1]=3.8});
for(const x of [0,.3,.98])pick('alpha',base,a=>a.materials[0].alpha=[x,x,x]);
for(const x of [0,.5,1])pick('scatter',base,a=>a.materials[0].scatter=x);
for(const g of ['xy','xz','yz'])pick('slice',studio,a=>a.grid={plane:g,fixed:1.5,n:15});
pick('multi',studio,s=>{s.sources.push({...structuredClone(base.sources[0]),pos:[3,5,2],id:'S2',spectrum_db:[-4,3,-1]})});
pick('two screens',base,s=>s.screens.push({...structuredClone(s.screens[0]),pos:[3,4,1.5],id:'B2'}));
let seed=225;function rand(){seed=(1664525*seed+1013904223)>>>0;return seed/2**32}
for(let i=0;i<108;i++)pick('pattern',studio,a=>{
 const z=a.sources[0],d=z.device;
 d.pattern=['speaker','super','cardioid','omni'][i%4];d.yaw=360*rand();d.pitch=120*rand()-60;
 z.level_db=rand()*16-8;z.spectrum_db=[-3,-1,3];
 a.receivers[0].device.pattern=['cardioid','speaker','super'][i%3];
 a.receivers[0].device.yaw=360*rand();a.screens[0].yaw=rand()*110-55;
 a.materials[0].scatter=rand();a.materials[0].alpha=[rand()*.9,rand()*.9,rand()*.9]
});
const call=spawnSync(exe,['batch'],{input:input.map(x=>JSON.stringify(x)).join('\n')+'\n',encoding:'utf8',maxBuffer:40e6});
assert.equal(call.status,0,call.stderr);const rust=call.stdout.trim().split('\n').map(s=>JSON.parse(s));assert.equal(rust.length,input.length);
const failures=[];let cnt=0,max=0,relmax=0,scalarMax=0,masked=0;
const rows=['case,label,metric,js,rust,abs_error,relative_error,absolute_tolerance,pass'];
function check(i,k,a,b){
 if(a===null){masked++;a=0;b=b===null?0:1}
 else if(Number.isInteger(a)&&k.endsWith('.hits')){assert.equal(typeof b,'number')}
 let e=Math.abs(a-b),rel=a===0?(e===0?0:null):e/Math.abs(a),ok=Number.isFinite(e)&&e<1e-12;
 rows.push([i+1,labels[i],k,a,b,e,rel,1e-12,ok].join(','));
 if(!ok)failures.push(rows.at(-1));
 cnt++;max=Math.max(max,e);if(i<277)scalarMax=Math.max(scalarMax,e);if(rel!==null)relmax=Math.max(relmax,rel)
}
function recurse(i,k,a,b){
 if(a===null||typeof a==='number')return check(i,k,a,b);
 if(Array.isArray(a))assert.equal(b.length,a.length,k);
 for(const key of Object.keys(a))recurse(i,k+'.'+key,a[key],b?.[key])
}
for(const [i,s]of input.entries()){
 let r=rust[i];assert.ok(r.pairs,labels[i]+' '+r.error);
 const q=s.receivers.map(p=>point(s,p.pos,p.device));recurse(i,'pairs',q.flatMap(x=>x.pairs),r.pairs);recurse(i,'receivers',q.map(x=>x.power),r.receivers);
 if(s.grid)recurse(i,'grid',grid(s),r.grid)
}
const record={total:input.length,baseline:277,extra:input.length-277,metrics:cnt,masked,scalarMax,max,relmax,failures:failures.length,screen:rust[277].pairs[0].direct,free:rust[278].pairs[0].direct};
for(const [n,data] of Object.entries({'inputs.ndjson':input.map(s=>JSON.stringify(s)).join('\n'),'diff.csv':rows.join('\n'),'failure-rows.txt':failures.join('\n')||'No differences at or above the absolute tolerance.','comparison.json':JSON.stringify(record,null,2)}))fs.writeFileSync(dir+'/'+n,data);
console.log(record,failures.slice(0,3));assert.equal(failures.length,0)
