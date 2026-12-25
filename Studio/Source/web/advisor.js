'use strict';
const Advisor=(()=>{
 const card=$('advice'),target=card.querySelector('select')
 for(const k of ['控制混响','低频与听位'])target.add(new Option(k,k))
 const auto=document.createElement('div')
 auto.innerHTML='<div id="insights"></div><button id="explore" class="primary">试算改进方案</button>'
 card.append(auto)
 const d=document.createElement('dialog')
 d.id='alternatives'
 d.innerHTML='<div class="catalogHead"><div><h2>声学方案对照</h2><p id="method"></p></div><button id="leaveTrials">关闭</button></div><progress id="trialProgress"></progress><output id="trialState"></output><div class="wide"><table><thead><tr><th>改动与依据</th><th>目标值</th><th>相对基准</th><th>操作</th></tr></thead><tbody></tbody></table></div><pre id="trialDetail"></pre><p>仅在同一模型下比较。单音 SPL 采用已保存参考值，缺省为 1 m、85 dB 单音模拟，未作现场标定。C50 按当前收发对与响应模型计算。预测不能代替实测。</p><button id="stopTrials">停止试算</button> <button id="trialExport">导出比较数据</button>'
 document.body.append(d)
 const bodies=d.querySelector('tbody')
 const n=(v,unit='')=>Number.isFinite(v)?v.toFixed(2)+unit:'不可用'
 const methods=[
  ['三个频带的平均覆盖差','dB',-1,'各带正能量格点 P90 与 P10 之差再平均，越小越均匀。'],
  ['当前收发对 C50','dB',1,'提高 50 ms 内早到声相对晚声的能量。若时窗内没有晚声则改用 1 kHz 直达/反射比。'],
  ['多点三带最弱 SPL','dB SPL',1,'按当前相位和相关系数预测，取所有听点三频带的最低值，越高越好。'],
  ['中频混响偏差','s',-1,'按 1 kHz Eyring 估算距自设目标的绝对差，越小越好。'],
  ['首听点低频起伏','dB',-1,'比较首听点 20–200 Hz 单音预测最大值与最小值，步长 10 Hz。']
 ]
 const goalTime=document.createElement('label')
 goalTime.innerHTML='目标 RT60 / s <input id="targetTime" type="number" min=".1" max="8" step=".05" value=".5">'
 target.after(goalTime);goalTime.hidden=true
 let generation=0,jobId=null,record=null
 let chartKey,dist
 const stats=CoverageStats.forScene
 function summary(){
  goalTime.hidden=target.selectedIndex!==3
  $('explore').disabled=!out
  if(!out){chartKey=null;$('insights').textContent='';return}
  if(chartKey!==out){chartKey=out;dist=stats(out)}
  const a=analysed,rt=a?.rt60_s
  const strongest=a?.modes.filter(m=>m.hz<=200).sort((x,y)=>Math.abs(y.coupling)-Math.abs(x.coupling))[0]
  const width=dist.indexOf(Math.max(...dist.filter(Number.isFinite)))
  const hits=out.pairs.filter(p=>p.direct.hits>0).length
  const items=['125 Hz / 1 kHz / 4 kHz · 覆盖差 '+dist.map(v=>n(v)).join(' / ')+' dB',
   width>=0?'差异最大在 '+freq[width]+'。'+(hits?hits+' 条直达路径穿过障碍，先核对遮挡。':'可调整声源位置，比较听音区均匀度。'):'可用格点不足。']
  if(rt)items.push('RT60 估算 '+rt.map(v=>n(v)).join(' / ')+' s。'+(rt[1]>+$('targetTime').value&&target.selectedIndex===3?'可尝试增加吸声。':''))
  if(strongest)items.push('低频关注 '+n(strongest.hz,' Hz')+' · '+strongest.type+'。按矩形模态耦合排序，建议移动听点复核，不能据此断定出现峰值。')
  if(a?.ir?.metrics)items.push('当前收发对 C50 '+n(a.ir.metrics.c50,' dB')+'，D50 '+(a.ir.metrics.d50==null?'不可用':n(a.ir.metrics.d50*100,'%'))+'。')
  $('insights').replaceChildren(...items.map(t=>{const p=document.createElement('p');p.textContent=t;return p}))
 }
 target.addEventListener('change',summary);$('targetTime').onchange=summary
 const old=window.refreshAdvice
 window.refreshAdvice=()=>{old();summary()}
 window.addEventListener('studio-analyzed',summary)
 $('tier').addEventListener('change',summary)
 function stop(){
  generation++
  if(jobId!=null)cancel(jobId)
  jobId=null
 }
 function check(t){if(generation!==t)throw Error('已停止试算')}
 async function compute(input,t,grid){
  let j=await api('/v1/jobs',input)
  if(generation!==t){cancel(j.id);check(t)}
  jobId=j.id
  while(['queued','running'].includes(j.state)){
   await new Promise(resolve=>setTimeout(resolve,16));check(t)
   j=await api('/v1/jobs/'+j.id);check(t)
  }
  if(j.state!=='done')throw Error(j.error||j.state)
  const r=await api('/v1/jobs/'+j.id+'/result',undefined,grid?{}:undefined)
  check(t);jobId=null;return r
 }
 const drive=(a,m)=>m.tones?.drives?.find(x=>x.id===a.id)||{id:a.id,axis:0,elevation:0,spl:85,m:1,phase:0,delay:0,invert:false,origin:'模拟',condition:'单音',scene_trim:false}
 async function measure(frame,plan,t){
  const scene=Coupling.compile(frame.scene,frame.project),i=plan.i
  if(i===2||i===4){
   const drives=scene.sources.map(a=>drive(a,frame.project))
   const z=frame.project.tones?.z??scene.receivers[0].pos[2]
   const tones_v1={scene,drives,rho:frame.project.tones?.rho??1,z,n:32,history:[]}
   const ans=await compute({tones_v1},t,false)
   const rows=ans.rows.slice(0,scene.receivers.length)
   const bands=rows.map(row=>row.bands.map(a=>a.z))
   const lows=rows[0].sweep.filter(v=>v[0]>=20&&v[0]<=200).map(v=>v[1])
   const numbers=i===2?bands.flat():lows
   if(!numbers.length||!numbers.every(Number.isFinite))throw Error('存在零能量或无效读数，无法排名')
   return {value:i===2?Math.min(...numbers):Math.max(...numbers)-Math.min(...numbers),bands,delta:rows.map(r=>r.bands.map(a=>a.delta)),low:lows,rho:tones_v1.rho}
  }
  if(i===3||i===1){
   const model=structuredClone(scene)
   const physics=i===1&&plan.response==='mixed'?responseOptions(model):{}
   const r=await api('/v1/analyze',{...physics,scene:model,source:plan.sid,receiver:plan.rid,fast:false})
   check(t)
   const c50=r.ir?.metrics?.c50,rt=r.rt60_s
   if(i===3)return {value:Number.isFinite(rt?.[1])?Math.abs(rt[1]-plan.time):null,rt,c50}
   if(plan.useC50===undefined)plan.useC50=Number.isFinite(c50)
   if(plan.useC50)return {value:c50,c50,rt}
   const a=await compute(scene,t,true),pair=a.pairs.find(v=>v.source===plan.sid&&v.receiver===plan.rid)
   return {value:db(pair.contribution.direct[1]/pair.contribution.early[1]),rt,ratio:true}
  }
  const r=await compute(scene,t,true),spans=stats(r)
  return {value:spans.every(Number.isFinite)?spans.reduce((a,b)=>a+b,0)/3:null,spans,points:r.receivers.map(v=>v.total.map(db))}
 }
 function choices(frame,plan){
  const set=[],{scene,project}=frame,size=scene.room.size,src=scene.sources.find(o=>o.id===plan.sid)
  const receiver=plan.i===4?scene.receivers[0]:scene.receivers.find(o=>o.id===plan.rid)
  const add=(title,reason,change)=>set.push({title,reason,change})
  if([0,1,2,4].includes(plan.i)){
   for(const sign of [-1,1])for(const axis of [0,1]){
    const v=+(src.pos[axis]+sign*Math.min(.35,size[axis]*.055)).toFixed(3)
    if(v>=.15&&v<=size[axis]-.15)add(src.id+' '+abc[axis]+' 改为 '+v+' m','改变直达距离与反射路径',f=>f.scene.sources.find(o=>o.id===src.id).pos[axis]=v)
   }
   if(plan.i!==0)for(const sign of [-1,1]){
    const v=+(receiver.pos[1]+sign*.23).toFixed(3)
    if(v>=.15&&v<=size[1]-.15)add(receiver.id+' Y 改为 '+v+' m','检查局部相消与听位敏感性',f=>f.scene.receivers.find(o=>o.id===receiver.id).pos[1]=v)
   }
   if(src.device.pattern!=='omni'&&plan.i<3)for(const delta of [-12,12]){
    const angle=(src.device.yaw+delta+360)%360
    add(src.id+' 偏航改为 '+angle+'°','改变指向覆盖',f=>f.scene.sources.find(v=>v.id===src.id).device.yaw=angle)
   }
  }
  if([0,1,3].includes(plan.i)){
   const [w,d,h]=size
   for(const [axis,area] of [[0,.18],[1,.32],[2,.5]]){
    const l=axis===2?w:w*.9,span=axis===2?d:h
    const dims=axis===2?[l*Math.sqrt(area),span*Math.sqrt(area),.05]:[l*Math.sqrt(area),.06,span*Math.sqrt(area)]
    const pos=axis===2?[w/2,d/2,h-.025]:[w/2,axis===1?.03:d-.03,h/2]
    const kind=axis===2?'ceiling':'finish'
    const name=['后墙','前墙','顶面'][axis]
    add(name+'加 '+n(dims[0]*dims[axis===2?1:2],' m²')+' 吸声面','α 取 0.22 / 0.70 / 0.82，替换对应反射点',f=>{
     const obj=Coupling.part(kind,nextId('V'),pos,dims)
     obj.binding.alpha=[.22,.70,.82];obj.name=name+'试算吸声面';f.project.furniture.push(obj)
    })
   }
   if(plan.i===3)add('减少现有软装吸声','将当前陈设的吸声投影切回仅视觉，保留原有手动贴片',f=>{
    for(const o of f.project.furniture)if(o.binding&&['floor','wall','ceiling'].includes(o.binding.role))o.binding.role='visual'
   })
  }
  if((plan.i===2||plan.i===4)&&scene.sources.filter(o=>!project.muted.includes(o.id)).length>1){
   const other=scene.sources.find(o=>o.id!==src.id&&!project.muted.includes(o.id))
   for(const test of ['反转极性','延时增加 0.5 ms']){
    add(other.id+' '+test,'检查相干干涉，只修改 SPL 面板参数',f=>{
     const m=f.project
     m.tones??={rho:1,z:receiver.pos[2],point:0,band:1,bank:{},log:[],drives:[]}
     m.tones.drives=f.scene.sources.map(a=>drive(a,m))
     const item=m.tones.drives.find(v=>v.id===other.id)
     if(test==='反转极性')item.invert=!item.invert;else item.delay+=.5
    })
   }
  }
  return set
 }
 function inspect(row){
  const m=row.metrics
  $('trialDetail').textContent=row.title+'\n'+row.reason+'\n'+(m.spans?'三频带覆盖差 '+m.spans.map(v=>n(v)).join(' / ')+' dB':'')+(m.rt?'RT60 '+m.rt.map(v=>n(v)).join(' / ')+' s  ·  C50 '+n(m.c50,' dB'):'')+(m.bands?'单音相关系数 '+m.rho+'\n'+m.bands.slice(0,12).map((a,i)=>'听点 '+(i+1)+'   '+a.map(v=>n(v)).join(' / ')+' dB SPL').join('\n'):'')
 }
 async function run(){
  if(!out)return
  const i=target.selectedIndex,time=+$('targetTime').value
  if(i===3&&(!$('targetTime').checkValidity()||!time))return err('RT60 目标须为 0.1 至 8 秒，步进 0.05 秒')
  stop();const token=generation
  const base=capture(),stamp=editNumber
  const plan={i,time,sid:sourceId,rid:$('rx').value,response:$('transportMode').value,grid:structuredClone(s.grid),algorithms:s.algorithms.slice(),bands_Hz:Coupling.bands.slice(),assumptions:docState.tones?'工程内参考值，未启用的声源不参与':'默认 85 dB / 1 m，ρ = 1，不叠加场景增益'}
  if(i===1&&plan.response==='mixed')plan.parameters=structuredClone(docState.response)
  const [name,unit,sign,desc]=methods[i]
  const trials=[{title:'当前工程',reason:'相同引擎和工况',change:()=>{}},...choices(base,plan)]
  const result=[]
  $('method').textContent=name+' · '+desc
  $('trialState').textContent='准备计算'
  $('trialDetail').textContent='';$('trialExport').disabled=true;$('stopTrials').disabled=false
  bodies.replaceChildren();d.showModal()
  const bar=$('trialProgress');bar.max=trials.length;bar.value=0
  record=null
  try{
   for(const [idx,test] of trials.entries()){
    check(token)
    const f={scene:structuredClone(base.scene),project:copyMeta(base.project)}
    const item={title:test.title,reason:test.reason}
    $('trialState').textContent='试算 '+(idx+1)+' / '+trials.length+' · '+item.title
    try{
     test.change(f);item.metrics=await measure(f,plan,token);check(token)
     if(!Number.isFinite(item.metrics.value))throw Error('本模型的有效读数不足')
     if(idx===0&&item.metrics.ratio)$('method').textContent='当前时窗 C50 无效。改比较 1 kHz 直达声与反射声能量比，越高越好。'
     item.delta=idx?item.metrics.value-result[0].metrics.value:0
     item.better=item.delta*sign>1e-6
    }catch(e){check(token);item.error=e.message;if(!idx)throw e}
    result.push(item);bar.value=idx+1
    const tr=bodies.insertRow(),head=tr.insertCell()
    const btn=document.createElement('button');btn.textContent=item.title;btn.disabled=!!item.error;btn.onclick=()=>inspect(item);head.append(btn)
    head.append(document.createElement('br'),document.createTextNode(item.reason))
    tr.insertCell().textContent=item.error||n(item.metrics.value,' '+unit)
    tr.insertCell().textContent=idx&&!item.error?(item.delta>0?'+':'')+n(item.delta):'—'
    const action=tr.insertCell()
    if(idx&&!item.error){
     const apply=document.createElement('button');apply.textContent='应用并复算'
     apply.onclick=async()=>{
      if(stamp!==editNumber||!out){$('trialState').textContent='工程已改变，请重新试算';return}
      if(!item.better&&!confirm('此方案未改善当前目标，仍要应用？'))return
      stop();d.close();s=f.scene;docState=f.project
      const changedSource=f.scene.sources.find(v=>v.id===plan.sid)
      if(changedSource&&changedSource.device.yaw!==base.scene.sources.find(v=>v.id===plan.sid)?.device.yaw&&docState.evidence?.['d_'+plan.sid])docState.evidence['d_'+plan.sid].status='未核验'
      controls();update()
      const ref=editNumber
      await solve()
      if(ref!==editNumber||!out)return
      $('advice').open=true
      const note=$('advice').querySelector('small'),post=generation
      try{
       const v=await measure(capture(),plan,post)
       check(post)
       if(ref!==editNumber||!out)return
       const diff=Math.abs(v.value-item.metrics.value)
       if(!Number.isFinite(v.value)||diff>1e-6)throw Error('实际复算与试算值不同，需复核')
       note.textContent+=' 已应用 '+item.title+'。复算 '+n(v.value,' '+unit)+'，目标变化 '+n(item.delta,' '+unit)+'，可撤销。'
      }catch(e){if(ref===editNumber&&out)note.textContent+=' 复核未完成 · '+e.message}
     }
     action.append(apply)
    }
   }
   const best=result.filter(v=>v.better).sort((a,b)=>(b.delta-a.delta)*sign)[0]
   if(best)bodies.rows[result.indexOf(best)].className='best'
   $('trialState').textContent=best?'本轮最优 · '+best.title+'，改善 '+n(Math.abs(best.delta),' '+unit):'在本轮有效方案中未发现改善。建议调整目标或检查输入。'
   inspect(best||result[0])
   const fingerprint=await checksum(Coupling.compile(base.scene,base.project))
   check(token)
   record={schema:'studio.trials/1',studio:'1.0.5.1',engine:out.engine,scene_sha256:fingerprint,goal:result[0].metrics.ratio?'1 kHz 直达声与反射声能量比':name,method:$('method').textContent,unit,plan,scope:'同条件模拟，非实测',result}
   $('trialExport').disabled=false
  }catch(e){if(token===generation)$('trialState').textContent='未完成 · '+e.message}
  finally{if(token===generation)$('stopTrials').disabled=true}
 }
 $('explore').onclick=run
 $('stopTrials').onclick=()=>{stop();$('trialState').textContent='已停止，已计算的行仍可查看';$('stopTrials').disabled=true}
 $('leaveTrials').onclick=()=>d.close()
 $('trialExport').onclick=()=>{if(record)save('RoomTone-trials',record)}
 d.onclose=stop
 window.addEventListener('roomtone-edit',()=>{stop();if(d.open)d.close()})
 return {summary,run}
})()
