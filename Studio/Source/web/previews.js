'use strict'
// A shared cutaway view for the template browser and the editable 3D room.
const Previews=(()=>{
 const cache=new Map(),pending=new WeakMap()
 const watched=new Set()
 const lazy=new IntersectionObserver(entries=>{
  for(const item of entries)if(item.isIntersecting){
   const target=item.target
   if(!target.isConnected){lazy.unobserve(target);continue}
   watched.add(target)
  }else watched.delete(item.target)
  tick()
 },{rootMargin:'64px'})
 let requested=0
 function tick(){
  if(!requested&&watched.size)requested=requestAnimationFrame(()=>{
   requested=0
   const start=performance.now()
   for(const node of watched){
    watched.delete(node)
    if(!node.isConnected||!node.getClientRects().length)continue
    const paint=pending.get(node)
    if(paint){paint();lazy.unobserve(node);pending.delete(node);node.dataset.painted='true'}
    if(performance.now()-start>13)break
   }
   tick()
  })
 }
 function assign(node,fn){
  pending.set(node,fn);lazy.observe(node)
 }
 function clear(host){
  for(const node of host.querySelectorAll('canvas')){lazy.unobserve(node);pending.delete(node);watched.delete(node)}
  host.replaceChildren()
 }
 const make=()=>document.createElement('canvas')
 function thumb(kind){
  const cv=make()
  cv.width=180;cv.height=126;cv.setAttribute('aria-hidden','true')
  assign(cv,()=>{
   const id='object:'+kind
   if(!cache.has(id)){
    const tile=make();tile.width=180;tile.height=126
    const [yaw,pitch]=view(kind)
    MeshRender.portrait(tile,kind,RoomScene.library[kind][1],yaw,pitch,.87,1,true)
    cache.set(id,tile)
   }
   cv.getContext('2d').drawImage(cache.get(id),0,0)
  })
  return cv
 }
 function view(kind){
  if(['islandRug','rug','kidney','floor','tulip','nest','pouf','turntable','mixConsole','djDeck','interface','counter','marimba','cornerDesk','grand','chaise','sectional','bench','truss','mixDesk'].includes(kind))return [2.66,.62]
  if(['petal','cloud','ceiling','foldCloud','fins','halo','pendant'].includes(kind))return [2.64,-.61]
  if(['arch','scatter','wavePanel','micShield','lineArray','door','window','screenDesk','ledWall','decor','planar','mirror'].includes(kind))return [2.77,.317]
  if(['conch','egg','rocker','softbox','wheelchair','gobo','consoleSeat','swing'].includes(kind))return [2.32,.328]
  return [2.63,.41]
 }
 function environment(c,cam,scene,small=false){
  const [x,y,h]=scene.room.size
  const {pos,cs,sn}=cam
  const floor=scene.room.walls[4]
  const palette=/wood/.test(floor)?['#e6d5bf','#f3e5d2','#efe2d0','#bcaa96']:/stone/.test(floor)?['#dddcd7','#f4f1e9','#e7e7e3','#b8bcb6']:/carpet/.test(floor)?['#b9c9cd','#d9e2e3','#d4dfe1','#899d9e']:['#d9e5e6','#f6f9f8','#eef5f4','#beced0']
  const a=sn>0?0:x,b=cs>0?0:y,wallHeight=h*(small?.93:1)
  const pt=(u,v,z=0)=>pos([u,v,z])
  const gradient=(p,q,c1,c2)=>{const g=c.createLinearGradient(...p,...q);g.addColorStop(0,c1);g.addColorStop(1,c2);return g}
  const shape=(arr,fill,stroke='',line=1)=>{
   c.beginPath();for(const p of arr)c.lineTo(...p)
   if(fill){c.closePath();c.fillStyle=fill;c.fill()}
   if(stroke){c.strokeStyle=stroke;c.lineWidth=line;c.stroke()}
  }
  const ground=[pt(0,0),pt(x,0),pt(x,y),pt(0,y)]
  c.save()
  const lw=small?1.25:1
  c.fillStyle=gradient([0,0],[cam.w*.25,cam.h],'#f3f7f7','#dce8e9')
  c.fillRect(0,0,cam.w,cam.h)
  c.shadowColor='#173c4e40';c.shadowBlur=small?14:19;c.shadowOffsetY=small?6:8
  shape(ground,palette[0])
  c.shadowBlur=c.shadowOffsetY=0
  for(const [[u,v],[r,t]] of [[[x-a,0],[x-a,y]],[[0,y-b],[x,y-b]]]){
   const z=-Math.max(.039,Math.min(x,y)*.016)
   shape([pt(u,v),pt(r,t),pt(r,t,z),pt(u,v,z)],'#739097')
  }
  shape(ground,gradient(pt(a,b),pt(x-a,y-b),palette[0],palette[1]),palette[3],lw)
  c.globalAlpha=.49
  if(/wood/.test(floor)){
   const spacing=Math.max(.226,y/36)
   for(let j=0;j<y/spacing;j++){
    const v=j*spacing
    shape([pt(0,v),pt(x,v)],null,'#af8e6d70',lw*.61)
    for(let u=(j*1.03)%2.74;u<x;u+=2.74)shape([pt(u,v),pt(u,Math.min(y,v+spacing))],null,'#b6977c77',lw*.58)
   }
  }else{
   const grid=Math.max(1,Math.round(Math.max(x,y)/13))
   for(let i=grid;i<x;i+=grid)shape([pt(i,0),pt(i,y)],null,palette[3],lw*.61)
   for(let j=grid;j<y;j+=grid)shape([pt(0,j),pt(x,j)],null,palette[3],lw*.61)
  }
  c.globalAlpha=1
  const wall=(u,v,r,t,fill)=>{
   const wall=[pt(u,v),pt(r,t),pt(r,t,wallHeight),pt(u,v,wallHeight)]
   shape(wall,gradient(wall[0],wall[3],fill,'#fefefd'),'#a7b9ba',lw*.83)
   const z=wallHeight*.033
   shape([pt(u,v),pt(r,t),pt(r,t,z),pt(u,v,z)],'#b0bfc0')
   shape([wall[2],wall[3]],null,'#8ca3a8',lw*1.76)
  }
  if(Math.abs(sn)>.004)wall(a,0,a,y,'#c2d4d7')
  if(Math.abs(cs)>.004)wall(0,b,x,b,palette[2])
  c.restore()
 }
 const suspended=o=>o.binding?.role==='ceiling'||Collection.profile(o.kind)?.[0]==='ceiling'||o.kind==='ceiling'||o.native?.face===5
 function onNearWall(o,cam,size){
  if(o.native){
   return [cam.sn<0,cam.sn>0,cam.cs>0,cam.cs<0,false,false][o.native.face]
  }
  const finish=['mirror','decor','projection','wavePanel','elliptic','scatter','finish','diffuser','curtain'].includes(o.kind)
  if(!finish)return false
  const [w,d]=Coupling.bounds(o),[x,y]=o.pos
  const walls=[x-w/2,size[0]-x-w/2,size[1]-y-d/2,y-d/2],nearest=Math.min(...walls)
  return nearest<.16&&[cam.sn<0,cam.sn>0,cam.cs>0,cam.cs<0][walls.indexOf(nearest)]
 }
 function translucent(o,cam,size){
  const [x,y]=o.pos,near=cam.sn*(x-size[0]/2)+cam.cs*(y-size[1]/2)>0
  if(suspended(o))return true
  if(!near)return false
  return o.binding?.role==='wall'||o.native||['shelf','projection','mirror','curtain','decor','archCab','ledWall','wavePanel','elliptic','scatter','finish','diffuser'].includes(o.kind)
 }
 function room(cv,scene,meta,index,mode){
  cv.width=600;cv.height=330
  const key='room:'+index+':'+mode
  if(!cache.has(key)){
   const tile=make();tile.width=cv.width;tile.height=cv.height
   const ctx=tile.getContext('2d'),size=scene.room.size
   const cam=MeshRender.frame(size,cv.width,cv.height,-.558,.563,.9,size.map(v=>v/2))
   environment(ctx,cam,scene,true)
   const rig=scene.sources.map(src=>ModelView.rig(src,meta,size)).filter(Boolean)
   const jobs=[...meta.furniture,...rig].filter(o=>!onNearWall(o,cam,size)).map(o=>({...o,opacity:translucent(o,cam,size)?.22:1}))
   MeshRender.draw(ctx,jobs,cam,{level:jobs.length<=26?1:0,software:true})
   if(!jobs.length||!rig.length){
    for(const o of scene.sources){
     const p=cam.pos(o.pos)
     ctx.beginPath();ctx.arc(...p,6,0,Math.PI*2);ctx.fillStyle='#ae451e';ctx.fill();ctx.lineWidth=2;ctx.strokeStyle='white';ctx.stroke()
    }
   }
   if([...cache.keys()].filter(k=>k.startsWith('room:')).length>=44)cache.delete([...cache.keys()].find(k=>k.startsWith('room:')))
   cache.set(key,tile)
  }
  cv.getContext('2d').drawImage(cache.get(key),0,0)
 }
 function matches(kind,text){
  const info=Collection.entries.get(kind),name=RoomScene.library[kind][0]
  const content=[name,kind,info?.feature,info?.category,info?.keywords,info?.shapeTerms].join(' ').normalize('NFKC').toLowerCase()
  return text.trim().normalize('NFKC').toLowerCase().split(/\s+/).every(x=>content.includes(x))
 }
 return {thumb,room,environment,assign,clear,view,matches,suspended,translucent,onNearWall}
})()

