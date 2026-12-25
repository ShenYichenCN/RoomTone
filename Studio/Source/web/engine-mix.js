'use strict'
;(()=>{
 const {set,num,reset,run,current,save,download,message,fmt}=aeLab
 const $=id=>document.getElementById(id),box=$('aeMix')
 box.innerHTML=`<p>模拟链路　·　输入总线 → 通道处理 → 虚拟网络 → 扬声器 → 房间 → 麦克风。共享输入的扬声器按同一相干组求和，独立输入按能量合成。仅在本机模拟，不查找或连接真实设备。</p>
 <div class="aeOpts"><label>传输方式<select id="mxMode"><option value="local">直连</option><option value="dante">Dante 路由模拟</option><option value="aes">AES67 流模拟</option></select></label><label>采样率<select id="mxRate"><option>48000</option><option>96000</option></select></label>
 ${num('NetDelay','单程延迟 · ms',1,0,100)}${num('Domain','PTPv2 域',0,0,127,1)}<label>时钟状态<select id="mxClock"><option value="ok">同域同步</option><option value="lost">失锁</option></select></label></div>
 <div class="aeBar"><button id="mxDiscover">发现虚拟设备</button><button id="mxStereo">双路分频</button><button id="mxClear">恢复直连</button><button id="mxExport">保存模板</button><button id="mxImport">载入模板</button><button id="mxSdp">导出模拟 SDP</button><input id="mxFile" hidden type="file" accept=".json"></div>
 <div class="aeWide"><table><thead><tr><th>输出</th><th>输入</th><th>静音</th><th>反极</th><th>增益 dB</th><th>延迟 ms</th><th>EQ Hz</th><th>EQ dB</th><th>Q</th><th>分频</th><th>Hz</th></tr></thead><tbody id="mxTx"></tbody></table></div>
 <details><summary>麦克风灵敏度与接收通道</summary><p>灵敏度为模拟假设，响应仅影响设备列及电压。输入单位 mV/Pa。</p><div class="aeWide"><table><thead><tr><th>听点</th><th>指向</th><th>mV/Pa</th><th>增益 dB</th><th>高通 Hz · 0 关闭</th></tr></thead><tbody id="mxRx"></tbody></table></div></details>
 <p id="mxInfo"></p><div class="aeBar"><label><input type="checkbox" id="mxOn"> 将路由应用到 v2 听点和空间采样</label><button id="mxRun" class="aePrimary">应用并计算</button></div>
 <p>主界面旧网格、波动参考与移动试听独立。时延相位按设定采样率计算。网络带宽仅计 24 位 PCM 载荷，AES67 预设为 48 kHz、1 ms、最多八路。无实际网络收发或硬件认证。</p>`
 let identity='',rows=[],mic=[]
 const deviceKey=a=>JSON.stringify([a.sources.map(x=>x.id),a.receivers.map(x=>x.id)])
 const input=(row,val,name,opts)=>{
  const e=document.createElement(Array.isArray(opts)?'select':'input')
  e.setAttribute('aria-label',row.cells[0].textContent+' '+name)
  if(Array.isArray(opts)){for(const [v,k] of opts)e.add(new Option(k,v));e.value=val}
  else if(typeof val==='boolean'){e.type='checkbox';e.checked=val}
  else {e.type='number';e.value=val;e.min=opts.lo;e.max=opts.hi;e.step=opts.step||'any';e.required=true}
  row.insertCell().append(e);return e
 }
 const tr=(id,name)=>{const row=$(id).insertRow();row.insertCell().textContent=name;return row}
 function fresh(a){
  return {schema:'roomtone.virtual-mixer/1',mode:'local',rate:48000,delay:1,domain:0,clock:'ok',outputs:a.sources.map((s,j)=>({id:s.id,bus:j+1,mute:false,polarity:false,gain:0,delay:0,eqHz:1000,eqDb:0,q:1,cross:'none',hz:100})),mics:a.receivers.map(x=>({id:x.id,pattern:'project',sensitivity:10,gain:0,high:0}))}
 }
 function paint(m){
  $('mxMode').value=m.mode;$('mxRate').value=m.rate;$('mxClock').value=m.clock;$('aeNetDelay').value=m.delay;$('aeDomain').value=m.domain
  $('mxTx').replaceChildren();$('mxRx').replaceChildren()
  rows=m.outputs.map(x=>{
   const r=tr('mxTx',x.id),f=(k,o)=>input(r,x[k],k,o)
   return {id:x.id,bus:f('bus',{lo:1,hi:512,step:1}),mute:f('mute'),polarity:f('polarity'),gain:f('gain',{lo:-100,hi:36}),delay:f('delay',{lo:0,hi:1000}),eqHz:f('eqHz',{lo:10,hi:20000}),eqDb:f('eqDb',{lo:-24,hi:24}),q:f('q',{lo:.1,hi:20}),cross:f('cross',[['none','旁通'],['lowpass','低通'],['highpass','高通']]),hz:f('hz',{lo:10,hi:20000})}
  })
  mic=m.mics.map(x=>{
   const r=tr('mxRx',x.id),f=(k,o)=>input(r,x[k],k,o)
   return {id:x.id,pattern:f('pattern',[['project','工程'],['omni','全向'],['cardioid','心形'],['supercardioid','超心形'],['dipole','双向']]),sensitivity:f('sensitivity',{lo:.001,hi:1000}),gain:f('gain',{lo:-80,hi:36}),high:f('high',{lo:0,hi:20000})}
  })
  $('mxOn').checked=false;summary()
 }
 function setup(){
  const a=effective(),k=deviceKey(a)
  if(k!==identity){identity=k;paint(fresh(a))}
  summary()
 }
 function data(){
  const read=r=>Object.fromEntries(Object.entries(r).map(([k,x])=>{
   if(k==='id')return [k,x]
   if(!x.checkValidity()||x.value===''||x.tagName==='SELECT'&&x.selectedIndex<0)throw Error(r.id+' 的 '+k+' 超出范围')
   return [k,x.type==='checkbox'?x.checked:x.type==='number'?+x.value:x.value]
  }))
  const m={schema:'roomtone.virtual-mixer/1',mode:$('mxMode').value,rate:+$('mxRate').value,delay:aeLab.number('NetDelay'),domain:aeLab.number('Domain'),clock:$('mxClock').value,outputs:rows.map(read),mics:mic.map(read)}
  if(m.mode!=='local'&&m.clock!=='ok')throw Error('模拟时钟失锁，无法建立订阅')
  if(!m.outputs.some(x=>!x.mute))throw Error('所有输出都已静音')
  if(m.mode==='aes'&&(m.rate!==48000||m.outputs.some(x=>x.bus>8)))throw Error('此 AES67 预设只接受 48 kHz、通道 1 至 8')
  return m
 }
 function summary(){
  try{
   const m=data(),active=m.outputs.filter(x=>!x.mute),channels=new Set(active.map(x=>x.bus)).size
   set('mxInfo',`虚拟调音台 1 台　·　音箱 ${active.length}/${rows.length}　·　麦克风 ${mic.length}　·　${m.mode==='local'?'本机直连':fmt((m.mode==='aes'?Math.max(...active.map(x=>x.bus)):channels)*24*m.rate/1e6,3)+' Mbit/s · 模拟时钟同步'}　`+active.slice(0,16).map(x=>'IN '+x.bus+' → '+x.id).join('　'))
  }catch(e){set('mxInfo',e.message)}
 }
 function apply(scene,names){
  const m=data()
  if(m.outputs.length!==scene.sources.length||m.mics.length!==scene.receivers.length)throw Error('工程通道已变更，请重新发现设备。')
  scene.sample_rate_hz=m.rate
  scene.sources=scene.sources.filter((s,j)=>{
   const x=m.outputs[j]
   if(names[s.id]!==x.id)throw Error('输出与工程不匹配')
   if(x.mute)return false
   s.group='bus'+x.bus;s.channel=x.bus-1;s.gain_db=x.gain;s.delay_s=(x.delay+(m.mode==='local'?0:m.delay))/1000
   s.dsp=[]
   if(x.polarity)s.dsp.push({kind:'polarity'})
   if(x.eqDb)s.dsp.push({kind:'peak',hz:x.eqHz,q:x.q,db:x.eqDb})
   if(x.cross!=='none')s.dsp.push({kind:x.cross,hz:x.hz,q:Math.SQRT1_2})
   return true
  })
  for(const [j,r] of scene.receivers.entries()){
   const x=m.mics[j],d=scene.devices.find(p=>p.id===r.profile)
   if(names[r.id]!==x.id)throw Error('听点与工程不匹配')
   d.sensitivity_v_pa=x.sensitivity/1000
   if(x.pattern!=='project')d.pattern={kind:x.pattern}
   r.dsp=[{kind:'gain',db:x.gain}]
   if(x.high)r.dsp.push({kind:'highpass',hz:x.high,q:Math.SQRT1_2})
  }
  scene.revision+='-virtual'
 }
 function changed(){reset('路由已更新，请复算');summary()}
 box.oninput=e=>{if(e.target.id==='mxMode'&&e.target.value==='aes')$('mxRate').value='48000';changed()}
 $('mxDiscover').onclick=()=>{setup();message('已读取当前工程中的虚拟设备')}
 $('mxRun').onclick=()=>{$('mxOn').checked=true;run(null,'solve')}
 $('mxClear').onclick=()=>{paint(fresh(effective()));changed()}
 $('mxStereo').onclick=()=>{
  if(rows.length<2){message('请先在工程中放置两只扬声器');return}
  rows[0].cross.value='lowpass';rows[1].cross.value='highpass';rows[1].bus.value=rows[0].bus.value;rows[1].hz.value=rows[0].hz.value;changed()
 }
 $('mxExport').onclick=()=>{try{save('虚拟设备',data())}catch(e){message(e.message)}}
 $('mxSdp').onclick=()=>{
  try{
   const m=data();if(m.mode!=='aes')throw Error('请选择 AES67 流模拟')
   const cnt=Math.max(...m.outputs.filter(x=>!x.mute).map(x=>x.bus))
   const s=['v=0','o=- 1 1 IN IP4 192.0.2.1','s=RoomTone simulation only','c=IN IP4 239.69.1.1/32','t=0 0','m=audio 5004 RTP/AVP 96','a=rtpmap:96 L24/48000/'+cnt,'a=ptime:1','a=mediaclk:direct=0','a=x-roomtone-domain:'+m.domain,''].join('\r\n')
   download('simulation.sdp',new Blob([s],{type:'application/sdp'}))
  }catch(e){message(e.message)}
 }
 $('mxImport').onclick=()=>$('mxFile').click()
 $('mxFile').onchange=async e=>{
  const f=e.target.files[0];if(!f)return
  try{
   if(f.size>2e6)throw Error('模板过大')
   const x=JSON.parse(await f.text()),base=fresh(effective())
   if(x.schema!==base.schema||!['local','dante','aes'].includes(x.mode)||![48000,96000].includes(x.rate)||!['ok','lost'].includes(x.clock))throw Error('不支持的设备模板')
   for(const k of ['outputs','mics']){
    if(!Array.isArray(x[k])||x[k].length!==base[k].length)throw Error('通道数不匹配')
    x[k].forEach((row,j)=>{if(Object.keys(base[k][j]).some(t=>typeof row[t]!==typeof base[k][j][t]))throw Error('通道参数不完整');row.id=base[k][j].id})
   }
   if(!Number.isFinite(x.delay)||!Number.isInteger(x.domain))throw Error('模板网络参数无效')
   const before=data(),on=$('mxOn').checked
   try{paint(x);data()}catch(err){paint(before);$('mxOn').checked=on;throw err}
   changed();message('模板已按工程顺序载入，请核对后应用')
  }catch(err){message(err.message)}finally{e.target.value=''}
 }
 window.aeMixBox={enabled:()=>$('mxOn').checked,setup,apply,data,invalidate(){if(typeof s!=='undefined'&&s&&identity){try{if(deviceKey(effective())!==identity){identity='';$('mxOn').checked=false}}catch{$('mxOn').checked=false}}}}
})()
