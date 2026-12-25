'use strict';
// Studio binding data stays in the project. /v1 receives only scene/1.1 fields.
const Coupling=(()=>{
 const profiles={
  sofa:['floor',[.20,.58,.71]],bed:['floor',[.18,.49,.72]],chair:['floor',[.11,.28,.35]],
  table:['floor',[.09,.07,.06]],cabinet:['barrier',[.11,.12,.14],[4,9,14]],
  shelf:['wall',[.14,.32,.38],null,.55],rug:['floor',[.06,.34,.63]],curtain:['wall',[.11,.54,.72]],
  ceiling:['ceiling',[.24,.67,.81]],floor:['floor',[.08,.09,.08]],finish:['wall',[.11,.19,.22]],
  decor:['wall',[.12,.23,.27]],diffuser:['wall',[.10,.14,.19],null,.76],
  wall:['barrier',[.08,.06,.05],[10,19,27]],pillar:['barrier',[.07,.05,.04],[4,10,18]],
  stage:['floor',[.16,.12,.10]],stairs:['barrier',[.12,.13,.12],[2,6,10]],
  rack:['barrier',[.09,.11,.16],[2,5,9]],plant:['visual',[.06,.15,.26]],
  lamp:['visual',[.05,.06,.07]],art:['visual',[.09,.08,.08]],
  amp:['visual',[.07,.05,.04]],speaker:['source',[.1,.1,.1]],monitor:['source',[.1,.1,.1]],sub:['source',[.1,.1,.1]]
 }
 const labels={visual:'仅视觉',floor:'地面吸声投影',wall:'最近墙吸声投影',ceiling:'顶面吸声投影',barrier:'几何遮挡与透射',source:'计算声源',patch:'原生表面贴片',screen:'原生透射隔断'}
 const bands=[125,1000,4000],round=x=>+x.toFixed(6)
 const about='Studio 1.0.5 设计假设 · 模拟参考，非实测'
 const extension='Studio 1.0.5.1 空间扩展 · 模拟参考，非实测'
 const standard='无实测工况，表面法向无关三带估值；按房间投影或单次穿透近似'
 const ranges=(v,max)=>Array.isArray(v)&&v.length===3&&v.every(x=>Number.isFinite(x)&&x>=0&&x<=max)
 function spec(kind){
  const [role,alpha,tl,scatter]=Collection.profile(kind)||profiles[kind]||['visual',[.1,.1,.1]]
  return {role,alpha:alpha.slice(),tl:tl?.slice()||[3,8,12],scatter:scatter??0}
 }
 function validate(o){
  const b=o.binding
  if(b==null)return
  if(!['floor','wall','ceiling','barrier','visual'].includes(b.role)||!ranges(b.alpha,.98)||!ranges(b.tl,120)||!Number.isFinite(b.scatter)||b.scatter<0||b.scatter>1)throw Error(o.id+' 的声学绑定无效，请核对三带系数')
 }
 const bounds=o=>{
  const t=o.yaw*Math.PI/180,c=Math.abs(Math.cos(t)),sn=Math.abs(Math.sin(t)),[x,y,z]=o.size
  return [x*c+y*sn,x*sn+y*c,z]
 }
 function faceFor(o,size){
  const mode=o.binding.role
  if(mode==='floor')return 4
  if(mode==='ceiling')return 5
  const [x,y]=o.pos,[w,d]=bounds(o),dist=[x-w/2,size[0]-x-w/2,size[1]-y-d/2,y-d/2]
  return dist.indexOf(Math.min(...dist))
 }
 // Preserve projected area for rotated footprints instead of using the larger AABB.
 function footprint(o,size){
  const face=faceFor(o,size),uv=face<2?[1,2]:face<4?[0,2]:[0,1],span=bounds(o)
  const ratio=face>=4?Math.sqrt(o.size[0]*o.size[1]/(span[0]*span[1])):1
  const dims=uv.map(axis=>Math.min(size[axis],span[axis]*ratio))
  const center=uv.map((axis,i)=>Math.max(dims[i]/2,Math.min(size[axis]-dims[i]/2,o.pos[axis])))
  return {face,center,size:dims}
 }
 function compile(scene,meta){
  const a=structuredClone(scene)
  a.sources=a.sources.filter(v=>!meta.muted.includes(v.id))
  if(!a.sources.length)throw Error('请至少启用一个声源')
  if(!meta.furniture?.length)return a
  const size=a.room.size,ids=new Set([...a.sources,...a.receivers,...a.materials,...a.screens,...a.physics.patches].map(x=>x.id))
  function fresh(prefix){let n=1;while(ids.has(prefix+n))n++;ids.add(prefix+n);return prefix+n}
  const materials=new Map(),scat=new Map(),extra=[]
  for(const o of meta.furniture){
   validate(o)
   const b=o.binding
   if(!b||b.role==='visual')continue
   const span=bounds(o)
   if(!span.every((v,i)=>Number.isFinite(v)&&v>=.001&&Number.isFinite(o.pos[i])&&o.pos[i]>=v/2-1e-10&&o.pos[i]<=size[i]-v/2+1e-10))throw Error(o.id+' '+o.name+' 超出房间，请调整位置、旋转角或尺寸')
   const key=JSON.stringify([o.kind,b.alpha,b.tl,b.scatter])
   if(!materials.has(key)){
    const id=fresh('STmat')
    a.materials.push({id,name:(RoomScene.library[o.kind]?.[0]||'陈设')+' · 等效',alpha:b.alpha.slice(),tl_db:b.tl.slice(),scatter:b.scatter,origin:Collection.entries.get(o.kind)?.newPart?extension:about,kind:'estimated',confidence:0,conditions:standard})
    materials.set(key,id)
   }
   const material=materials.get(key)
   if(b.role==='barrier'){
    a.screens.push({id:fresh('STscreen'),pos:o.pos.slice(),size:o.size.slice(),yaw:((o.yaw%360)+360)%360,material})
   }else{
    const patch={...footprint(o,size),id:fresh('STpatch'),material}
    extra.push(patch)
    if(b.scatter>0&&patch.face<4){
     const area=patch.size[0]*patch.size[1]
     const row=scat.get(patch.face)||[0,0]
     row[0]+=area;row[1]+=area*b.scatter;scat.set(patch.face,row)
    }
   }
  }
  // Manual treatments have priority. Patches replace, never add energy at a hit.
  a.physics.patches=extra.concat(a.physics.patches)
  for(const [face,[area,total]] of scat){
   const original=a.materials.find(m=>m.id===a.room.walls[face])
   const weight=Math.min(1,area/(size[face<2?1:0]*size[2]))
   const next={...original,id:fresh('STwall'),name:'墙面散射等效 '+face,origin:about,kind:'estimated',confidence:0,conditions:standard,scatter:original.scatter*(1-weight)+total/area*weight}
   a.room.walls[face]=next.id;a.materials.push(next)
  }
  if(a.screens.length>24||a.physics.patches.length>96||a.materials.length>64)throw Error('含陈设后隔断 '+a.screens.length+'/24，贴片 '+a.physics.patches.length+'/96，材料 '+a.materials.length+'/64。请合并部件或改为仅视觉。')
  return a
 }
 function part(kind,id,pos,size,yaw=0,role){
  const [name,shape,,color]=RoomScene.library[kind],binding=spec(kind)
  if(role)binding.role=role
  if(binding.role==='source')binding.role='visual'
  return {kind,id,name,color,pos:pos.map(round),size:(size||shape).slice(),yaw,acoustic:{mode:'visual',face:3,gap:0,alpha:[0,0,0],tl:[0,0,0]},binding}
 }
 function emit(kind,id,pos,yaw=180,pitch=0){
  const attr=Collection.entries.get(kind)?.emitter
  if(attr){
   const [hz,vt,,,levels]=attr
   return {id,pos:pos.map(round),device:{pattern:hz?'speaker':'omni',yaw,pitch,horizontal:(hz||[150,110,92]).slice(),vertical:(vt||[140,88,70]).slice(),origin:extension+' · '+kind+' 单点等效'},level_db:0,spectrum_db:levels?.slice()||[0,0,0]}
  }
  const low=kind==='sub',monitor=kind==='monitor'
  return {id,pos:pos.map(round),device:{pattern:low?'omni':'speaker',yaw,pitch,horizontal:monitor?[140,100,82]:[150,110,92],vertical:monitor?[120,80,64]:[140,88,70],origin:about+' · '+kind},level_db:0,spectrum_db:low?[0,-24,-48]:[0,0,0]}
 }
 function inventory(){
  return Object.entries(RoomScene.library).map(([id,[name,size,base,color,coef]])=>{
   const b=spec(id),role=base==='visual'?b.role:base
   const cfg=Collection.entries.get(id)
   const source=role==='source'?emit(id,'S1',[1,1,1],180,cfg?.emitter?.[3]||0):null
   const condition=source?'计算点源，按场景指向和三带增益，未给定厂家型号或灵敏度':role==='visual'?'仅几何展示，不参与声学计算':standard
   return {id:'rt105.'+id,name,size_m:size,role,category:cfg?.category,geometry:cfg?.feature||name,description:labels[role],bands_Hz:bands,alpha:role==='patch'?coef:['floor','wall','ceiling'].includes(role)?b.alpha:null,tl_dB:role==='screen'?coef:role==='barrier'?b.tl:null,scatter:b.scatter,device:source?.device||null,band_gain_dB:source?.spectrum_db||null,units:'位置尺寸 m，角度 °，α 与散射无量纲，TL 与增益 dB',origin:cfg?.newPart?extension:about,condition,confidence:0,verified:false,licence:'RoomTone 内置模拟参数 · MIT，外部输入保留原许可'}
  })
 }
 return {spec,validate,compile,part,emit,labels,bounds,inventory,faceFor,footprint,bands,about}
})()
