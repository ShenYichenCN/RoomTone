'use strict';
;(()=>{
const dialog=document.createElement('dialog')
dialog.id='labHistory'
dialog.innerHTML=`
<div class="catalogHead"><h2>实验记录</h2><button id="labClose">关闭</button></div>
<p>仅在当前浏览器与本机端口保存。记录数值配置、运行环境、任务和手写备注。不采集音频、文件路径、工程名和设备序列号。<span id="labHost"></span></p>
<div class="cluster"><button id="labSwitch" disabled>开始实验</button><output id="labStatus" role="status"></output></div>
<div><input maxlength="300" id="labNote" placeholder="实验备注，请勿填写私人信息"><button id="labAdd">添加备注</button></div>
<label><input id="labPerf" type="checkbox"> 附加采样宿主与引擎进程资源，每 5 秒一次</label>
<hr>
<div class="cluster"><select id="labList" aria-label="历史实验"></select><button id="labDelete">删除所选</button></div>
<div class="cluster"><input type="search" id="labSearch" placeholder="搜索事件、任务编号"><select id="labType" aria-label="事件分类"><option value="">全部</option><option>信息</option><option>关键</option><option>错误</option><option>警告</option></select><label><input id="labDetail" type="checkbox"> 专业详情</label></div>
<output id="labSummary"></output><small id="labSpan"></small>
<canvas id="labChart" width="960" height="122" aria-label="选中页请求耗时与 JS 堆趋势"></canvas>
<small id="labStats"></small>
<pre id="labRows"></pre>
<div class="cluster"><button id="labOlder">更早</button><output id="labPage"></output><button id="labNewer">更新</button></div>
<details><summary>任务详情与资源数据</summary><select id="labItem" aria-label="事件序号"></select><code id="labCode"></code></details>
<details id="labCompare"><summary>对比另一组实验</summary><select id="labCompareId" aria-label="对照实验"></select><output id="labDelta"></output></details>
<p>导出所选实验的全部事件。诊断包另含配置、版本、对照摘要。分享前请核对备注和参数。</p>
<div class="cluster" id="labFormats"><button>JSON</button><button>CSV</button><button>TXT</button><button>诊断包</button></div>
<output id="labExportState"></output><textarea aria-label="检查导出内容" readonly hidden></textarea>
<div id="labParts" hidden><button id="labPrev">上一段</button><button id="labNext">下一段</button></div>
<button id="labDownload" hidden>确认下载</button>`
document.body.append(dialog)
const $l=id=>document.getElementById('lab'+id)
const open=$l('Open'),toggle=$l('Switch'),search=$l('Search'),list=$l('Rows'),type=$l('Type'),detail=$l('Detail'),pick=$l('Item'),note=$l('Note'),summary=$l('Status'),history=$l('List'),other=$l('CompareId'),preview=dialog.querySelector('textarea'),download=$l('Download')
let db,active,session,dirty=false,renderId=0,token=0,offset=0,lastDraw=-1,buffer=[],jobTimes=new Map(),exportId=0,previewId=0,output=null,position=0
const pending='studio105.pendingEnd',pageSize=200
$l('Host').textContent=' 当前端口 '+location.port+'。'
let releaseLock,refreshId=0,foreign=false
const lockName=id=>'studio105.experiment.'+id
function lock(id){
 if(!navigator.locks)return
 let release
 const wait=new Promise(r=>release=r)
 releaseLock=release
 navigator.locks.request(lockName(id),()=>wait).catch(()=>{if(active?.id===id)record('此浏览器不支持标签页间保护',{},'警告')})
}
function unlock(){releaseLock?.();releaseLock=null}
const range=id=>IDBKeyRange.bound([id,0],[id,Infinity])
function allowExport(ready){
 for(const button of $l('Formats').querySelectorAll('button'))button.disabled=!ready
}
allowExport(false)
function fail(){
 unlock();active=null;dirty=false;open.textContent='记录异常';summary.textContent='本地存储不可用，采集已停止。已保存的实验仍可尝试导出。';toggle.textContent='开始实验';$l('Perf').disabled=false
}
function request(action){
 return new Promise((resolve,reject)=>{
  const tx=db.transaction('logs'),req=action(tx.objectStore('logs'))
  tx.oncomplete=()=>resolve(req.result);tx.onabort=()=>reject(tx.error)
 })
}
function read(id){return request(store=>store.get(id))}
function clearPending(id){
 try{if(JSON.parse(sessionStorage.getItem(pending))?.id===id)sessionStorage.removeItem(pending)}catch{}
}
// Retain only pages whose transaction has not committed. A reload can
// interrupt several queued writes in the same long input event.
const inFlight=new Map()
function checkpoint(data){
 const pages=inFlight.get(data.id)||[]
 const rows=pages.flat().concat(data.events)
 const keys=Array.from(new Set(['seq','time','level','kind','heapBytes','note',...rows.flatMap(Object.keys)]))
 const matrix=rows.map(r=>{
  const a=[keys.flatMap((k,j)=>r[k]===null?[j]:[]),...keys.map(k=>r[k]??null)]
  while(a.length>1&&a.at(-1)==null)a.pop()
  return a
 })
 const copy={...data,events:[],rows:matrix,keys}
 sessionStorage.setItem(pending,JSON.stringify(copy))
}
function restore(){
 try{
  const copy=JSON.parse(sessionStorage.getItem(pending))
  if(!copy?.id||!copy.end)return
  if(copy.rows&&copy.keys){
   copy.events=copy.rows.map(([nulls,...row])=>Object.fromEntries([
    ...nulls.map(j=>[copy.keys[j],null]),...row.flatMap((v,j)=>v==null?[]:[[copy.keys[j],v]])]))
   delete copy.rows;delete copy.keys
  }
  if(!copy.events?.length)return
  const tx=db.transaction(['logs','pages'],'readwrite')
  const logs=tx.objectStore('logs'),get=logs.get(copy.id)
  get.onsuccess=()=>{
   if(get.result?.end)return
   tx.objectStore('pages').delete(IDBKeyRange.bound([copy.id,copy.events[0].seq],[copy.id,Infinity]))
   while(copy.events.length>500){
    const rows=copy.events.splice(0,500)
    tx.objectStore('pages').put(rows,[copy.id,rows[0].seq])
   }
   logs.put(copy)
  }
  tx.oncomplete=()=>clearPending(copy.id);tx.onabort=fail
 }catch(e){summary.textContent='无法读取临时恢复副本，请检查已保存历史。'}
}
function flush(){
 if(!dirty||!active)return
 const data=active
 try{
  if(data.end)try{checkpoint(data)}catch{summary.textContent='请等待实验保存完成后再刷新'}
  const tx=db.transaction(['logs','pages'],'readwrite')
  tx.onabort=()=>{if(active===data||!active)fail()}
  const writing=[],ending=!!data.end
  if(!inFlight.has(data.id))inFlight.set(data.id,[])
  const pendingPages=inFlight.get(data.id)
  tx.oncomplete=()=>{
   for(const page of writing){
    const j=pendingPages.indexOf(page)
    if(j>=0)pendingPages.splice(j,1)
   }
   if(!pendingPages.length)inFlight.delete(data.id)
   if(ending){clearPending(data.id);if(!active)summary.textContent='已结束并写入本机'}
  }
  while(data.events.length>500){
   const events=data.events.splice(0,500);pendingPages.push(events);writing.push(events)
   tx.objectStore('pages').put(events,[data.id,events[0].seq])
  }
  tx.objectStore('logs').put(data);dirty=false
 }catch{fail()}
}
function record(kind,data={},level='信息'){
 if(!active)return
 const entry={seq:++active.count,time:new Date().toISOString(),level,kind,heapBytes:performance.memory?.usedJSHeapSize??null,...data}
 const totals=active.metrics
 if(level==='错误')totals.errors++
 if(level==='警告')totals.warnings++
 if(entry.heapBytes!=null)totals.peakHeap=Math.max(totals.peakHeap||0,entry.heapBytes)
 if(entry.task_ms!=null){totals.jobMs+=entry.task_ms;totals.jobs++}
 if(entry.engine?.workingSet!=null)totals.peakEngine=Math.max(totals.peakEngine||0,entry.engine.workingSet)
 active.events.push(entry);dirty=true
 if(active.events.length>=1000)flush()
}
const numericDevice=o=>({pos:o.pos,pattern:o.device.pattern,yaw:o.device.yaw,pitch:o.device.pitch,h:o.device.horizontal,v:o.device.vertical,level:o.level_db,bands:o.spectrum_db})
// No user-defined text fields, audio, filenames or free-form device labels.
function snapshot(scene){
 if(!scene)return
 const mat=id=>scene.materials.findIndex(m=>m.id===id)
 return {
  room_m:scene.room.size,temperature:scene.room.temperature_c,air:scene.physics?.air_mode,humidity:scene.physics?.humidity_pct,pressure:scene.physics?.pressure_kpa,
  walls:scene.room.walls.map(mat),sources:scene.sources.map(numericDevice),receivers:scene.receivers.map(numericDevice),
  algorithms:scene.algorithms,grid:scene.grid,threads:scene.threads,
  materials:scene.materials.map(m=>({alpha:m.alpha,scatter:m.scatter,tl:m.tl_db,kind:m.kind,confidence:m.confidence})),
  screens:scene.screens.map(o=>[o.pos,o.size,o.yaw,mat(o.material)]),
  patches:scene.physics?.patches.map(p=>[p.face,p.center,p.size,mat(p.material)])
 }
}
let lastConfig=''
function config(scene){
 const text=JSON.stringify(snapshot(scene))
 if(text&&text!==lastConfig){
  lastConfig=text
  const v=JSON.parse(text)
  if(!active.initial)active.initial=v
  else record('配置变更',{configuration:v})
 }
}
window.studioRequest=(url,input)=>{
 if(!active)return
 const context={session:active.id,request:++active.requests}
 if(url==='/v2/jobs')record('引擎请求',{request:context.request,method:input?.method,level:input?.options?.level},'关键')
 if(url==='/v1/jobs'){
  const scene=input?.room?input:input?.tones_v1?.scene
  if(scene?.sources)config(scene)
  record('提交任务',{request:context.request,analysis:input?.tones_v1?'SPL':'声场'},'关键')
 }
 return context
}
window.observeCancellation=id=>record('用户取消',{task:id},'关键')
window.observeStudio=(path,input,result,elapsed,error,trace)=>{
 if(!active||trace?.session!==active.id)return
 const parts=path.split('/'),op=parts.at(-1),kind=error==='TimeoutError'?'请求超时':error?'请求失败':op==='cancel'?'取消响应':result?.state||op
 const scene=input?.room?input:input?.scene||input?.tones_v1?.scene
 const rawTask=result?.id??(parts[2]==='jobs'?parts[3]:undefined)
 const task=parts[1]==='v2'&&rawTask!=null?'v2/'+rawTask:rawTask
 if(['running','queued'].includes(kind)&&String(active.events.at(-1)?.task)===String(task)&&active.events.at(-1)?.kind===kind)return
 const extra={route:parts[2],request:trace.request,task,cache_hit:result?.cache_hit,grid_hit:result?.grid_hit,encode_ms:result?.encode_ms,compute_ms:result?.compute_ms,queue_ms:result?.queue_ms,workers:result?.workers,ms:+elapsed.toFixed(2),points:result?.grid?.length,warnings:(result?.warnings?.length||0)+(result?.grid_underflow_bands||0)+(result?.diagnostics?.length||0)}
 if(!active.engine&&result?.engine)active.engine=result.engine
 if(result?.grid_underflow_bands>0)extra.grid_underflow_bands=result.grid_underflow_bands
 if(result?.pairs)for(const pair of result.pairs){
  extra.warnings+=pair.direct?.diagnostics?.length||0
  for(const path of pair.early||[])extra.warnings+=path.diagnostics?.length||0
 }
 if(scene&&scene.sources){
  Object.assign(extra,{room:scene.room.size.slice(),sources:scene.sources.length,receivers:scene.receivers.length,grid:scene.grid?.n,algorithms:scene.algorithms.slice(),threads:scene.threads,materials:scene.materials.length})
 }
 if(input?.transport){
  const {rays,orders,seconds,seed}=input.transport
  extra.transport={rays,orders,seconds,seed,scatter:input.scatter_override}
 }
 if(input?.tones_v1)extra.tone={rho:input.tones_v1.rho,drives:input.tones_v1.drives.map(({spl,m,phase,delay,invert,scene_trim})=>({spl,m,phase,delay,invert,scene_trim}))}
 if(op==='jobs'&&task!=null){
  jobTimes.set(String(task),performance.now()-elapsed)
  if(jobTimes.size>128)jobTimes.delete(jobTimes.keys().next().value)
 }
 if(op==='result'||op==='cancel'||error){
  const start=jobTimes.get(String(task))
  if(op==='result'&&!error){
   if(parts[1]==='v2'){extra.solver=result?.method;extra.result_hash=result?.audit?.result_sha256;extra.success=result?.ok}else active.completed++
   if(start!==undefined)extra.task_ms=+(performance.now()-start).toFixed(3)
   extra.firstPoint=result.receivers?.[0]?.total?.slice()
   extra.firstSPL=result.rows?.[0]?.bands?.map(v=>v.z)
  }
  jobTimes.delete(String(task))
 }
 if(result?.ir)extra.response={rt60:result.rt60_s,metrics:result.ir.metrics}
 if(error){extra.failure=typeof error==='string'?error:'RequestError';extra.reason=trace.reason}
 if(result?.error&&!error)extra.reason=diagnosis({message:result.error})
 record(kind,extra,error||/fail|timeout/.test(kind)?'错误':extra.warnings?'警告':'关键')
}
let countersPending=false
async function counters(){
 const target=active
 if(!target?.perf||countersPending)return
 countersPending=true
 try{
  const r=await fetch('/studio/runtime',{headers:{'X-RoomTone-Sample':'1'},signal:AbortSignal.timeout(4000)})
  if(!r.ok)throw Error()
  const v=await r.json()
  if(active===target)record('进程采样',{host:v.host,engine:v.engine})
 }catch{if(active===target){target.perf=false;record('当前宿主未提供进程计数，已停止附加采样',{},'警告')}}
 finally{countersPending=false}
}
// One cursor transaction per operation. Never assemble the whole history for paging.
function pages(id,direction,visit){
 return new Promise((resolve,reject)=>{
  const tx=db.transaction('pages'),req=tx.objectStore('pages').openCursor(range(id),direction)
  req.onsuccess=()=>{
   const cursor=req.result
   if(cursor&&visit(cursor.value)!==false)cursor.continue()
  }
  tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error)
 })
}
function chart(rows){
 const c=$l('Chart').getContext('2d'),w=c.canvas.width,h=c.canvas.height
 c.clearRect(0,0,w,h);c.strokeStyle='#314f66'
 for(let i=1;i<=3;i++){c.beginPath();c.moveTo(0,i*h/4);c.lineTo(w,i*h/4);c.stroke()}
 function line(points,color){
  if(!points.length)return []
  const min=Math.min(...points.map(p=>p.v)),max=Math.max(...points.map(p=>p.v))
  c.beginPath();c.strokeStyle=color;c.lineWidth=2.5
  points.forEach(p=>c.lineTo(3+p.i/Math.max(1,rows.length-1)*(w-6),h-9-(p.v-min)/Math.max(.001,max-min)*(h-18)))
  c.stroke();return [min,max]
 }
 const series=fn=>rows.map((e,i)=>({i,v:fn(e)})).filter(p=>Number.isFinite(p.v))
 const describe=(r,u)=>r.length?r.map(v=>v.toFixed(2)).join('–')+' '+u:'无采样'
 const a=line(series(e=>e.ms),'#69dfc4'),b=line(series(e=>e.heapBytes==null?null:e.heapBytes/1048576),'#f8bd77')
 $l('Stats').textContent='本页独立刻度 · 青色请求 '+describe(a,'ms')+'  /  橙色 JS 堆 '+describe(b,'MiB')
}
function stats(data){
 const m=data?.metrics
 return data?[(data.end?'已结束':'未结束'),data.completed+' 个结果',data.count+' 条事件',m?.jobs?'平均任务 '+(m.jobMs/m.jobs).toFixed(2)+' ms':'',m?.errors?m.errors+' 个错误':'',m?.peakEngine?'引擎峰值工作集 '+(m.peakEngine/1048576).toFixed(1)+' MiB':''].filter(Boolean).join(' · '):'暂无实验'
}
const title={done:'计算完成',running:'执行中',queued:'已排队',result:'结果读回',validate:'参数校验',analyze:'响应分析',cancelled:'已取消'}
async function render(){
 const data=session,stamp=++renderId,filter=search.value.trim().toLowerCase(),level=type.value
 const rows=[];let matched=0
 lastDraw=data?.count
 function visit(page){
  if(stamp!==renderId)return false
  for(let i=page.length-1;i>=0;i--){
   const row=page[i]
   if(level&&row.level!==level||filter&&!((title[row.kind]||'')+JSON.stringify(row)).toLowerCase().includes(filter))continue
   if(matched>=offset&&rows.length<pageSize)rows.push(row)
   matched++
  }
  if(!filter&&!level&&rows.length===pageSize)return false
 }
 if(data){
  const more=visit(data.events)
  if(data!==active&&more!==false)await pages(data.id,'prev',visit)
  if(!filter&&!level&&data!==active)matched=data.count-(data.dropped||0)
 }
 if(stamp!==renderId)return
 if(!rows.length&&offset){offset=0;return render()}
 rows.reverse();buffer=rows;chart(rows)
 $l('Summary').textContent=stats(data)
 $l('Span').textContent=data?'UTC · '+data.start.slice(0,19).replace('T',' ')+' → '+(data.end?data.end.slice(0,19).replace('T',' ')+' · '+((Date.parse(data.end)-Date.parse(data.start))/1000).toFixed(1)+' s':'待结束')+' · Studio '+data.studio+' / Engine '+(data.engine||data.enginePackage||'未知'):''
 $l('Older').disabled=offset+pageSize>=matched;$l('Newer').disabled=!offset
 $l('Page').textContent=(matched?matched-offset-rows.length+1:0)+'–'+(matched-offset)+' / '+matched
 const old=pick.value
 pick.replaceChildren(...rows.map(e=>new Option('#'+e.seq+' '+e.kind,e.seq)))
 if(rows.some(v=>String(v.seq)===old))pick.value=old
 pick.onchange()
 list.textContent=(data&&data!==active&&!data.end?(foreign?'另一标签页正在记录 · 仅显示已保存事件\n':'未正常结束 · 仅显示已保存事件\n'):'')+(data&&data===active?'实时尾段 · 结束后搜索全部\n':'')+(data?.dropped?'旧版曾丢弃 '+data.dropped+' 条\n':'')+'匹配 '+matched+' 条\n'+rows.map(e=>detail.checked?JSON.stringify(e).slice(0,900):[e.time.slice(11,23),e.level,title[e.kind]?(title[e.kind]+' ('+e.kind+')'):e.kind,e.task,e.note||e.reason,e.ms!=null?e.ms+' ms':''].join(' ')).join('\n')
}
function repaint(){render().catch(()=>{summary.textContent='读取历史分页失败，请重开实验记录'})}
pick.onchange=()=>{$l('Code').textContent=JSON.stringify(buffer.find(v=>String(v.seq)===pick.value),null,2)||''}
$l('Older').onclick=()=>{offset+=pageSize;repaint()};$l('Newer').onclick=()=>{offset=Math.max(0,offset-pageSize);repaint()}
function forget(){
 ++exportId;output=null;preview.hidden=download.hidden=$l('Parts').hidden=true;preview.value='';$l('ExportState').textContent=''
}
async function select(){
 const t=++token,id=history.value;offset=0;session=null;allowExport(false);forget();repaint()
 if(!id){$l('Delta').textContent='';return}
 const data=active?.id===id?active:await read(id)
 let live=false
 if(data&&data!==active&&!data.end&&navigator.locks){
  try{live=(await navigator.locks.query()).held.some(item=>item.name===lockName(id))}catch{}
 }
 if(t===token){session=data;foreign=live;allowExport(!!data&&data!==active&&!live);repaint();other.onchange()}
}
async function refresh(id){
 const rid=++refreshId
 allowExport(false);forget();flush()
 const keys=await request(store=>store.getAllKeys())
 if(rid!==refreshId||!dialog.open)return
 for(const element of [history,other])element.replaceChildren(...keys.slice().reverse().map(k=>new Option(k.slice(0,19)+' · '+k.slice(-6),k)))
 if(id||active)history.value=id||active.id
 if(keys.length>1)other.selectedIndex=1
 await select()
}
other.onchange=async()=>{const id=other.value;if(!id)return;try{const x=await read(id);if(id===other.value)$l('Delta').textContent='本次 '+stats(session)+'\n对照 '+stats(x)}catch{$l('Delta').textContent='无法读取对照实验'}}
open.onclick=()=>{dialog.showModal();if(db)refresh().catch(fail)}
$l('Close').onclick=()=>dialog.close()
dialog.onclose=()=>{if(dialog.open)return;allowExport(false);forget();session=null;buffer=[];renderId++;token++;refreshId++}
history.onchange=()=>select().catch(fail)
let debounce
search.oninput=()=>{clearTimeout(debounce);debounce=setTimeout(()=>{offset=0;repaint()},140)}
type.onchange=detail.onchange=()=>{offset=0;repaint()}
toggle.onclick=()=>{
 try{
  let id
  // A refresh replaces the entire history selection. Do not let a click export
  // the old in-memory tail while the final transaction is still committing.
  ++token;++renderId;session=null;clearTimeout(debounce);allowExport(false);forget()
  list.textContent=active?'正在写入本机…':'正在准备记录…'
  $l('Summary').textContent='';$l('Span').textContent=''
  if(active){
   id=active.id;record('结束');active.end=new Date().toISOString();flush();unlock();if(!active)return;active=null;open.title='';toggle.textContent='开始实验';open.textContent='实验记录';$l('Perf').disabled=false
  }else{
   const start=new Date().toISOString()
   jobTimes.clear();lastConfig=''
   active={id:start+'-'+crypto.randomUUID(),start,studio:'1.0.5.1',enginePackage:'2.0',engine:out?.engine||null,platform:navigator.platform,runtime:navigator.userAgent.match(/(?:Edg|Chrome)\/[\d.]+/g),perf:$l('Perf').checked,requests:0,events:[],count:0,dropped:0,completed:0,metrics:{jobs:0,jobMs:0,errors:0,warnings:0}}
   lock(active.id)
   try{config(effective())}catch{record('当前参数尚未就绪',{},'警告')}
   record('开始',{algorithms:s?.algorithms?.slice(),room:s?.room?.size?.slice(),sources:s?.sources?.length,receivers:s?.receivers?.length})
   toggle.textContent='结束实验';open.textContent='● 记录中';$l('Perf').disabled=true;summary.textContent='记录中';counters()
  }
  search.value=type.value='';refresh(id).catch(fail)
 }catch{fail()}
}
$l('Add').onclick=()=>{if(!active){summary.textContent='请先开始实验';return}if(note.value.trim()){record('备注',{note:note.value});note.value='';if(session===active){clearTimeout(debounce);debounce=setTimeout(repaint,55)}}}
$l('Delete').onclick=()=>{
 const id=history.value
 if(!id||id===active?.id){summary.textContent='请先结束实验';return}
 if(foreign){summary.textContent='另一标签页正在记录，请先在该页结束实验并刷新此列表。';return}
 if(!confirm('永久删除这次本地实验？'))return
 const remove=()=>new Promise((resolve,reject)=>{
  const tx=db.transaction(['logs','pages'],'readwrite')
  tx.objectStore('logs').delete(id);tx.objectStore('pages').delete(range(id))
  tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error)
 })
 const retry=()=>{summary.textContent='删除失败，请稍后重试'}
 const deleted=()=>refresh().catch(retry)
 if(navigator.locks)navigator.locks.request(lockName(id),{ifAvailable:true},async l=>{
  if(!l){summary.textContent='另一标签页正在记录，无法删除。';return}
  await remove();deleted()
 }).catch(retry)
 else remove().then(deleted,retry)
}

const csvKeys=['seq','time','level','kind','task','request','ms','task_ms','heapBytes','compute_ms','queue_ms','workers','points','warnings','sources','receivers','threads','algorithms','engineWorkingSet','engineCpuMs','engineThreads','cache_hit','grid_hit','reason','note']
function csv(e){
 const obj={...e,engineWorkingSet:e.engine?.workingSet,engineCpuMs:e.engine?.cpuMs,engineThreads:e.engine?.threads}
 return csvKeys.map(k=>{let s=String(obj[k]??'').replace(/[\r\n]+/g,' ');if(typeof obj[k]==='string'&&/^[\s]*[=+@-]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'}).join(',')
}
async function prepare(data,ext,id){
 const {events,...meta}=data,blobs=[]
 let count=0,seq=(data.dropped||0),valid=true
 const json=ext==='json'||ext==='诊断包'
 if(json)blobs.push(JSON.stringify(meta).slice(0,-1)+',"events":[\n')
 else blobs.push(ext==='csv'?csvKeys.join(',')+'\n':'实验 '+data.id+'\n'+stats(data)+'\n')
 const visit=page=>{
  if(id!==exportId)return false
  const text=[]
  for(const row of page){
   if(row.seq!==++seq)valid=false
   text.push(json?(count?',':'')+JSON.stringify(row):ext==='csv'?csv(row):[row.time,row.level,title[row.kind]||row.kind,row.task??'',row.task_ms!=null?row.task_ms+' ms':'',row.note||'',JSON.stringify(row)].join('  '))
   count++
  }
  blobs.push(new Blob([text.join('\n')+'\n']))
 }
 await pages(data.id,'next',visit);visit(events)
 if(!valid||seq!==data.count)throw Error('事件序号不连续，已停止导出。请保留历史数据并检查存储。')
 if(json)blobs.push(']}')
 const file=new Blob(blobs,{type:json?'application/json':'text/plain;charset=utf-8'})
 if(ext!=='诊断包')return {file,ext,preview:file}
 const summary={schema:'studio.diagnostics/1',id:data.id,studio:data.studio,engine:data.engine,platform:data.platform,metrics:data.metrics,initial:data.initial||null,notice:'已包含手动备注，请检查后再分享'}
 const manifest=JSON.stringify(summary,null,2)
 const zip=await zipFiles([['experiment.json',file],['summary.json',new Blob([manifest])]],id)
 return {file:zip,ext:'zip',preview:new Blob(['summary.json\n',manifest,'\nexperiment.json\n',file])}
}
// ZIP Store, streamed CRC-32. Each member is already a Blob.
async function zipFiles(files,id){
 const table=Array.from({length:256},(_,v)=>{for(let i=0;i<8;i++)v=(v&1)?0xedb88320^(v>>>1):v>>>1;return v>>>0})
 const le=(n,k=4)=>Uint8Array.from({length:k},(_,i)=>n>>>(8*i)&255),short=n=>le(n,2)
 const body=[],directory=[]
 let offset=0
 for(const [name,blob] of files){
  let crc=0xffffffff
  if(blob.size>0xffffffff)throw Error('诊断包过大，请改用 JSON')
  for(let i=0;i<blob.size;i+=262144){
   if(id!==exportId)throw Error('已停止')
   const block=new Uint8Array(await blob.slice(i,i+262144).arrayBuffer())
   for(const byte of block)crc=table[(crc^byte)&255]^(crc>>>8)
  }
  const info=[short(20),short(0),short(0),short(0),short(33),le(crc^0xffffffff),le(blob.size),le(blob.size),short(name.length),short(0)]
  const header=new Blob([le(0x04034b50),...info,name])
  body.push(header,blob)
  directory.push(le(0x02014b50),short(20),...info,short(0),short(0),short(0),le(0),le(offset),name)
  offset+=header.size+blob.size
 }
 const index=new Blob(directory)
 if(offset+index.size>0xffffffff)throw Error('请改用独立 JSON 导出')
 return new Blob([...body,index,le(0x06054b50),short(0),short(0),short(files.length),short(files.length),le(index.size),le(offset),short(0)],{type:'application/zip'})
}
async function reveal(){
 const out=output,key=++previewId
 if(!out)return
 const large=out.preview.size>4*1024*1024,size=large?196608:out.preview.size
 const pos=Math.min(Math.max(position,0),Math.ceil(out.preview.size/size)-1)
 position=pos
 const start=pos*size
 // Align cuts at UTF-8 boundaries so consecutive previews neither skip nor repeat text.
 async function boundary(index){
  if(!index||index>=out.preview.size)return Math.min(index,out.preview.size)
  const chunk=new Uint8Array(await out.preview.slice(index,index+4).arrayBuffer())
  let n=0;while(n<chunk.length&&(chunk[n]&192)===128)n++
  return index+n
 }
 const [lo,hi]=await Promise.all([boundary(start),boundary(start+size)])
 const content=await out.preview.slice(lo,hi).text()
 if(key!==previewId||out!==output)return
 preview.value=content;preview.hidden=download.hidden=false;$l('Parts').hidden=!large
 $l('Prev').disabled=!position;$l('Next').disabled=start+size>=out.preview.size
 $l('ExportState').textContent='已生成 '+out.ext.toUpperCase()+' · '+(out.file.size/1024).toFixed(1)+' KiB'+(large?' · 分段预览 '+(position+1)+' / '+Math.ceil(out.preview.size/size):' · 可检查全文')
}
$l('Prev').onclick=()=>{position--;reveal()};$l('Next').onclick=()=>{position++;reveal()}
for(const button of $l('Formats').querySelectorAll('button'))button.onclick=async()=>{
 forget()
 if(!session||session===active||foreign){$l('ExportState').textContent='请先结束实验并选择一组记录';return}
 const id=exportId,data=session
 $l('ExportState').textContent='正在分段生成…'
 try{
  const result=await prepare(data,button.textContent.toLowerCase(),id)
  if(id!==exportId||session!==data)return
  output=result;position=0;await reveal()
 }catch(e){if(id===exportId)$l('ExportState').textContent=e.message}
}
download.onclick=()=>{
 if(!output||!session)return
 const a=document.createElement('a')
 a.href=URL.createObjectURL(output.file);a.download='experiment-'+session.id.slice(-36)+'.'+output.ext;a.click()
 setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)flush()})
window.addEventListener('pagehide',flush)
setInterval(counters,5000)
setInterval(()=>{
 if(!active)return
 flush()
 if(!active)return
 const duration=Math.floor((Date.now()-Date.parse(active.start))/1000)
 open.title='实验已记录 '+duration+' 秒'
 if(dialog.open){summary.textContent='记录中 '+duration+' 秒';if(session===active&&lastDraw!==active.count)repaint()}
},1000)
try{
 const req=indexedDB.open('studio-experiments',2)
 req.onupgradeneeded=e=>{if(!e.oldVersion)req.result.createObjectStore('logs',{keyPath:'id'});req.result.createObjectStore('pages')}
 req.onerror=fail
 req.onblocked=()=>{summary.textContent='请关闭旧版工作台标签，再重新打开此页。'}
 req.onsuccess=()=>{db=req.result;db.onversionchange=()=>{db.close();fail()};restore();toggle.disabled=false;if(dialog.open)refresh().catch(fail)}
}catch{fail()}
})()
