'use strict'
// Group membership for native sources, receivers and screens lives only in the Studio project.
const Assemblies=(()=>{
 const panel=document.createElement('dialog')
 panel.id='assemblies'
 panel.innerHTML='<button>关闭</button><h2>物件组合</h2><p>Ctrl 多选陈设、声源、听点和隔断。组合共用旋转中心。贴片沿安装面单独编辑。保存组合不附带音频和实验记录。</p><select multiple size="8" aria-label="陈设列表"></select><p></p><output role="status"></output>'
 document.body.append(panel)
 panel.querySelector('button').onclick=()=>panel.close()
 const list=panel.querySelector('select'),note=panel.querySelector('output')
 const open=document.createElement('button')
 open.textContent='陈设组合';$('objectHelp').after(open)
 const entries=(scene=s,meta=docState)=>[...meta.furniture,...scene.sources,...scene.receivers,...scene.screens]
 const link=(o,m=docState)=>o?.group||m.groupLinks?.find(x=>x.id===o?.id)?.key
 function bind(o,key,m){
  if(m.furniture.includes(o)){if(key)o.group=key;else delete o.group;return}
  m.groupLinks=(m.groupLinks||[]).filter(x=>x.id!==o.id)
  if(key)m.groupLinks.push({id:o.id,key})
 }
 function fill(ids){
  const objects=entries()
  list.replaceChildren(...objects.map(o=>new Option(o.id+' · '+(o.name||docState.names[o.id]||(o.material?'隔断':s.sources.includes(o)?'声源':'听点'))+(link(o)?' · 已编组':''),o.id,false,ids.includes(o.id))))
 }
 open.onclick=()=>{fill(EditSpace.selectedIds());note.textContent='';panel.showModal()}
 function packageOf(items,scene,m){
  return {format:'studio.assembly/1',parts:items.map(o=>{
   const kind=m.furniture.includes(o)?'furniture':scene.sources.includes(o)?'sources':scene.receivers.includes(o)?'receivers':'screens'
   const part={kind,object:structuredClone(o),link:link(o,m)}
   if(kind==='sources'){
    part.name=m.names[o.id];part.rig=m.rigs?.[o.id];part.rigSize=m.rigSizes?.[o.id]?.slice();part.muted=m.muted.includes(o.id)
    const drive=m.tones?.drives.find(d=>d.id===o.id)
    if(drive)part.drive=structuredClone(drive)
   }
   if(kind==='screens')part.material=structuredClone(scene.materials.find(v=>v.id===o.material))
   return part
  })}
 }
 function shift(items,room,proposed){
  const span=items.map(o=>o.size?Coupling.bounds(o).map(n=>n/2):[.15,.15,.15])
  for(let i=0;i<3;i++){
   const lo=Math.max(...items.map((o,k)=>span[k][i]-o.pos[i]))
   const hi=Math.min(...items.map((o,k)=>room[i]-span[k][i]-o.pos[i]))
   if(hi<lo-1e-8)throw Error('组合超出当前房间，请先放大房间或缩小组合')
   let step=Math.max(lo,Math.min(hi,proposed[i]))
   if(proposed[i]&&Math.abs(step)<.001&&lo<0)step=Math.max(lo,-proposed[i])
   for(const o of items)o.pos[i]+=step
  }
 }
 function insert(data,scene,m){
  const parts=Array.isArray(data)?data.map(o=>({kind:'furniture',object:o,link:o.group})):data?.format==='studio.assembly/1'?data.parts:null
  if(!parts?.length)throw Error('没有可用组合')
  const used=new Set([...entries(scene,m),...scene.materials,...scene.physics.patches].map(o=>o.id)),keys=new Map()
  const fresh=prefix=>{let i=1;while(used.has(prefix+i))i++;used.add(prefix+i);return prefix+i}
  const rows=[]
  for(const part of parts){
   const o=structuredClone(part.object)
   const kind=part.kind
   if(!['sources','receivers','furniture','screens'].includes(kind)||o?.pos?.length!==3||!o.pos.every(Number.isFinite))throw Error('组合数据损坏')
   if(kind==='furniture'||kind==='screens'){
    if(o.size?.length!==3||!o.size.every(v=>Number.isFinite(v)&&v>0)||!Number.isFinite(o.yaw))throw Error('组合尺寸无效')
    if(kind==='furniture'&&typeof o.name!=='string')throw Error('陈设名称无效')
   }else if(!o.device||!Number.isFinite(o.device.yaw))throw Error('设备数据无效')
   const prefix={furniture:'V',sources:'S',receivers:'R',screens:'B'}[kind]
   o.id=fresh(prefix)
   if(kind==='screens'){
    const material=structuredClone(part.material)
    if(!material||material.id!==o.material)throw Error('隔断材料引用缺失')
    const same=scene.materials.find(x=>JSON.stringify({...x,id:null})===JSON.stringify({...material,id:null}))
    if(same)o.material=same.id
    else{material.id=o.material=fresh('M');scene.materials.push(material)}
   }
   if(kind==='furniture')m.furniture.push(o);else scene[kind].push(o)
   if(kind==='sources'){
    if(part.name)m.names[o.id]=part.name+' 副本'
    if(part.rig)(m.rigs??={})[o.id]=part.rig
    if(part.rigSize)(m.rigSizes??={})[o.id]=part.rigSize
    if(part.muted)m.muted.push(o.id)
    if(m.tones&&part.drive)m.tones.drives.push({...part.drive,id:o.id})
   }
   if(part.link){
    if(!keys.has(part.link))keys.set(part.link,crypto.randomUUID())
    bind(o,keys.get(part.link),m)
   }else if(o.group)delete o.group
   rows.push(o)
  }
  shift(rows,scene.room.size,[.25,0,0])
  return rows
 }
 function remove(items,scene,m){
  const ids=new Set(items.map(x=>x.id))
  for(const kind of ['sources','receivers','screens'])scene[kind]=scene[kind].filter(o=>!ids.has(o.id))
  if(!scene.sources.some(o=>!m.muted.includes(o.id))||!scene.receivers.length)throw Error('请保留至少一个启用的声源和一个听点')
  m.furniture=m.furniture.filter(v=>!ids.has(v.id));m.muted=m.muted.filter(id=>!ids.has(id))
  if(m.tones)m.tones.drives=m.tones.drives.filter(o=>!ids.has(o.id))
  if(m.groupLinks)m.groupLinks=m.groupLinks.filter(o=>!ids.has(o.id))
  for(const id of ids){
   delete m.clips[id];delete m.names[id]
   if(m.rigs)delete m.rigs[id]
   if(m.rigSizes)delete m.rigSizes[id]
   if(m.evidence){delete m.evidence['d_'+id];delete m.evidence['f_'+id]}
  }
  return []
 }
 function commit(f,target){
  const scene=f.scene,m=f.project
  if(scene.sources.length>16||scene.receivers.length>1024||scene.screens.length>24||scene.materials.length>64)throw Error('已达到源、听点、隔断或材料上限，请减少组合数量')
  for(const o of target){
   const span=o.size?Coupling.bounds(o):[.3,.3,.3]
   if(o.pos.some((v,i)=>!Number.isFinite(v)||v<span[i]/2-1e-10||v>scene.room.size[i]-span[i]/2+1e-10))throw Error(o.id+' 会越过房间边界，请调整位置')
   if(o.device&&m.evidence?.['d_'+o.id]&&groups().find(v=>v.id===o.id)?.device?.yaw!==o.device.yaw)m.evidence['d_'+o.id].status='未核验'
  }
  validateMeta(f);Coupling.compile(scene,m)
  EditSpace.reset();s=scene;docState=m
  selection=target[0]?.id||s.sources[0].id
  if(s.sources.some(x=>x.id===selection))sourceId=selection
  if(!s.sources.some(x=>x.id===sourceId))sourceId=s.sources[0].id
  if(s.receivers.some(x=>x.id===selection))$('rx').value=selection
  controls();update()
 }
 function action(name,fn){
  const b=document.createElement('button');b.textContent=name
  panel.querySelector('p:last-of-type').append(b)
  b.onclick=()=>{
   try{
    const f=capture(),ids=Array.from(list.selectedOptions,o=>o.value),selected=entries(f.scene,f.project).filter(o=>ids.includes(o.id))
    if(!selected.length&&name!=='放入组合')throw Error('请先选择物件')
    const result=fn(selected,f.scene,f.project)
    if(result===false)return
    const target=result||selected
    commit(f,target);fill(target.map(o=>o.id));note.textContent='已完成 · '+name
   }catch(e){note.textContent=e.message}
  }
 }
 for(const [name,axis] of [['对齐 X',0],['对齐 Y',1]])action(name,a=>a.forEach(o=>o.pos[axis]=a[0].pos[axis]))
 action('吸附 10 cm',a=>a.forEach(o=>{const span=o.size?Coupling.bounds(o):[.3,.3,.3];o.pos=o.pos.map((v,i)=>Math.max(span[i]/2,Math.min(s.room.size[i]-span[i]/2,Math.round(v*10)/10)))}))
 action('旋转 90°',a=>EditSpace.around(a,90))
 function scaleGroup(items,m,k){
  EditSpace.around(items,0,k)
  for(const o of items){
   const dims=o.device&&ModelView.dimensions(o,m)
   if(dims)(m.rigSizes??={})[o.id]=dims.map(x=>x*k)
  }
 }
 action('放大 10%',(a,s,m)=>scaleGroup(a,m,1.1))
 action('缩小 10%',(a,s,m)=>scaleGroup(a,m,1/1.1))
 action('右移 10 cm',a=>a.forEach(o=>o.pos[0]+=.1))
 action('复制',(a,s,m)=>insert(packageOf(a,s,m),s,m))
 action('编组',(a,s,m)=>{
  if(a.length<2)throw Error('至少选择两件物件')
  const key=crypto.randomUUID();a.forEach(o=>bind(o,key,m))
 })
 action('解组',(a,s,m)=>a.forEach(o=>bind(o,null,m)))
 action('选择同组',(a,s,m)=>{
  const ids=new Set(a.map(o=>link(o,m)).filter(Boolean))
  fill(entries(s,m).filter(o=>ids.has(link(o,m))).map(o=>o.id))
  return false
 })
 action('删除',remove)
 action('保存组合',(a,s,m)=>{
  localStorage.setItem('studio105.parts',JSON.stringify(packageOf(a,s,m)))
  note.textContent='已保存在此设备。到“我的模板”中命名收藏。';return false
 })
 action('放入组合',(_,s,m)=>insert(JSON.parse(localStorage.getItem('studio105.parts')),s,m))
 return {link,entries}
})()
