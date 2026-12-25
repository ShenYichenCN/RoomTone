'use strict'
;(()=>{
 const {parse,prism,write,triple,demand}=RoomExchange
 const {reset,request,message,run,save,download,set,fmt}=aeLab
 const $=id=>document.getElementById(id),box=$('aeExchange')
 const venues=[
  ['音乐厅',[23,44,16],3],['坡顶教堂',[17,51,22],2],['大型礼堂',[38,56,14],8],['管弦乐舞台',[28,45,18],32],['分区展厅',[48,54,12],6],['室外演出',[64,84,24],4]]
 const candidate={schema:'roomtone.photo-draft/1',size_m:[6,8,3],furniture:[{center_m:[1,4,.5],size_m:[1.2,.8,1],yaw_deg:0}]}
 box.innerHTML=`<p>使用独立的 Engine 2.0 场景。场馆均为假设尺寸与材料，未经实测。计算和导出不会替换主工程。</p>
 <div class="aeBar"><select aria-label="模拟场馆" id="exVenue">${venues.map(([name],i)=>`<option value="${i}">${name} · 模拟</option>`).join('')}</select><button id="exPreset">载入场馆</button>
 <button id="exOpen">导入外壳</button><input hidden type="file" id="exFile" accept=".obj,.dxf,.xml,.gbxml"></div>
 <div class="aeOpts"><label>长度单位<select id="exUnit"><option value="">文件指定 · OBJ 默认米</option><option value="1">米</option><option value=".001">毫米</option><option value=".01">厘米</option><option value=".3048">英尺</option><option value=".0254">英寸</option></select></label><label>向上轴<select id="exAxis"><option>Z</option><option>Y</option></select></label><label>gbXML 空间 ID<input id="exSpace" placeholder="单空间可留空"></label></div>
 <p>Blender OBJ · CAD ASCII DXF 3DFACE · BIM gbXML ClosedShell。先设单位与坐标系，再导入单个封闭房间。按材质或图层映射，不读取纹理。仅接受凸平面。</p>
 <details id="exPhotos"><summary>照片辅助与外部候选 · 可选</summary>
 <p>多张照片仅供本机对照。给每张照片标注观察对象，以现场尺寸修正下方草稿。也可导入外部生成的候选 JSON。不会上传图片或接受推断的声学系数。家具采用等效长方体。</p>
 <div class="aeBar"><input id="exPics" aria-label="添加照片" type="file" multiple accept="image/png,image/jpeg,image/webp"><button id="exRead">读入候选 JSON</button><input type="file" id="exJson" hidden accept=".json"><button id="exDraftSave">保存候选</button></div>
 <div id="exGallery"></div><textarea aria-label="照片建模草稿" id="exDraft" spellcheck="false"></textarea><button id="exManual">生成待核对外壳</button></details>
 <div class="exPair"><canvas id="exPreview" width="720" height="416" aria-label="三维外壳预览"></canvas><div><h3 id="exTitle"></h3><p id="exReport"></p><p>橙点为声源，青点为听点。坐标采用米，Z 轴向上。请核对尺寸、材料及点位。</p></div></div>
 <details><summary>材料映射与坐标</summary><div class="aeOpts" id="exMaterials"></div><label>各声源坐标 · JSON<textarea id="exSources" spellcheck="false"></textarea></label><label>各听点坐标 · JSON<textarea id="exReceivers" spellcheck="false"></textarea></label></details>
 <div class="aeBar"><button id="exCheck">校验几何</button><label><input type="checkbox" id="exConfirm">已人工核对模型和材料假设</label></div>
 <div class="aeBar"><button id="exSolve" class="aePrimary">计算听点</button><button id="exField">三维采样</button><button id="exExpert">编辑完整请求</button><button id="exSave">导出请求</button><button id="exObj">导出外壳 OBJ</button><button id="exStudio">另存矩形工程</button></div>`
 $('exDraft').value=JSON.stringify(candidate,null,2)
 let model,version=0,valid=-1,urls=[],fileRev=0,draftSource
 const materials=()=>effective().materials
 function change(){
  version++;valid=-1;$('exConfirm').checked=false
  reset('请校验当前几何并核对材料')
 }
 function install(name,g,count=1,kind='导入',screens=[]){
  fileRev++
  const [x,y,z]=g.size_m,source=Array.from({length:count},(_,i)=>[x*(.22+.56*((i%8)+.5)/Math.min(8,count)),y*(.12+.045*Math.floor(i/8)),Math.min(2.1,z*.48)])
  const receiver=Array.from({length:kind==='模拟'?12:1},(_,i)=>[x*(kind==='模拟'?.23+.18*(i%4):.5),y*(.52+.14*Math.floor(i/4)),Math.min(1.35,z*.55)])
  const room={size_m:g.size_m,shell:g.shell,screens}
  if(screens.length)g.tags.push('Furniture')
  if(kind==='模拟'&&name===venues[5][0]){
   delete room.shell;room.open=true
   room.partitions=[{id:'ground',vertices_m:[[0,0,0],[x,0,0],[x,y,0],[0,y,0]],material:'mat1'},{id:'barrier',vertices_m:[[7,31,.05],[25,31,.05],[25,31,2.4],[7,31,2.4]],material:'mat0'}]
  }
  if(kind==='模拟'&&name===venues[4][0])room.partitions=[{id:'divider',vertices_m:[[x/2,12,.1],[x/2,39,.1],[x/2,39,7],[x/2,12,7]],material:'mat0'}]
  model={name,kind,room,g};draftSource=kind.startsWith('人工')?$('exDraft').value:null
  const mats=materials()
  $('exMaterials').replaceChildren(...g.tags.map((tag,j)=>{
   const label=document.createElement('label'),list=document.createElement('select')
   label.textContent=tag;label.append(list)
   for(const m of mats)list.add(new Option(m.name,m.id))
   const key=mats.find(m=>m.id===tag||m.name===tag)
   if(key)list.value=key.id;else list.selectedIndex=j%mats.length
   return label
  }))
  for(const [id,arr]of [['exSources',source],['exReceivers',receiver]])$(id).value=JSON.stringify(arr.map(p=>p.map(t=>+t.toFixed(6))))
  set('exTitle',name+' · '+kind)
  const r=g.report
  set('exReport',g.size_m.join(' × ')+' m　·　'+(room.open?'开放场地':fmt(r.volume_m3)+' m³　·　'+r.faces+' 面 / '+r.vertices+' 顶点　·　校正 '+r.reoriented+' 面　·　每单位 '+r.scale+' m　·　原点 '+r.origin_m.join(', '))+'　·　'+count+' 声源 / '+receiver.length+' 听点')
  $('exObj').disabled=!!room.open
  change();preview()
 }
 function photo(){
  const data=JSON.parse($('exDraft').value)
  demand(data.schema==='roomtone.photo-draft/1'&&Array.isArray(data.furniture)&&data.furniture.length<=512,'请检查草稿结构和家具数量')
  const geometry=prism(triple(data.size_m).map(x=>{demand(x>0,'尺寸须为正');return x}))
  const screens=data.furniture.map((a,i)=>({id:'item'+i,material:'mat'+geometry.tags.length,pos_m:triple(a.center_m),size_m:triple(a.size_m),yaw_deg:a.yaw_deg??0}))
  install('照片辅助',geometry,1,'人工或外部推断 · 未实测',screens)
 }
 function scene(){
  demand(model,'请重新载入模型')
  demand(draftSource==null||draftSource===$('exDraft').value,'草稿已变化，请重新生成待核对外壳')
  const s=structuredClone(engineCases['01-validate'].input.scene),mats=materials()
  s.hz=[125,1000,4000];s.revision=model.kind==='模拟'?'studio-simulated':model.kind==='导入'?'studio-import':'studio-photo-inferred'
  s.room=model.room;s.environment.outdoor=!!s.room.open
  s.materials=[...$('exMaterials').querySelectorAll('select')].map((list,j)=>{
   const m=mats.find(x=>x.id===list.value)
   demand(m,'当前材料已变化，请重新载入模型')
   const ev={kind:'estimate',reference:'Studio approximation '+m.id,method:'manual mapping, '+model.kind,conditions:'uncalibrated',applicability:'simulation only',revision:'1',history:['Label '+model.g.tags[j]+' mapped to '+m.id],rights:'unverified',reviewed:false}
   return {id:'mat'+j,name:m.name,category:m.kind,evidence:ev,mounting:'unknown',substrate:'unknown',spectrum:{hz:s.hz,alpha:m.alpha,scatter:s.hz.map(()=>m.scatter),...model.room.screens.some(z=>z.material==='mat'+j)&&{tl_db:m.tl_db,alpha:m.alpha.map((x,b)=>Math.min(x,1-10**(-m.tl_db[b]/10)))}}}
  })
  s.sources=JSON.parse($('exSources').value).map((p,j)=>({...s.sources[0],id:'s'+j,pos_m:triple(p)}))
  s.receivers=JSON.parse($('exReceivers').value).map((p,j)=>({id:'r'+j,pos_m:triple(p)}))
  demand(s.sources.length>0&&s.sources.length<=512&&s.receivers.length>0&&s.receivers.length<=65536,'声源或听点数量不合规')
  return s
 }
 function preview(){
  const s=scene(),c=$('exPreview').getContext('2d'),[w,l,h]=s.room.size_m
  const t=Math.min(635/(w+.56*l),364/(h+l*.35+w*.13))
  const project=([x,y,z])=>[360+(x-w/2+.56*(y-l/2))*t,208+(.13*(x-w/2)-.35*(y-l/2)-(z-h/2))*t]
  c.clearRect(0,0,720,416)
  function outline(points,col){
   c.beginPath();c.strokeStyle=col;c.lineWidth=2
   for(const v of points)c.lineTo(...project(v))
   c.closePath();c.stroke()
  }
  for(const f of [...s.room.shell||[],...s.room.partitions||[]])outline(f.vertices_m,'#70a9ba')
  for(const item of s.room.screens){
   const a=item.yaw_deg*Math.PI/180
   const corners=[-1,1].map(k=>[[-1,-1],[1,-1],[1,1],[-1,1]].map(([i,j])=>{
    const [x,y,z]=item.size_m.map((v,d)=>v*[i,j,k][d]*.5)
    return item.pos_m.map((p,b)=>p+[x*Math.cos(a)-y*Math.sin(a),x*Math.sin(a)+y*Math.cos(a),z][b])
   }))
   for(const p of corners)outline(p,'#a7b2d7')
   for(let j=0;j<4;j++)outline(corners.map(x=>x[j]),'#a7b2d7')
  }
  for(const a of [...s.sources,...s.receivers.slice(0,1024)]){
   c.fillStyle=a.drive?'#ffbb63':'#6eeacc';c.beginPath();c.arc(...project(a.pos_m),5,0,2*Math.PI);c.fill()
  }
 }
 function preset(){
  const j=+$('exVenue').value,[title,size,count]=venues[j]
  install(title,prism(size,j===1),count,'模拟')
 }
 function setup(){if(!model)preset()}
 const protect=fn=>async e=>{try{await fn(e)}catch(err){message('请检查 · '+err.message)}}
 $('exPreset').onclick=preset
 $('exOpen').onclick=()=>$('exFile').click()
 $('exRead').onclick=()=>$('exJson').click()
 for(const id of ['exJson','exFile'])$(id).onchange=protect(async e=>{
  const file=e.target.files[0];if(!file)return
  const token=++fileRev;e.target.value='';change()
  demand(file.size<=16*1024*1024,'文件超过 16 MiB')
  const text=await file.text();if(token!==fileRev)return
  if(id==='exJson'){$('exDraft').value=JSON.stringify(JSON.parse(text),null,2);change();message('候选待核对，请先生成外壳');return}
  const format=file.name.split('.').pop().toLowerCase()
  demand(['obj','dxf','gbxml','xml'].includes(format),'未知格式')
  const g=parse(format,text,{scale:+$('exUnit').value,axis:$('exAxis').value,space:$('exSpace').value.trim()})
  install(format.toUpperCase(),g)
 })
 $('exDraftSave').onclick=protect(()=>save('候选',{...JSON.parse($('exDraft').value),observations:[...$('exGallery').querySelectorAll('select')].map(x=>x.value)}))
 $('exManual').onclick=protect(photo)
 function clearPhotos(){urls.forEach(u=>URL.revokeObjectURL(u));urls=[];$('exGallery').replaceChildren()}
 $('exPics').onchange=protect(e=>{
  clearPhotos()
  const files=[...e.target.files]
  demand(files.length<=10&&files.every(f=>/^image\/(jpeg|png|webp)$/.test(f.type)&&f.size<12*1048576),'最多 10 张 PNG / JPEG / WebP，每张小于 12 MiB')
  for(const [i,file]of files.entries()){
   const el=document.createElement('figure'),img=new Image(),label=document.createElement('select')
   img.src=URL.createObjectURL(file);urls.push(img.src);img.alt='参考图 '+(i+1);label.setAttribute('aria-label',img.alt+' 的观察对象')
   for(const k of ['墙面','地面','天花板','家具','全景'])label.add(new Option(k))
   el.append(img,label);$('exGallery').append(el)
  }
 })
 addEventListener('pagehide',clearPhotos)
 box.oninput=e=>{
  if(e.target.closest('#exMaterials,#exSources,#exReceivers,#exDraft')){change();if(e.target.id!=='exDraft')try{preview()}catch{}}
 }
 $('exCheck').onclick=protect(async()=>{
  const v=version
  const result=await run(null,'custom',request('validate',{scene:scene()}))
  if(result&&v===version)valid=v
 })
 function checked(){
  demand(version===valid&&$('exConfirm').checked,'请先校验几何并人工确认')
  return scene()
 }
 const solveRequest=()=>request('solve',{scene:checked(),settings:{method:'geometric',order:1}})
 $('exSolve').onclick=protect(()=>run(null,'custom',solveRequest()))
 $('exSave').onclick=protect(()=>save('模型',solveRequest()))
 $('exObj').onclick=protect(()=>download('shell.obj',new Blob([write(checked().room,Object.fromEntries(model.g.tags.map((x,j)=>['mat'+j,x])))],{type:'text/plain'})))
 $('exField').onclick=protect(()=>{
  const s=checked(),d=s.room.size_m.map(x=>Math.min(.15,x/10))
  return run(null,'custom',request('field',{scene:s,settings:{method:'geometric',order:1},grid:[17,17,9],min_m:d,max_m:s.room.size_m.map((x,k)=>x-d[k])}))
 })
 // Never substitute a bounding box for non-rectangular geometry.
 $('exStudio').onclick=protect(async()=>{
  const v=version,q=checked(),r=q.room
  demand(r.shell?.length===6&&!r.partitions?.length,'仅支持六个矩形面的封闭房间，复杂模型请导出 v2 请求')
  const corners=r.shell.flatMap(f=>f.vertices_m)
  demand(corners.length===24&&corners.every(p=>p.every((x,j)=>x===0||x===r.size_m[j])),'仅支持轴对齐矩形外壳')
  const walls=[[0,0],[0,1],[1,1],[1,0],[2,0],[2,1]].map(([k,high])=>{
   const faces=r.shell.filter(f=>f.vertices_m.length===4&&f.vertices_m.every(p=>p[k]===high*r.size_m[k]))
   demand(faces.length===1,'矩形面映射失败')
   return faces[0].material
  })
  const a=await api('/studio.json');if(version!==v)return
  const modelName=model.name+' · '+model.kind
  a.schema='roomtone.scene/1.1';a.physics={air_mode:'auto',humidity_pct:50,pressure_kpa:101.325,patches:[]}
  a.room.size=r.size_m;a.room.walls=walls;a.room.temperature_c=20
  a.grid={plane:'xy',n:41,fixed:q.receivers[0].pos_m[2]}
  a.materials=q.materials.map((m,j)=>{
   const old=materials().find(x=>x.id===$('exMaterials').querySelectorAll('select')[j].value)
   return {id:m.id,name:m.name,kind:'estimated',confidence:0,origin:'RoomTone '+model.kind+' · 手工映射估计',alpha:m.spectrum.alpha,scatter:m.spectrum.scatter[0],tl_db:old.tl_db}
  })
  const device={pattern:'omni',yaw:0,pitch:0,horizontal:[120,120,120],vertical:[120,120,120],origin:'RoomTone Studio virtual omni'}
  a.sources=q.sources.map((x,j)=>({id:'S'+(j+1),pos:x.pos_m,level_db:x.drive.db_spl,spectrum_db:[0,0,0],device}))
  a.receivers=q.receivers.map((x,j)=>({id:'R'+(j+1),pos:x.pos_m,device}))
  a.screens=r.screens.map((x,j)=>({id:'B'+(j+1),pos:x.pos_m,size:x.size_m,yaw:x.yaw_deg,material:x.material}))
  const project=pristine(modelName)
  project.notes=['来自独立矩形模型。全向点源和三频带估计。重新计算后请核对声源基准。']
  const frame={schema:projectVersion,scene:a,project}
  await api('/v1/validate',a);validateMeta(frame)
  const file={...frame,checksum:await checksum(frame)}
  if(version!==v)return
  download('外壳.rtp',new Blob([JSON.stringify(file)],{type:'application/json'}))
  message('矩形工程已生成，可使用工作台的打开按钮载入')
 })
 $('exExpert').onclick=protect(()=>{const req=solveRequest();aeLab.select('expert');aeLab.loadEditor(req)})
 window.aeExchangeBox={scene,setup,preset,photo,install,invalidate(){version++;model=null}}
})()
