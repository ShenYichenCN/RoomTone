'use strict';
;(()=>{
const el=t=>document.createElement(t), open=el('button'),box=el('dialog')
const hz=[125,1000,4000],fmt=x=>x==null?'—':x.toFixed(2)
const get=x=>box.querySelector('#t'+x)
open.id='openLevels';open.textContent='干涉与 SPL';open.disabled=true
document.querySelector('.product').after(open)
document.body.append(box)
box.className='lab'
box.setAttribute('aria-label','多声源和空间声压工作台')
box.innerHTML='<nav><button id="tx">← 返回场景</button><div><b>空间声压</b> <small>模拟预测</small></div><a href="#tf">声源</a><a href="#tr">监测</a><a href="#tsweep">扫频</a><a href="#trecord">录音</a><button id="texport" disabled>导出分析</button></nav><div class="labBody"><div class="labSide"><form id="tf"></form></div><div class="labMain"><div id="ts" role="status"></div><div id="tr"></div><details id="trecord"></details></div></div>'
const panel=el('div');panel.id='pressurePreview'
panel.innerHTML='<div class="title"><b>空间 SPL</b><small>模拟预测</small></div><output></output><button>打开声压监测</button>'
$('results').after(panel)
const preview=panel.querySelector('output')
const show=(txt)=>get('s').textContent=txt
const frozen=()=>JSON.stringify([s,docState.muted,docState.tones?.drives,docState.tones?.rho,docState.tones?.z])
let seq=0,id,rows,stamp,point,band,bank,opts,committed,timer,pending,monitor,background=0,prevKey,displayed
function stop(){seq++;clearTimeout(timer);if(id)cancel(id);id=null}
function stale(){
  stop();rows=null;get('r').replaceChildren();get('export').disabled=true
  monitor.resetSpatial();show('参数已变更，请重新分析')
}
const pathKey=(scene,point,band,z)=>{
  const receiver=scene.receivers[point]
  return JSON.stringify(receiver?['seat',receiver.id,band,receiver.pos]:['xy',point-scene.receivers.length,band,z,scene.room.size])
}
function previewAt(){
  if(!s)return
  open.disabled=false
  const current=frozen(),k=s.receivers.findIndex(x=>x.id===$('rx').value)
  if(current===prevKey&&displayed?.[k]){
    const r=displayed[k].bands[+document.querySelector('#bands [aria-pressed=true]').dataset.i]
    preview.textContent=$('rx').value+'  ·  '+fmt(r.z)+' dB(Z)  ·  '+document.querySelector('#bands [aria-pressed=true]').textContent
  }else preview.textContent=docState.tones?'场景已变更或刚载入，请重新分析':'设置参考声级，比较单源与合成结果'
  if(!box.open&&docState.tones?.live&&current!==prevKey){
    clearTimeout(background);background=setTimeout(()=>refreshPreview(current),550)
  }
}
async function refreshPreview(snapshot){
  if(!s||box.open||snapshot!==frozen())return
  const t=docState.tones
  try{
    const scene=effective(),drives=scene.sources.map(a=>t.drives.find(x=>x.id===a.id))
    if(drives.includes(undefined))throw Error('新增声源需设置参考条件')
    let j=await api('/v1/jobs',{tones_v1:{scene,drives,rho:t.rho,z:t.z,n:32,history:[]}})
    if(snapshot!==frozen()||box.open)return cancel(j.id)
    preview.textContent='正在更新声压…'
    while(j.state==='queued'||j.state==='running'){
      if(snapshot!==frozen()||box.open)return cancel(j.id)
      await new Promise(r=>setTimeout(r,60));j=await api('/v1/jobs/'+j.id)
    }
    if(j.state!=='done')throw Error(j.error||j.state)
    const value=await api('/v1/jobs/'+j.id+'/result')
    if(snapshot===frozen()&&!box.open){displayed=value.rows;prevKey=snapshot;previewAt()}
  }catch(e){if(snapshot===frozen())preview.textContent=e.message}
}
window.addEventListener('roomtone-edit',()=>{if(box.open&&committed!==frozen()){stale();show('场景已切换，请返回并重新打开分析')}previewAt()})
$('rx').addEventListener('change',previewAt);$('bands').addEventListener('click',previewAt)
$('object').addEventListener('change',previewAt)
panel.querySelector('button').onclick=()=>{open.click();point=Math.max(0,s.receivers.findIndex(a=>a.id===$('rx').value));band=+document.querySelector('#bands [aria-pressed=true]').dataset.i;get('f').requestSubmit()}
get('x').onclick=()=>{stop();box.close()}
box.addEventListener('close',()=>{if(!box.open){stop();monitor.reset();previewAt()}})
box.addEventListener('keydown',e=>{if(e.ctrlKey&&['z','y'].includes(e.key.toLowerCase()))e.stopPropagation()})
box.querySelectorAll('nav a').forEach(a=>a.onclick=e=>{
  e.preventDefault()
  const dest=box.querySelector(a.getAttribute('href'))
  if(!dest||dest===get('r')&&!rows){show('请先分析声场');get('s').scrollIntoView({block:'nearest'});return}
  if(dest===get('record'))dest.open=true
  dest.scrollIntoView({block:'start'})
})
function schedule(){
  stale()
  if(get('live').checked)timer=setTimeout(()=>{if(get('f').checkValidity())get('f').requestSubmit()},550)
}
const sources=['模拟','理论','厂家','现场导入','校准实测']
function sourceEditor(a,d){
  const card=el('div')
  card.className='drive'
  card.innerHTML='<strong></strong><small></small><div class="refFields"></div><p></p><div class="refMore"></div><label class="upload">参考数据 JSON<input type="file" accept=".json"></label><output></output>'
  const info=card.querySelector('output'),details=card.querySelector('.refMore')
  card.querySelector('strong').textContent=a.id+'  '+(docState.names[a.id]||'')+(docState.muted.includes(a.id)?' · 已静音':'')
  card.querySelector('small').textContent=a.pos.map(fmt).join('  /  ')+' m  ·  '+a.device.yaw+'°'
  let profile=d?.profile??null,version=0
  const file=card.querySelector('input[type=file]')
  const clean=el('input');clean.type='button';clean.value='使用场景频响'
  const input=(name,label,v,where=card.querySelector('.refFields'))=>{
    const wrap=el('label'),i=el('input');wrap.textContent=label
    i.type=name==='condition'?'text':name==='invert'?'checkbox':'number';i.name=name
    if(i.type==='checkbox')i.checked=!!d?.[name]
    else {i.step='any';i.value=d?.[name]??v;i.required=!['watts','ref_hz'].includes(name)}
    wrap.append(i);where.append(wrap);return i
  }
  const spl=input('spl','参考 dB SPL',85),m=input('m','距离 m',1)
  const phase=input('phase','相位 °',0),delay=input('delay','延时 ms',0),inv=input('invert','反极性',false)
  const origin=el('select');origin.setAttribute('aria-label','参考来源')
  sources.forEach(o=>origin.add(new Option(o,o)));origin.value=d?.origin||'模拟'
  card.querySelector('.refFields').append(origin)
  const ref=input('ref_hz','参考 Hz','',details),axis=input('axis','相对方位 °',0,details),elev=input('elevation','仰角 °',0,details)
  const watts=input('watts','功率 W','',details),condition=input('condition','参考工况','单音',details)
  condition.maxLength=200;watts.placeholder='仅 1 W 灵敏度';ref.placeholder='三带基准'
  const updateInfo=()=>{
    info.textContent=profile?profile.hz?.length+' 频点 · '+profile.angles_deg?.length+' 方向 · '+profile.attribution:'采用场景频响与指向性'
    clean.hidden=!profile;ref.required=!!profile
  }
  const trim=el('label'),use=el('input')
  use.type='checkbox';use.checked=d?.scene_trim??false
  trim.append(use,document.createTextNode('叠加场景增益 '+fmt(a.level_db)+' dB'))
  card.append(clean,trim);updateInfo()
  if(docState.muted.includes(a.id))card.querySelectorAll('input,select').forEach(x=>x.disabled=true)
  clean.onclick=()=>{version++;profile=null;file.value='';updateInfo();schedule()}
  file.onchange=async()=>{
    const f=file.files[0],v=++version
    if(!f)return
    try{
      if(f.size>524288)throw Error('单份参考文件限 512 KiB')
      const data=JSON.parse((await f.text()).replace(/^\uFEFF/,''))
      if(v!==version||!card.isConnected||!box.open)return
      const {origin:o,condition:c,axis:y,elevation:e=0,hz:h,spl:l,m:r,profile:p}=data
      if(!sources.includes(o)||typeof c!=='string'||!c.trim()||![y,e,h,l,r].every(Number.isFinite)||h<20||h>4000||l<0||l>160||r<.7||r>100||Math.abs(y)>180||Math.abs(e)>90||p&&p.schema!=='roomtone.polar/1')throw Error('请检查参考文件的来源、工况、角度、频率、声级与距离')
      profile=p??null;ref.value=h;spl.value=l;m.value=r;axis.value=y;elev.value=e;origin.value=o;condition.value=c;watts.value=''
      updateInfo();schedule();show('已载入 '+h+' Hz · '+c+' · 分析时校验')
    }catch(e){if(v===version)show(e.message)}
    finally{file.value=''}
  }
  card.readDrive=()=>({id:a.id,scene_trim:use.checked,origin:origin.value,condition:condition.value,profile,ref_hz:ref.value?+ref.value:null,spl:+spl.value,m:+m.value,axis:+axis.value,elevation:+elev.value,phase:+phase.value,delay:+delay.value,invert:inv.checked,watts:watts.value?+watts.value:null})
  return card
}
function init(){
  stop();point=0;band=1;bank={};rows=null;pending=null
  committed=frozen()
  const t=docState.tones
  if(t){
    bank=structuredClone(t.bank||{})
    if(t.key&&Array.isArray(t.log)&&t.log.length&&!bank[t.key]){
      const prior=JSON.stringify([t.point,t.band,t.z,s.room.size,s.receivers[t.point]?.pos])
      bank[prior===t.key?pathKey(s,t.point,t.band,t.z):t.key]=t.log
    }
    if(t.point>=0&&t.point<s.receivers.length+1024)point=t.point
    if(t.site?.id)point=Math.max(0,s.receivers.findIndex(x=>x.id===t.site.id))
    if(Number.isInteger(t.site?.cell)&&t.site.cell>=0&&t.site.cell<1024)point=s.receivers.length+t.site.cell
    if([0,1,2].includes(t.band))band=t.band
  }
  get('r').replaceChildren();get('export').disabled=true;monitor.reset()
  const f=get('f')
  f.innerHTML='<div class="solveBar"><button>分析声场</button><button type="button" id="tc">取消</button><label><input type="checkbox" id="tlive"> 联动重算</label></div><div class="params"><label>相关系数 ρ<input id="tp" type="number" required min="0" max="1" step="any"></label><label>切片高度 m<input id="th" type="number" required step="any" min="0"></label></div><p>0 独立 · 1 相干 · 中间值为公共信号占比。使用场景中的位置、朝向与静音状态。</p><div id="tlist"></div><p>自由场单音参考替代场景相对增益。参考 Hz 留空时按原三带偏移。仅在已知 1 W 灵敏度、线性工作条件下填写功率。</p><label><input type="checkbox" id="topt"> 多听点优化</label><select id="tgoal" aria-label="优化目标"><option value="minimum">提升最低声级</option><option value="uniformity">减小听点间最大差值</option></select>'
  for(const a of s.sources)get('list').append(sourceEditor(a,t?.drives?.find(x=>x.id===a.id)))
  get('p').value=t?.rho??1;get('h').value=t?.z??s.receivers[0]?.pos[2]??1
  get('live').checked=t?.live??false;get('goal').value=t?.objective||'minimum'
  get('c').onclick=()=>{stop();show('已取消')}
  f.oninput=e=>{if(e.target.type!=='file')schedule()}
  show('设置参考条件后分析 · '+s.sources.length+' 个声源 / '+s.receivers.length+' 个听点')
  if(!box.open)box.showModal()
  box.scrollTop=0;box.querySelectorAll('.labMain,.labSide').forEach(a=>a.scrollTop=0)
}
open.onclick=init
function options(){
  const drives=Array.from(get('list').children,x=>x.readDrive())
  return {rho:+get('p').value,z:+get('h').value,drives,live:get('live').checked,objective:get('goal').value}
}
function active(scene,params){return scene.sources.map(v=>params.drives.find(a=>v.id===a.id))}
function saveMonitor(key,log){
  if(log.length)bank[key]=structuredClone(log);else delete bank[key]
  const site=point<s.receivers.length?{id:s.receivers[point].id}:{cell:point-s.receivers.length}
  const state={...opts,site,point,band,key,log:structuredClone(log),bank:structuredClone(bank)}
  if(JSON.stringify(state)!==JSON.stringify(docState.tones)){
    docState.tones=state;changed();queueDraft()
  }
  prevKey=committed=frozen();displayed=rows;previewAt()
}
get('f').addEventListener('invalid',e=>show('参数越界或缺失 · '+(e.target.parentElement.textContent||e.target.name)),true)
get('f').onsubmit=async e=>{
  e.preventDefault();stop();const token=seq,change=pending;pending=null
  if(committed!==frozen()){show('场景已切换，请返回并重新打开分析');return}
  try{
    const scene=effective(),params=options()
    const key=pathKey(scene,point,band,params.z)
    const log=change?.log??bank[key]??[]
    const from=change?.from??1,to=change?.to??log.length
    if(Object.entries(bank).reduce((sum,[k,v])=>sum+(k===key?0:v.length),log.length)>32000)throw Error('总记录上限为 32000 段，请先导出分析并清空部分记录')
    const request={rho:params.rho,z:params.z,objective:params.objective,optimize:get('opt').checked,scene,drives:active(scene,params),n:32,history:log.slice(from-1,to)}
    stamp=revision;show('正在提交…')
    const start=performance.now()
    let j=await api('/v1/jobs',{tones_v1:request})
    if(token!==seq)return cancel(j.id)
    id=j.id
    while(['queued','running'].includes(j.state)){
      show('分析中 '+j.done+' / '+j.total)
      await new Promise(r=>setTimeout(r,40));if(token!==seq)return
      j=await api('/v1/jobs/'+j.id)
    }
    if(token!==seq)return
    id=null;if(j.state!=='done')throw Error(j.error||j.state)
    const result=await api('/v1/jobs/'+j.id+'/result')
    if(token!==seq||stamp!==revision||committed!==frozen()||!box.open)return
    opts=params;rows=result.rows
    if(rows[point]?.invalid||!rows[point]){point=0;show('原探针已无效，改用首个听点');get('f').requestSubmit();return}
    saveMonitor(pathKey(scene,point,band,params.z),key===pathKey(scene,point,band,params.z)?log:[])
    show('模拟工况 Leq(Z) '+fmt(result.leq)+' dB · '+result.envelopes.length+' / '+log.length+' 段 · '+(j.cache_hit?'已复用 · ':'')+Math.round(performance.now()-start)+' ms')
    get('export').disabled=false
    get('export').onclick=()=>{
      const selected=pathKey(scene,point,band,params.z)
      const same=selected===key
      const input=same?request:{...request,history:[]}
      const answer=same?result:{...result,envelopes:[],leq:null}
      save('RoomTone-SPL',{schema:'roomtone.study/1',request:input,result:answer,point,band})
    }
    render(scene,result,log,from,to)
    if(matchMedia('(max-width:900px)').matches&&!change)get('s').scrollIntoView({block:'start'})
  }catch(err){if(token===seq)show(err.message)}
}
function render(scene,result,log,from,to){
  const tr=get('r')
  tr.innerHTML='<div id="tplan"></div><div class="cluster"><select id="tb" aria-label="监测频带"><option>125 Hz</option><option>1000 Hz</option><option>4000 Hz</option></select><select id="tl" aria-label="监测听点"></select><select id="tlayer" aria-label="声场图层"><option>合成 SPL</option><option>增强 / 抵消 Δ dB</option></select></div><div id="tmetrics"></div><div class="fieldView"><div><canvas id="tm" width="640" height="512" aria-label="点击 XY 声场选择探针"></canvas><div class="levelScale"><span></span><i></i><span></span></div><small>点击取样 · +Y 向下 · 灰色为隔断 · 黑色为零能量或无基准</small></div><pre id="td"></pre></div><p id="tadvice"></p><div class="historyBar"><label>工况秒数<input id="tt" type="number" value="1" min="0.001" max="86400" step="any"></label><button id="ta">追加当前点并重算</button><button id="tw">清空记录</button></div><div id="tv"></div><div id="tinterval"></div><section id="tsweep"></section><details><summary>来源和模型条件</summary><p id="tmeta"></p></details>'
  const rs=scene.receivers,n=rs.length,layer=get('layer'),cv=get('m')
  rs.forEach((r,i)=>get('l').add(new Option(r.id,i)))
  get('l').add(new Option('空间探针',-1))
  scene.sources.forEach(a=>layer.add(new Option(a.id)))
  get('b').selectedIndex=band
  get('meta').textContent='预测 · 声压参考 20 µPa · 距离下限 0.7 m · 全指向探针 · '+scene.algorithms.join(' / ')+' · '+fmt(result.environment.speed_m_s)+' m/s\n'+result.inputs.map(([id,o,c])=>id+'  '+o+'  '+c).join('\n')+'\n三带幅值插值，反射按实数系数。峰值仅适用于确定相位的单音，独立或部分相关多源不估算峰值。'
  if(result.optimization){
    const {before,after,trials,settings,spread_before,spread_after}=result.optimization,summary=el('pre')
    const improved=before.some((v,i)=>v!==after[i])
    const level=z=>z===-300?'零能量':fmt(z)
    summary.textContent=get('goal').selectedOptions[0].text+' · '+trials+' 次试算 · 局部搜索\n'+(improved?
      '各听点三个测试频点下降不超过 1 dB，请另查其他频率。\n'+settings.map(([id,pos,yaw,delay,inv])=>id+'  XYZ '+pos.map(fmt).join(' / ')+' m   '+fmt(yaw)+'°   '+fmt(delay)+' ms   '+(inv?'反向':'正向')).join('\n')+'\n'+rs.map((r,k)=>r.id+'  '+hz.map((h,i)=>h+' Hz '+[before,after].map(a=>level(a[k*3+i])).join(' → ')).join('   ')).join('\n')+(before.includes(-300)?'':'\n听点最大差值 '+fmt(Math.max(...spread_before))+' → '+fmt(Math.max(...spread_after))+' dB'):'未找到满足限制的改进。')
    get('plan').append(summary)
    if(improved){
      const apply=el('button')
      apply.id='tapply';apply.textContent='应用并复算 · 可撤销'
      apply.onclick=()=>{
        if(stamp!==revision||committed!==frozen())return stale()
        const frame=capture()
        for(const [id,pos,yaw,delay,inv] of settings){
          const a=frame.scene.sources.find(a=>a.id===id)
          a.pos=pos.slice();a.device.yaw=yaw
          Object.assign(frame.project.tones.drives.find(x=>x.id===id),{delay,invert:inv})
        }
        past.push(capture());if(past.length>50)past.shift();future=[];applyFrame(frame)
        init();get('f').requestSubmit()
      }
      get('plan').append(apply)
    }
  }
  let subset=log.slice(from-1,to)
  const drawHistory=()=>{
    const target=get('v');target.replaceChildren();get('interval').replaceChildren()
    if(!log.length)return
    get('interval').innerHTML='统计段号 <input id="tfrom" aria-label="起始段" type="number" min="1"> 至 <input id="tto" aria-label="结束段" type="number"><button id="trecalc">重算区间</button>'
    get('from').value=from;get('to').value=to
    get('recalc').onclick=()=>{
      const a=+get('from').value,b=+get('to').value
      if(Number.isInteger(a)&&Number.isInteger(b)&&a>=1&&b>=a&&b<=log.length)submit(log,a,b)
      else show('请选择有效段号')
    }
    const values=subset.map(v=>v[1]),lo=Math.min(...values),hi=Math.max(...values)
    const end=result.envelopes.at(-1)
    target.textContent='分段 Lmin / Lmax '+fmt(lo)+' / '+fmt(hi)+' dB · Leq(Z) '+fmt(result.leq)+' dB · 稳态起始，末端 F '+fmt(end[1])+' / S '+fmt(end[2])+' dB · 0–'+fmt(end[0])+' s'
    const chart=el('canvas');chart.width=820;chart.height=120;target.append(chart)
    const g=chart.getContext('2d')
    let x=0;g.strokeStyle='#66e4cc';g.lineWidth=2;g.beginPath()
    values.forEach((z,j)=>{const y=115-110*(z-lo+1)/(hi-lo+2);g.lineTo(x,y);x=820*result.envelopes[j][0]/end[0];g.lineTo(x,y)});g.stroke()
    const list=el('details'),heading=el('summary');heading.textContent='查看各段时长与声级';list.append(heading)
    const text=el('pre');text.textContent=subset.map(([t,l],i)=>(from+i)+'  '+t+' s   '+fmt(l)+' dB(Z)').join('\n');list.append(text);target.append(list)
  }
  const submit=(next,a=1,b=next.length)=>{pending={log:next,from:a,to:b};get('f').requestSubmit()}
  get('a').onclick=()=>{
    const z=rows[point].bands[band].z,t=+get('t').value
    if(z==null||t<.001||t>86400||log.length>=4096)return show('需要有限声级、0.001–86400 秒和少于 4096 段记录')
    submit([...log,[t,z]])
  }
  get('w').onclick=()=>submit([])
  const curves=sweep(get('sweep'),scene)
  function draw(){
    get('l').value=point<n?point:-1
    const g=cv.getContext('2d'),k=layer.selectedIndex
    const scale=tr.querySelector('.levelScale')
    scale.firstElementChild.textContent=k===1?'−10':'45'
    scale.lastElementChild.textContent=k===1?'+10 dB':'105 dB(Z)'
    scale.classList.toggle('difference',k===1)
    rows.slice(n).forEach((r,j)=>{
      const b=r.bands[band],z=!b?null:k===0?b.z:k===1?b.delta:b.parts[k-2][0]
      const w=k===1?(z+10)/20:(z-45)/60
      g.fillStyle=!b?'#69778a':z==null?'#03070a':'hsl('+Math.max(0,Math.min(240,240*(1-w)))+' 73% 48%)'
      g.fillRect(j%32*20,Math.floor(j/32)*16,20,16)
    })
    const r=rows[point],b=r.bands[band]
    const used=[]
    g.save()
    g.translate(10,8);g.scale(620/(scene.room.size[0]-.302),496/(scene.room.size[1]-.302))
    for(const wall of scene.screens){
      if(Math.abs(opts.z-wall.pos[2])>wall.size[2]/2)continue
      g.save();g.translate(wall.pos[0]-.151,wall.pos[1]-.151);g.rotate(wall.yaw*Math.PI/180)
      g.fillStyle='rgba(20,34,49,.72)';g.fillRect(-wall.size[0]/2,-wall.size[1]/2,wall.size[0],wall.size[1]);g.restore()
    }
    g.restore()
    function mark(p,label,color,rad){
      const x=10+620*(p[0]-.151)/(scene.room.size[0]-.302),y=8+496*(p[1]-.151)/(scene.room.size[1]-.302)
      g.beginPath();g.arc(x,y,rad,0,Math.PI*2);g.lineWidth=6;g.strokeStyle='#0a1925';g.stroke();g.lineWidth=3;g.strokeStyle=color;g.stroke()
      g.font='bold 18px sans-serif';g.lineWidth=4;g.strokeStyle='#092035';g.fillStyle=color
      if(!label)return
      const width=g.measureText(label).width
      for(const dy of [-14,29,-40,55,-66,81]){
        for(const dx of [12,-width-12]){
          const tx=x+dx,ty=y+dy
          if(tx<4||ty<20||tx+width>636||ty>507||used.some(([l,t,w])=>Math.abs(ty-t)<23&&tx<l+w+8&&tx+width+8>l))continue
          used.push([tx,ty,width]);g.strokeText(label,tx,ty);g.fillText(label,tx,ty);return
        }
      }
    }
    scene.sources.forEach(a=>mark(a.pos,a.id,'#ffdf94',7))
    rs.forEach(a=>mark(a.pos,a.id,'white',5));mark(r.pos,'','#fff',13)
    get('metrics').replaceChildren()
    for(const [name,x] of [['dB(Z)',b.z],['dB(A)',b.a],['dB(C)',b.c],['Lpeak · 单音',b.peak]]){
      const item=el('div'),num=el('b')
      item.textContent=name;num.textContent=fmt(x);item.append(num);get('metrics').append(item)
    }
    get('d').textContent=(point<n?rs[point].id:'探针')+' · XYZ m  '+r.pos.map(fmt).join('  ')+'\nZ  '+fmt(b.z)+'   A  '+fmt(b.a)+'   C  '+fmt(b.c)+' dB\n相对独立源 '+fmt(b.delta)+' dB\n125 / 1k / 4k Hz\n'+r.bands.map(v=>fmt(v.z)).join('   ')+'\n声源    dB    相位°    m    ms\n'+b.parts.map((v,i)=>scene.sources[i].id+'  '+v.map(fmt).join('  ')).join('\n')
    if(b.parts.length>1){
      const [l,r]=b.parts,delta=l[1]==null||r[1]==null?null:((r[1]-l[1]+540)%360)-180
      get('d').textContent+='\n前两源 Δ  '+fmt(delta)+'°   '+fmt(r[2]-l[2])+' m   '+fmt(r[3]-l[3])+' ms'
    }
    const trial=b.flip.map((z,j)=>({z,j})).filter(v=>v.z!=null&&v.z>(b.z??-Infinity)+1).sort((a,b)=>b.z-a.z)[0]
    let advice=b.z===null||b.delta<-6?'该位置有深谷或零能量。检查极性、延时与指向，避免直接增益补偿。':b.delta>1?'此频点相对独立源增强，请核对其他听点和声压余量。':'请结合听点扫频判断，频率重叠本身不代表有害干涉。'
    if(trial)advice+='\n试反转 '+scene.sources[trial.j].id+' 极性，当前点 '+fmt(b.z)+' → '+fmt(trial.z)+' dB。其他点可能下降。\n'+rs.map((r,k)=>{const a=rows[k].bands[band];return r.id+'  '+fmt(a.z)+' → '+fmt(a.flip[trial.j])+' dB'}).join('    ')
    get('advice').textContent=advice
    if(point<n)curves(point)
    monitor.locate(r.pos,point<n?rs[point].id:'探针')
  }
  const select=(p,i)=>{
    if(!rows[p]||rows[p].invalid){get('l').value=point<n?point:-1;show('隔断内部没有有效读数，请选择其他位置');return}
    stop();point=p;band=i
    const key=pathKey(scene,point,band,opts.z)
    log=bank[key]||[]
    get('v').replaceChildren();get('interval').replaceChildren()
    get('export').disabled=!!log.length;saveMonitor(key,log);draw()
    if(log.length)submit(log);else show('监测条件已变更 · 开始新记录')
  }
  get('b').onchange=()=>select(point,get('b').selectedIndex)
  get('l').onchange=()=>select(+get('l').value<0?n+16*32+16:+get('l').value,band)
  cv.onclick=e=>select(n+Math.min(31,Math.floor(e.offsetX*32/cv.clientWidth))+32*Math.min(31,Math.floor(e.offsetY*32/cv.clientHeight)),band)
  layer.onchange=draw;drawHistory();draw()
}
function sweep(plot,scene){
  plot.innerHTML='<h3>听点扫频 · 20–4000 Hz / 10 Hz 步进</h3><div class="cluster"><select aria-label="扫频听点"></select><select aria-label="曲线"><option>合成与各源 SPL</option><option>各源相位 °</option><option>多听点 SPL</option></select></div><div class="curveKey"></div><canvas width="840" height="238"></canvas><output></output><p></p><small>三带传播幅值对数频率插值，125 Hz 以下沿用低频环境参数。声源极坐标表按实际频率和方向求值。扫频可能漏过窄谷，曲线缺口或空白表示相位跳变或未定义。</small>'
  const [seat,mode]=plot.querySelectorAll('select'),cv=plot.querySelector('canvas'),legend=plot.querySelector('.curveKey')
  scene.receivers.forEach((r,i)=>seat.add(new Option(r.id,i)))
  function curves(){
    const data=rows[seat.selectedIndex].sweep,m=mode.selectedIndex,g=cv.getContext('2d'),phase=m===1
    const names=m===2?scene.receivers.map(r=>r.id):[...(phase?[]:['合成']),...scene.sources.map(a=>a.id)]
    const table=data.map((a,j)=>m===2?scene.receivers.map((_,k)=>rows[k].sweep[j][1]):[...(phase?[]:[a[1]]),...a[3].map(x=>x[m])])
    let lo=Infinity,hi=-Infinity
    for(const a of table)for(const x of a)if(x!=null){lo=Math.min(lo,x);hi=Math.max(hi,x)}
    if(!isFinite(lo)){lo=0;hi=120}
    if(phase){lo=-180;hi=180}else{lo=Math.floor((lo-1)/10)*10;hi=Math.ceil((hi+1)/10)*10}
    g.fillStyle='#081923';g.fillRect(0,0,840,238)
    const x=j=>52+756*j/(data.length-1),y=v=>198-178*(v-lo)/(hi-lo)
    g.font='14px monospace';g.fillStyle='#b4d4e0'
    for(let j=0;j<5;j++){const v=lo+j*(hi-lo)/4;g.fillText(+v.toFixed(1),4,y(v)+4);g.fillRect(50,y(v),760,.3)}
    for(const j of [0,98,198,298,398])g.fillText(data[j][0],x(j)-10,224)
    legend.replaceChildren()
    names.forEach((name,k)=>{
      const label=el('span');label.textContent=name;legend.append(label)
      g.beginPath();g.lineWidth=k===0?2.2:1.5;label.style.color=g.strokeStyle='hsl('+((164+k*137)%360)+' 82% 70%)';let last=null
      table.forEach((a,j)=>{let v=a[k];if(v!=null){if(last==null||phase&&Math.abs(last-v)>180)g.moveTo(x(j),y(v));else g.lineTo(x(j),y(v))}last=v});g.stroke()
    })
    function read(j){plot.querySelector('output').textContent=data[j][0]+' Hz ｜ '+names.map((name,k)=>name+' '+fmt(table[j][k])).join(' · ')+(phase?' °':' dB SPL')}
    read(98);cv.onpointermove=e=>read(Math.min(398,Math.max(0,Math.round((840*e.offsetX/cv.clientWidth-52)*398/756))))
    const valleys=data.filter((v,j)=>v[4]&&!data[j-1]?.[4])
    plot.querySelector('p').textContent='低于独立源基准约 6 dB 的区间起点 Hz · '+(valleys.map(v=>v[0]).join(' / ')||'未发现')+(valleys.length>=3?' ｜ 可能存在梳状滤波，请对比延时与其他听点':'')
  }
  seat.onchange=mode.onchange=curves;curves()
  return i=>{seat.selectedIndex=i;curves()}
}
monitor=window.RoomMeter(get('record'),()=>rows&&committed===frozen()?{scene:effective(),drives:active(effective(),opts),pos:rows[point].pos}:null)
if(typeof s!=="undefined"&&s)previewAt()
})()
