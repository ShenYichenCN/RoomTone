'use strict';
const $=id=>document.getElementById(id),map=$('map'),ctx=map.getContext('2d'),freq=['125 Hz','1 kHz','4 kHz'];
let s,out,selection,band=1,epoch=0,job,mat=0,geometry,drag,sourceId,loading=0;
const labels={omni:'全指向',cardioid:'心形',super:'超心形',speaker:'分频波束'};
const axes={xy:[0,1,2],xz:[0,2,1],yz:[1,2,0]},abc=['X','Y','Z'];
const mode=()=>$('mode').value,groups=()=>[...s.sources,...s.receivers,...s.screens,...docState.furniture];
const err=txt=>{$('error').hidden=!txt;$('error').textContent=txt};
async function load(id,parsed,finish='full'){
 const t=++loading;try{
 let note='',meta=pristine($('preset').querySelector('option[value="'+id+'"]').textContent);
 if(parsed?.schema===projectVersion){const d=await unpackProject(parsed);parsed=d.scene;meta=d.meta;note=meta.notes.join(' ')}
 if(parsed&&[1,2].includes(parsed.version)){const imported=adapt(parsed);parsed=imported.scene;meta=imported.meta;note=meta.notes.join(" ")}
 let scene=parsed||presetScene(id)||await api(['screen','patches'].includes(id)?'/'+id+'.json':'/studio.json');
 if(t!==loading)return;
 if(!parsed&&id.startsWith("suite")){Layouts.build(id,scene,meta,finish);note=meta.notes.join(" ")}else if(rooms[id])rooms[id][2].forEach((v,i)=>meta.names['S'+(i+1)]=v[0]);
 if(id==='blank'){scene.screens=[];scene.sources.length=1;scene.receivers.length=1;scene.sources[0].device.pattern='omni';scene.sources[0].pos=[2,2,1.5]}
 if(parsed||id.startsWith("suite")){
 await api('/v1/validate',scene.schema==='roomtone.scene/1.1'?Coupling.compile(scene,meta):scene);if(t!==loading)return;
 }
 if(scene.schema==='roomtone.scene/1.0'){
 scene.schema='roomtone.scene/1.1';scene.physics={air_mode:id==='studio'||id==='blank'?'auto':'fixed',humidity_pct:50,pressure_kpa:101.325,patches:[]};
 if(parsed)note='已按 1.0 固定系数载入。另存为 1.1，原文件保持不变。';
 }
 if(!scene.grid)note+=' 已为工作台添加 XY 切片。';
 if(!scene.grid)scene.grid={plane:'xy',n:41,fixed:scene.room.size[2]/2};
 $('legacy').textContent=note;$('legacy').hidden=!note;$('preset').value=id;
 closeRecording();clearTimeout(draftTimer);$('draft').textContent=$('recover').disabled?'':'可恢复上次草稿';document.querySelector('.left').scrollTop=0;for(const block of document.querySelectorAll('.left details'))block.open=false;
 ++revision;++editNumber;drag=grab3=null;stopAudio();referenceWave=null;++refEpoch;audioSelection="";$("windows").textContent=$("refRead").textContent="";delete $("refRead").dataset.record;docState=meta;if(window.EditSpacePlan)EditSpace.reset();newHistory();restoreStudy();past=[];future=[];$('projectTitle').value=meta.title;$('original').disabled=$('migration').disabled=!meta.imported;$('partInfo').textContent='保留位置和朝向，隔断与贴片另建材料。';patchIndex=0;s=scene;selection=s.sources[0].id;sourceId=selection;mat=0;workspaceExtras();$('mode').value='total';controls();lastFrame=capture();historyUI();refreshExtras();applyLayout();await solve()
 }catch(e){if(t===loading)err('加载失败 · '+e.message)}
}
$('bands').onclick=e=>{if(!e.target.dataset.i)return;band=+e.target.dataset.i;for(const el of $('bands').children)el.setAttribute('aria-pressed',+el.dataset.i===band);readings();draw();compareReadings();renderStudy();drawCoverage()};
$('rx').onchange=()=>{readings();draw();refreshAnalysis()};
$('mode').onchange=()=>{readings();draw();compareReadings();renderStudy();drawCoverage()};
$('plane').onchange=()=>{s.grid.plane=$('plane').value;s.grid.fixed=s.room.size[axes[s.grid.plane][2]]/2;controls();update()};
$('fixed').oninput=()=>{s.grid.fixed=$('fixed').valueAsNumber;update()};
$('higher').onchange=$('second').onchange=$('reflect').onchange=()=>{
 $('second').disabled=!$('reflect').checked;if($('second').disabled)$('second').checked=false;
 $('higher').disabled=!$('second').checked;if($('higher').disabled)$('higher').value=2;
 s.algorithms=['direct@1','image1@1','image2@1','image3@1','image4@1'].slice(0,$('second').checked?1+Number($('higher').value):1+Number($('reflect').checked));$('mode').options[2].disabled=!$('reflect').checked;$('mode').value=$('reflect').checked?'total':'direct';update()};
$('object').onchange=()=>{if(window.EditSpacePlan)EditSpace.reset();selection=$('object').value;if(s.sources.some(a=>a.id===selection))sourceId=selection;if(s.receivers.some(a=>a.id===selection))$('rx').value=selection;editor();patchEditor();readings();draw();refreshAnalysis()};
$('addS').onclick=()=>add('sources');$('addR').onclick=()=>add('receivers');$('addB').onclick=()=>add('screens');
$('remove').onclick=()=>{const patch=s.physics.patches.find(o=>o.id===selection);if(patch)return SurfaceEdit.remove(patch);EditSpace.reset();for(const g of [s.sources,s.receivers,s.screens,docState.furniture]){const i=g.findIndex(o=>o.id===selection);if(i>=0)g.splice(i,1)}if(!s.sources.some(a=>!docState.muted.includes(a.id)))docState.muted=docState.muted.filter(id=>id!==s.sources[0].id);if(docState.tones?.drives)docState.tones.drives=docState.tones.drives.filter(v=>v.id!==selection);if(docState.groupLinks)docState.groupLinks=docState.groupLinks.filter(o=>o.id!==selection);if(docState.rigs)delete docState.rigs[selection];if(docState.rigSizes)delete docState.rigSizes[selection];if(docState.evidence){delete docState.evidence['d_'+selection];delete docState.evidence['f_'+selection]};delete docState.names[selection];delete docState.clips[selection];docState.muted=docState.muted.filter(x=>x!==selection);sourceId=selection=s.sources[0].id;controls();update()};
$('preset').onchange=()=>load($('preset').value);$('reset').onclick=()=>load($('preset').value==='custom'?'studio':$('preset').value);
$('run').onclick=solve;$('stop').onclick=()=>{window.observeCancellation?.(job);reset('已取消')};
$('save').onclick=async()=>{const stamp=revision;try{const input=effective();await api('/v1/validate',input);if(stamp===revision&&s)save('RoomTone-scene',input)}catch(e){if(stamp===revision)err('保存失败 · '+e.message)}};
$('export').onclick=()=>save('RoomTone-results',out);
$('load').onclick=()=>$('file').click();
wireCoverage();wireStudy();wireWorkspace();wireProject();wireProducts();wireSpace();wireSound();wireRecording();
$('scale').onchange=()=>{[low,high]=$('scale').value.split(',').map(Number);$('lo').textContent=low;$('hi').textContent=high+' dB';draw()};
$('path').onchange=()=>{selectPath();draw()};bindMap();
new ResizeObserver(draw).observe(map);
api('/v1/info').then(info=>{$('connection').textContent='Rust 本地引擎 '+info.engine;return load('studio')}).catch(e=>err(e.message));



window.addEventListener('roomtone-reconnected',()=>{
 if(s){reset('本机引擎已重启，工程已保留，请重新计算');queueDraft()}
 else load('studio')
})
