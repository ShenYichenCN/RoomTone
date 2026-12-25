'use strict'
const ModelView=(()=>{
 let jobs=[],camera,sideJobs=[],sideCamera
 const validSize=size=>Array.isArray(size)&&size.length===3&&size.every(n=>Number.isFinite(n)&&n>=.001&&n<=60)
 function dimensions(src,meta){
  const kind=meta.rigs?.[src.id]
  if(!Collection.entries.has(kind))return
  const dims=meta.rigSizes?.[src.id]
  return validSize(dims)?dims:RoomScene.library[kind][1]
 }
 function extent(v){
  if(!v.tiltX)return v.size
  const [x,y,z]=v.size,cs=Math.abs(Math.cos(v.tiltX)),sn=Math.abs(Math.sin(v.tiltX))
  return [x,y*cs+z*sn,y*sn+z*cs]
 }
 function rig(src,meta,size){
  const kind=meta.rigs?.[src.id],dims=dimensions(src,meta)
  if(!dims)return
  const yaw=src.device.yaw||0,neutral=Collection.entries.get(kind)?.emitter?.[3]||0
  const tiltX=(neutral-(src.device.pitch||0))*Math.PI/180
  const span=Coupling.bounds({size:extent({size:dims,tiltX}),yaw})
  const factor=Math.max(0,Math.min(1,...span.map((v,i)=>2*Math.min(src.pos[i],size[i]-src.pos[i])/v)))
  const fitted=dims.map(v=>v*factor)
  return {...src,actual:src,kind,size:fitted,yaw,tiltX,factor}
 }
 function elevations(c,items,g){
  const w=c.canvas.clientWidth,h=c.canvas.clientHeight
  const center=s.room.size.map(v=>v/2),xz=g.u===0
  sideCamera={w,h,center,cx:g.X(center),cy:g.Y(center),k:g.k,cs:xz?1:0,sn:xz?0:-1,ct:1,st:0,dist:2*Math.hypot(...s.room.size),perspective:false}
  const list=items.map(o=>({...o,actual:o.actual||o,opacity:selection===o.id?1:out?.69:1}))
  sideJobs=MeshRender.draw(c,list,sideCamera,{shadow:false})
  return sideJobs
 }
 function form(o){
  if(!o.material||o.binding)return o
  const m=s.materials.find(m=>m.id===o.material)
  const kind=Object.keys(RoomScene.library).find(k=>m?.origin?.includes(' '+k+' 预设'))
  if(!kind)return o
  if(o.normal===0)return {...o,actual:o,kind,size:[o.size[1],o.size[0],o.size[2]],yaw:o.native.face===0?90:270}
  return {...o,kind,actual:o,yaw:o.native?.face===3?180:o.yaw}
 }
 function draw(c,items,cam,clean=false){
  const selected=new Set(EditSpace.selectedIds());selected.add(selection)
  camera={...cam,center:s.room.size.map(v=>v/2)}
  const list=items.map(form).filter(MeshRender.valid).map(o=>{
   const fade=Previews.translucent(o,cam,s.room.size)
   const opacity=selected.has(o.id) ? 1 : fade ? .27 : (!clean&&volume?.length) ? .48 : (o.material||o.kind==='wall') ? .69 : 1
   return {...o,actual:o.actual||o,opacity}
  })
  jobs=MeshRender.draw(c,list,camera)
  if(clean&&!EditSpace.isActive())return
  c.save();c.strokeStyle='#b94d1d';c.lineWidth=1.5;c.setLineDash([4,3])
  for(const j of jobs)if(selected.has(j.o.id)&&(clean||!j.o.device)){
   const corners=Array.from({length:8},(_,i)=>MeshRender.project(camera,j.pose,(i&1)-.5,((i>>1)&1)-.5,(i>>2)-.5))
   c.beginPath()
   for(let i=0;i<8;i++)for(const mask of [1,2,4])if(!(i&mask)){
    c.moveTo(corners[i][0],corners[i][1]);c.lineTo(corners[i|mask][0],corners[i|mask][1])
   }
   c.stroke()
  }
  c.restore()
 }
 const tiles=new Map()
 function tile(kind,part){
  const pitched=part?.tiltX&&MeshRender.valid(part)
  if(!MeshKit.has(kind))kind='untyped'
  const id=pitched?[kind,part.tiltX,...part.size].join('_'):kind
  if(!tiles.has(id)){
   const cv=document.createElement('canvas');cv.width=cv.height=128
   const c=cv.getContext('2d',{willReadFrequently:true}),cam=MeshRender.frame([1,1,1],128,128,0,Math.PI/2,1)
   const size=pitched?part.size:[1,1,1]
   if(pitched){
    const [w,d]=extent(part)
    // An orthographic view uses independent width and depth at drawing time.
    cam.k=128/Math.max(w,d)
    cam.dist=2*Math.hypot(...size)
   }
   MeshRender.draw(c,[{kind,size,pos:[0,0,0],yaw:0,tiltX:part?.tiltX}],cam,{level:1,shadow:false,software:true})
   const mask=c.getImageData(0,0,128,128).data
   if(tiles.size>176)tiles.delete(tiles.keys().next().value)
   tiles.set(id,{cv,mask})
  }
  return tiles.get(id)
 }
 function plan(c,o,w,d,opacity=1){
  const {cv}=tile(o.kind,o)
  if(o.tiltX)w=d=Math.max(w,d)
  c.save();c.globalAlpha*=opacity;c.drawImage(cv,-w/2,-d/2,w,d);c.restore()
 }
 function contains(o,x,y,w,d){
  if(Math.abs(x)>w/2+2||Math.abs(y)>d/2+2)return false
  if(Math.min(w,d)<7)return true
  const {mask}=tile(o.kind,o)
  if(o.tiltX)w=d=Math.max(w,d)
  const u=Math.round(127*(x/w+.5)),v=Math.round(127*(y/d+.5))
  for(const a of [-1,0,1])for(const b of [-1,0,1]){
   const i=u+a,j=v+b
   if(i>=0&&i<128&&j>=0&&j<128&&mask[(i+j*128)*4+3])return true
  }
  return false
 }
 return {draw,validSize,dimensions,extent,elevations,sideHit:(x,y)=>sideCamera&&MeshRender.hit(sideJobs,sideCamera,x,y),hit:(x,y)=>camera&&MeshRender.hit(jobs,camera,x,y),rig,plan,contains}
})()
