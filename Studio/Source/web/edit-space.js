'use strict'
const EditSpace=(()=>{
 const bar=document.createElement('div')
 bar.id='editBar';bar.className='cluster'
 bar.innerHTML='<label>吸附 <select id="gridStep"><option value="0">自由</option><option value=".01">1 cm</option><option value=".05">5 cm</option><option value=".1">10 cm</option><option value=".25">25 cm</option><option value=".5">50 cm</option></select></label><label><input type="checkbox" id="snapEdges">边缘</label><label><input type="checkbox" id="showParts" checked>陈设</label><button id="batchEdit">组合</button><small id="editInfo"></small>'
 $('palette').before(bar)
 const tool=$('manipulate')
 tool.options[0].textContent='移动';tool.options[2].textContent='旋转';tool.options[3].textContent='缩放'
 tool.setAttribute('aria-label','场景工具')
 bar.prepend(tool);bar.insertBefore($('labels3').closest('label'),$('batchEdit'))
 $('showParts').onchange=draw
 let chosen=new Set(),handles=[],active=null,frameToken=0
 function selectedIds(){
  const ids=new Set([...chosen,selection]),items=groups()
  const keys=new Set(items.filter(o=>ids.has(o.id)).map(o=>Assemblies.link(o)).filter(Boolean))
  return items.filter(o=>ids.has(o.id)||keys.has(Assemblies.link(o))).map(o=>o.id)
 }
 $('batchEdit').onclick=()=>$('objectHelp').nextElementSibling.click()
 const snap=v=>{const n=+$('gridStep').value;return +(n?Math.round(v/n)*n:v).toFixed(5)}
 const centre=items=>[0,1,2].map(i=>items.reduce((s,o)=>s+o.pos[i],0)/items.length)
 function around(items,angle,scale=1,vertical=true){
  if(!items.length||!Number.isFinite(scale)||scale<=0)throw Error('缩放比例无效')
  const axis=centre(items),rad=angle*Math.PI/180,c=Math.cos(rad),sn=Math.sin(rad)
  const projected=items.map(o=>{
   const [x,y,z]=o.pos.map((v,i)=>v-axis[i]),yaw=((((o.yaw??o.device?.yaw??0)+angle)%360)+360)%360
   const next={...o,pos:[axis[0]+scale*(x*c-y*sn),axis[1]+scale*(y*c+x*sn),vertical?o.pos[2]*scale:o.pos[2]]}
   if(o.device)next.device={...o.device,yaw}
   else next.yaw=yaw
   if(o.size)next.size=o.size.map(v=>v*scale)
   if(next.size?.some(v=>v<.001)||(next.size?Coupling.bounds(next):[.3,.3,.3]).some((v,i)=>next.pos[i]<v/2-1e-8||next.pos[i]>s.room.size[i]-v/2+1e-8))throw Error('变换会越过房间边界，请先移向房间中心')
   return next
  })
  items.forEach((o,i)=>Object.assign(o,projected[i]))
 }
 function reset(){$('editInfo').textContent='';chosen.clear();handles=[];active=null;cancelAnimationFrame(frameToken);frameToken=0}
 function unproject(px,py,z){
  const {k,cs,sn,ct,st,dist,cx,cy,perspective}=focus3,[a,b,t]=s.room.size
  const dx=(px-cx)/k,dy=(py-cy)/k,dz=z-t/2,r=perspective?1/dist:0
  const div=st+dy*ct*r
  if(Math.abs(div)<.00001)return [a/2,b/2,z]
  const v=(dy*(1-dz*st*r)+dz*ct)/div,u=dx*(1-(v*ct+dz*st)*r)
  return [a/2+cs*u+sn*v,b/2-sn*u+cs*v,z]
 }
 function onFace(px,py,base,normal){
  const {pos,depth,perspective,dist}=focus3
  const [u,v]=[0,1,2].filter(i=>i!==normal)
  const rel=p=>{const q=pos(p),w=perspective?1-depth(p)/dist:1;return [(q[0]-px)*w,(q[1]-py)*w]}
  const origin=rel(base),basis=i=>{
   const p=base.slice();p[i]+=1
   return rel(p).map((v,j)=>v-origin[j])
  }
  const [a,b]=basis(u),[c,d]=basis(v),det=a*d-b*c
  if(Math.abs(det)<.001)return null
  const point=base.slice()
  point[u]+=(c*origin[1]-d*origin[0])/det
  point[v]+=(b*origin[0]-a*origin[1])/det
  return point
 }
 function axisHandles(context,proj,axesToUse){
  handles=[]
  const o=[...groups(),...SurfaceEdit.items()].find(v=>v.id===selection)
  if(!o||!o.size||(!o.material&&!$('showParts').checked)||tool.value!=='move')return
  const from=proj(o.pos)
  for(const i of axesToUse){
   if(i===o.normal)continue
   const p=o.pos.slice();p[i]+=.25
   const delta=proj(p).map((x,j)=>(x-from[j])*4),len=Math.hypot(...delta)
   if(len<1)continue
   const at=from.map((x,j)=>x+delta[j]/len*42)
   handles.push({at,delta,i,o})
   const c=context;c.save();c.lineWidth=2.1;c.strokeStyle=['#bb4329','#007267','#174da0'][i]
   c.beginPath();c.moveTo(...from);c.lineTo(...at);c.stroke()
   c.fillStyle=c.strokeStyle;c.beginPath();c.arc(...at,8,0,Math.PI*2);c.fill()
   c.fillStyle='white';c.font='bold 11px Segoe UI';c.textAlign='center';c.fillText('XYZ'[i],at[0],at[1]+3.5);c.restore()
  }
 }
 function start(e,o,three){
  const handle=o?.device||(three&&layoutOnly())?null:handles.find(h=>Math.hypot(e.offsetX-h.at[0],e.offsetY-h.at[1])<10)
  if(handle)o=handle.o
  if(!o){chosen.clear();return false}
  if((e.ctrlKey||e.metaKey||e.shiftKey&&!three)&&!o.native){
   if(groups().some(v=>v.id===selection))chosen.add(selection)
   if(chosen.has(o.id)&&o.id!==selection){chosen.delete(o.id);draw();return true}
   chosen.add(o.id)
  }else if(!chosen.has(o.id))chosen.clear()
  const group=Assemblies.link(o)
  if(group)for(const v of groups())if(Assemblies.link(v)===group)chosen.add(v.id)
  e.currentTarget.setPointerCapture(e.pointerId)
  const linked=o.native?[o]:groups().filter(v=>chosen.has(v.id)||v===o)
  const before=linked.map(v=>({pos:v.pos.slice(),size:v.size?.slice(),rig:v.device&&ModelView.dimensions(v,docState)?.slice(),custom:!!docState.rigSizes?.[v.id],yaw:v.yaw??v.device?.yaw??0}))
  const g={o,before,linked,handle,three,x:e.offsetX,y:e.offsetY,pos:o.pos.slice(),index:linked.indexOf(o),changed:false}
  if(three)g.hit=o.native?onFace(e.offsetX,e.offsetY,g.pos,o.normal):unproject(e.offsetX,e.offsetY,o.pos[2])
  active=g
  if(three)grab3=g;else drag=o
  selection=o.id;$('object').value=o.id;editor();if(o.native)patchEditor()
  if(s.receivers.includes(o))$('rx').value=o.id
  if(s.sources.includes(o))sourceId=o.id
  readings();draw()
  if(o.device)refreshAnalysis()
  $('editInfo').textContent=linked.length>1?'已选 '+linked.length+' 件':o.name||o.id
  return true
 }
 function move(e){
  const g=active;if(!g)return
  const dx=e.offsetX-g.x,dy=e.offsetY-g.y
  if(!g.changed&&Math.hypot(dx,dy)<2)return
  const {o,linked,before,handle}=g,mode=tool.value
  let delta=[0,0,0]
  const objects=before.map(v=>({...v,pos:v.pos.slice(),size:v.size?.slice()}))
  if(mode==='scale'&&o.device&&linked.length===1&&!before[0].rig){$('editInfo').textContent='当前点位没有外形，请用移动或旋转工具';return}
  if(o.native&&(mode==='rotate'||mode==='scale')){
   const [u,v]=[0,1,2].filter(i=>i!==o.normal),size=before[0].size.slice()
   if(mode==='rotate'&&Math.abs(Math.round(dx/60))%2)[size[u],size[v]]=[size[v],size[u]]
   if(mode==='scale'){const factor=Math.exp(dx/175);size[u]*=factor;size[v]*=factor}
   if(size.some((d,i)=>d<.001||d>s.room.size[i])){$('editInfo').textContent='尺寸超界，请调整变换幅度';return}
   o.size=size;o.pos=before[0].pos.map((x,i)=>Math.max(size[i]/2,Math.min(s.room.size[i]-size[i]/2,x)))
  }else if(mode==='scale'&&o.device&&linked.length===1){
   const size=before[0].rig.map(v=>v*Math.exp(dx/175))
   if(!ModelView.validSize(size)){$('editInfo').textContent='尺寸超出范围';return}
   ;(docState.rigSizes??={})[o.id]=size
  }else if(mode==='rotate'&&o.device&&linked.length===1){
   o.device.yaw=((before[0].yaw+Math.round(dx))%360+360)%360
  }else if(mode==='scale'||mode==='rotate'){
   try{around(objects,mode==='rotate'?Math.round(dx):0,mode==='scale'?Math.exp(dx/175):1)}
   catch(ex){$('editInfo').textContent=ex.message;return}
   if(mode==='scale'&&before.some(p=>p.rig&&!ModelView.validSize(p.rig.map(v=>v*Math.exp(dx/175))))){$('editInfo').textContent='设备尺寸超出范围';return}
   linked.forEach((v,i)=>{
    if(mode==='scale'&&before[i].rig)(docState.rigSizes??={})[v.id]=before[i].rig.map(x=>x*Math.exp(dx/175))
    v.pos=objects[i].pos
    if(v.device)v.device.yaw=objects[i].yaw
    else{v.size=objects[i].size;v.yaw=objects[i].yaw}
   })
  }else{
   if(handle){
    const [x,y]=handle.delta;delta[handle.i]=(dx*x+dy*y)/(x*x+y*y)
   }else if(mode==='height'||g.three&&e.shiftKey){
    if(g.three){
     const {k,ct,st,sn,cs,dist,cy,perspective}=focus3,[a,b,t]=s.room.size
     const v=(g.pos[0]-a/2)*sn+(g.pos[1]-b/2)*cs
     const inv=py=>{const f=(py-cy)/k,r=perspective?1/dist:0;return t/2+(v*st-f*(1-v*ct*r))/(ct-f*st*r)}
     delta[2]=inv(e.offsetY)-inv(g.y)
    }else delta[2]=-dy/geometry.k
   }else if(g.three&&o.native){
    const point=onFace(e.offsetX,e.offsetY,g.pos,o.normal)
    if(!point||!g.hit){$('editInfo').textContent='当前安装面接近侧视，请转动视角或拖动轴手柄';return}
    delta=point.map((x,i)=>x-g.hit[i])
   }else if(g.three)delta=unproject(e.offsetX,e.offsetY,g.pos[2]).map((v,i)=>v-g.hit[i])
   else{const {u,v,k}=geometry;delta[u]=dx/k;delta[v]=(v===2?-dy:dy)/k}
   if(!delta.every(Number.isFinite))return
   if(o.native)delta[o.normal]=0
   const all=groups(),radius=v=>v.size?Coupling.bounds(v).map(n=>n/2):[.15,.15,.15]
   const ext=linked.map(radius)
   for(let axis=0;axis<3;axis++){
    if(Math.abs(delta[axis])<1e-10){linked.forEach((v,i)=>v.pos[axis]=before[i].pos[axis]);continue}
    const n=s.room.size[axis],r=ext[g.index][axis]
    let target=snap(g.pos[axis]+delta[axis])
    if($('snapEdges').checked&&o.size){
     let diff=Infinity
     for(const v of all)if(v.size&&!linked.includes(v)){
      const half=radius(v)[axis]
      for(const side of [-1,1])for(const edge of [-1,1]){
       const distance=v.pos[axis]+side*half+edge*r-target
       if(Math.abs(distance)<Math.abs(diff))diff=distance
      }
     }
     if(Math.abs(diff)<Math.min(.12,7/(g.three?focus3.k:geometry.k)))target+=diff
    }
    const lo=Math.max(...before.map((v,i)=>ext[i][axis]-v.pos[axis]))
    const hi=Math.min(...before.map((v,i)=>n-ext[i][axis]-v.pos[axis]))
    if(lo>hi+1e-8)return
    const shift=Math.max(lo,Math.min(hi,target-g.pos[axis]))
    linked.forEach((v,i)=>v.pos[axis]=before[i].pos[axis]+shift)
   }
  }
  if(o.native)SurfaceEdit.commit(o)
  if(!g.changed){
   g.changed=true;++loading;++revision;clearTimeout(draftTimer);resetCalculation()
  }
  if(!frameToken)frameToken=requestAnimationFrame(()=>{frameToken=0;draw();moveAudio()})
  $('editInfo').textContent=o.id+'   '+o.pos.map(v=>v.toFixed(2)).join(' / ')+' m'
 }
 function resetCalculation(){window.reset('拖动中，松开后点击计算声场')}
 function end(cancel=false){
  if(active?.changed){
   if(cancel){
    active.linked.forEach((o,i)=>{const v=active.before[i];o.pos=v.pos;if(o.size){o.size=v.size;o.yaw=v.yaw}else if(o.device)o.device.yaw=v.yaw
     if(v.custom)(docState.rigSizes??={})[o.id]=v.rig;else if(docState.rigSizes)delete docState.rigSizes[o.id]})
   }
   if(active.o.native){SurfaceEdit.commit(active.o);patchEditor()}
   if(!cancel)active.linked.forEach((o,i)=>{
    if(o.size&&docState.evidence?.['f_'+o.id]&&(o.yaw!==active.before[i].yaw||o.size.some((v,j)=>v!==active.before[i].size[j])))docState.evidence['f_'+o.id].status='未核验'
    if(o.device&&o.device.yaw!==active.before[i].yaw&&docState.evidence?.['d_'+o.id])docState.evidence['d_'+o.id].status='未核验'
   })
   active=null;grab3=drag=null;lastGesture=null;editor()
   if(!cancel)update();else{window.reset('已取消拖动，请重新计算');refreshExtras();queueDraft()}
  }
  active=null;grab3=drag=null;lastGesture=null
 }
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&active)end(true)})
 function planItems(){
  const rigs=s.sources.map(src=>ModelView.rig(src,docState,s.room.size)).filter(Boolean)
  const priority=p=>Previews.suspended(p)?1:0
  return [...docState.furniture,...rigs].sort((a,b)=>priority(b)-priority(a)||a.pos[2]-b.pos[2]||b.size[0]*b.size[1]-a.size[0]*a.size[1])
 }
 function plan(){
  if(!$('showParts').checked||!geometry||!s)return
  const {X,Y,k,u,v}=geometry
  ctx.save()
  const items=planItems()
  if(v===2)ModelView.elevations(ctx,items,geometry)
  for(const p of items){
   const size=ModelView.extent(p),dims=Coupling.bounds({size,yaw:p.yaw})
   const w=(v===2?dims[u]:size[0])*k,h=(v===2?dims[v]:size[1])*k
   ctx.save();ctx.translate(X(p.pos),Y(p.pos));if(v!==2)ctx.rotate(p.yaw*Math.PI/180)
   const hit=p.id===selection||chosen.has(p.id),block=p.binding?.role==='barrier'
   ctx.strokeStyle=hit?'#a93415':block?'#0d2d46':'#214c55';ctx.lineWidth=hit?2.5:1.1
   ctx.fillStyle=hit?'#ffca6570':block?'#173e55be':out?'#eaffff31':'#79b6b4a8'
   if(v===2){if(hit){ctx.setLineDash([4,3]);ctx.strokeRect(-w/2,-h/2,w,h)}}
   else{
    ModelView.plan(ctx,p,w,h,hit ? 1 : Previews.suspended(p) ? .22 : out ? .62 : 1)
    if(hit){ctx.setLineDash([4,3]);ctx.strokeRect(-w/2,-h/2,w,h);ctx.setLineDash([])}
   }
   if(hit&&!p.device&&w>26){ctx.fillStyle='#112f44';ctx.font='bold 11px Segoe UI';ctx.fillText(p.id,0,3)}
   ctx.restore()
  }
  ctx.restore()
 }
 function hit2(e){
  const {X,Y,k,v,u}=geometry
  const distance=o=>Math.hypot(e.offsetX-X(o.pos),e.offsetY-Y(o.pos))
  const points=[...s.sources,...s.receivers].filter(o=>distance(o)<15)
  const all=[...points.sort((a,b)=>distance(a)-distance(b)),...s.screens,...SurfaceEdit.items().reverse(),...($('showParts').checked&&v!==2?planItems().reverse():[])]
  const item=all.find(o=>{
   const x=e.offsetX-X(o.pos),y=e.offsetY-Y(o.pos)
   if(!o.size)return Math.hypot(x,y)<15
   if(v===2){const ext=Coupling.bounds(o);return Math.abs(x)<=ext[u]*k/2+2&&Math.abs(y)<=ext[v]*k/2+2}
   const a=o.yaw*Math.PI/180,c=Math.cos(a),sn=Math.sin(a)
   if(o.kind&&!o.native){const d=ModelView.extent(o);return ModelView.contains(o,x*c+y*sn,y*c-x*sn,d[0]*k,d[1]*k)}
   return Math.abs(x*c+y*sn)<o.size[0]*k/2+2&&Math.abs(y*c-x*sn)<o.size[1]*k/2+2
  })
  return item?.actual||item||(v===2&&$('showParts').checked?ModelView.sideHit(e.offsetX,e.offsetY)?.o:null)
 }
 return {start,move,end,reset,plan,hit2,unproject,around,selectedIds,axisHandles,snap,isActive:()=>!!active}
})()
window.EditSpacePlan=EditSpace.plan
