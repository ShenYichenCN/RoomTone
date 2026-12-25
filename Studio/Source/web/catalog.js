'use strict';
const Catalog=(()=>{
 const get=id=>document.getElementById(id),el=(node,txt,cls)=>{const e=document.createElement(node);if(txt!=null)e.textContent=txt;if(cls)e.className=cls;return e}
 const gallery=el('dialog');gallery.id='gallery'
 gallery.innerHTML='<div class="catalogHead"><div><h2>空间模板</h2><p>选择房间，按需要载入布置。切换前请先保存当前工程。</p></div><button id="galleryExit">关闭</button></div><div class="catalogFilters"><input type="search" placeholder="搜索房间、设备或用途" aria-label="搜索房间"><select aria-label="场所"><option value="">全部场所</option></select><button id="favorites" aria-pressed="false">仅收藏</button><select id="finish" aria-label="装修方式"><option value="full">完整布置 · 参与声学</option><option value="visual">保留陈设 · 仅视觉</option><option value="bare">空房对照 · 保留设备</option><option value="legacy">旧版简易模板</option></select></div><div class="collectionSwitch"><button id="room3d" aria-pressed="true">三维预览</button><button id="room2d" aria-pressed="false">平面预览</button><button id="roomNew" aria-pressed="false">仅看新增</button><small id="roomCount" aria-live="polite"></small></div><div class="layouts"></div><output aria-live="polite"></output>'
 document.body.append(gallery)
 let roomView='3d',exampleKind=null,exitParent=null,uses
 // Build the inverse index only when the models dialog needs it. Keep a set
 // of templates per kind so a pair of identical loudspeakers counts once.
 function countExamples(kind){
  if(!uses){
   const index=new Map()
   for(const i of studioRooms.keys()){
    const {meta}=Layouts.sceneAt(i)
    for(const id of [...meta.furniture.map(o=>o.kind),...Object.values(meta.rigs)]){
     if(!Collection.entries.has(id))continue
     if(!index.has(id))index.set(id,new Set())
     index.get(id).add(i)
    }
   }
   uses=index
  }
  return uses.get(kind)?.size||0
 }
 function chooseTemplate(i,mode){
  const leave=exitParent
  gallery.close()
  leave?.()
  return load('suite'+i,null,mode)
 }
 const open=el('button','空间库','libOpen');open.id='galleryOpen';$('preset').before(open)
 const search=gallery.querySelector('input'),group=gallery.querySelector('select'),host=gallery.querySelector('.layouts'),message=gallery.querySelector('output')
 let favorites=[]
 try{const v=JSON.parse(localStorage.getItem('studio105.fav'));if(Array.isArray(v))favorites=v}catch{}
 for(const k of new Set(studioRooms.map((_,i)=>Layouts.cat(i))))group.add(new Option(k,k))
 function preview(canvas,scene,items){
  canvas.width=580;canvas.height=319
  const c=canvas.getContext('2d'),[a,b]=scene.room.size,k=Math.min(532/a,268/b)
  c.fillStyle='#e6eff1';c.fillRect(0,0,580,319);c.translate((580-a*k)/2,(319-b*k)/2)
  c.fillStyle='#fcfeff';c.fillRect(0,0,a*k,b*k)
  c.strokeStyle='#dce6e9';c.lineWidth=1;c.beginPath()
  for(let x=1;x<a;x++){c.moveTo(x*k,0);c.lineTo(x*k,b*k)}
  for(let y=1;y<b;y++){c.moveTo(0,y*k);c.lineTo(a*k,y*k)}
  c.stroke();c.strokeStyle='#315567';c.lineWidth=3;c.strokeRect(0,0,a*k,b*k)
  for(const v of items.slice().sort((x,y)=>y.size[0]*y.size[1]-x.size[0]*x.size[1])){
   c.save();c.translate(v.pos[0]*k,v.pos[1]*k);c.rotate(v.yaw*Math.PI/180)
   c.fillStyle=v.kind==='rug'?'#d9c3a7':v.binding?.role==='barrier'?'#385765':v.kind==='stage'?'#cba274':'#73aca6'
   c.globalAlpha=v.binding?.role==='ceiling'?.35:1
   const dims=ModelView.extent(v)
   ModelView.plan(c,v,Math.max(2,dims[0]*k),Math.max(2,dims[1]*k));c.restore()
  }
  for(const o of [...scene.sources,...scene.receivers]){
   const src=scene.sources.includes(o)
   c.fillStyle=src?'#bf4b22':'#163f60';c.strokeStyle='white';c.lineWidth=2
   c.beginPath();c.arc(o.pos[0]*k,o.pos[1]*k,src?7:5,0,Math.PI*2);c.fill();c.stroke()
  }
 }
 function render(){
  Previews.clear(host);message.textContent=''
  const mode=exampleKind?'full':$('finish').value
  const fresh=$('roomNew').getAttribute('aria-pressed')==='true'
  const order=studioRooms.map((_,i)=>i).sort((a,b)=>(b>=ExtraSpaces.base)-(a>=ExtraSpaces.base))
  const term=exampleKind?'':search.value.trim().toLowerCase()
  order.forEach(i=>{
   const [name,w,d,h]=studioRooms[i],isNew=i>=ExtraSpaces.base
   if(exampleKind){
    if(!uses.get(exampleKind)?.has(i))return
   }else if(fresh&&!isNew||group.value&&Layouts.cat(i)!==group.value||$('favorites').getAttribute('aria-pressed')==='true'&&!favorites.includes(i))return
   const {scene,meta}=Layouts.sceneAt(i,mode)
   if(term&&![name,Layouts.focus[i],Layouts.cat(i)].join('').toLowerCase().includes(term)){
    const full=mode==='full'?meta:Layouts.sceneAt(i).meta
    if(![...full.furniture.map(o=>o.kind),...Object.values(full.rigs)].some(k=>Collection.entries.has(k)&&Previews.matches(k,term)))return
   }
   const card=el('article'),pic=el('canvas'),pick=el('button','载入'+name),fav=el('button',favorites.includes(i)?'★':'☆','fav')
   fav.setAttribute('aria-label','收藏'+name);fav.setAttribute('aria-pressed',favorites.includes(i))
   fav.onclick=()=>{favorites=favorites.includes(i)?favorites.filter(x=>x!==i):[...favorites,i];render();try{localStorage.setItem('studio105.fav',JSON.stringify(favorites))}catch{message.textContent='本机存储不可用，收藏仅保留到关闭页面。'}}
   pick.onclick=()=>chooseTemplate(i,mode)
   card.dataset.suite='suite'+i
   const isPlan=roomView==='2d'
   const launch=el('button',null,'roomArt')
   launch.setAttribute('aria-label','打开'+name+(isPlan?'平面图':'三维布置'))
   launch.title='载入'+name+(isPlan?'并打开平面图':'并打开三维布置视图')
   launch.onclick=async()=>{
    await chooseTemplate(i,mode)
    if($('preset').value!=='suite'+i)return
    if($('space').hidden===!isPlan)$('dimension').click()
    if(!isPlan){
     if(!layoutOnly())$('layoutLook').click()
     if(!$('showParts').checked)$('showParts').click()
     $('home3').click()
    }
    document.querySelector('.center').scrollIntoView({block:'nearest'})
   }
   launch.append(pic,el('span',isPlan?'打开平面图 ↗':'打开三维布置 ↗'))
   pic.setAttribute('aria-label',name+(isPlan?'平面图':'三维布置'))
   pic.width=600;pic.height=330
   Previews.assign(pic,()=>isPlan?preview(pic,scene,meta.furniture.concat(scene.sources.map(o=>ModelView.rig(o,meta,scene.room.size)).filter(Boolean))):Previews.room(pic,scene,meta,i,mode))
   if(isNew)card.append(el('small','新增','newMark'))
   const info=el('div',null,'planInfo')
   info.append(el('strong',name),fav,el('small',[w,d,h].join(' × ')+' m'),el('p',mode==='legacy'?'历史双声道简易布置':Layouts.focus[i]),el('span',scene.sources.length+' 源  /  '+scene.receivers.length+' 听点  /  '+meta.furniture.length+' 件'),pick)
   card.append(launch,info);host.append(card)
  })
  $('roomCount').textContent=host.children.length+' 个空间 · '+(roomView==='2d'?'橙色声源 / 蓝色听点':'点击预览图打开三维布置')
  if(!host.children.length)message.textContent='未找到模板。请切换场所或清空搜索。'
 }
 for(const key of ['3d','2d'])$('room'+key).onclick=()=>{
  roomView=key
  for(const id of ['3d','2d'])$('room'+id).setAttribute('aria-pressed',key===id)
  host.scrollTop=0;render()
 }
 $('roomNew').onclick=()=>{$('roomNew').setAttribute('aria-pressed',$('roomNew').getAttribute('aria-pressed')!=='true');render()}
 search.oninput=group.onchange=$('finish').onchange=render
 $('favorites').onclick=e=>{const b=e.currentTarget;b.setAttribute('aria-pressed',b.getAttribute('aria-pressed')!=='true');render()}
 $('galleryExit').onclick=()=>gallery.close()
 function display(kind=null,onLoad=null){
  exampleKind=kind;exitParent=onLoad
  gallery.querySelector('h2').textContent=kind?'使用「'+RoomScene.library[kind][0]+'」的空间':'空间模板'
  gallery.querySelector('.catalogHead p').textContent=kind?'以下均为完整布置。载入会替换当前工程，请先保存。':'选择房间，按需要载入布置。切换前请先保存当前工程。'
  gallery.querySelector('.catalogFilters').hidden=!!kind
  gallery.classList.toggle('relatedRooms',!!kind)
  $('roomNew').hidden=!!kind
  $('galleryExit').textContent=kind?'返回模型':'关闭'
  render();gallery.showModal();gallery.scrollTop=0;host.scrollTop=0
  const initial=kind?$('galleryExit'):search
  initial.focus({preventScroll:true})
 }
 function showExamples(kind,onLoad){
  if(kind&&countExamples(kind))display(kind,onLoad)
 }
 gallery.addEventListener('close',()=>{if(!gallery.open){exampleKind=null;exitParent=null}})
 open.onclick=()=>display()
 const inventory=Coupling.inventory()
 const shelf=el('details');shelf.id='palette'
 shelf.innerHTML='<summary>添加部件与设备</summary><div class="shelfTop"><input type="search" aria-label="筛选部件" placeholder="查找物件"><select aria-label="声学用途"><option value="">全部用途</option></select><select id="quickCategory" aria-label="部件分类"><option value="">全部分类</option></select><button id="sourcesBook">参数与来源</button></div><div class="shelfSub"><button id="goShowroom">浏览三维模型</button><button id="newParts" aria-pressed="false">仅看新增</button><small id="quickCount" aria-live="polite"></small></div><div class="parts"></div><small id="shelfHint">拖入平面图或三维视图。点击可放在房间中部。所有内置声学值为模拟参考。</small>'
 document.querySelector('.plot').before(shelf)
 const query=shelf.querySelector('input'),role=shelf.querySelector('select')
 for(const k of new Set(inventory.map(item=>item.role)))role.add(new Option(Coupling.labels[k],k))
 const describe=kind=>{
  const info=inventory.find(e=>e.id==='rt105.'+kind)
  const use=info.role==='visual'?'不改变计算结果':info.role==='source'?'创建可编辑的计算声源':info.role==='barrier'||info.role==='screen'?'按穿越次数衰减，忽略绕射':'等效吸声，按反射点匹配'
  return info.description+' · '+use+'。模拟值，未经测量。'
 }
 const category=$('quickCategory')
 for(const label of Collection.groups)category.add(new Option(label,label))
 function populate(){
  const items=shelf.querySelector('.parts');Previews.clear(items)
  const only=$('newParts').getAttribute('aria-pressed')==='true'
  for(const v of inventory){
   if(role.value&&v.role!==role.value||category.value&&category.value!==v.category||only&&!Collection.entries.get(v.id.slice(6)).newPart||!Previews.matches(v.id.slice(6),query.value))continue
   const k=v.id.slice(6),b=el('button',v.name);b.dataset.kind=k;b.dataset.role=v.role;b.prepend(Previews.thumb(k));b.append(el('small',v.description));b.draggable=true;b.title=describe(k)
   b.ondragstart=e=>{e.dataTransfer.setData('application/x-roomtone',k);e.dataTransfer.effectAllowed='copy'}
   b.onclick=()=>place(k);items.append(b)
  }
  $('quickCount').textContent=items.children.length+' / '+inventory.length+' 件';items.scrollTop=0
  if(!items.children.length)items.textContent='没有符合条件的物件'
 }
 populate();query.oninput=role.onchange=category.onchange=populate
 $('newParts').onclick=()=>{$('newParts').setAttribute('aria-pressed',!($('newParts').getAttribute('aria-pressed')==='true'));populate()}
 const kind=$('objectKind')
 kind.onchange=()=>{$('objectHelp').textContent=describe(kind.value)};kind.onchange()
 $('createObject').onclick=()=>place(kind.value)
 // Optional placement on an existing desk, console or stage. Find an unoccupied
 // rectangle in the parent's local coordinates; keep supports and props editable.
 const portable=new Set('amp turntable reel tubeAmp headphones boomMic interface djDeck vase art laptop screenDesk curvedTV mixConsole projector movingHead fresnel orb monitor bookspeaker soundbar conch'.split(' '))
 const surfaces=new Set('vinylCab cabinet rack liveEdge mixDesk table tulip kidney stand stage'.split(' '))
 function docks(k){
  const [name,size,base]=RoomScene.library[k]
  return docState.furniture.filter(t=>{
   if(base!=='visual'||!surfaces.has(t.kind)||t.kind!=='stage'&&!portable.has(k))return false
   if(t.kind==='stage'&&(Collection.entries.get(k)?.mount||['wall','ceiling'].includes(Coupling.spec(k).role)||['pendant','lineArray','stage'].includes(k)))return false
   return t.pos[2]+t.size[2]/2+size[2]<=s.room.size[2]+1e-6&&t.size[0]>=size[0]&&t.size[1]>=size[1]
  })
 }
 function support(k,id){
  const t=docks(k).find(x=>x.id===id)
  if(!t)throw Error('该支撑面放不下所选模型')
  const size=RoomScene.library[k][1]
  const [w,d]=t.size,base=t.pos[2]+t.size[2]/2,yaw=t.yaw,c=Math.cos(yaw*Math.PI/180),sn=Math.sin(yaw*Math.PI/180)
  const busy=docState.furniture.concat(s.sources.map(a=>ModelView.rig(a,docState,s.room.size)).filter(Boolean)).filter(o=>o!==t&&o.pos[2]+o.size[2]/2>base+1e-6&&o.pos[2]-o.size[2]/2<base+size[2]-1e-6)
  const circular=['kidney','tulip'].includes(t.kind)
  const centered=[0,1,-1,.5,-.5,.75,-.75,.25,-.25]
  for(const y of centered)for(const x of centered){
   const dx=x*(w-size[0])*.47,dy=y*(d-size[1])*.47
   if(circular&&Math.hypot((Math.abs(dx)*2+size[0])/w,(Math.abs(dy)*2+size[1])/d)>1.001)continue
   const pos=[t.pos[0]+dx*c-dy*sn,t.pos[1]+dx*sn+dy*c,base+size[2]/2]
   if(busy.some(o=>{
    const [u,v]=[pos[0]-o.pos[0],pos[1]-o.pos[1]]
    const [a,b]=Coupling.bounds({...o,yaw:o.yaw-yaw})
    return Math.abs(c*u+sn*v)<(a+size[0])/2+.006&&Math.abs(c*v-sn*u)<(b+size[1])/2+.006
   }))continue
   return {pos,yaw}
  }
  throw Error(t.id+' 上没有足够的空位，请另选台面或先移动已有物件')
 }
 function place(k,at,plane,dock){
  if(!s||!Object.hasOwn(RoomScene.library,k))return
  try{
   const [name,size,base]=RoomScene.library[k],binding=Coupling.spec(k),room=s.room.size
   if(!room.every((v,i)=>v>=1&&v<=(i===2?20:60)))throw Error('请先核对房间尺寸')
   const on=dock?support(k,dock):null
   const pos=on?.pos||at?.slice()||[room[0]/2,room[1]/2,size[2]/2]
   if(base!=='visual'){
    const added=SurfaceEdit.insert(k,at,plane)
    $('shelfHint').textContent=added+' 已放入 · '+describe(k)
    return true
   }
   if(binding.role==='source'){
    if(s.sources.length>=16)throw Error('已达到 16 个声源上限')
    const id=nextId('S')
    const profile=Collection.entries.get(k)?.emitter
    if(!on&&plane!=='xz'&&plane!=='yz')pos[2]=profile?.[2]??(k==='sub'?.33:1.2)
    if(!on&&['pendant','lineArray'].includes(k)&&plane!=='xz'&&plane!=='yz')pos[2]=room[2]-size[2]/2-.04
    const angle=on?.yaw??180,ext=Coupling.bounds({size,yaw:angle})
    const src=Coupling.emit(k,id,pos.map((v,i)=>{
     const gap=Math.min(room[i]/2,Math.max(.15,ext[i]/2))
     return Math.min(room[i]-gap,Math.max(gap,v))
    }),angle,profile?.[3]||0)
    s.sources.push(src);docState.names[id]=name;(docState.rigs??={})[id]=k;sourceId=selection=id
   }else{
    const mount=Collection.entries.get(k)?.mount
    if(binding.role==='ceiling'||mount==='top')pos[2]=room[2]-size[2]/2
    if(binding.role==='wall'||mount==='back'){pos[2]=room[2]/2;if(!at)pos[1]=room[1]-size[1]/2}
    if(k==='corner'&&!at){pos[0]=size[0]/2;pos[2]=size[2]/2}
    const obj=Coupling.part(k,nextId('V'),pos,null,on?.yaw??0)
    RoomScene.fit(obj,room);Coupling.compile(s,{...docState,furniture:[...docState.furniture,obj]})
    docState.furniture.push(obj);selection=obj.id
   }
   EditSpace.reset();controls();update();$('shelfHint').textContent=name+' 已放入 · '+describe(k)
   return true
  }catch(e){$('shelfHint').textContent=e.message;err(e.message);return false}
 }
 function dropOn(canvas,k,x,y){
  if(!Object.hasOwn(RoomScene.library,k))return
  const z=RoomScene.library[k][1][2]/2
  if(canvas===map&&geometry){
   const g=geometry,p=[]
   p[g.u]=(x-g.x)/g.k;p[g.v]=g.v===2?g.height-(y-g.y)/g.k:(y-g.y)/g.k;p[g.z]=g.z===2?z:s.grid.fixed
   place(k,p,s.grid.plane)
  }else if(canvas===$('space')&&focus3)place(k,EditSpace.unproject(x,y,z))
 }
 // A viewport scroll before the first move can prevent native dragstart in
 // Chromium. Only finish such a gesture if it ends over the actual scene.
 let pressed
 shelf.addEventListener('pointerdown',e=>{
  const btn=e.target.closest('[data-kind]')
  if(e.button===0&&btn&&e.isPrimary)pressed={id:e.pointerId,x:e.clientX,y:e.clientY,kind:btn.dataset.kind}
 })
 shelf.addEventListener('dragstart',()=>{pressed=null})
 window.addEventListener('blur',()=>{pressed=null})
 document.addEventListener('keydown',e=>{if(e.key==='Escape')pressed=null})
 document.addEventListener('pointercancel',e=>{if(pressed?.id===e.pointerId)pressed=null},true)
 document.addEventListener('pointerup',e=>{
  const down=pressed
  if(!down||down.id!==e.pointerId)return
  pressed=null
  if(Math.hypot(e.clientX-down.x,e.clientY-down.y)<9)return
  const target=document.elementFromPoint(e.clientX,e.clientY)
  if(target!==map&&target!==$('space'))return
  const r=target.getBoundingClientRect()
  dropOn(target,down.kind,(e.clientX-r.left)*target.clientWidth/r.width,(e.clientY-r.top)*target.clientHeight/r.height)
 },true)
 for(const canvas of [map,$('space')]){
  canvas.ondragover=e=>{if(e.dataTransfer.types.includes('application/x-roomtone')){e.preventDefault();e.dataTransfer.dropEffect='copy'}}
  canvas.ondrop=e=>{
   e.preventDefault()
   dropOn(canvas,e.dataTransfer.getData('application/x-roomtone'),e.offsetX,e.offsetY)
  }
 }
 window.partInspector=o=>{
  const model=docState.rigs?.[o.id]||o.kind
  if(Collection.entries.has(model)){
   const line=el('div',null,'modelActions'),inspect=el('button','查看三维模型')
   inspect.onclick=()=>Showroom.open(model)
   line.append(inspect)
   if(docState.furniture.includes(o)||o.device){
    const ground=el('button','落到地面')
    ground.onclick=()=>{
     const rig=o.device&&ModelView.rig(o,docState,s.room.size)
     const height=rig?ModelView.extent({...rig,size:ModelView.dimensions(o,docState)})[2]:o.size[2]
     o.pos[2]=o.device?Math.min(s.room.size[2]-.15,Math.max(.15,height/2)):height/2
     controls();update()
    }
    line.append(ground)
   }
   $('editor').append(line)
  }
  if(!docState.furniture.includes(o)){
   if(s.sources.includes(o)){
    const details=el('details');details.className='sourceGeometry'
    const rig=ModelView.rig(o,docState,s.room.size)
    details.append(el('summary',rig?'设备外形 · '+RoomScene.library[rig.kind][0]:'为声源指定外形'))
    const choose=el('select')
    choose.setAttribute('aria-label','声源外形')
    choose.add(new Option('仅显示点位',''))
    for(const row of inventory)if(row.role==='source')choose.add(new Option(row.name,row.id.slice(6)))
    choose.value=rig?.kind||''
    choose.onchange=()=>{
     if(choose.value)(docState.rigs??={})[o.id]=choose.value
     else if(docState.rigs)delete docState.rigs[o.id]
     if(docState.rigSizes)delete docState.rigSizes[o.id]
     editor();changed();queueDraft();draw()
     const next=$('editor').querySelector('.sourceGeometry');next.open=true
    }
    details.append(choose)
    if(rig){
     const dims=ModelView.dimensions(o,docState)
     const dimsRow=el('div',null,'fields'),feedback=el('small')
     dimsRow.style.setProperty('--n',3)
     const fields=dims.map((v,i)=>{
      const name=['宽 / m','深 / m','高 / m'][i],label=el('label',name),input=el('input')
      input.type='number';input.min=.001;input.max=60;input.step='any';input.value=+v.toFixed(6)
      input.setAttribute('aria-label','模型'+name)
      label.append(input);dimsRow.append(label);return input
     })
     const indicate=()=>{
      const active=ModelView.rig(o,docState,s.room.size)
      feedback.textContent=active.factor<.99999?'靠近边界，当前按 '+(active.factor*100).toFixed(1)+'% 显示。':'模型随声源转动。更换外形或修改尺寸只改变显示。'
     }
     for(const f of fields)f.onchange=()=>{
      const values=fields.map(n=>n.valueAsNumber)
      if(!ModelView.validSize(values)){feedback.textContent='各边请输入 0.001 到 60 米。';fields.forEach((n,i)=>n.value=ModelView.dimensions(o,docState)[i]);return}
      ;(docState.rigSizes??={})[o.id]=values;changed();queueDraft();indicate();draw()
     }
     const restore=el('button','恢复预设尺寸')
     restore.onclick=()=>{
      if(docState.rigSizes)delete docState.rigSizes[o.id]
      fields.forEach((n,i)=>n.value=ModelView.dimensions(o,docState)[i])
      changed();queueDraft();indicate();draw()
     }
     indicate();details.append(dimsRow,restore,feedback)
    }
    details.append(el('p','声学参数保留在点声源上。添加完整设备预设请使用模型库。'))
    $('editor').append(details)
   }
   return
  }
  const current=o.binding?.role||'visual',modes=['visual','floor','wall','ceiling','barrier']
  const select=el('select');select.setAttribute('aria-label','陈设声学用途');opts(select,modes,current,v=>Coupling.labels[v])
  select.onchange=()=>{
   const binding=o.binding||Coupling.spec(o.kind)
   o.binding={...binding,role:select.value};if(docState.evidence?.['f_'+o.id])docState.evidence['f_'+o.id].status='未核验';controls();update()
  }
  $('editor').append(select)
  if(current==='visual'){subhead('editor','仅显示外形，不参与声场。');return}
  const b=o.binding
  const dest=current==='barrier'?'每次穿越扣减 TL，不含绕射。':'投影到'+names[Coupling.faceFor(o,s.room.size)]+'，反射点替换吸声。手动贴片优先。'
  subhead('editor',dest+' 模拟参考，非实测。')
  const more=el('details');more.innerHTML='<summary>等效参数</summary><div id="equivalent"></div>'
  $('editor').append(more)
  const tl=current==='barrier'
  subhead('equivalent',tl?'三带透射损失 dB':'三带吸声系数 α')
  vector('equivalent',tl?b.tl:b.alpha,freq)
  if(current==='wall'){fields('equivalent',[['散射率 0–1',b,'scatter']]);subhead('equivalent','按投影面积混合整墙散射。重叠面积按相加截顶近似。仅影响统计输运。')}
 }
 function ledger(){
  const meta=docState.evidence||{}
  const trace=(id,origin,condition)=>meta[id]||{source:origin||'未提供',licence:origin?.includes('Studio')?'内置示例为 MIT，用户变更按原始许可':'未提供',condition:condition||'未提供测量条件',status:origin?.includes('Studio')?'模拟参考':'未核验'}
  return {schema:'studio.registry/1',version:'1.0.5.1',bands_Hz:Coupling.bands,parts:inventory,
   materials:s.materials.map(m=>({...m,units:'α、散射无量纲，TL dB',trace:trace('m_'+m.id,m.origin,m.conditions)})),
   devices:s.sources.concat(s.receivers).map(a=>({id:a.id,device:a.device,type:s.sources.includes(a)?'source':'receiver',category:docState.rigs?.[a.id],model_size_m:ModelView.dimensions(a,docState),position_m:a.pos,gain_dB:a.level_db,band_gain_dB:a.spectrum_db,enabled:!docState.muted.includes(a.id),units:'m / ° / dB',trace:trace('d_'+a.id,a.device.origin)})),
   furniture:docState.furniture.map(o=>({id:o.id,kind:o.kind,role:o.binding?.role||'visual',binding:o.binding,position_m:o.pos,size_m:o.size,rotation_deg:o.yaw,trace:trace('f_'+o.id,o.binding?Coupling.about:null,'陈设等效值或用户修改值，未标定')})),
   screens:structuredClone(s.screens),patches:structuredClone(s.physics.patches),faces:s.room.walls.slice()}
 }
 const registry=el('dialog');registry.id='registry'
 registry.innerHTML='<button style="float:right">关闭</button><h2>参数与来源</h2><p>三个频带为 125、1000、4000 Hz。系数 α 和散射率无量纲，透射损失为 dB。实测标记需自行核对原始文件。</p><select aria-label="数据条目"></select><pre></pre><div class="traceFields"><input maxlength="200" placeholder="来源文件或文献"><input maxlength="200" placeholder="测量条件与频率范围"><input maxlength="140" placeholder="许可与使用限制"><select><option>未核验</option><option>模拟参考</option><option>用户已核验原始依据</option></select><button>保存溯源备注</button></div><button>导出数据清单</button><output></output>'
 document.body.append(registry)
 const [close,store,exp]=registry.querySelectorAll('button'),[pick,status]=registry.querySelectorAll('select'),[src,cond,lic]=registry.querySelectorAll('input')
 const output=registry.querySelector('output')
 close.onclick=()=>registry.close()
 $('sourcesBook').onclick=()=>{
  const info=ledger(),rows=new Map()
  for(const m of info.materials)rows.set('m_'+m.id,['材料 '+m.id+' · '+m.name,m])
  for(const a of info.devices)rows.set('d_'+a.id,['设备 '+a.id,a])
  for(const f of info.furniture)rows.set('f_'+f.id,['陈设 '+f.id+' · '+(RoomScene.library[f.kind]?.[0]||'自定义'),f])
  for(const k of inventory)rows.set(k.id,['部件 '+k.name,k])
  opts(pick,[...rows.keys()],rows.keys().next().value,k=>rows.get(k)[0])
  pick.onchange=()=>{
   const v=rows.get(pick.value)[1],t=docState.evidence?.[pick.value]
   registry.querySelector('pre').textContent=JSON.stringify(v,null,2)
   registry.querySelector('.traceFields').hidden=!v.trace;output.textContent=''
   src.value=t?.source||'';cond.value=t?.condition||'';lic.value=t?.licence||'';status.value=t?.status||v.trace?.status||'未核验'
  }
  pick.onchange();registry.showModal()
  store.onclick=()=>{
   if(status.selectedIndex===2&&(!src.value.trim()||!cond.value.trim()||!lic.value.trim())){output.textContent='请先填写完整依据和许可';return}
   const data={source:src.value,condition:cond.value,licence:lic.value,status:status.value}
   ;(docState.evidence??={})[pick.value]=data;rows.get(pick.value)[1].trace=data;changed();queueDraft();pick.onchange();output.textContent='已写入当前工程'
  }
 }
 exp.onclick=()=>save('RoomTone-registry',ledger())
 return {place,ledger,render,inventory,docks,countExamples,showExamples}
})()
Surfaces.mount()
