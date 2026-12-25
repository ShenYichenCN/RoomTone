'use strict';
// A single-source map has a separate result. It never replaces receiver totals.
let planeZoom=1,regionBox=null,marking=false,solo=null,soloId=null,requestMap=0,historyId,ancestor,archiveRows;
const perSource=new Map();
const gridRows=()=>solo?.grid||out?.grid||[];
function resetMapScope(){
 ++requestMap;cancel(soloId);soloId=null;perSource.clear();solo=null;regionBox=null;marking=false;
 $('sourceMap').replaceChildren(new Option('全部声源',''));$('mapNote').textContent='';$('regionRead').hidden=true;
 $('region').setAttribute('aria-pressed','false')
}
function setScopeOptions(){
 for(const a of out.input.sources)$('sourceMap').add(new Option('切片 · '+(docState.names[a.id]||a.id),a.id))
}
async function changeScope(){
 const key=$('sourceMap').value,token=++requestMap;cancel(soloId);soloId=null;
 clearVolume();solo=perSource.get(key);$('mapNote').textContent='';
 function refresh(){bitmap=null;draw();compareReadings();showRegion()}
 refresh();if(!key||!out||solo){$('mapNote').textContent=key?'单源切片 · 听点仍为总场':'';return}
 $('mapNote').textContent='单源请求中，当前为总场…';
 try{
 const a=effective();a.sources=a.sources.filter(v=>v.id===key);
 let j=await api('/v1/jobs',a);if(token!==requestMap){cancel(j.id);return}soloId=j.id;
 while(['running','queued'].includes(j.state)){await new Promise(f=>setTimeout(f,16));if(token!==requestMap)return;j=await api('/v1/jobs/'+j.id);if(token!==requestMap)return}
 if(j.state!=='done')throw Error(j.error||j.state);
 const res=await api('/v1/jobs/'+j.id+'/result',undefined,{});
 if(token!==requestMap)return;soloId=null;solo={grid:res.grid,id:key};perSource.set(key,solo);if(perSource.size>4)perSource.delete(perSource.keys().next().value);
 $('mapNote').textContent='单源切片 · 听点仍为总场';refresh()
 }catch(e){if(token===requestMap){soloId=null;$('sourceMap').value='';$('mapNote').textContent='';err(e.message)}}
}
function markRegion(e){
 const {width,height,k,x,y,v}=geometry,n=s.grid.n;
 const cell=(a,l)=>Math.max(0,Math.min(n-1,Math.round((a-.15)*(n-1)/(l-.3))));
 const p=[cell((e.offsetX-x)/k,width),cell(v===2?height-(e.offsetY-y)/k:(e.offsetY-y)/k,height)];
 if(!marking){marking=true;regionBox=[p,p];map.setPointerCapture(e.pointerId)}else regionBox[1]=p;
 draw()
}
function showRegion(){
 if(!out||!regionBox||!geometry)return;
 const [[a,b],[c,d]]=regionBox,n=s.grid.n;
 let count=0,sum=0,masked=0,min=Infinity,max=0;const grid=gridRows();
 for(let j=Math.min(b,d);j<=Math.max(b,d);j++)for(let i=Math.min(a,c);i<=Math.max(a,c);i++){
 const p=grid[j*n+i];if(!p){masked++;continue}
 const x=p[mode()][band];min=Math.min(x,min);max=Math.max(x,max);sum+=x;count++
 }
 const r=$('regionRead');r.hidden=false;r.textContent=(solo?.id||'总场')+' · '+freq[band]+' · 区域 '+count+' 点，遮罩 '+masked+' 点'+(count?'　能量均值 '+fmt(sum/count)+' dB　范围 '+fmt(min)+' 至 '+fmt(max)+' dB':'');
 const {width,height,k,x,y,v}=geometry,px=i=>x+k*(.15+i*(width-.3)/(n-1)),py=i=>y+k*(.15+(v===2?n-1-i:i)*(height-.3)/(n-1));
 ctx.save();ctx.fillStyle='#fffcdd35';ctx.strokeStyle='#fff';ctx.lineWidth=2;ctx.setLineDash([5,3]);const rect=[px(a),py(b),px(c)-px(a),py(d)-py(b)];ctx.fillRect(...rect);ctx.strokeRect(...rect);ctx.restore()
}
// OBB separating axes, touching faces are permitted. This is a layout warning.
function conflicts(){
 const objects=[...docState.furniture,...s.screens],issues=[];
 const axes=o=>{const a=o.yaw*Math.PI/180;return [[Math.cos(a),Math.sin(a),0],[-Math.sin(a),Math.cos(a),0],[0,0,1]]};
 const dot=(a,b)=>a.reduce((n,x,i)=>n+x*b[i],0);
 const radius=(o,d)=>axes(o).reduce((v,u,i)=>v+Math.abs(dot(u,d))*o.size[i]/2,0);
 const world=axes({yaw:0});
 const bounds=objects.map(o=>world.map(v=>radius(o,v)));
 for(const [i,o] of objects.entries()){
 if(![...o.pos,...o.size,o.yaw].every(Number.isFinite)||o.size.some(x=>x<=0)||world.some((v,k)=>Math.min(o.pos[k],s.room.size[k]-o.pos[k])<radius(o,v)-1e-8))issues.push(o.id+' 尺寸或边界');
 for(let j=0;j<i;j++){
 const b=objects[j],u=bounds[i],v=bounds[j];
 if(Math.abs(o.pos[0]-b.pos[0])>u[0]+v[0]+1e-8||Math.abs(o.pos[1]-b.pos[1])>u[1]+v[1]+1e-8||Math.abs(o.pos[2]-b.pos[2])>u[2]+v[2]+1e-8)continue;
 const delta=o.pos.map((x,k)=>x-b.pos[k]);
 if([...axes(o),...axes(b)].every(v=>Math.abs(dot(v,delta))<radius(o,v)+radius(b,v)-1e-8))issues.push(b.id+' 与 '+o.id+' 重叠')
 }}
 return issues
}
function filterMaterials(){
 const query=$('findMat').value.toLowerCase(),kind=$('family').value;
 const items=s.materials.filter(a=>(!kind||a.kind===kind)&&(a.name+' '+a.id).toLowerCase().includes(query));
 opts($('matches'),items.map(a=>a.id),s.materials[mat]?.id,k=>k+' · '+items.find(a=>a.id===k).name);
 if(items.length&&$('matches').selectedIndex<0)$('matches').add(new Option('选择匹配材料','',true,true),0);if(!items.length)$('matches').add(new Option('没有匹配项',''));$('matches').disabled=!items.length
}
function workspaceExtras(){
 if(!s)return;
 docState.furnPresets??=[];docState.initialMaterials??=[];
 for(let i=docState.initialMaterials.length;i<s.materials.length;i++)docState.initialMaterials.push(structuredClone(s.materials[i]));
 const a=docState.furnPresets;
 opts($('furnList'),a.map((_,i)=>i),$('furnList').value||0,i=>a[i].name);
 $('useFurn').disabled=!a.length;filterMaterials();
 const issues=conflicts();$('collision').hidden=!issues.length;$('collision').textContent='布置提醒 · '+issues.slice(0,6).join('，')+'。按所选声学用途处理。'
}
// IndexedDB transactions preserve manual snapshots even on quota errors. No path access.
function historyStore(action){
 return new Promise((resolve,reject)=>{
 const op=indexedDB.open(draftKey+'-history',1);
 op.onupgradeneeded=()=>op.result.createObjectStore('revisions',{keyPath:'id'});
 op.onerror=()=>reject(op.error);op.onblocked=()=>reject(Error('草稿库正忙'));
 op.onsuccess=()=>{
  const db=op.result,tx=db.transaction('revisions','readwrite'),store=tx.objectStore('revisions');
  let req;try{req=action(store)}catch(e){try{tx.abort()}catch{}db.close();reject(e);return}
  tx.oncomplete=()=>{db.close();resolve(req.result)};tx.onabort=()=>{db.close();reject(tx.error||Error('草稿事务失败'))}
 }
 })
}
function newHistory(parent=null){planeZoom=1;$('zoomReset').textContent='100%';historyId=crypto.randomUUID();ancestor=parent;$('draftList').replaceChildren();$('branchState').textContent='';archiveRows=null}
async function persistFrame(data,branch=false){
 const active=historyId,id=branch?crypto.randomUUID():historyId;
 const row={id,parent:ancestor,time:new Date().toISOString(),branch,data};
 await historyStore(store=>store.put(row));
 if(branch&&historyId===active){ancestor=id;historyId=crypto.randomUUID();$('branchState').textContent='已保留分支 '+id.slice(0,8)}
 return row
}
async function showHistory(rows){
 rows=rows||await historyStore(store=>store.getAll());
 const target=$('draftList');target.replaceChildren();
 $('branchState').textContent='共 '+rows.length+' 个版本 · 选择后替换当前工作区，请先保存';
 for(const row of rows.sort((a,b)=>String(b?.time).localeCompare(String(a?.time)))){
 const button=document.createElement('button');target.append(button);
 try{
 const {checksum:sum,...body}=row.data;
 if(typeof row.id!=='string'||typeof row.time!=='string'||sum!==await checksum(body))throw Error();
 button.textContent=(row.branch?'分支 ':'自动 ')+body.project.title+' · '+new Date(row.time).toLocaleString()+' · '+row.id.slice(0,8)+(row.parent?' ← '+String(row.parent).slice(0,8):'');
 button.onclick=async()=>{try{await unpackProject(row.data);await load('custom',row.data);ancestor=row.id}catch(e){err('恢复失败 · '+e.message)}}
 }catch{button.textContent='校验失败 · 本版本已隔离';button.disabled=true}
 }
}
function applyLayout(){
 try{const cfg=JSON.parse(localStorage.getItem(draftKey+'-layout'));if(!cfg)return;
 if(['basic','advanced','pro'].includes(cfg.tier)){$('tier').value=cfg.tier;document.body.dataset.tier=cfg.tier}
 document.querySelectorAll('aside details').forEach((o,i)=>o.open=!!cfg.open[i]);$('perspective').checked=!!cfg.perspective;$('opacity2').value=cfg.opacity;draw()
 }catch{}
}
function wireWorkspace(){
 const guard=fn=>async()=>{try{await fn()}catch(e){err('工作区 · '+e.message)}};
 $('layoutSave').onclick=guard(()=>{localStorage.setItem(draftKey+'-layout',JSON.stringify({tier:$('tier').value,open:[...document.querySelectorAll('aside details')].map(o=>o.open),perspective:$('perspective').checked,opacity:$('opacity2').value}));$('branchState').textContent='已记住模式、面板与图层偏好'});
 $('branch').onclick=guard(async()=>{const stamp=editNumber,x=await packProject();if(stamp!==editNumber)throw Error('请停止编辑后重试');await persistFrame(x,true);await showHistory()});
 $('browse').onclick=guard(()=>showHistory());
 $('archive').onclick=guard(async()=>{const rows=await historyStore(store=>store.getAll());const blob=new Blob([JSON.stringify({schema:'roomtone.history/1.0',rows})],{type:'application/json'});if(blob.size>134217728)throw Error('历史超过 128 MiB，请逐项另存工程');download('RoomTone-history.json',blob)});
 $('openArchive').onclick=()=>$('historyFile').click();
 $('historyFile').onchange=guard(async()=>{const f=$('historyFile').files[0];if(!f)return;$('historyFile').value='';if(f.size>134217728)throw Error('历史文件过大');const x=JSON.parse(await f.text());if(x.schema!=='roomtone.history/1.0'||!Array.isArray(x.rows))throw Error('无法识别历史文件');await showHistory(x.rows)});
 $('sourceMap').onchange=changeScope;
 $('exportPart').onclick=guard(exportPart);
 $('loadPart').onclick=()=>$('partFile').click();
 $('partFile').onchange=guard(async()=>{
  const file=$('partFile').files[0];$('partFile').value='';if(!file)return;
  if(file.size>65536)throw Error('单件物件文件不得超过 64 KiB');
  const stamp=editNumber;await placePart(JSON.parse(await file.text()),stamp)
 });
 const zoom=v=>{planeZoom=Math.max(.5,Math.min(3,v));$('zoomReset').textContent=Math.round(100*planeZoom)+'%';draw()};
 $('zoomOut').onclick=()=>zoom(planeZoom/1.2);$('zoomIn').onclick=()=>zoom(planeZoom*1.2);$('zoomReset').onclick=()=>zoom(1);
 $('opacity2').oninput=draw;$('perspective').onchange=spaceDraw;
 $('region').onclick=()=>{const active=$('region').getAttribute('aria-pressed')==='true';$('region').setAttribute('aria-pressed',String(!active));regionBox=null;marking=false;$('regionRead').hidden=true;draw()};
 $('family').onchange=$('findMat').oninput=filterMaterials;
 $('matches').onchange=()=>{const i=s.materials.findIndex(v=>v.id===$('matches').value);if(i>=0){mat=i;material()}};
 $('restoreMat').onclick=()=>{const m=docState.initialMaterials[mat];if(!m)return err('无可恢复的初始材料');s.materials[mat]={...structuredClone(m),id:s.materials[mat].id};if(docState.evidence?.['m_'+s.materials[mat].id])docState.evidence['m_'+s.materials[mat].id].status='未核验';controls();update()};
 $('storeFurn').onclick=()=>{const a=docState.furniture.find(x=>x.id===selection);if(!a)return err('请先选择视觉陈设');docState.furnPresets.push(structuredClone(a));changed();queueDraft();refreshExtras();$('furnList').selectedIndex=docState.furnPresets.length-1};
 $('useFurn').onclick=()=>{const o=structuredClone(docState.furnPresets[+$('furnList').value]);o.id=nextId('V');delete o.group;o.pos[0]+=o.size[0]+.05;RoomScene.fit(o,s.room.size);docState.furniture.push(o);selection=o.id;controls();update()}
}

// Portable, one object per file. Never silently clamp a screen or a patch.
async function exportPart(){
 const stamp=editNumber,patch=$('partType').value==='patch';
 const item=patch?s.physics.patches[patchIndex]:[...s.screens,...docState.furniture].find(v=>v.id===selection);
 if(!item)throw Error(patch?'请在局部贴片中选择一块贴片':'请选中隔断或陈设');
 const kind=patch?'patch':s.screens.includes(item)?'screen':'visual';
 const material=kind==='visual'?null:s.materials.find(m=>m.id===item.material);
 const body=structuredClone({schema:'roomtone.part/1.0',kind,item,material});
 await packProject();const sum=await checksum(body);
 if(stamp!==editNumber)throw Error('导出时工程已修改');
 save('RoomTone-part-'+item.id,{...body,checksum:sum});
 $('partInfo').textContent='已请求另存物件 '+item.id
}
async function placePart(raw,stamp){
 const {checksum:sum,...body}=raw;
 if(body.schema!=='roomtone.part/1.0'||sum!==await checksum(body)||!['screen','patch','visual'].includes(body.kind))throw Error('物件版本或校验和不符');
 if(stamp!==editNumber)throw Error('导入时工程已修改');
 const {item,kind,material}=body,frame=capture(),next=frame.scene;
 item.id=nextId({visual:'V',screen:'B',patch:'T'}[kind]);
 if(kind==='visual'){
  if(material!==null||item.acoustic?.mode!=='visual'||!Number.isFinite(item.yaw)||!Array.isArray(item.size)||!Array.isArray(item.pos))throw Error('陈设格式无效');
  const fit=RoomScene.fit(structuredClone(item),next.room.size);
  if([0,1,2].some(i=>Math.abs(fit.pos[i]-item.pos[i])>1e-8||Math.abs(fit.size[i]-item.size[i])>1e-8))throw Error('陈设超出房间，未移动或缩放');
  delete item.group;frame.project.furniture.push(item)
 }else{
  if(!material||material.id!==item.material)throw Error('物件与材料引用不符');
  material.id=item.material=nextId('M');
  next.materials.push(material);
  (kind==='screen'?next.screens:next.physics.patches).push(item)
 }
 validateMeta(frame);await api('/v1/validate',Coupling.compile(next,frame.project));
 if(stamp!==editNumber)throw Error('校验时工程已修改');
 s=next;docState=frame.project;
 if(kind!=='visual')mat=next.materials.length-1;
 if(kind==='patch'){patchIndex=next.physics.patches.length-1;$('patchBlock').open=true}
 else selection=item.id;
 err('');controls();update();$('partInfo').textContent='已放入 '+item.id+(kind==='visual'?' · '+Coupling.labels[item.binding?.role||'visual']:' · 独立材料 '+material.id)
}

