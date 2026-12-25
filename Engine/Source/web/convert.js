// Read-only subset adapter, no audio, deletion or save-back to .roomtone.
(function(root){
const common=typeof module==='object'&&module.exports;
const Scene=common?require('../reference/scene-model.js'):root.RoomScene;
const Field=common?require('../reference/field.js'):root.RoomField;

function convert(raw,limit=2,includeMuted=false){
 if(![2,4].includes(limit))throw Error("导入镜像阶数无效");
 const project=Scene.load(raw),r=project.room,c=project.scene,sources=project.sources.filter(x=>includeMuted||x.enabled);
 if(!sources.some(x=>x.enabled))throw Error('原工程没有已启用声源');
 const field={screens:c.objects.filter(o=>o.acoustic.mode==='screen'),receiver:{...c.receiver,yaw:r.yaw}};
 const patches=c.objects.filter(o=>o.acoustic.mode==='patch');
 const triple=v=>[v,v,v];
 const device=d=>({pattern:d.pattern,yaw:d.yaw??0,pitch:d.pitch??0,horizontal:d.beamBands?.horizontal??triple(d.horizontal??90),vertical:d.beamBands?.vertical??triple(d.vertical??60),origin:'RoomTone V'+raw.version+' user settings'});
 const materials=r.walls.map((w,i)=>({id:'W'+i,name:'边界 '+i,alpha:w.alpha,scatter:c.faceScatter?.[i]??0,tl_db:[0,0,0],kind:'estimated',origin:'Legacy face '+i+' · '+w.material,confidence:0}));
 const screens=field.screens.map((o,i)=>{
 const id='P'+i;
 materials.push({id,name:'工程隔断 '+(i+1),alpha:[0,0,0],scatter:0,tl_db:o.acoustic.tl,kind:'estimated',origin:'Legacy object TL only',confidence:0});
 return {id:'B'+(i+1),material:id,pos:o.pos,size:o.size,yaw:o.yaw}
 });
 const physics={air_mode:c.airEnabled?'auto':'off',humidity_pct:c.humidity??50,pressure_kpa:c.pressure??101.325,
 patches:patches.map((o,i)=>{
  const face=o.acoustic.face,axes=Field.uv(face),material='A'+i;
  materials.push({id:material,name:'原工程贴片 '+(i+1),alpha:o.acoustic.alpha,scatter:0,tl_db:[0,0,0],kind:'estimated',origin:'Legacy face patch, alpha only',confidence:0});
  return {id:'T'+i,face,material,center:axes.map(a=>o.pos[a]),size:axes.map(a=>o.size[a])}
 })};
 const scene={schema:'roomtone.scene/1.1',physics,room:{size:r.size,shape:'box',temperature_c:r.temp,air_db_m:[0,0,0],walls:materials.slice(0,6).map(m=>m.id)},materials,
 sources:sources.map((s,i)=>({id:'S'+(i+1),pos:s.pos,device:device(s.device),level_db:s.level,spectrum_db:[0,0,0]})),
 receivers:[{id:'R1',pos:r.listener,device:device(field.receiver)}],
 screens,grid:{n:41,plane:'xy',fixed:r.listener[2]},algorithms:['direct@1','image1@1','image2@1','image3@1','image4@1'].slice(0,1+Math.min(limit,r.bounces??1)),threads:4};
 const note='已只读转换 V'+raw.version+'，保留启用源、主听点、边界、气象和隔断。投影贴片 '+patches.length+' 块，最多 '+limit+' 阶。省略录音、探针、视觉对象、散射尾声与更高阶路径。另存为 1.1 JSON。';
 return {scene,note}
}
if(common)module.exports=convert;else root.convertLegacy=convert;
})(globalThis);
