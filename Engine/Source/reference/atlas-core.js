(function(root){
'use strict';
const F=typeof module==='object'?require('./field.js'):root.RoomField;
const E=typeof module==='object'?require('./engine.js'):root.RoomEngine;
const frequencies=[125,1000,4000];
function demand(valid,msg){if(!valid)throw new RangeError(msg);}
const db=power=>power>0?10*Math.log10(power):null;
function isSolid(o,point){
 const {c,s}=F.screenRotation(o),x=point[0]-o.pos[0],y=point[1]-o.pos[1];
 return Math.abs(c*x+s*y)<=o.size[0]/2+1e-9 && Math.abs(-s*x+c*y)<=o.size[1]/2+1e-9 && Math.abs(point[2]-o.pos[2])<=o.size[2]/2+1e-9;
}
function probe(room,source,point,level=0){
 demand(point.length===3&&point.every((v,i)=>Number.isFinite(v)&&v>=.15-1e-9&&v<=room.size[i]-.15+1e-9),'点位超出房间内可计算范围');
 const screens=room.field?.screens||[];
 if(screens.some(o=>isSolid(o,point)))return null;
 demand(Number.isFinite(level)&&source.every(Number.isFinite),'声源参数无效');
 const r={...room,listener:point},d=E.direct(r,source),preview=E.preview(r,source),gain=10**(level/20);
 const bands=frequencies.map((hz,b)=>{
  const direct=gain*Math.min(2,1/d.distance)*d.bands[b];
  let re=direct,im=0,wet=0;
  for(const path of preview.early){
   const amp=gain*path.absorb[b]/Math.max(.7,path.gain),a=2*Math.PI*hz*(path.ms-d.ms)*.001;
   re+=amp*Math.cos(a); im-=amp*Math.sin(a);wet+=amp*amp;
  }
  const dp=direct*direct;
  return [db(dp),db(wet),db(dp+wet),db(re*re+im*im)];
 });
 const hits=screens.reduce((n,o)=>n+Number(F.pointInsideSegmentBox(source,point,o)),0);
 return {xyz:point.slice(),bands,ms:d.ms,paths:preview.early.length,hits,limited:d.geometricDistance<.5};
}
const axes={xy:[0,1,2],xz:[0,2,1],yz:[1,2,0]};
function grid(room,plane,fixed,n,volume){
 demand(Object.hasOwn(axes,plane)&&Number.isInteger(n)&&n>=5&&n<=41,'不支持的平面或采样数');
 const [u,v,w]=axes[plane];demand(Number.isFinite(fixed)&&fixed>=.15&&fixed<=room.size[w]-.15,'切片位置越界');
 const layers=volume?9:1,count=n*n*layers;
 const point=i=>{const xyz=[0,0,0];xyz[u]=.15+(i%n)/(n-1)*(room.size[u]-.3);xyz[v]=.15+(Math.floor(i/n)%n)/(n-1)*(room.size[v]-.3);xyz[w]=volume?.15+Math.floor(i/(n*n))/8*(room.size[w]-.3):fixed;return xyz;};
 return {u,v,w,n,count,layers,point};
}
function barrier(range,height,width,hz){
 demand([range,height,width,hz].every(Number.isFinite)&&range>=5&&range<=200&&height>1.5&&height<=20&&width>=.1&&width<=300&&[63,125,250,500,1000,2000,4000,8000].includes(hz),'限定：距离 5–200 m，屏高大于 1.5 至 20 m，屏宽 0.1–300 m。');
 const delta=x=>2*Math.hypot(range/2,x)-range,a=delta(height-1.5),b=delta(width/2),T=3+40*a*hz/343,S=3+40*b*hz/343;
 return {topPathDelta:a,sidePathDelta:b,finite:Math.min(20,-10*Math.log10(1/T+2/S)),infinite:Math.min(20,10*Math.log10(T)),speed:343};
}
function cleanName(x,n=32){return Array.from(String(x).normalize('NFC').replace(/[\u0000-\u001f\u007f<>:"/\\|?*\u202a-\u202e\u2066-\u2069]/g,'_')).slice(0,n).join('').trim().replace(/[. ]+$/,'')||'source';}
let serial=0;
function unique(project,src,revision){
 const nonce=globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
 return ['RT',cleanName(project),cleanName(src?.name||'source',20),cleanName(src?.id||'none',24),'r'+revision,(++serial).toString(36),nonce].join('_');
}
function identity(x){return JSON.stringify(['3.0.0-geometry-1',x.room,x.source,x.sampleRate],(_,v)=>{demand(typeof v!=='number'||Number.isFinite(v),'计算输入含非法数值');return Object.is(v,-0)?'@negative-zero':v;});}
function cache(limit=24*1024*1024){
 const items=new Map();let stored=0;
 function size(o){if(o===null||o===undefined)return 0;if(ArrayBuffer.isView(o))return o.byteLength+48;if(typeof o==='string')return o.length*2+16;if(typeof o!=='object')return 16;return Object.keys(o).reduce((n,k)=>n+32+2*k.length+size(o[k]),72);}
 function set(k,v){const bytes=2*k.length+size(v);if(bytes>limit)return;if(items.has(k)){stored-=items.get(k).bytes;items.delete(k);}
  while(items.size&&stored+bytes>limit){const a=items.keys().next().value;stored-=items.get(a).bytes;items.delete(a);}
  items.set(k,{bytes,v});stored+=bytes;
 }
 return {async solve(inputs,run,current){
  const keys=inputs.map(identity),pending=[],output=Array(keys.length),slots=[];
  keys.forEach((k,i)=>{const cached=items.get(k);if(cached){output[i]=cached.v;items.delete(k);items.set(k,cached);}else{pending.push(inputs[i]);slots.push(i);}});
  const fresh=pending.length?await run(pending):[];
  if(!current())throw new DOMException('废弃计算代次','AbortError');
  demand(fresh.length===slots.length&&fresh.every(r=>r&&r.left&&r.right&&r.left.length===r.right.length),'不完整的源响应');
  slots.forEach((slot,j)=>{output[slot]=fresh[j];set(keys[slot],fresh[j]);});
  return {output,hits:keys.length-pending.length,computed:pending.length,bytes:stored};
 },clear(){items.clear();stored=0;},bytes:()=>stored};
}
function material(project,library){return project.room.walls.map((w,face)=>{
 const ref=Object.hasOwn(library,w.material)?library[w.material]:null;
 demand(Array.isArray(w.alpha)&&w.alpha.length===3&&w.alpha.every(a=>Number.isFinite(a)&&a>=0&&a<=.98),'墙面吸声系数无效');
 const tuned=!ref||w.alpha.some((a,k)=>a!==ref.a[k]);
 return {id:w.material,face,label:ref?.label||'工程参数',origin:!ref?'工程文件原值':tuned?'工程自调值':'等带数学示例',axisHz:frequencies.slice(),absorption:w.alpha.slice(),unit:'1',base:ref?ref.a.slice():null,status:'非实测，未作可信材料准入',source:tuned?'project':'numeric-flat-v1 / '+w.material,thickness:null,density:null,installation:null,phase:null,transmission:null,faceScatter:project.scene.faceScatter?.[face]??null,rights:tuned?'按工程来源另核':'纯数值规则；不含第三方材料表'};
});}
function summarize(values){const finite=values.filter(Number.isFinite);if(!finite.length)return null;return {n:finite.length,energyMean:db(finite.reduce((s,v)=>s+10**(v/10),0)/finite.length),min:Math.min(...finite),max:Math.max(...finite)};}
const api={probe,grid,barrier,cache,unique,material,summarize,frequencies,isSolid};
if(typeof module==='object')module.exports=api;else root.RoomAtlas=api;
})(typeof self!=='undefined'?self:globalThis);
