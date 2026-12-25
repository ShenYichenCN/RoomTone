'use strict';
const projectVersion='roomtone.project/1.0',draftKey='RoomTone-AE-1.0.4';
let docState={},draftTimer,past=[],future=[],lastFrame,editNumber=0;
function pristine(title='未命名空间'){
 return {title,imported:null,notes:[],muted:[],names:{},clips:{},furniture:[],presets:[],bookmarks:[]}
}
// Imported JSON and attached clips are immutable, share them across undo frames.
function copyMeta(meta){const {imported,clips,...small}=meta;return {...structuredClone(small),imported,clips:{...clips}}}
function capture(){return {scene:structuredClone(s),project:copyMeta(docState)}}
let lastGesture
function changed(){
 const gesture=grab3||drag
 if(gesture&&gesture===lastGesture){lastFrame=capture();editNumber++;return}
 lastGesture=gesture
 if(lastFrame){past.push(lastFrame);if(past.length>50)past.shift()}
 future=[];lastFrame=capture();editNumber++;historyUI()
}
function historyUI(){$('undo').disabled=!past.length;$('redo').disabled=!future.length}
function applyFrame(frame){
 if(window.EditSpacePlan)EditSpace.reset();s=structuredClone(frame.scene);stopAudio();audioSelection="";docState=copyMeta(frame.project);restoreStudy();selection=sourceId=s.sources[0].id;mat=patchIndex=0;
 $('projectTitle').value=docState.title;drag=null;controls();lastFrame=capture();historyUI();++loading;++revision;editNumber++;reset();queueDraft();refreshExtras()
}
function undoEdit(from,to){if(!from.length)return;to.push(capture());applyFrame(from.pop())}
async function checksum(data){
 const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(data)));
 return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('')
}
function effective(){
 return Coupling.compile(s,docState)
}
async function packProject(){
 const actual=effective();responseOptions(structuredClone(actual));const frame=capture();await api('/v1/validate',actual);
 if(frame.project.muted.length)await api('/v1/validate',frame.scene);
 validateMeta(frame);const envelope={schema:projectVersion,...frame};
 return {...envelope,checksum:await checksum(envelope)}
}
async function unpackProject(x){
 const {checksum:expected,...body}=x;
 if(x.schema!==projectVersion||await checksum(body)!==expected)throw Error('工程版本或校验和不符，请打开备份');
 validateMeta(x);await api('/v1/validate',x.scene);return {scene:x.scene,meta:x.project}
}
function validateMeta(x){
 const d=x.project;
 if(d?.evidence!=null&&(Array.isArray(d.evidence)||typeof d.evidence!=='object'||Object.values(d.evidence).some(t=>!t||typeof t!=='object'||['source','licence','condition','status'].some(k=>typeof t[k]!=='string'||t[k].length>300))))throw Error('溯源备注无效')
 if(d?.rigs!=null&&(typeof d.rigs!=='object'||Array.isArray(d.rigs)||Object.values(d.rigs).some(v=>typeof v!=='string')))throw Error('设备绑定无效');
 if(d?.rigSizes!=null&&(!d.rigSizes||typeof d.rigSizes!=='object'||Array.isArray(d.rigSizes)||Object.entries(d.rigSizes).some(([id,size])=>!Object.hasOwn(d.rigs||{},id)||!ModelView.validSize(size))))throw Error('设备外形尺寸无效')
 if(!d||typeof d.title!=='string'||!['notes','presets','bookmarks','furniture','muted'].every(k=>Array.isArray(d[k]))||!d.names||!d.clips)throw Error('工程元数据不完整');
 if(!d.notes.every(v=>typeof v==='string')||!d.bookmarks.every(v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite))||
 !d.presets.every(p=>typeof p?.name==='string'&&p.device)||!d.muted.every(v=>typeof v==='string')||
 ![d.names,d.clips].every(a=>typeof a==='object'&&!Array.isArray(a))||!Object.values(d.names).every(v=>typeof v==='string')||
 !Object.values(d.clips).every(v=>typeof v?.name==='string'&&(typeof v.data==='string'||Number.isInteger(v.legacyIndex)||v.ref)))throw Error('工程引用无效');
 if(d.furnPresets!==undefined&&(!Array.isArray(d.furnPresets)||!d.furnPresets.every(f=>f&&typeof f.name==='string'&&f.acoustic?.mode==='visual'&&Number.isFinite(f.yaw)&&[f.pos,f.size].every(v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite))&&f.size.every(v=>v>0))))throw Error('陈设预设无效');
 if(d.initialMaterials!==undefined&&(!Array.isArray(d.initialMaterials)||d.initialMaterials.length>x.scene.materials.length||!d.initialMaterials.every(m=>m&&typeof m.name==='string'&&[m.tl_db,m.alpha].every(a=>Array.isArray(a)&&a.length===3&&a.every(Number.isFinite)))))throw Error('初始材料无效');
 if(d.response&&(!['mixed','early'].includes(d.response.transportMode)||Object.keys(responseDefaults).some(k=>!Object.hasOwn(d.response,k))))throw Error('响应模型无效');
 if(d.tones){
   const {drives,bank={},log=[],rho,z,point,band}=d.tones
   const series=a=>Array.isArray(a)&&a.length<=4096&&a.every(x=>Array.isArray(x)&&x.length===2&&x.every(Number.isFinite)&&x[0]>=.001&&x[0]<=86400&&Math.abs(x[1])<=500)
   if(!Array.isArray(drives)||!drives.every(a=>typeof a?.id==='string'&&[a.spl,a.m,a.phase,a.delay].every(Number.isFinite)&&typeof a.invert==='boolean')||
    !Number.isFinite(rho)||rho<0||rho>1||!Number.isFinite(z)||!Number.isInteger(point)||point<0||![0,1,2].includes(band)||
    !series(log)||!bank||typeof bank!=='object'||Array.isArray(bank)||!Object.values(bank).every(series))throw Error('声压分析参数或工况历史损坏')
 }
 const ids=new Set(x.scene.sources.map(v=>v.id));
 if(d.groupLinks!=null){
  const valid=new Set([...ids,...x.scene.receivers.map(o=>o.id),...x.scene.screens.map(o=>o.id)])
  if(!Array.isArray(d.groupLinks)||d.groupLinks.some(o=>!valid.has(o?.id)||typeof o.key!=='string'||!o.key||o.key.length>120)||new Set(d.groupLinks.map(o=>o.id)).size!==d.groupLinks.length)throw Error('设备分组引用无效')
 }
 if(d.muted.some(id=>!ids.has(id))||[...ids].every(id=>d.muted.includes(id))||Object.keys(d.clips).some(id=>!ids.has(id)))throw Error('声源引用无效');
 for(const v of Object.values(d.clips)){
 if(v.ref){RoomLong.checkedRecording(v.ref);if(v.data!==undefined||v.legacyIndex!==undefined)throw Error('重复录音引用')}
 else if(v.legacyIndex!==undefined){if(!d.imported||!RoomScene.load(d.imported).sources[v.legacyIndex]?.customAudio)throw Error('旧录音引用无效')}
 else if(v.data.length>44739244||v.data.length%4||/[^A-Za-z0-9+/=]/.test(v.data))throw Error('嵌入媒体编码或长度无效')
 }
 for(const a of [x.scene.receivers,x.scene.screens,x.scene.materials,x.scene.physics?.patches||[]])for(const p of a)ids.add(p.id);
 for(const f of d.furniture){Coupling.validate(f);if(typeof f.id!=='string'||ids.has(f.id)||f.group!=null&&typeof f.group!=='string'||typeof f.name!=='string'||!Array.isArray(f.size)||!f.size.every(v=>v>0))throw Error('陈设标识或尺寸无效');ids.add(f.id)}
 for(const f of d.furniture)if(![f.pos,f.size].every(v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite))||!Number.isFinite(f.yaw))throw Error('视觉物件坐标无效');

}
function adapt(raw){
 const result=convertLegacy(raw,4,true),scene=result.scene,meta=pristine(typeof raw.name==='string'?raw.name:'导入工程');
 meta.imported=structuredClone(raw);
 const o=RoomScene.load(raw);
 meta.notes=['旧工程 V'+raw.version+' · 完整原始 JSON 已随工程保留。','原反射设置 '+o.room.bounces+'，导入精确镜像 '+(scene.algorithms.length-1)+' 阶，未合成旧散射与统计尾声。','声源重编号，停用源保留可编辑，专有字段与原始物件间隙保留在快照。'];
 // Mixed responses can inherit the legacy scalar without changing early-only grids.
 const faceMode=Array.isArray(o.scene.faceScatter);
 meta.response={...responseDefaults,rayCount:o.room.rays,scatterAll:faceMode?'':o.room.scatter};
 if(o.room.bounces>=5&&o.room.bounces<=96)meta.response.rayOrder=o.room.bounces;
 meta.notes.push((faceMode?'随逐面散射':'旧全局散射 '+o.room.scatter+' 只在双向输运中使用')+'。双向输运预填每向 '+meta.response.rayCount+' 条、'+meta.response.rayOrder+' 阶。默认仅早期响应，旧晚场算法和隔断开关不自动复刻。');
 let i=0;
 for(const [j,v]of o.sources.entries()){
  if(!v.enabled){meta.muted.push(scene.sources[i].id);meta.notes.push('已保留停用源 '+v.name+' → '+scene.sources[i].id)}
  const id=scene.sources[i++].id;meta.names[id]=v.name;
  if(v.customAudio){meta.clips[id]={name:v.audioName||v.name,legacyIndex:j};meta.notes.push('已关联内嵌音频 '+id)}
  if(v.recordingRef&&!v.customAudio)meta.clips[id]={name:v.audioName||v.name,ref:RoomLong.checkedRecording(v.recordingRef)};
  if(v.recordingRef||v.audioName&&!v.customAudio)meta.notes.push(id+' 外部录音需手动重新选择，未自动读盘。')
 }
 for(const point of o.scene.probes||[]){
  meta.bookmarks.push(point);
 }
 meta.legacyMap=o.sources.map((v,i)=>({index:i,engine:scene.sources[i].id,enabled:v.enabled,fields:Object.keys(v),recording:v.recordingRef||null}));
 meta.notes.push('原声源字段和录音描述见迁移记录 legacyMap，外部文件权限不迁移。');
 meta.furniture=o.scene.objects.filter(a=>a.acoustic.mode==='visual');
 meta.notes.push('投影贴片 '+scene.physics.patches.length+' 块，隔断 '+scene.screens.length+' 块，书签 '+meta.bookmarks.length+' 个，视觉物件 '+meta.furniture.length+' 个。');
 return {scene,meta}
}
// Alternate two atomic writes. A failed write leaves both previous slots untouched.
function draftSlots(){
 return ['', '-older'].map(key=>{
  const txt=localStorage.getItem(draftKey+key);
  if(!txt)return null;
  let seq=0;try{seq=JSON.parse(txt).draftSeq||0}catch{}
  return {key,seq,txt}
 }).filter(Boolean).sort((a,b)=>b.seq-a.seq)
}
async function writeDraft(stamp){
 if(stamp!==editNumber)return;
 let data;
 try{data=await packProject()}catch(e){if(stamp===editNumber)$('draft').textContent='草稿校验未通过 · '+e.message;return}
 if(stamp!==editNumber)return;
 let archived=false;
 try{await persistFrame(data);archived=true}catch{}
 if(stamp!==editNumber)return;
 const time=new Date().toLocaleTimeString('zh-CN',{hour12:false});
 try{
  const last=draftSlots()[0];
  const txt=JSON.stringify({time,draftSeq:(last?.seq||0)+1,...data});
  if(txt.length>1800000)throw Error('too large');
  localStorage.setItem(draftKey+(last?.key===''?'-older':''),txt);
  draftUI();$('draft').textContent=archived?'草稿已存 '+time:'仅本地草稿已存 · 恢复列表写入失败'
 }catch{
  $('draft').textContent=archived?'仅恢复列表已存 · 请选择恢复列表':'草稿未保存 · 请立即另存工程'
 }
}
function queueDraft(){
 clearTimeout(draftTimer);const stamp=editNumber;
 $('draft').textContent='草稿待校验';
 draftTimer=setTimeout(()=>writeDraft(stamp),400)
}
function draftUI(){
 try{const slots=draftSlots();$('recover').disabled=!slots.length;$('older').disabled=slots.length<2}
 catch{$('draft').textContent='本地草稿不可用'}
}
async function restoreDraft(which=''){
 try{const {time,draftSeq,...data}=JSON.parse(draftSlots()[which?1:0].txt);await load('custom',data)}
 catch(e){err('草稿不可读 · '+e.message)}
}
function download(name,blob){
 const a=document.createElement('a'),url=URL.createObjectURL(blob);a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),60000)
}
function save(name,value){download(name+'.json',new Blob([JSON.stringify(value)],{type:'application/json'}))}
async function saveFull(){
 try{const stamp=editNumber,x=await packProject();if(stamp!==editNumber)throw Error('场景已改变，请重新保存');
 const blob=new Blob([JSON.stringify(x)],{type:'application/json'});if(blob.size>128*1024*1024)throw Error('工程超过 128 MiB，无法在此版本中保存，请减少关联媒体');
 download('RoomTone-'+docState.title.replace(/[\\/:*?"<>|]/g,'_').slice(0,60)+'.rtp',blob);$('draft').textContent='已请求保存工程'}catch(e){err('保存失败 · '+e.message)}
}
function wireProject(){
 $('fullSave').onclick=saveFull;$('undo').onclick=()=>undoEdit(past,future);$('redo').onclick=()=>undoEdit(future,past);
 $('projectTitle').onchange=()=>{docState.title=$('projectTitle').value.trim()||'未命名空间';$('projectTitle').value=docState.title;changed();queueDraft()};
 $('recover').onclick=()=>restoreDraft();$('older').onclick=()=>restoreDraft('-older');draftUI();
 $('original').onclick=()=>{if(docState.imported)download('RoomTone-original-copy.roomtone',new Blob([JSON.stringify(docState.imported)],{type:'application/json'}))};
 $('migration').onclick=()=>save('RoomTone-migration',{notes:docState.notes,legacyMap:docState.legacyMap,original:docState.imported});
 $('file').onchange=async e=>{const token=++loading;try{const f=e.target.files[0];if(!f)return;if(f.size>128*1024*1024)throw Error('文件超过 128 MiB');const x=JSON.parse(await f.text());if(token===loading)await load('custom',x)}catch(ex){err('场景解析失败 · '+ex.message)}finally{e.target.value=''}};
 document.addEventListener('keydown',e=>{if(e.ctrlKey&&!e.altKey){const k=e.key.toLowerCase();if(k==='s'){e.preventDefault();saveFull()}if(!e.target.matches('input,textarea,select')&&['z','y'].includes(k)){e.preventDefault();$(k==='y'||e.shiftKey?'redo':'undo').click()}}})
}

