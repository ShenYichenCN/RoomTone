'use strict'
// Wall, floor and ceiling patches stay in the engine's surface coordinates.
// Temporary pick volumes are for rendering and pointer interaction only.
const SurfaceEdit=(()=>{
 const uv=face=>face<2?[1,2]:face<4?[0,2]:[0,1]
 const floor=face=>Math.floor(face/2)
 const clamp=(x,l,h)=>Math.min(Math.max(x,l),h)
 function proxy(p){
  const face=p.face,axis=floor(face),size=p.size.slice(),pos=p.center.slice()
  size.splice(axis,0,.025)
  pos.splice(axis,0,[1,2,5].includes(face)?s.room.size[axis]-.0125:.0125)
  return {id:p.id,pos,size,yaw:0,kind:'treatment',name:names[face]+'贴片',material:p.material,native:p,normal:axis}
 }
 function commit(o){
  if(!o.native)return
  const p=o.native,axes=uv(p.face)
  p.center=axes.map(i=>o.pos[i]);p.size=axes.map(i=>o.size[i])
 }
 function items(){return s.physics.patches.map(proxy)}
 function adjust(p){
  uv(p.face).forEach((i,j)=>{
   p.size[j]=Math.min(s.room.size[i],p.size[j])
   p.center[j]=clamp(p.center[j],p.size[j]/2,s.room.size[i]-p.size[j]/2)
  })
 }
 function choose(p){
  selection=p.id;patchIndex=s.physics.patches.indexOf(p)
 }
 function describe(p){return p.id+' · '+names[p.face]+'贴片'}
 function changeFace(p){
  p.face=+p.face
  p.center=uv(p.face).map(i=>s.room.size[i]/2);adjust(p)
  objectMenu();editor();patchEditor()
 }
 function fieldsFor(p,host){
  fields(host,[['所在面',p,'face',[0,1,2,3,4,5],()=>changeFace(p),i=>names[i]],['贴片材料',p,'material',s.materials.map(m=>m.id)]])
  vector(host,p.center,uv(p.face).map(i=>'中心 '+abc[i]+' / m'))
  vector(host,p.size,uv(p.face).map(i=>'尺寸 '+abc[i]+' / m'))
 }
 function render(p){
  choose(p)
  $('remove').disabled=false
  subhead('editor','表面贴片 · '+names[p.face]+'。沿安装面拖动。贴片始终与所在面的轴对齐。')
  fieldsFor(p,'editor')
  button($('editor'),'turnPatch','转 90°',()=>rotate(p))
  button($('editor'),'copyPatch','复制贴片',()=>duplicate(p))
 }
 function rotate(p){
  if(p.size.slice().reverse().some((v,j)=>v>s.room.size[uv(p.face)[j]]))return err('转动后贴片过长，请先缩小尺寸')
  p.size.reverse();adjust(p);controls();update()
 }
 function duplicate(p){
  const next=structuredClone(p)
  next.id=nextId('T');next.center[0]+=.25;adjust(next)
  if(next.center[0]===p.center[0]){next.center[0]-=.25;adjust(next)}
  try{
   const a=effective()
   if(a.physics.patches.length>=96)throw Error('贴片已达 96 块上限')
   s.physics.patches.push(next);choose(next);controls();update()
  }catch(e){err(e.message)}
 }
 function remove(p){
  const a=s.physics.patches,index=a.indexOf(p)
  if(index<0)return
  a.splice(index,1);patchIndex=Math.min(index,Math.max(0,a.length-1))
  if(selection===p.id)selection=a[patchIndex]?.id||s.sources[0].id
  controls();update()
 }
 function insert(kind,at,plane){
  const [name,shape,base,color,coef]=RoomScene.library[kind],room=s.room.size
  const frame=capture(),scene=frame.scene,id=nextId('M')
  scene.materials.push({id,name,alpha:base==='patch'?coef.slice():[0,0,0],scatter:0,tl_db:base==='screen'?coef.slice():[0,0,0],kind:'estimated',origin:'RoomTone Studio 1.0.5.1 '+kind+' 预设，非实测',conditions:'表面三带投影或隔断穿透近似，未校准',confidence:0})
  let target
  if(base==='screen'){
   const part=RoomScene.add({objects:[]},kind,room,at)
   target={id:nextId('B'),pos:part.pos,size:part.size,yaw:part.yaw,material:id}
   scene.screens.push(target)
  }else{
   const [w,d,h]=room
   let face=kind==='cloud'?5:3
   const pos=at?.slice()||[w/2,d/2,h/2]
   if(face!==5&&at){
    const [x,y]=pos,dist=[x,w-x,d-y,y]
    face=plane==='xz'?(y<d/2?3:2):plane==='yz'?(x<w/2?0:1):dist.indexOf(Math.min(...dist))
    if(plane!=='xz'&&plane!=='yz')pos[2]=h/2
   }
   if(kind==='door')pos[2]=shape[2]/2
   target={id:nextId('T'),face,material:id,center:uv(face).map(i=>pos[i]),size:face===5?[shape[0],shape[1]]:[shape[0],shape[2]]}
   adjust(target);scene.physics.patches.push(target)
  }
  Coupling.compile(scene,frame.project)
  if(scene.materials.length>64||scene.screens.length>24||scene.physics.patches.length>96)throw Error('已达到材料、隔断或贴片上限')
  s=scene
  mat=s.materials.length-1;selection=target.id;EditSpace.reset()
  if(base==='patch'){choose(target);$('patchBlock').open=true}
  controls();update()
  return base==='patch'?names[target.face]+' · '+name:name
 }
 function draw(){
  const {u,v,k,X,Y}=geometry
  ctx.save()
  for(const o of items()){
   const w=Math.max(4,k*o.size[u]),h=Math.max(4,k*o.size[v])
   const x=X(o.pos)-w/2,y=Y(o.pos)-h/2
   ctx.fillStyle=o.id===selection?'#ebb34c7a':'#fff5c333'
   ctx.strokeStyle=o.id===selection?'#b5431a':'#78431c';ctx.lineWidth=o.id===selection?2.5:1.4
   ctx.fillRect(x,y,w,h);ctx.strokeRect(x,y,w,h)
  }
  ctx.restore()
 }
 return {items,commit,choose,describe,fieldsFor,render,remove,insert,draw,adjust}
})()
