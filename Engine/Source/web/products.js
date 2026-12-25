'use strict';
// Values and source positions from RoomTone 3.0.0 clean/src/app.js ROOM_PRESETS.
const rooms={
 booth:[[5.4,7.2,2.8],[2.7,5.55,1.4],[['主监听',2.7,1.35,1.25],['侧墙参考',1,2.1,1.1]],[2,6,5,2,3,2]],
 meeting:[[7,9,3.2],[3.5,6.2,1.4],[['吊顶扬声器',3.5,3.1,2.6]],[2,2,1,1,3,2]],
 hall:[[12,18,5.2],[6,13,1.5],[['舞台扩声',6,3.5,1.8],['返听音箱',5,5.2,1.1]],[4,4,3,2,2,5]]
};
function flat(i,id='flat'+i*10){
 return {id,name:'均匀吸声 '+i*10+'%',alpha:Array(3).fill(i/10),scatter:0,tl_db:[0,0,0],kind:'theory',origin:'RoomTone 3.0 flat'+i*10+' · 数值档，非实测',confidence:0}
}
function presetScene(id){
 if(!Object.hasOwn(rooms,id))return null;
 const [size,pos,src,faces]=structuredClone(rooms[id]);
 const device=()=>({pattern:'omni',yaw:0,pitch:0,horizontal:[90,90,90],vertical:[60,60,60],origin:'RoomTone 3.0 template'});
 return {schema:'roomtone.scene/1.1',physics:{air_mode:'auto',humidity_pct:50,pressure_kpa:101.325,patches:[]},
 room:{size,shape:'box',temperature_c:20,air_db_m:[0,0,0],walls:faces.map(i=>'flat'+i*10)},materials:Array.from({length:8},(_,i)=>flat(i+1)),
 sources:src.map((a,i)=>({id:'S'+(i+1),pos:a.slice(1),device:device(),level_db:0,spectrum_db:[0,0,0]})),
 receivers:[{id:'R1',pos,device:device()}],screens:[],grid:{n:41,plane:'xy',fixed:pos[2]},algorithms:['direct@1','image1@1','image2@1'],threads:4}
}
function sourceExtras(a){
 const name={value:docState.names[a.id]||a.id};
 fields('editor',[['声源名称',name,'value',null,()=>{docState.names[a.id]=name.value}]]);
 const on=docState.muted.includes(a.id);
 button($('editor'),'mute',on?'启用声源':'停用此源',()=>{
 if(!on&&s.sources.filter(q=>!docState.muted.includes(q.id)).length===1)return err('需要保留一个启用的声源');
 if(on)docState.muted=docState.muted.filter(v=>v!==a.id);else docState.muted.push(a.id);
 stopAudio();controls();update()
 }).className='minor'
}
let snapshot=null,audioSelection='',lastAnalysisTime,refEpoch=0;
function refreshExtras(){
 if(s)workspaceExtras();
 if(!s)return;
 const p=$('pins'),prior=p.value;
 opts(p,docState.bookmarks.map((_,i)=>i),prior||0,i=>docState.bookmarks[i].map(t=>t.toFixed(2)).join(' / '));
 if(p.selectedIndex===-1)p.selectedIndex=p.options.length-1;
 for(const n of ['newPin','applyPin','delPin'])$(n).disabled=!p.options.length;
 const q=$('devices');opts(q,docState.presets.map((_,i)=>i),q.value||0,i=>docState.presets[i].name);
 $('useDevice').disabled=!q.options.length;
 const v=selected(),clip=docState.clips[v.id],stimulus=$('stim');
 if(audioSelection!==v.id){stopAudio();stimulus.value=clip?'file':'clap';audioSelection=v.id}
 const opt=stimulus.querySelector('[value="file"]');opt.disabled=!clip;opt.textContent=clip?.name||'未绑定文件';$('unlink').hidden=!clip;
 $('linkAudio').textContent=clip?.ref&&!links.has(clip.ref.digest)?'重连 WAV':'关联 WAV';
 if(clip?.ref)opt.textContent=(links.has(clip.ref.digest)?'已关联 · ':'待重连 · ')+clip.name;
 if(!clip&&stimulus.value==='file')stimulus.value='clap';
 $('audioTarget').textContent=(docState.names[v.id]||v.id)+' → '+$('rx').value;
 $('audioTarget').title=$('audioTarget').textContent;
 $('pinCount').textContent=p.options.length;
 $('spaceMeta').textContent=s.room.size.map(v=>v??'—').join(' × ')+' m';
 $('sourceList').replaceChildren(...s.sources.map(a=>new Option((docState.names[a.id]||a.id)+(docState.muted.includes(a.id)?' · 停用':''),a.id)));
 $('sourceList').value=v.id
}
const num=(n,d=2)=>Number.isFinite(n)?n.toFixed(d):'—';
function measureText(m){
 if(!m)return "起点超出分析窗";
 return 'EDT '+num(m.edt,3)+' s · T20 '+num(m.t20,3)+' s\nC50 '+num(m.c50)+' dB · C80 '+num(m.c80)+' dB\nD50 '+(m.d50==null?'—':num(m.d50*100,1))+' %'
}
function plotSpectrum(){
 renderStudy();
 const canvas=$('spectrum'),c=canvas.getContext('2d'),ref=$('refRead').dataset.record;
 c.clearRect(0,0,600,260);
 const lines=[analysed?.ir.spectrum,ref?JSON.parse(ref).spectrum:null];
 if(!lines.some(Boolean))return;
 const x=f=>56+510*Math.log10(f/20)/3,y=d=>18-Math.max(-60,Math.min(0,d))*3.4;
 c.font='20px Segoe UI';c.lineWidth=1;c.fillStyle='#587987';c.strokeStyle='#d4e0e4';
 for(let d=0;d>=-60;d-=15){c.fillText(d,8,y(d)+7);c.beginPath();c.moveTo(56,y(d));c.lineTo(566,y(d));c.stroke()}
 for(const hz of [20,100,500,2000,10000,20000])c.fillText(hz<1000?hz:hz/1000+'k',x(hz)-13,250);
 lines.forEach((line,i)=>{if(!line)return;
 const peak=Math.max(...line.map(a=>a.db));if(peak<=-160)return;
 c.strokeStyle=i?'#ce641e':'#04756c';c.lineWidth=3;c.beginPath();
 for(const a of line)c.lineTo(x(a.hz),y(a.db-peak));c.stroke()})
}
function resetProducts(){
 resetMapScope();
 resetCoverage();++analysisEpoch;analysed=null;clearVolume();
 for(const k of ['metricText','modal','compared','range','jobNote','warning','rtValue'])$(k).textContent='';
 for(const k of ['snap','csv','irSave','analysisSave'])$(k).disabled=true;
 $('warning').hidden=true;plotSpectrum()
}
function refreshAnalysis(){
 refreshExtras();moveAudio();
 resetCoverage();const token=++analysisEpoch;analysed=null;
 $('irSave').disabled=$('analysisSave').disabled=true;
 $('metricText').textContent=$('modal').textContent=$('rtValue').textContent='';plotSpectrum();
 if(!out)return;
 const start=performance.now();$('metricText').textContent='计算双耳响应…';
 Promise.resolve().then(()=>api('/v1/analyze',analysisBody())).then(a=>{
 if(token!==analysisEpoch)return;
 analysed=a;if($('beamPanel').open)queryCoverage();lastAnalysisTime=performance.now()-start;
 $('irSave').disabled=$('analysisSave').disabled=false;
 $('rtValue').textContent=a.rt60_s.map(x=>num(x)).join('  /  ')+' s';
 $('metricText').textContent=a.source+' → '+a.receiver+' · '+a.arrivals.length+' 条路径\n'+measureText(a.ir.metrics);
 $('modal').textContent=a.modes.map(m=>num(m.hz,1)+' Hz   '+m.type+' ('+m.index.join(',')+')   '+num(m.coupling,3)).join('\n')||'范围内无模态';
 plotSpectrum()
 }).catch(e=>{if(token===analysisEpoch)$('metricText').textContent='分析失败 · '+e.message})
}
function compareReadings(){
 if(!out)return;
 const list=out.receivers.map((r,i)=>{const id=s.receivers[i].id,p=r[mode()][band],b=snapshot?.values[id]?.[mode()][band];
 return id+'    '+fmt(p)+' dB'+(snapshot?'    Δ '+(b>0&&p>0?num(db(p)-db(b)):'—')+' dB':'')});
 $('compared').textContent=(snapshot?'基准 A · '+snapshot.title+' · r'+snapshot.revision+'\n':'')+list.join('\n');
 let min=Infinity,max=-Infinity,count=0,valid=0,cover=0;const cut=$('cutoff').valueAsNumber;
 for(const q of gridRows())if(q){valid++;const a=q[mode()][band];if(a>0){if(db(a)>=cut)cover++;min=Math.min(min,a);max=Math.max(max,a);count++}}
 $('range').textContent=(Number.isFinite(cut)&&valid?'覆盖 '+num(cover/valid*100,1)+'% · ':'')+'有效格点 '+valid+' / '+gridRows().length+' · 正能量 '+count+(count?' · '+fmt(min)+' 至 '+fmt(max)+' dB':'')
}
function finishProducts(j){
 $('snap').disabled=$('csv').disabled=false;
 $('jobNote').textContent=JSON.stringify({revision,id:j.id,algorithms:out.input.algorithms,compute_ms:out.compute_ms,...lastTiming},null,2);
 const alerts=out.pairs.flatMap(p=>[p.direct,...p.early]).flatMap(p=>p.diagnostics||[]);
 if(alerts.length||out.grid_underflow_bands){
 $('warning').hidden=false;$('warning').textContent='数值下溢 · 听点路径 '+alerts.length+' 项，网格 '+(out.grid_underflow_bands||0)+' 项。请查看结果 JSON 中的 diagnostics，零值不代表隔声无限大。'
 }
 setScopeOptions();compareReadings();refreshAnalysis()
}
function exportGrid(){
 const {n,plane,fixed}=out.input.grid,[u,v,f]=axes[plane],size=out.input.room.size;
 const rows=['x_m,y_m,z_m,valid,direct125,direct1000,direct4000,early125,early1000,early4000,total125,total1000,total4000'];
 gridRows().forEach((q,i)=>{const p=[];p[u]=.15+(i%n)*(size[u]-.3)/(n-1);p[v]=.15+Math.floor(i/n)*(size[v]-.3)/(n-1);p[f]=fixed;
 rows.push([...p,+!!q,...(q?[...q.direct,...q.early,...q.total]:Array(9).fill(''))].join(','))});
 download(solo?'RoomTone-'+solo.id+'-power.csv':'RoomTone-power.csv',new Blob([rows.join('\r\n')],{type:'text/csv'}))
}
function wireProducts(){
 $('pathsOn').onchange=draw;$('cutoff').oninput=compareReadings;
 const lib=RoomScene.library,o=$('objectKind');
 opts(o,Object.keys(lib),'panel',v=>lib[v][0]);
 o.onchange=()=>{$('objectHelp').textContent=({patch:'投影到表面。按反射点匹配，可在局部贴片中调整。',screen:'采用透射损失，忽略绕射。',visual:'仅用于三维布置，不参与声学计算。'})[lib[o.value][2]]+' 预设为参考值，未经实测。'};o.onchange();
 $('createObject').onclick=()=>{
 const kind=o.value;
 if(!s.room.size.every(x=>x>=1&&x<=60))return err('请先核对房间尺寸');
 const obj=RoomScene.add({objects:[]},kind,s.room.size),a=obj.acoustic;
 if(a.mode==='visual'){
 obj.id=nextId('V');docState.furniture.push(obj);selection=obj.id;
 if($('space').hidden)$('dimension').click()
 }else{
 if(s.materials.length>=64||a.mode==='patch'&&s.physics.patches.length>=96||a.mode==='screen'&&s.screens.length>=24)return err('已达到物件或材料上限');
 const material=nextId('M');s.materials.push({id:material,name:obj.name,alpha:a.alpha,scatter:0,tl_db:a.tl,kind:'estimated',origin:'RoomTone 3.0 '+kind+' 预设，非实测',confidence:0});mat=s.materials.length-1;
 if(a.mode==='screen'){selection=nextId('B');s.screens.push({id:selection,pos:obj.pos,size:obj.size,yaw:obj.yaw,material})}
 else{const axis=Math.floor(a.face/2),uv=x=>x.filter((_,i)=>i!==axis);
 patchIndex=s.physics.patches.length;s.physics.patches.push({id:nextId('T'),material,face:a.face,size:uv(obj.size),center:uv(obj.pos)});$('patchBlock').open=true}
 }
 controls();update()
 };
 $('tier').onchange=()=>{document.body.dataset.tier=$('tier').value;draw()};
 $('sourceList').onchange=()=>{$('object').value=$('sourceList').value;$('object').dispatchEvent(new Event('change'))};
 $('snap').onclick=()=>{snapshot={title:docState.title,revision,values:Object.fromEntries(out.receivers.map((r,i)=>[s.receivers[i].id,r]))};compareReadings()};
 $('forget').onclick=()=>{snapshot=null;compareReadings()};
 $('csv').onclick=exportGrid;$('analysisSave').onclick=()=>save('RoomTone-analysis',analysed);
 $('delPin').onclick=()=>{docState.bookmarks.splice($('pins').selectedIndex,1);changed();refreshExtras();queueDraft()};
 $('same').onclick=()=>{const a=s.receivers[$('rx').selectedIndex];a.pos=[...selected().pos];selection=a.id;controls();update()};
 const filter=()=>{const a=Array.from({length:8},(_,i)=>i+1).filter(i=>flat(i).name.includes($('mSearch').value)||flat(i).id.includes($('mSearch').value));opts($('flat'),a,a[0],i=>flat(i).name);$('useFlat').disabled=!a.length};
 $('mSearch').oninput=filter;filter();
 $('useFlat').onclick=()=>{if(s.materials.length>=64)return err('材料已达到 64 项上限');const m=flat(+$('flat').value,nextId('M'));s.materials.push(m);mat=s.materials.length-1;controls();update()};
 function devicePreset(){const a=groups().find(x=>x.id===selection);if(!a?.device)throw Error('请先选择声源或听点');return a}
 function savePreset(){const a=devicePreset();return {name:docState.names[a.id]||a.id,device:structuredClone(a.device)}}
 const run=f=>async()=>{try{await f()}catch(e){err(e.message)}};
 $('storeDevice').onclick=run(()=>{docState.presets.push(savePreset());changed();refreshExtras();$('devices').selectedIndex=docState.presets.length-1;queueDraft()});
 $('deviceSave').onclick=run(()=>save('RoomTone-device',{schema:'roomtone.device/1.0',...savePreset()}));
 async function use(p,store){
 const a=devicePreset(),stamp=editNumber,candidate=structuredClone(s);
 if(typeof p?.name!=='string'||!p.device||typeof p.device!=='object')throw Error('设备数据无效');
 [...candidate.sources,...candidate.receivers].find(x=>x.id===a.id).device=p.device;
 await api('/v1/validate',candidate);
 if(stamp!==editNumber||a.id!==selection)throw Error('对象已切换');
 a.device=structuredClone(p.device);if(store)docState.presets.push(p);controls();update()
 }
 $('useDevice').onclick=run(()=>use(docState.presets[$('devices').selectedIndex],false));
 $('deviceImport').onclick=()=>$('deviceFile').click();
 $('deviceFile').onchange=run(async()=>{const f=$('deviceFile').files[0];if(!f)return;$('deviceFile').value='';if(f.size>65536)throw Error('设备预设过大');const p=JSON.parse(await f.text());if(p.schema!=='roomtone.device/1.0')throw Error('无法识别设备协议');await use(p,true)});
 $('help').onclick=()=>$('guide').showModal();
 $('closeHelp').onclick=()=>$('guide').close()
}
