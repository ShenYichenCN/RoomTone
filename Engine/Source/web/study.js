'use strict';
const responseDefaults={transportMode:'early',rayCount:1024,rayOrder:36,raySeed:0,rayWindow:1.25,scatterAll:''};
function restoreStudy(){
 for(const key in responseDefaults)$(key).value=docState.response?.[key]??responseDefaults[key];
 responseLabels();$('onsetRead').textContent='';
}
function responseLabels(){
 const active=$('transportMode').value==='mixed';
 $('transportOptions').hidden=!active;$('modelName').textContent=active?'双向输运':'早期';
}
function responseOptions(scene){
 if($('transportMode').value!=='mixed')return {};
 scene.algorithms=['direct@1','image1@1','image2@1','image3@1','image4@1'];
 scene.grid=null;scene.sources=scene.sources.filter(v=>v.id===selected().id);scene.receivers=scene.receivers.filter(v=>v.id===$('rx').value);
 const transport={rays:+$('rayCount').value,orders:+$('rayOrder').value,seconds:+$('rayWindow').value,seed:+$('raySeed').value};
 if(!['rayCount','rayOrder','rayWindow','raySeed','scatterAll'].every(k=>$(k).checkValidity()&&(k==='scatterAll'||$(k).value)))throw Error('请核对输运参数、阶数和时窗');
 return {transport,scatter_override:$('scatterAll').value===''?null:+$('scatterAll').value}
}
const tones=['#08756f','#c26627'];
function csvData(name,rows){
 const text=rows.map(row=>row.map(v=>typeof v==='string'&&/^[=+@-]/.test(v)?"'"+v:v??'').join(',')).join('\r\n');
 download('RoomTone-'+name+'.csv',new Blob([text],{type:'text/csv'}))
}
function referenceResult(){return JSON.parse($('refRead').dataset.record||'null')}
function deltaTable(){
 const sim=analysed?.ir,ref=referenceResult();if(!sim||!ref)return [];
 return ['direct_ms','edt','t20','c50','c80','d50'].map(k=>{
 const read=a=>k==='direct_ms'?a[k]:a.metrics?.[k],x=read(sim),y=read(ref);
 const d=Number.isFinite(x)&&Number.isFinite(y)?x-y:null;
 return [k,x,y,d,d===null?null:Math.abs(d),y&&d!==null?Math.abs(d/y):null,ref.onset_mode]
 })
}
function plotWave(){
 const c=$('wave').getContext('2d'),side=$('ear').value,ref=side.startsWith('ref'),r=ref?referenceWave:analysed;
 c.clearRect(0,0,600,180);
 if(!r)return;
 const a=r[ref?(side==='refL'?'left':'right'):side],n=Math.min(a.length,Math.round(+$('waveWidth').value*r.fs/1000)||a.length);
 $('waveFrom').disabled=n===a.length;
 const first=Math.round((a.length-n)*$('waveFrom').value/1000);
 const t=i=>i*1000/r.fs;
 let peak=1e-30;for(let i=first;i<first+n;i++)peak=Math.max(peak,Math.abs(a[i]));
 c.fillStyle='#d5e2e5';c.fillRect(0,78,600,1);c.fillStyle=tones[1];
 for(const hit of ref?[{ms:referenceResult()?.direct_ms}]:analysed.arrivals)c.fillRect((hit.ms*r.fs/1000-first)*600/n,5,2,142);
 c.fillStyle=tones[0];
 for(let x=0;x<600;x++){
 const i=Math.floor(x*n/600)+first,end=first+Math.ceil((x+1)*n/600);
 let lo=0,hi=0;for(let j=i;j<end;j++){lo=Math.min(lo,a[j]);hi=Math.max(hi,a[j])}
 c.fillRect(x,78-hi/peak*69,1,Math.max(1,(hi-lo)/peak*69))
 }
 c.font='20px Segoe UI';c.fillText(num(t(first),2)+' ms',1,176);c.fillText('峰 '+peak.toPrecision(3),222,176);c.textAlign='right';c.fillText(num(t(first+n),2)+' ms',598,176);c.textAlign='left'
}
function renderStudy(){
 plotWave();const t=analysed?.transport,chart=$('orderChart');chart.hidden=!t;
 const read=$('transportRead');
 read.textContent=t?'DRR '+num(analysed.drr_db)+' dB · 五阶起首达 '+num(t.late_start_ms)+' ms\n'+freq[band]+' · 正反向相对差 '+num(t.directional_relative_gap[band]*100,1)+'%\n'+(t.truncated?'时窗截断，请延长后复核':'未检测到时窗截断，仍受阶数限制')+'\n各阶统计能量 · 1–4 阶仅散射，5 阶起含镜面':'';
 const lost=t?.screen_air_underflows.some(Boolean);if(lost)read.textContent+='\n隔断或空气能量下溢 · '+t.screen_air_underflows.join(' / ')+' 次';
 read.classList.toggle('caution',!!t?.truncated||!!lost);
 if(t){
 const c=chart.getContext('2d'),a=t.byOrder.slice(1).map((v,i)=>(i<4?t.earlyByOrder[i+1]:v)[band]);
 const peak=Math.max(...a,1e-30),step=580/a.length;c.clearRect(0,0,600,180);
 a.forEach((v,i)=>{c.fillStyle=tones[i<4?1:0];c.fillRect(10+i*step,146,step*.8,-132*v/peak)});
 c.font='20px Segoe UI';c.fillText('1 阶',10,174);c.fillText('峰 '+peak.toPrecision(3),210,174);c.fillText(a.length+' 阶',530,174)
 }
 const ctx=$('polarPlot').getContext('2d');ctx.clearRect(0,0,400,280);$('beamRead').textContent='';
 $('beamCsv').disabled=$('probeCsv').disabled=!analysed;
 if(analysed){
 ctx.save();ctx.translate(200,140);ctx.strokeStyle='#b8ced1';ctx.lineWidth=1;
 for(const r of [30,60,90,120]){ctx.beginPath();ctx.arc(0,0,r,0,Math.PI*2);ctx.stroke()}
 for(let j=0;j<6;j++){ctx.rotate(Math.PI/6);ctx.beginPath();ctx.moveTo(0,-120);ctx.lineTo(0,120);ctx.stroke()}ctx.rotate(Math.PI);
 for(const [i,k]of ['horizontal','vertical'].entries()){
 ctx.beginPath();ctx.strokeStyle=tones[i];ctx.lineWidth=3;ctx.setLineDash(i?[6,4]:[]);
 for(const p of analysed.beam){const a=p.angle*Math.PI/180,r=Math.abs(p[k][band])*120;ctx.lineTo(Math.sin(a)*r,-Math.cos(a)*r)}ctx.stroke()
 }
 ctx.restore();ctx.font='16px Segoe UI';ctx.fillStyle='#46616d';ctx.fillText('0°',190,15);ctx.fillText('90°',325,144);ctx.fillText('−90°',37,144);
 $('beamRead').textContent=analysed.source+' · '+freq[band]+' · 顶部为声源轴向\n'+out.pairs.filter(p=>p.source===analysed.source).map(p=>p.receiver+'　'+num(p.direct.geometric_m)+' m　'+num(p.direct.pressure[band],5)).join('\n')
 }
 const a=deltaTable();$('deltaCsv').disabled=!a.length;
 $('deltaRead').textContent=a.length?'模拟 − 参考 · 需核对相同时间零点\n'+a.map(row=>row[0]+'　'+num(row[3],4)).join('\n'):'';
 if(s&&!$('space').hidden)spaceDraw()
}
function wireStudy(){
 for(const key in responseDefaults)$(key).onchange=()=>{
  stopAudio();responseLabels();
  try{responseOptions(effective())}catch(e){++analysisEpoch;analysed=null;plotSpectrum();$('metricText').textContent=e.message;$('analysisSave').disabled=$('irSave').disabled=true;err(e.message);return}
  err('');docState.response=Object.fromEntries(Object.keys(responseDefaults).map(k=>[k,$(k).value]));changed();queueDraft();refreshAnalysis()
 };
 $('showRays').onchange=spaceDraw;
 $('ear').onchange=$('waveWidth').onchange=$('waveFrom').oninput=plotWave;
 $('onsetMode').onchange=()=>{$('startSample').disabled=$('onsetMode').value!=='manual';if(referenceWave)$('remeasure').click()};
 $('deltaCsv').onclick=()=>csvData('errors',[['metric','sim','ref','sim_minus_ref','abs','relative_abs','choice'],...deltaTable()]);
 $('beamCsv').onclick=()=>csvData('polar',[['angle_deg','H125','H1000','H4000','V125','V1000','V4000'],...analysed.beam.map(v=>[v.angle,...v.horizontal,...v.vertical])]);
 $('probeCsv').onclick=()=>csvData('coverage',[['source','rx','x','y','z','length_m','ms','hits','p125','p1000','p4000'],...out.pairs.filter(p=>p.source===analysed.source).map(p=>[p.source,p.receiver,...s.receivers.find(q=>q.id===p.receiver).pos,p.direct.geometric_m,p.direct.delay_ms,p.direct.hits,...p.direct.pressure])]);
 const sink=$('outputAudio'),label=$('outputLabel');
 if(!window.AudioContext?.prototype?.setSinkId){sink.disabled=true;label.textContent='当前仅支持系统输出'}
 else sink.onclick=async()=>{
  try{
   const c=audioContext();stopAudio();
   if(navigator.mediaDevices?.selectAudioOutput){
    const d=await navigator.mediaDevices.selectAudioOutput();await c.setSinkId(d.deviceId);label.textContent=d.label||'已选输出'
   }else{
    const devices=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='audiooutput'&&d.deviceId&&d.deviceId!=='default');
    const select=document.createElement('select');select.ariaLabel='音频输出';
    select.add(new Option('系统默认',''));for(const [i,d] of devices.entries())select.add(new Option(d.label||'设备 '+(i+1),d.deviceId));
    select.value=c.sinkId||'';
    select.onchange=async()=>{try{stopAudio();await c.setSinkId(select.value);label.textContent=select.selectedOptions[0].textContent}catch(e){err('无法切换输出 · '+e.message)}};
    label.replaceChildren(select);if(!devices.length)label.append(' 未获其他设备授权')
   }
  }catch(e){if(e.name!=='NotAllowedError'||!label.textContent)label.textContent='沿用原输出 · '+e.message}
 }
}

let coverage=null,coverageToken=0,probeLocked=false,hoverTimer;
const probeFields=['px','py','pz'];
function resetCoverage(){
 ++coverageToken;clearTimeout(hoverTimer);coverage=null;probeLocked=false;
 $('probeRead').textContent='';$('coverageCsv').disabled=$('probeMove').disabled=true;
 for(const id of probeFields)$(id).value='';
 drawCoverage()
}
function drawCoverage(){
 const c=$('probeMap').getContext('2d');c.clearRect(0,0,504,336);
 if(!coverage)return;
 for(const [i,a]of coverage.cells.entries()){
 const v=a.levels[band];c.fillStyle=v===null?'#bcc6ca':'hsl('+Math.min(225,Math.max(5,225-(v+48)*220/60))+' 63% 48%)';
 c.fillRect(i%42*12,Math.floor(i/42)*12,12,12)
 }
 const p=coverage.probe,[x,y]=p.point;
 const project=q=>[504*(q[0]-.15)/(s.room.size[0]-.3),336*(1-(q[1]-.15)/(s.room.size[1]-.3))];
 for(const [pos,color] of [[selected().pos,'#ee7a20'],[s.receivers[$('rx').selectedIndex].pos,'#fff']]){
 c.beginPath();c.arc(...project(pos),7,0,Math.PI*2);c.fillStyle=color;c.fill();c.strokeStyle='#103347';c.stroke()
 }
 const [i,j]=project([x,y]);c.fillStyle='#132a38';c.fillRect(i-13,j-1,26,2);c.fillRect(i-1,j-13,2,26);
 $('probeRead').textContent=(probeLocked?'已锁定':'直达探针')+' · '+num(p.distance)+' m · '+num(p.delayMs)+' ms · 穿屏 '+p.hits+' 次\n相对级 '+p.levels.map(v=>num(v)).join(' / ')+' dB\n透射损失 '+p.loss.join(' / ')+' dB'+(p.inside?'\n位于隔断内，不能移动听点至此':'')+(p.status==='underflow'?'\n压力下溢':'')
}
async function queryCoverage(point,lock=false,move=false){
 if(!out||!analysed)return;
 clearTimeout(hoverTimer);const stamp=++coverageToken,rx=s.receivers[$('rx').selectedIndex];
 point=point||rx.pos.slice();
 const probe_only=coverage?.probe.point[2]===point[2];
 $('probeMove').disabled=$('coverageCsv').disabled=true;
 try{
 if(!point.every(Number.isFinite))throw Error('请填写完整坐标');
 const v=await api('/v1/coverage',{scene:out.input,source:analysed.source,receiver:rx.id,point,probe_only});
 if(stamp!==coverageToken)return;
 if(probe_only)v.cells=coverage.cells;
 coverage=v;probeLocked=lock;
 probeFields.forEach((id,i)=>$(id).value=+point[i].toFixed(6));drawCoverage();
 $('coverageCsv').disabled=false;$('probeMove').disabled=v.probe.inside;
 if(move&&!v.probe.inside){rx.pos=point.slice();selection=rx.id;controls();update()}
 }catch(e){if(stamp===coverageToken){coverage=null;drawCoverage();$('probeRead').textContent=e.message}}
}
function wireCoverage(){
 const canvas=$('probeMap'),at=e=>[.15+e.offsetX/canvas.clientWidth*(s.room.size[0]-.3),s.room.size[1]-.15-e.offsetY/canvas.clientHeight*(s.room.size[1]-.3),coverage?.probe.point[2]??s.receivers[$('rx').selectedIndex].pos[2]];
 $('beamPanel').ontoggle=()=>{if($('beamPanel').open&&!coverage)queryCoverage()};
 canvas.onpointermove=e=>{if(!probeLocked&&coverage){clearTimeout(hoverTimer);const p=at(e);hoverTimer=setTimeout(()=>queryCoverage(p),30)}};
 canvas.onclick=e=>queryCoverage(at(e),e.shiftKey,!e.shiftKey);
 $('probeHome').onclick=()=>queryCoverage();
 $('probeMove').onclick=()=>queryCoverage(coverage.probe.point,true,true);
 for(const id of probeFields)$(id).onchange=()=>queryCoverage(probeFields.map(k=>$(k).valueAsNumber),true);
 $('coverageCsv').onclick=()=>{
 const header='kind,x_m,y_m,z_m,db_125,db_1000,db_4000,tl_125,tl_1000,tl_4000,hits,distance_m,delay_ms,status';
 const lines=[coverage.probe,...coverage.cells].map((p,i)=>[i?'cell':'probe',...p.point,...p.levels,...p.loss,p.hits,p.distance,p.delayMs,p.status].join(','));
 download('RoomTone-coverage.csv',new Blob([[header,...lines,''].join('\r\n')],{type:'text/csv'}))
 }
}
