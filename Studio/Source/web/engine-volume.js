'use strict'
;(()=>{
 const {set,show,num,run,request,current,fmt,db,number,message,compute}=aeLab
 const el=id=>document.getElementById(id), axes3=['X','Y','Z']
 el('probeTools').innerHTML=`<details open><summary>任意探针与局部高密度计算</summary><div class="aeOpts">${axes3.map((a,k)=>num('P'+a,a+' · m',[1,1,1.2][k],0,10000)).join('')}${num('Rad','局部半径 · m',.65,.01,1000)}</div><div class="aeBar"><button id="aeProbeRun">重算探针</button><button id="aeLocal">细化立方区域</button><button id="aeCenter">移到第一听点</button></div><div id="aeDirect"></div></details>`
 function point(){return axes3.map(a=>number('P'+a))}
 function put(p){probeId++;axes3.forEach((a,j)=>el('aeP'+a).value=+p[j].toFixed(8));set('aeDirect','')}
 el('aeCenter').onclick=()=>put(effective().receivers[0].pos)
 const pointText=p=>p.map(x=>fmt(x,3)).join(' / ')+' m'
 function query(action,{scene,settings},build){
  const p=point()
  if(action==='probe'){
   scene.receivers=[{id:'probe',pos_m:p}]
   return build('solve',{scene,settings})
  }
  const d=number('Rad'),n=+el('aeGrid').value
  return build('field',{scene,settings,min_m:p.map(x=>Math.max(.001,x-d)),max_m:p.map((x,j)=>Math.min(scene.room.size_m[j]-.001,x+d)),grid:[n,n,n]})
 }
 let probeId=0
 for(const a of axes3)el('aeP'+a).oninput=()=>{probeId++;set('aeDirect','坐标已变更')}
 el('aeLocal').onclick=()=>run(null,'local')
 el('aeProbeRun').onclick=async()=>{
  if(!el('aeCancel').disabled)return
  const token=++probeId,stamp=aeLab.stamp
  try{
   const p=point(),q=query('probe',current(),request)
   set('aeDirect','正在重新求解…')
   el('aeCancel').disabled=false
   const y=await compute(q,stamp)
   if(token!==probeId||stamp!==aeLab.stamp)return
   set('aeDirect',pointText(p)+'　'+y.result.receivers[0].bands.map(b=>b.hz+' Hz　'+fmt(b.spl_z_db)+' dB').join('　/　'))
   if(aeLab.record)aeLab.record.probe={request:q,response:y}
   message('探针完成 · 直接计算，无插值')
  }catch(e){if(stamp===aeLab.stamp)set('aeDirect',e.message)}finally{if(stamp===aeLab.stamp)el('aeCancel').disabled=true}
 }
 addEventListener('roomtone-edit',()=>{probeId++;set('aeDirect','');state=null})
 const root=el('aeView')
 root.innerHTML=`<div class="aeBar">
 <select id="vStyle" aria-label="三维显示"><option value="dots">空间点云</option><option value="vox">体素</option><option value="iso">等值面</option></select>
 <select id="vMetric" aria-label="声学指标"><option value="db">声级 dB</option><option value="pa">有效声压 Pa</option><option value="power">均方声压 Pa²</option></select>
 <label>阈值 <input id="vIso" type="range" min="0" max="100" value="50"></label><span id="vLegend"></span>
 <button id="vReset">复位视角</button></div>
 <canvas id="vCanvas" tabindex="0" aria-label="三维声场，拖动或用方向键旋转，滚轮或加减键缩放"></canvas>
 <p id="vCaption"></p>`
 let state=null,yaw=-.56,pitch=.51,zoom=1,dirty=0
 const pal=[[37,59,128],[41,141,185],[42,199,175],[249,216,112],[240,91,59]]
 const rgb=(k,l=1)=>{
  const t=Math.min(3.99999,Math.max(0,k*4)),j=t|0
  return 'rgb('+pal[j].map((x,i)=>Math.round(l*(x+(pal[j+1][i]-x)*(t-j)))).join(',')+')'
 }
 const canvas=el('vCanvas'),flat=el('aeCanvas')
 const cube=(lo,hi)=>Array.from({length:8},(_,i)=>lo.map((v,j)=>i&(1<<j)?hi[j]:v))
 const tetra=[[0,1,3,7],[0,3,2,7],[0,2,6,7],[0,6,4,7],[0,4,5,7],[0,5,1,7]]
 // Freudenthal decomposition. Matching face diagonals on adjacent regular cells.
 function contour(x,e,cut){
  const polys=[]
  for(const ids of tetra){
   const l=ids.filter(i=>e[i]<cut),h=ids.filter(i=>e[i]>=cut)
   if(!l.length||!h.length)continue
   const cross=(a,b)=>x[a].map((p,k)=>p+(x[b][k]-p)*(cut-e[a])/(e[b]-e[a]))
   if(l.length===2)polys.push([cross(l[0],h[0]),cross(l[0],h[1]),cross(l[1],h[1]),cross(l[1],h[0])])
   else polys.push(l.flatMap(a=>h.map(b=>cross(a,b))))
  }
  return polys
 }
 function blockers(room){
  const bounds=[]
  for(const s of room.screens||[]){
   const [x,y,z]=s.size_m,t=s.yaw_deg*Math.PI/180,c=Math.abs(Math.cos(t)),b=Math.abs(Math.sin(t)),d=[x*c+y*b,x*b+y*c,z]
   bounds.push([s.pos_m.map((a,j)=>a-d[j]/2),s.pos_m.map((a,j)=>a+d[j]/2)])
  }
  for(const f of [...room.shell||[],...room.partitions||[]]){
   const bound=fn=>[0,1,2].map(j=>fn(...f.vertices_m.map(p=>p[j])))
   bounds.push([bound(Math.min),bound(Math.max)])
  }
  return bounds
 }
 function safe(lo,hi,bounds){return !bounds.some(([a,b])=>lo.every((x,j)=>x<=b[j]+1e-8&&hi[j]>=a[j]-1e-8))}
 const measure=(x,mode)=>mode==='db'?db(x):mode==='pa'?Math.sqrt(x):x
 const pretty=(x,mode)=>mode==='db'?fmt(x):x?.toExponential(3)??'—'
 // 1 kHz normalization as in numeric::weight. Only sum requested discrete bands.
 function weight(hz,curve){
  if(curve==='Z')return 1
  const ratio=f=>{
   const a=f*f,k=12194.217**2,c=k*a/((a+20.598997**2)*(a+k))
   return curve==='C'?c:c*a/Math.sqrt((a+107.65265**2)*(a+737.86223**2))
  }
  return (ratio(hz)/ratio(1000))**2
 }
 const pages=()=>el('aeBand').selectedIndex
 const direct=document.createElement('button')
 direct.id='aeMapRun';direct.textContent='复算选中样本';direct.disabled=true
 el('aeProbe').after(direct)
 direct.onclick=async()=>{
  if(!state?.point||!el('aeCancel').disabled)return
  const p=state.point,token=++probeId,stamp=aeLab.stamp
  const {scene,settings}=state.input
  const q=request('solve',{scene:{...scene,receivers:[{id:'mapProbe',pos_m:p}]},settings},aeLab.record.request.options)
  try{
   direct.disabled=true;el('aeCancel').disabled=false
   const y=await compute(q,stamp)
   if(stamp!==aeLab.stamp||token!==probeId)return
   aeLab.record.probe={request:q,response:y}
   const bands=y.result.receivers[0].bands
   set('aeProbe',pointText(p)+' · 直接计算 '+bands.slice(0,12).map(b=>b.hz+' Hz '+fmt(b.spl_z_db)+' dB').join(' / '))
   message('探针完成 · 当前声场原始条件')
  }catch(e){if(stamp===aeLab.stamp)message(e.message)}finally{if(stamp===aeLab.stamp){el('aeCancel').disabled=true;direct.disabled=!state?.point}}
 }
 function refresh(){
  if(!state)return
  direct.disabled=true;state.point=null;probeId++;set('aeProbe','单击选取探针')
  const {data:r,input:q}=state,b=pages(),style=el('vStyle').value,unit=el('vMetric').value
  const sum=b>=r.hz.length,curve=el('aeBand').value
  const w=sum?r.hz.map(f=>weight(f,curve)):null
  const vals=r.samples.map(([,v])=>!v?null:sum?v.reduce((s,e,j)=>s+w[j]*e,0):v[b]),finite=vals.filter(x=>x!=null&&Number.isFinite(measure(x,unit)))
  state.sprite=[]
  if(!finite.length){set('vCaption','无有效声级');set('aeScale','无有效声级');flat.width=1;canvas.width=1;state.objects=[];return}
  let lo=Infinity,hi=-Infinity
  for(const x of finite){const z=measure(x,unit);lo=Math.min(lo,z);hi=Math.max(hi,z)}
  const cutoff=lo+(hi-lo)*Number(el('vIso').value)/100
  const energy=unit==='db'?4e-10*10**(cutoff/10):unit==='pa'?cutoff*cutoff:cutoff
  const color=x=>(measure(x,unit)-lo)/(hi-lo||1)
  Object.assign(state,{vals,lo,hi,color,unit,style})
  set('vLegend','≥ '+pretty(cutoff,unit))
  const grid=r.grid_xyz,plane=grid?.findIndex(k=>k===1)??-1
  const range=pretty(lo,unit)+' → '+pretty(hi,unit)
  const scaleText=range+'　·　有效 '+finite.length+'/'+vals.length
  set('aeScale',(plane>=0?['YZ','XZ','XY'][plane]:'XYZ')+' · '+scaleText)
  if(grid)drawSlice()
  if(plane>=0)return
  const objects=[],bounds=blockers(q.scene.room),splits=grid?.map((n,j)=>(q.max_m[j]-q.min_m[j])/(n-1))
  let excluded=0
  const add=(pos,x,shape,idx)=>{if(x!=null&&x>=energy*(1-1e-12)&&Number.isFinite(measure(x,unit)))objects.push({pos,c:color(x),shape,idx})}
  if(style==='iso'&&grid){
   const [a,b,c]=grid,k=a*b
   const offsets=[0,1,a,a+1,k,k+1,k+a,k+a+1]
   for(let z=0;z<c-1;z++)for(let y=0;y<b-1;y++)for(let x=0;x<a-1;x++){
    const i=x+y*a+z*k
    const e=offsets.map(j=>vals[i+j])
    if(e.includes(null)){excluded++;continue}
    if(Math.min(...e)>energy||Math.max(...e)<energy)continue
    if(!safe(r.samples[i][0],r.samples[i+k+a+1][0],bounds)){excluded++;continue}
    for(const poly of contour(offsets.map(j=>r.samples[i+j][0]),e,energy)){
     const mid=poly[0].map((_,j)=>poly.reduce((s,p)=>s+p[j],0)/poly.length)
     add(mid,energy,poly,-1)
    }
   }
  }else if(style==='vox'&&!grid){
   for(const [a,b,i] of r.leaves)if(safe(a,b,bounds))add(r.samples[i][0],vals[i],cube(a,b),i);else excluded++
  }else for(let i=0;i<r.samples.length;i++){
   const p=r.samples[i][0]
   if(style==='vox'&&grid){
    const a=p.map((x,j)=>Math.max(q.min_m[j],x-splits[j]/2)),b=p.map((x,j)=>Math.min(q.max_m[j],x+splits[j]/2))
    if(!safe(a,b,bounds)){excluded++;continue}
    add(p,vals[i],cube(a,b),i)
   }else add(p,vals[i],null,i)
  }
  state.objects=objects
  set('vCaption',range+'　·　'+objects.length.toLocaleString()+' 个可见图元　·　保守排除 '+excluded+' 格　·　拖动旋转，滚轮缩放，单击选取。'+(style==='iso'?'按 Pa² 线性插值。':''))
  draw()
 }
 function drawSlice(){
  if(!state)return
  direct.disabled=true;state.point=null;probeId++;set('aeProbe','单击选取探针')
  const {data:r,vals,color,unit}=state,g=r.grid_xyz
  const d=g.includes(1)?g.indexOf(1):2,uv=[0,1,2].filter(k=>k!==d),[w,h]=uv.map(k=>g[k])
  const layer=g[d]===1?0:+el('aeLayer').value
  const q=state.input,span=k=>q.max_m[k]-q.min_m[k]
  flat.width=w;flat.height=h;flat.style.aspectRatio=span(uv[0])/span(uv[1]);flat.style.setProperty('--map-width',49*span(uv[0])/span(uv[1])+'vh')
  const ctx=flat.getContext('2d')
  for(let i=0;i<w*h;i++){
   const x=vals[i+w*h*layer]
   ctx.fillStyle=x==null||!Number.isFinite(measure(x,unit))?'#35414e':rgb(color(x))
   ctx.fillRect(i%w,h-1-Math.floor(i/w),1,1)
  }
  set('aeZ',fmt(r.samples[layer*w*h][0][2],3)+' m')
  flat.onpointermove=flat.onclick=e=>{
   const rect=flat.getBoundingClientRect(),rx=(e.clientX-rect.left)/rect.width,ry=(e.clientY-rect.top)/rect.height
   const x=Math.min(w-1,Math.max(0,Math.floor(rx*w))),y=h-1-Math.min(h-1,Math.max(0,Math.floor(ry*h)))
   const i=x+y*w+layer*w*h
   pick(i,e.type==='click')
  }
 }
 function pick(i,commit){
  const {data:r,vals,unit}=state,p=r.samples[i][0]
  set('aeProbe',pointText(p)+'　·　'+(vals[i]==null?'无效点':pretty(measure(vals[i],unit),unit))+(commit?'　·　已选作探针':''))
  if(commit){state.point=p;direct.disabled=false;put(p);if(!el('probeTools').closest('section').hidden)el('aeDirect').textContent='已选 '+pointText(p)+'，点击重算探针'}
 }
 function draw(){
  if(!state||el('aeView').hidden||dirty)return
  dirty=requestAnimationFrame(()=>{
   dirty=0
   if(!state||el('aeView').hidden)return
   const {input:q,objects,style}=state
   const width=canvas.clientWidth,height=canvas.clientHeight,dpr=Math.min(2,devicePixelRatio)
   canvas.width=width*dpr;canvas.height=height*dpr
   const ctx=canvas.getContext('2d');ctx.scale(dpr,dpr)
   const mid=q.min_m.map((x,i)=>(x+q.max_m[i])/2),scale=zoom*.84*Math.min(width,height*1.48)/Math.hypot(...q.max_m.map((x,i)=>x-q.min_m[i]))
   const c=Math.cos(yaw),s=Math.sin(yaw),t=Math.sin(pitch),u=Math.cos(pitch)
   const proj=p=>{const [x,y,z]=p.map((v,j)=>(v-mid[j])*scale),d=x*s+y*c;return [width/2+c*x-s*y,height/2-d*t-u*z,z*t-d*u]}
   const polygon=(p,col,stroke=false)=>{
    ctx.beginPath();ctx.moveTo(p[0][0],p[0][1])
    for(let i=1;i<p.length;i++)ctx.lineTo(p[i][0],p[i][1])
    if(stroke){ctx.strokeStyle=col;ctx.stroke()}else{ctx.closePath();ctx.fillStyle=col;ctx.fill()}
   }
   const corners=cube(q.min_m,q.max_m).map(proj)
   for(let i=0;i<8;i++)for(const bit of [1,2,4])if(!(i&bit))polygon([corners[i],corners[i+bit]],'#53748d',true)
   // Retain a subset during drag and redraw the full grid on release.
   const stride=drag?Math.ceil(objects.length/(style==='dots'?15000:2400))||1:1
   const sprite=[]
   for(let i=0;i<objects.length;i+=stride)sprite.push([proj(objects[i].pos),objects[i]])
   sprite.sort((a,b)=>a[0][2]-b[0][2])
   state.sprite=sprite
   const radius=Math.max(1.2,Math.min(5,120/Math.cbrt(state.vals.length)/2))
   ctx.globalAlpha=style==='dots'?.74:.94
   for(const [[x,y],o] of sprite){
    if(!o.shape){ctx.fillStyle=rgb(o.c);ctx.fillRect(x-radius,y-radius,2*radius,2*radius);continue}
    const ps=o.shape.map(proj)
    if(style==='iso'){polygon(ps,rgb(o.c,.74+.26*Math.abs((ps[0][2]-ps[1][2])/(Math.hypot(...ps[0].map((x,i)=>x-ps[1][i]))||1))));continue}
    for(const [a,b,d,e,l]of [[0,1,3,2,.52],[4,6,7,5,1],[0,4,5,1,.75],[2,3,7,6,.75],[0,2,6,4,.88],[1,5,7,3,.88]]){
     const [p,v,w]=[ps[a],ps[b],ps[d]]
     if((v[0]-p[0])*(w[1]-p[1])-(v[1]-p[1])*(w[0]-p[0])<0)polygon([p,v,w,ps[e]],rgb(o.c,l))
    }
   }
   ctx.globalAlpha=1;ctx.font='12px Consolas';ctx.fillStyle='#e4f0fc'
   for(const [j,k] of [1,2,4].entries())ctx.fillText(axes3[j],corners[k][0]+4,corners[k][1]-4)
   for(const obj of [...q.scene.sources,...q.scene.receivers.slice(0,24)]){
    const [x,y]=proj(obj.pos_m);ctx.fillStyle=obj.drive?'#ffcb75':'#ebffff';ctx.beginPath();ctx.arc(x,y,3,0,2*Math.PI);ctx.fill();ctx.fillText(obj.id,x+6,y)
   }
   for(let i=0;i<140;i++){ctx.fillStyle=rgb(i/139);ctx.fillRect(16+i,height-18,1,5)}
  })
 }
 let drag
 canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);drag=[e.clientX,e.clientY,yaw,pitch]}
 canvas.onpointermove=e=>{if(!drag)return;yaw=drag[2]+.009*(e.clientX-drag[0]);pitch=Math.max(-1.45,Math.min(1.45,drag[3]+.009*(e.clientY-drag[1])));draw()}
 canvas.onpointercancel=()=>{drag=null;draw()}
 canvas.onpointerup=e=>{
  if(!drag)return
  const delta=Math.hypot(e.clientX-drag[0],e.clientY-drag[1]);drag=null;draw()
  if(delta>=5||!state?.sprite)return
  const pickable=state.sprite.slice().reverse().find(([[x,y]])=>Math.hypot(x-e.offsetX,y-e.offsetY)<8)
  if(pickable){const o=pickable[1];if(o.idx>=0)pick(o.idx,true);else{state.point=o.pos;direct.disabled=false;put(o.pos);set('aeProbe','等值面中心估计 · '+pointText(o.pos)+' · 请重算探针')}}
 }
 function magnify(f){zoom=Math.max(.3,Math.min(5,zoom*f));draw()}
 canvas.onwheel=e=>{e.preventDefault();magnify(Math.exp(-e.deltaY*.001))}
 canvas.onkeydown=e=>{if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','+','-'].includes(e.key))return;e.preventDefault();if(e.key.length===1)magnify(e.key==='+'?1.1:.9);else{yaw+=e.key==='ArrowLeft'?-.1:e.key==='ArrowRight'?.1:0;pitch+=e.key==='ArrowUp'?.08:e.key==='ArrowDown'?-.08:0;draw()}}
 el('vReset').onclick=()=>{yaw=-.56;pitch=.51;zoom=1;draw()}
 new ResizeObserver(draw).observe(canvas)
 function render(record){
  const r=record.response.result,q=record.request.input,g=r.grid_xyz
  state={data:r,input:q,objects:[]};direct.disabled=true
  show('aeMap',true);show('aeView',!g?.includes(1));show('aeCanvas',!!g);show('aeLayerLabel',!!g&&!g.includes(1))
  el('vStyle').value='dots';el('vStyle').options[2].disabled=!g
  el('aeBand').replaceChildren(...r.hz.map(f=>new Option(f+' Hz',f)),...['Z','A','C'].map(k=>new Option('所选频带合成 · '+k,k)))
  el('aeBand').selectedIndex=Math.max(0,r.hz.indexOf(1000))
  el('vMetric').value='db';el('vIso').value=40
  if(g){el('aeLayer').max=g[2]-1;el('aeLayer').value=Math.floor(g[2]/2)}
  el('aeLayer').oninput=drawSlice
  for(const k of ['aeBand','vStyle','vMetric','vIso'])el(k).onchange=refresh
  set('aeSummary',r.samples.length.toLocaleString()+' 个采样 · 遮罩 '+r.masked+(g?' · 网格 '+g.join(' × '):' · 未解决细分 '+r.unresolved+' · 最大局部变化 '+fmt(r.peak_leaf_change_db)+' dB'))
  set('aeProbe','在切片上移动指针，单击选取探针')
  const spans=q.max_m.map((x,k)=>x-q.min_m[k])
  if(g){
   const step=Math.max(...spans.map((x,k)=>g[k]>1?x/(g[k]-1):0))
   const wave=331.3*Math.sqrt(1+(q.scene.environment?.temperature_c??20)/273.15)/Math.max(...r.hz)
   const risk=step>wave/2
   set('aeSummary',el('aeSummary').textContent+' · 最大间距 '+fmt(step,4)+' m，最短波长约 '+fmt(wave,4)+' m。'+(risk?'高频存在空间混叠风险，建议局部细化。':'间距不超过半波长，仍需独立收敛检查。'))
  }
  refresh()
 }
 window.aeVolume={query,render,contour,safe,weight,clear(){probeId++;state=null;flat.onpointermove=flat.onclick=null;set('aeDirect','')},get state(){return state}}
})()
