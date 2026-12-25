'use strict'
const Showroom=(()=>{
 const text=(tag,label)=>{const node=document.createElement(tag);node.textContent=label;return node}
 const symbol='<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true"><path d="m12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5m-9 5v10m-4.5-17.5 9 5"/></svg>'
 const launcher=document.createElement('button')
 launcher.id='showroomOpen';launcher.className='libOpen'
 launcher.innerHTML=symbol+'模型库'
 $('galleryOpen').after(launcher)
 const box=document.createElement('dialog')
 box.id='showroom';box.setAttribute('aria-labelledby','modelHeading')
 box.innerHTML=`
 <div class="showTop">
  <div><h2 id="modelHeading">三维模型库</h2><small id="collectionTotals"></small></div>
  <button id="exitModels">关闭</button>
 </div>
 <div class="showRoomBody">
  <div class="modelBank">
   <div class="modelFilters">
    <input type="search" id="modelQuery" aria-label="搜索模型" placeholder="搜索模型，如弧形、DJ">
    <select id="modelGroup" aria-label="模型分类"><option value="">全部分类</option></select>
    <select id="modelShape" aria-label="模型造型" title="按造型筛选，可与物件分类、收藏和搜索组合"><option value="">全部造型</option><option>异形精选</option></select>
   </div>
   <div class="collectionSwitch" aria-label="模型筛选">
    <button id="modelNew" aria-pressed="false">仅看新增</button>
    <button id="modelStarred" aria-pressed="false">我的收藏</button>
    <button id="modelReset">清空筛选</button><small id="matchCount" aria-live="polite"></small>
   </div>
   <div id="modelList" aria-label="模型列表"></div>
  </div>
  <section id="modelDetail">
   <div class="modelTitle"><div><small id="modelCategory"></small><h3 id="showModelName"></h3></div>
    <button id="saveModel" aria-pressed="false" aria-label="收藏所选模型">☆ 收藏</button></div>
   <div class="modelStage"><canvas tabindex="0" id="spin" aria-label="拖动或按方向键旋转模型，加减号缩放，Home 复位"></canvas>
    <span class="turnHint">拖动旋转　滚轮缩放</span>
   </div>
   <div class="poseTools">
    <button id="spinDefault">复位</button><button id="spinFace">正视</button><button id="spinTop">俯视</button><button id="spinSide">侧视</button>
    <button id="spinSmaller" aria-label="缩小模型">−</button><button id="spinBigger" aria-label="放大模型">＋</button>
   </div>
   <div class="modelData">
    <div class="formInfo"><p id="modelFeature"></p><button id="modelExamples" hidden></button></div>
    <p><strong id="modelDims"></strong> <span>宽 × 深 × 高</span></p>
    <p id="modelBinding"></p>
   </div>
   <div class="putModel">
    <select id="modelSupport" aria-label="模型放置位置"></select>
    <button id="swapModel" hidden title="保留该件的位置、底面高度、旋转角和分组，采用新模型的尺寸和声学用途。可以撤销。"></button>
    <button id="modelPlace" class="primary">放入房间</button>
   </div>
   <output id="modelResult" role="status"></output>
  </section>
 </div>`
 document.body.append(box)
 const list=$('modelList'),query=$('modelQuery'),group=$('modelGroup'),shape=$('modelShape'),stage=$('spin')
 const storeKey='studio1051.models.starred'
 const inventory=new Map(Catalog.inventory.map(v=>[v.id.slice(6),v]))
 const feature=new Map(Object.entries({
  sofa:'独立坐垫、滚边扶手和靠枕',chair:'木支腿、圆角座面和弯背',bed:'软包床垫、盖毯和双枕',
  speaker:'斜切木箱与独立高低音单元',monitor:'倒角近场箱与双振膜',sub:'宽口径低音振膜与前倒相孔',amp:'金属面板、旋钮和散热孔',
  partition:'织面、横梁和双脚支架',isolation:'复合板、框架与横向加固条',shelf:'分层书架与高低错落的书脊',
  rug:'地毯包边与短流苏',stairs:'逐级踏面和单侧扶手',curtain:'折褶织物与导轨',lamp:'圆锥灯罩与落地底座',decor:'分色山形画面与木边框',
  rack:'多层音频机架和面板旋钮',pillar:'圆柱柱身、柱头与底座',door:'木门扇、门套和把手',window:'分格窗框与玻璃',plant:'阔叶和陶盆',art:'环形雕塑和实木底座',
  cloud:'圆角吸声体和四角吊杆',ceiling:'拼板边框与表面分缝',floor:'错色拼接地板',finish:'竖向木饰面分格',wall:'墙板接缝和踢脚线',
  panel:'包边面板与分片织物',trap:'多条宽槽和深色吸声面',diffuser:'不同深度的竖向木条',stage:'架空平台与木条面层',cabinet:'双开门、窄拉手与短脚',table:'原木色台面与四脚支架'
 }))
 for(const g of Collection.groups)group.add(new Option(g,g))
 for(const label of Collection.shapeNames)shape.add(new Option(label,label))
 $('modelExamples').onclick=()=>Catalog.showExamples(current,()=>box.close())
 let starred=new Set(),current,pose,pan,pending
 try{
  const ids=JSON.parse(localStorage.getItem(storeKey))
  if(Array.isArray(ids))starred=new Set(ids.filter(id=>inventory.has(id)))
 }catch{}
 const pressed=id=>$(id).getAttribute('aria-pressed')==='true'
 const toggle=(id,state)=>$(id).setAttribute('aria-pressed',state)
 const isNew=id=>Collection.entries.get(id)?.newPart
 const ordered=[...inventory.keys()].sort((a,b)=>Number(isNew(b))-Number(isNew(a))||Collection.groups.indexOf(inventory.get(a).category)-Collection.groups.indexOf(inventory.get(b).category))
 $('collectionTotals').textContent=Collection.groups.length+' 类 · '+inventory.size+' 件模型 · 新增 '+ordered.filter(isNew).length+' 件'
 function draw(){
  pending=0
  if(!box.open||!current||!pose)return
  const scale=Math.min(devicePixelRatio||1,2)
  const w=Math.round(stage.clientWidth*scale),h=Math.round(stage.clientHeight*scale)
  if(!w||!h)return
  if(stage.width!==w||stage.height!==h){stage.width=w;stage.height=h}
  MeshRender.portrait(stage,current,inventory.get(current).size_m,pose.turn,pose.elev,pose.scale,pan?1:2)
  stage.dataset.rendered=current
 }
 function schedule(){if(!pending)pending=requestAnimationFrame(draw)}
 new ResizeObserver(schedule).observe(stage)
 function reset(){
  const [turn,elev]=Previews.view(current)
  pose={turn,elev,scale:.84};schedule()
 }
 const change=(x,y,zoom=1)=>{
  if(!pose)return
  pose.turn+=x;pose.elev=Math.max(-Math.PI/2,Math.min(Math.PI/2,pose.elev+y))
  pose.scale=Math.max(.3,Math.min(2.88,pose.scale*zoom));schedule()
 }
 stage.onpointerdown=e=>{
  if(pan)return
  stage.setPointerCapture(e.pointerId)
  pan={id:e.pointerId,x:e.clientX,y:e.clientY}
 }
 stage.onpointermove=e=>{
  if(!pan||pan.id!==e.pointerId)return
  change((e.clientX-pan.x)/102,(e.clientY-pan.y)/112);pan.x=e.clientX;pan.y=e.clientY
 }
 stage.onpointerup=stage.onlostpointercapture=stage.onpointercancel=e=>{if(pan?.id===e.pointerId){pan=null;schedule()}}
 stage.onwheel=e=>{e.preventDefault();change(0,0,Math.exp(-e.deltaY/658))}
 stage.onkeydown=e=>{
  const fn={ArrowLeft:()=>change(-.19,0),ArrowRight:()=>change(.19,0),ArrowUp:()=>change(0,.16),ArrowDown:()=>change(0,-.16),'+':()=>change(0,0,1.19),'=':()=>change(0,0,1.19),'-':()=>change(0,0,1/1.19),Home:reset}[e.key]
  if(fn){e.preventDefault();fn()}
 }
 $('spinDefault').onclick=reset
 $('spinFace').onclick=()=>{pose={turn:Math.PI,elev:0,scale:.83};schedule()}
 $('spinTop').onclick=()=>{pose={turn:0,elev:Math.PI/2,scale:.85};schedule()}
 $('spinSide').onclick=()=>{pose={turn:Math.PI/2,elev:0,scale:.83};schedule()}
 $('spinBigger').onclick=()=>change(0,0,1.21)
 $('spinSmaller').onclick=()=>change(0,0,1/1.21)
 function syncStars(){
  $('saveModel').textContent=starred.has(current)?'★ 已收藏':'☆ 收藏'
  toggle('saveModel',starred.has(current))
  for(const btn of list.querySelectorAll('[data-part]'))btn.classList.toggle('starred',starred.has(btn.dataset.part))
 }
 function defaultMount(k,role){
  const mount=Collection.entries.get(k)?.mount
  if(role==='ceiling'||mount==='top'||['pendant','lineArray','cloud'].includes(k))return '顶部悬挂'
  if(role==='wall'||role==='patch'||mount==='back')return '靠墙放置'
  return '房间中央'
 }
 function choose(k){
  current=k
  for(const btn of list.querySelectorAll('button'))btn.setAttribute('aria-pressed',btn.dataset.part===current)
  $('modelResult').textContent=''
  const rec=inventory.get(current)
  $('modelDetail').hidden=!rec
  if(!rec)return
  $('showModelName').textContent=rec.name
  $('modelCategory').textContent=rec.category+(isNew(k)?'　/　新增':'')
  $('modelFeature').textContent=feature.get(k)||rec.geometry
  const count=Catalog.countExamples(k)
  $('modelExamples').hidden=!count
  $('modelExamples').textContent='查看 '+count+' 套布置'
  $('modelExamples').title='查看使用「'+rec.name+'」的空间，选择载入时会切换工程'
  $('modelDims').textContent=rec.size_m.join(' × ')+' m'
  const info={visual:'仅展示外形，不改变声场。',source:'单个计算点源。指向和增益可调，参数未经实测。',patch:'按矩形覆盖区替换表面吸声。',screen:'按隔断穿透次数计算衰减，不含绕射。',barrier:'以矩形包围体估算透射，不含绕射。'}
  $('modelBinding').textContent=rec.description+' · '+(info[rec.role]||'以矩形投影估算吸声，参数未经实测。')
  const options=$('modelSupport')
  options.replaceChildren(new Option(defaultMount(k,rec.role),''))
  if(s)for(const obj of Catalog.docks(k))options.add(new Option(obj.id+' · '+obj.name+' 上方',obj.id))
  if([...options.options].some(option=>option.value===selection))options.value=selection
  const existing=docState.furniture?.find(o=>o.id===selection)
  const swap=$('swapModel')
  swap.hidden=!existing||existing.kind===k||RoomScene.library[k][2]!=='visual'||rec.role==='source'
  if(!swap.hidden)swap.textContent='替换 '+existing.id
  options.title=options.options.length>1?'可放到已有桌柜、支架或舞台上':'放置后可在工作台调整位置'
  syncStars()
  reset()
 }
 function render(prefer=current){
  Previews.clear(list)
  const ids=ordered.filter(k=>(!group.value||inventory.get(k).category===group.value)&&Collection.byShape(k,shape.value)&&(!pressed('modelNew')||isNew(k))&&(!pressed('modelStarred')||starred.has(k))&&Previews.matches(k,query.value))
  $('matchCount').textContent=ids.length+' 件'
  if(!ids.length){
   list.append(text('p',pressed('modelStarred')?'当前筛选下没有收藏，点击「收藏」即可保存常用模型。':'没有匹配的模型，请更换关键词或清空筛选。'))
  }
  for(const k of ids){
   const item=inventory.get(k)
   const btn=document.createElement('button');btn.dataset.part=k
   btn.append(Previews.thumb(k),text('span',item.name))
   btn.title=item.name+' · '+item.description
   btn.onclick=()=>choose(k)
   list.append(btn)
  }
  list.scrollTop=0
  choose(ids.includes(prefer)?prefer:ids[0])
  if(!ids.includes(prefer)||prefer===ids[0])return
  const target=list.querySelector('[aria-pressed=true]')
  if(target)list.scrollTop=target.offsetTop-list.offsetTop-4
 }
 function clearFilters(){
  query.value=group.value=shape.value=''
  toggle('modelNew',false);toggle('modelStarred',false)
 }
 query.oninput=group.onchange=shape.onchange=()=>render(null)
 for(const key of ['modelNew','modelStarred'])$(key).onclick=()=>{toggle(key,!pressed(key));render(null)}
 $('modelReset').onclick=()=>{clearFilters();render(null);query.focus({preventScroll:true})}
 $('saveModel').onclick=()=>{
  if(starred.has(current))starred.delete(current);else starred.add(current)
  if(pressed('modelStarred'))render()
  syncStars()
  try{localStorage.setItem(storeKey,JSON.stringify([...starred]))}catch{$('modelResult').textContent='本机存储不可用，收藏仅保留到页面关闭。'}
 }
 $('swapModel').onclick=()=>{
  const existing=docState.furniture.find(o=>o.id===selection)
  if(!existing||!current||$('swapModel').hidden)return
  try{
   const name=RoomScene.library[current][0]
   const pos=existing.pos.slice()
   const next=Coupling.part(current,existing.id,pos,null,existing.yaw)
   const surface=existing.pos[2]-existing.size[2]/2
   next.pos[2]=surface+next.size[2]/2
   if(Previews.suspended(existing)||Collection.entries.get(existing.kind)?.mount==='top')next.pos[2]=existing.pos[2]+(existing.size[2]-next.size[2])/2
   const span=Coupling.bounds(next)
   if(span.some((d,i)=>Math.min(next.pos[i],s.room.size[i]-next.pos[i])<d/2-1e-7))throw Error('此处放不下「'+name+'」。请先移动原物件，或选择其他模型。')
   if(existing.group)next.group=existing.group
   if(existing.name!==RoomScene.library[existing.kind]?.[0])next.name=existing.name
   const items=docState.furniture.map(o=>o===existing?next:o)
   Coupling.compile(s,{...docState,furniture:items})
   docState.furniture=items
   const ref=docState.evidence?.['f_'+next.id]
   if(ref)ref.status='未核验'
   EditSpace.reset();controls();update()
   box.close();$('editInfo').textContent=next.id+' 已替换为 '+name+' · 可以撤销'
  }catch(e){$('modelResult').textContent=e.message}
 }
 $('modelPlace').onclick=()=>{
  if(!current)return
  if(Catalog.place(current,null,null,$('modelSupport').value)){
   box.close()
   if(!$('showParts').checked){$('showParts').checked=true;window.draw()}
   $('editInfo').textContent='已放入 '+inventory.get(current).name+' · '+selection
  }else $('modelResult').textContent=$('shelfHint').textContent
 }

 $('exitModels').onclick=()=>box.close()
 function open(k,compact=false){
  if(k)clearFilters()
  if(compact){
   clearFilters();query.value=$('palette').querySelector('input').value;group.value=$('quickCategory').value
   toggle('modelNew',pressed('newParts'))
  }
  box.showModal();box.scrollTop=0
  render(k||current)
  if(innerWidth>720)query.focus({preventScroll:true});else $('exitModels').focus({preventScroll:true})
 }
 launcher.onclick=()=>open()
 $('goShowroom').onclick=()=>open(null,true)
 return {open}
})()

