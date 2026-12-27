'use strict';
;(()=>{
 const guide=document.createElement('div')
 guide.id='quickStart'
 guide.innerHTML='<strong>从哪里开始</strong><button id="stepRoom">选房间</button><button id="stepSetup">摆设备</button><button id="stepLook">读结果</button><em class="tierNote">材料、反射阶数、双耳试听与导出在「进阶模式」</em><button id="hideSteps" aria-label="收起引导">收起</button>'
 document.querySelector('main').before(guide)
 const stepButton=document.createElement('button')
 stepButton.id='showSteps';stepButton.textContent='入门';$('tier').after(stepButton)
 function display(show){
  guide.hidden=!show;stepButton.hidden=show
  try{localStorage.setItem('studio105.hints',show?'show':'hide')}catch{}
 }
 let first=true
 try{first=localStorage.getItem('studio105.hints')!=='hide'}catch{}
 display(first)
 $('stepRoom').onclick=()=>$('galleryOpen').click()
 $('stepSetup').onclick=()=>{$('palette').open=true;$('palette').scrollIntoView({block:'center'});$('palette').querySelector('input').focus()}
 $('stepLook').onclick=async()=>{
  if(!out&&!$('run').disabled)await solve()
  if(!out){$('error').scrollIntoView({block:'center'});return}
  $('advice').open=true;$('advice').scrollIntoView({block:'center'})
 }
 $('hideSteps').onclick=()=>display(false);stepButton.onclick=()=>display(true)
 const quality=document.createElement('details');quality.className='advanced';quality.id='resolution'
 quality.innerHTML='<summary>精度与计算范围</summary><p>只修改网格密度，保留反射阶数与材料参数。</p><div class="cluster"><button data-n="21">预览 21</button><button data-n="61">细查 61</button><button data-n="121">密集 121</button></div><output id="budget"></output>'
 $('room').after(quality)
 for(const btn of quality.querySelectorAll('button'))btn.onclick=()=>{
  const n=+btn.dataset.n
  let a;try{a=effective()}catch(e){return err(e.message)}
  if(n*n*a.sources.length>(a.algorithms.length>=4?50000:a.algorithms.length>=3?180000:Infinity))return err('该网格超过当前反射阶数的引擎限制。请减少声源或选择较小网格。')
  s.grid.n=n;controls();update()
 }
 const pro=document.createElement('button')
 pro.className='pro';pro.id='scanOpen';pro.textContent='参数扫描'
 $('tier').after(pro)
 const sweep=document.createElement('dialog')
 sweep.id='scanDialog';document.body.append(sweep)
 sweep.innerHTML=`<div class="catalogHead"><h2>参数扫描</h2><button id="scanClose">关闭</button></div>
 <p>逐个重新求解当前启用场景。仅改变一个参数，原工程保持不变。读数为当前听点三带总能量折算的相对 dB。</p>
 <div class="cluster"><select id="scanKey" aria-label="扫描参数"><option value="n">网格每轴采样数</option><option value="x">声源 X / m</option><option value="y">听点 Y / m</option><option value="gain">声源增益 / dB</option><option value="order">镜像反射阶数</option><option value="seed">统计路径种子</option></select><input aria-label="取值序列" id="scanValues" value="21,41,61"><button class="primary" id="scanRun">执行扫描</button><button id="scanStop" disabled>停止</button></div>
 <p id="scanHint">逗号分隔，最多 32 个取值。网格变化影响空间取样，不应改变指定听点。</p>
 <output id="scanState"></output><div class="wide"><table><thead></thead><tbody></tbody></table></div><p id="scanConclusion"></p>
 <button id="scanExport" disabled>导出 CSV</button>`
 let token=0,id=null,rows=[],head=[],context=[]
 const body=sweep.querySelector('tbody')
 function defaults(){
  if(!s)return
  rows=[];head=[];context=[];body.replaceChildren();sweep.querySelector('thead').replaceChildren()
  $('scanConclusion').textContent=$('scanState').textContent='';idle()
  const src=selected(),rx=s.receivers[$('rx').selectedIndex]||s.receivers[0]
  const positions=(v,n)=>[-.25,0,.25].map(d=>+Math.min(n-.15,Math.max(.15,v+d)).toFixed(4))
  $('scanValues').value=({n:[21,41,61],x:positions(src.pos[0],s.room.size[0]),y:positions(rx.pos[1],s.room.size[1]),gain:[-6,-3,0,3],order:[0,1,2,3,4],seed:[0,1,2,3]})[$('scanKey').value].join(',')
  $('scanHint').textContent=src.id+' → '+rx.id+' · 逗号分隔，最多 32 个取值。'+($('scanKey').value==='seed'?'请先选择双向输运。按种子比较同一收发对的 C50、D50 和 EDT。':'改变网格只影响空间切片，不应改变指定听点。')
 }
 function idle(){
  $('scanRun').disabled=$('scanKey').disabled=$('scanValues').disabled=false;$('scanStop').disabled=true
  $('scanExport').disabled=!rows.length
 }
 function stop(){
  ++token;if(id!=null)cancel(id);id=null;idle()
 }
 $('scanStop').onclick=()=>{stop();$('scanState').textContent='扫描已停止，已完成的数据可以导出'}
 $('scanClose').onclick=()=>sweep.close()
 sweep.onclose=stop
 pro.onclick=()=>{defaults();sweep.showModal()}
 $('scanKey').onchange=defaults
 $('scanExport').onclick=()=>csvData('scan',[[...head,'当前源','当前听点','响应模型','引擎','基准场景 SHA256'],...rows.map(row=>[...row,...context])])
 $('scanRun').onclick=async()=>{
  stop();const stamp=token,field=$('scanKey').value,isSeed=field==='seed'
  try{
   const vals=$('scanValues').value.trim().split(/[,，\s]+/)
   if(vals.length>32||vals.some(x=>!x||!Number.isFinite(+x)))throw Error('请输入 1 至 32 个有效数字')
   if(isSeed&&$('transportMode').value!=='mixed')throw Error('统计种子扫描需在响应模型中选择双向输运')
   const scene=effective(),sid=selected().id,ri=$('rx').selectedIndex
   if(!scene.sources.some(a=>a.id===sid))throw Error('请选择已启用的声源')
   $('scanRun').disabled=$('scanValues').disabled=$('scanKey').disabled=$('scanExport').disabled=true;$('scanStop').disabled=false
   body.replaceChildren();rows=[];$('scanConclusion').textContent=''
   context=[sid,scene.receivers[ri].id,isSeed?'mixed':'image',out?.engine||'2.0.0',await checksum(scene)]
   if(stamp!==token)return
   head=[$('scanKey').selectedOptions[0].textContent,...(isSeed?['C50 dB','D50 %','EDT s']:['125 Hz','1 kHz','4 kHz']),'墙钟 ms','说明']
   const headers=sweep.querySelector('thead');headers.replaceChildren()
   const tr=headers.insertRow();for(const label of head){const th=document.createElement('th');th.textContent=label;tr.append(th)}
   for(const val of vals.map(Number)){
    if(stamp!==token)return
    const row=[val],t=performance.now()
    try{
     const input=structuredClone(scene),src=input.sources.find(o=>o.id===sid)
     if(field==='order'){
      if(!Number.isInteger(val)||val<0||val>4)throw Error('阶数应为 0–4 整数')
      input.algorithms=['direct@1','image1@1','image2@1','image3@1','image4@1'].slice(0,val+1)
     }
     if(field==='x')src.pos[0]=val
     if(field==='y')input.receivers[ri].pos[1]=val
     if(field==='gain')src.level_db=val
     if(field==='n')input.grid.n=val
     if(isSeed){
      if(!Number.isSafeInteger(val)||val<0||val>4294967295)throw Error('种子应为 0–4294967295 整数')
      const a=analysisBody();a.transport.seed=val
      const metrics=(await api('/v1/analyze',a)).ir.metrics
      row.push(metrics?.c50,metrics?.d50!=null?metrics.d50*100:null,metrics?.edt,performance.now()-t,'统计输运')
     }else{
      let j=await api('/v1/jobs',input)
      if(stamp!==token){cancel(j.id);return}
      id=j.id
      while(['running','queued'].includes(j.state)){
       await new Promise(resolve=>setTimeout(resolve,15))
       if(stamp!==token)return
       j=await api('/v1/jobs/'+j.id)
      }
      if(stamp!==token)return
      if(j.state!=='done')throw Error(j.error||j.state)
      const r=await api('/v1/jobs/'+j.id+'/result',undefined,{})
      if(stamp!==token)return
      id=null
      row.push(...r.receivers[ri].total.map(v=>v>0?db(v):null),performance.now()-t,j.cache_hit?'复用缓存':'已计算')
     }
    }catch(e){row.push(null,null,null,performance.now()-t,e.message)}
    if(stamp!==token)return
    rows.push(row)
    const tr=body.insertRow()
    for(const v of row)tr.insertCell().textContent=Number.isFinite(v)?String(+v.toFixed(5)):v??'—'
    $('scanState').textContent=rows.length+' / '+vals.length
   }
   $('scanConclusion').textContent='有效值极差（此序列内，非物理误差） '+[1,2,3].map(k=>{
    const v=rows.map(r=>r[k]).filter(Number.isFinite)
    return head[k]+' '+(v.length>1?(Math.max(...v)-Math.min(...v)).toFixed(5):'样本不足')
   }).join(' / ')
  }catch(e){$('scanState').textContent=e.message}
  finally{if(stamp===token)idle()}
 }
 function hint(){
  if(!s)return
  const n=s.grid.n,src=s.sources.length-docState.muted.length
  const ms=out&&lastTiming?.total_ms
  const l=s.algorithms.length,limit=l>=4?192:l===3?1024:4096,cap=l>=4?50000:l===3?180000:Infinity
  const roomLimit=Math.min(1024,Math.floor(limit/Math.max(1,src))),gridLimit=Math.min(201,Math.floor(Math.sqrt(cap/Math.max(1,src))))
  $('budget').classList.toggle('limit',s.receivers.length>roomLimit||n>gridLimit)
  $('budget').textContent=n+' × '+n+' · '+(n*n*src).toLocaleString()+' 个源格组合。当前 '+src+' 个启用源，'+(l-1)+' 阶，每轴最多 '+gridLimit+' 点，听点最多 '+roomLimit+' 个。'+(ms?'本轮 '+ms.toFixed(1)+' ms，含传输和绘图。':'几何和阶数决定耗时。')+' 选择 XY、XZ 或 YZ 后调整固定坐标。'
 }
 window.addEventListener('studio-analyzed',hint)
 window.addEventListener('roomtone-edit',()=>{if(sweep.open)sweep.close();queueMicrotask(hint)})
 $('tier').addEventListener('change',hint)
})()
