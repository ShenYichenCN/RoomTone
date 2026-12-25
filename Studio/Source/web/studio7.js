(()=>{
const hz=[125,1000,4000],faces=['west','east','back','front','floor','ceiling']
// Studio resolves overlaps by reverse lookup. Subtract later rectangles before
// sending the disjoint visible areas to the v2 boundary validator.
function partition(patches){
 const parts=[]
 for(const patch of patches){
  const [x,y]=patch.center,[w,h]=patch.size
  const a=x-w/2,b=y-h/2,c=x+w/2,d=y+h/2
  for(let i=parts.length-1;i>=0;i--){
   const old=parts[i]
   if(old.patch.face!==patch.face)continue
   const {l,t,r,f}=old
   const u=Math.max(a,l),v=Math.max(b,t),m=Math.min(c,r),n=Math.min(d,f)
   if(m-u<=1e-9||n-v<=1e-9)continue
   parts.splice(i,1)
   for(const [left,top,right,end] of [[l,t,u,f],[m,t,r,f],[u,t,m,v],[u,n,m,f]])
    if(right-left>1e-9&&end-top>1e-9)parts.push({patch:old.patch,l:left,t:top,r:right,f:end})
  }
  parts.push({patch,l:a,t:b,r:c,f:d})
 }
 return parts.map(({patch,l,t,r,f})=>({...patch,center:[(l+r)/2,(t+f)/2],size:[r-l,f-t]}))
}

function convert(a){
 const r=a.room,p=a.physics,devices=[],materials=[],names={}
 const evidence=o=>({kind:'estimate',reference:o.origin||'Studio project',method:'Studio equivalent model',conditions:JSON.stringify(o.conditions||'uncalibrated'),applicability:'relative comparison',revision:'1.0.5.1',history:['Studio 1.0.5.1 import'],rights:'unverified',reviewed:false})
 function material(key,screen=false){
  const i=a.materials.findIndex(m=>m.id===key),m=a.materials[i],id=(screen?'t':'m')+i
  if(!materials.some(x=>x.id===id)){
   names[id]=key
   materials.push({id,name:m.name,category:m.kind,evidence:evidence(m),mounting:'unknown',substrate:'unknown',spectrum:{hz,alpha:screen?m.alpha.map((v,k)=>Math.min(v,1-10**(-m.tl_db[k]/10))):m.alpha,scatter:hz.map(()=>m.scatter),...screen&&{tl_db:m.tl_db}}})
  }
  return id
 }
 function point(o,id){
  const d=o.device,profile='d'+id
  names[id]=o.id
  let pattern={kind:d.pattern==='super'?'supercardioid':d.pattern}
  if(d.pattern==='speaker'){
   const angles_deg=Array.from({length:37},(_,i)=>5*i)
   const plane=width=>width.map(w=>angles_deg.map(t=>t===0?0:t>=90?-180:Math.max(-180,20*Math.log10(Math.cos(t*Math.PI/180))*Math.log(.5)/Math.log(Math.cos(Math.min(180,w)*Math.PI/360)))))
   pattern={kind:'polar',angles_deg,horizontal_db:plane(d.horizontal),vertical_db:plane(d.vertical)}
  }
  devices.push({id:profile,evidence:evidence(d),hz,response_db:[0,0,0],phase_deg:[0,0,0],pattern})
  return {id,pos_m:o.pos,profile,pose:{yaw_deg:d.yaw,pitch_deg:d.pitch}}
 }
 const room={size_m:r.size,walls:r.walls.map(k=>material(k)),screens:a.screens.map((o,i)=>({id:'b'+i,pos_m:o.pos,size_m:o.size,yaw_deg:o.yaw,material:material(o.material,true)})),patches:partition(p.patches).map((o,i)=>{
  const k=o.face>>1,xyz=[0,1,2].filter(j=>j!==k)
  const vertices_m=[[-1,-1],[1,-1],[1,1],[-1,1]].map(sign=>{
   const v=[0,0,0];if([1,2,5].includes(o.face))v[k]=r.size[k]
   xyz.forEach((j,l)=>v[j]=o.center[l]+sign[l]*o.size[l]/2);return v
  })
  return {id:'p'+i,surface:'box.'+faces[o.face],vertices_m,material:material(o.material)}
 })}
 return {names,scene:{schema:'roomtone.scene/2.0',revision:'studio-1.0.5.1',room,materials,devices,hz,environment:{temperature_c:r.temperature_c,humidity_pct:p.humidity_pct,pressure_kpa:p.pressure_kpa,ignore_attenuation:p.air_mode==='off'},sources:a.sources.map((o,i)=>({...point(o,'s'+i),drive:{kind:'reference_spl',db_spl:o.level_db,distance_m:1},spectrum_db:o.spectrum_db,evidence:evidence(o.device)})),receivers:a.receivers.map((o,i)=>point(o,'r'+i))}}
}
window.toAcousticScene=convert
})()
