'use strict'
;(()=>{
 const panel=document.createElement('dialog'), hz=[125,1000,4000]
 const tabs={points:'听点与切片',room:'房间响应',mix:'设备与路由',exchange:'模型与场馆',field:'三维采样',tune:'阵列优化',uncertainty:'不确定度',fly:'移动试听',expert:'算法工作台'}
 const labels={fem:'有限元 FEM',bem:'边界元 BEM',fdtd:'时域有限差分 FDTD',validate:'场景验证',environment:'空气与环境',assembly:'多层材料',solve:'阵列频率响应',optimize:'阵列方案',design:'多目标设计',motion:'HRTF 与空间快照',rir:'房间脉冲响应',tune:'自动参数搜索',sensitivity:'输入敏感性',echogram:'到达声能',coupled:'单端口耦合',ensemble:'相关不确定度',travel:'运动时延',field:'三维声场',modes:'低频模态',hybrid:'混合求解',review_geometry:'几何审查',catalog:'接口目录',extensions:'算法插件',zones:'多区域交换',statistics:'混响时间',rays:'射线追踪',transform:'频域与卷积',ir_metrics:'脉冲指标',calibrate:'校准验证',meter:'数字声级',compare_measurements:'测点对照',ports:'多端口反馈',convergence:'网格收敛',flythrough:'动态空间音频',uncertainty:'误差分解',self_echo:'同点回声'}
 const btn=(key,name)=>`<button type="button" data-run="${key}" id="ae${key[0].toUpperCase()+key.slice(1)}">${name}</button>`
 const num=(id,title,x,min,max,step='any')=>`<label>${title}<input type="number" required id="ae${id}" value="${x}" min="${min}" max="${max}" step="${step}"></label>`
 panel.id='aePanel'
 panel.setAttribute('aria-labelledby','aeTitle')
 panel.innerHTML=`<div class="aeTop"><div><div class="aeTag">ROOMTONE　/　ACOUSTIC ENGINE 2.0</div><h2 id="aeTitle">声学分析</h2></div><div id="aeInfo"></div><button id="aeClose">关闭　×</button></div>
 <nav aria-label="声学工具">${Object.entries(tabs).map(([k,t])=>`<button id="tab_${k}" data-tab="${k}">${t}</button>`).join('')}</nav>
 <div class="aeWrap"><div class="aeBody">
 <div class="aeOpts" id="aeCommon">
 <label>计算策略<select id="aeLevel"><option>L1</option><option selected>L2</option><option>L3</option></select></label>
 <label>镜像路径<select id="aeOrder"><option value="0">仅直达</option><option value="1" selected>一阶反射</option><option value="2">二阶反射</option><option value="3">三阶反射</option><option value="4">四阶反射</option></select></label>
 <label>声源关系<select id="aeCorrelation"><option value="0">相互独立</option><option value="1">同组相干</option><option value="0.5">共享一半功率</option></select></label>
 </div>
 <section data-pane="points"><div class="aeBar">${btn('solve','计算听点')}${btn('field','计算当前切片')}${btn('self_echo','同点回声')}</div>
 <p>沿用当前工程的墙面、隔断、贴片、听点和设备方向。增益以 1 m 处的相对值输入。切片为全向声场。同点回声仅计算每个声源返回自身的反射，不含奇异直达项。</p></section>
 <section data-pane="room"><div class="aeOpts">${num('MaxHz','模态上限 · Hz',120,10,2000)}${num('WaveHz','波动频率 · Hz',20,1,400)}<label>体网格密度<select id="aeMesh"><option>8</option><option selected>12</option><option>18</option><option>24</option></select></label></div>
 <div class="aeBar">${btn('statistics','扩散场混响')}${btn('modes','低频模态')}${btn('fem','有限元 FEM')}${btn('bem','边界元 BEM')}</div>
 <p>混响按有效表面估算。模态仅作刚性空房参考。FEM / BEM 使用当前尺寸、第一声源和全部听点，均匀空气，点源强度 1 Pa·m。用 125 Hz 吸声率按正入射实反射近似六壁阻抗，忽略散射、贴片、家具、隔断和指向。网格不足时请降低频率或提高密度。</p></section>
 <section data-pane="field"><div class="aeOpts"><label>各轴采样数<select id="aeGrid"><option>9</option><option selected>17</option><option>25</option><option>33</option><option value="41">41 · 超密</option></select></label><label>八叉树深度<select id="aeDepth"><option>2</option><option selected>3</option><option>4</option></select></label>${num('Gate','细分阈值 · dB',1,0.001,60)}</div>
 <div class="aeBar">${btn('volume','计算三维网格')}${btn('adaptive','自适应采样')}</div>
 <div id="probeTools"></div><p>按房间边界内缩 0.15 m。规则网格可逐层查看 XY 面。八叉树按局部能量、边界与波长细分，未收敛区域单独计数。</p></section>
 <section data-pane="tune"><div class="aeOpts">${hz.map(f=>num('T'+f,f+' Hz 目标 · dB',-12,-120,120)).join('')}${num('Spread','均匀度权重',1,0,1000)}</div><div class="aeBar">${btn('tune','试算增益')}<button disabled id="aeApply">应用到工程并复算</button></div>
 <p>对实际听点逐次复算，按频带目标与离散程度搜索各声源 ±12 dB 范围。应用只改增益，可撤销。声源关系仅作用于本分析页。</p></section>
 <section data-pane="uncertainty"><div class="aeOpts">${num('Sigma','第一声源标准差 · dB',0.5,0.001,10)}${num('Temp','温度标准差 · °C',0.2,0.001,5)}${num('Meter','读数标准差 · dB',0.25,0,10)}<label>配对样本<select id="aeSamples"><option>32</option><option selected>64</option><option>128</option><option>512</option></select></label></div>
 <div class="aeBar">${btn('uncertainty','分解预测误差')}</div><p>参数为可调整的示例假设。独立正态扰动，直达和一阶两种假设等权，各提高一阶检查变化。阶数变化单列，不并入标准差。未提供留出实测时，系统偏差未知。</p></section>
 <section data-pane="mix" id="aeMix"></section><section data-pane="exchange" id="aeExchange"></section><section data-pane="fly" id="aeFly"></section>
 <section data-pane="expert"><div class="aeBar"><select id="aeCases" aria-label="内置算例"></select><button id="aeCurrent">载入当前工程</button><button id="aeImport">导入请求</button><input type="file" hidden accept=".json" id="aeFile"></div>
 <textarea id="aeEditor" aria-label="引擎 JSON 请求" spellcheck="false"></textarea>
 <div class="aeBar">${btn('custom','运行请求')}<button id="aeInput">另存请求</button></div>
 <p>示例独立于工程。可修改请求或载入当前听点，再调整设备、环境、频带和算法。导入仅限本地 JSON，校准示例是合成输入。</p></section>
 <div class="aeStatus"><span id="aeState" role="status"></span><button id="aeCancel" disabled>取消</button><button id="aeSave" disabled>导出 JSON</button><button id="aeCsv" disabled>导出 CSV</button></div>
 <div id="aeResult" hidden><div class="aeHeading"><h3 id="aeResultTitle"></h3><span id="aeTime"></span></div><div id="aeSummary"></div>
 <div id="aeView" hidden></div><div id="aeMap" hidden><div class="aeBar"><select id="aeBand" aria-label="显示频带"></select><label id="aeLayerLabel" hidden>高度 <input aria-label="切片高度" id="aeLayer" type="range" min="0" max="1"><span id="aeZ"></span></label><span id="aeScale"></span></div><canvas id="aeCanvas"></canvas><div id="aeProbe">移动指针查看坐标和读数</div></div>
 <div id="aePlot" hidden></div><div class="aeWide"><table id="aeTable"></table></div>
 <aside id="aeTip"></aside><div id="aeNotes"></div><details id="aeMore"><summary>质量与适用范围</summary><pre id="aeAudit"></pre></details>
 <details id="aeRawBox"><summary>计算结果原文</summary><pre id="aeRaw"></pre></details></div>
 <p class="aeFoot">本机预测 · 工程中的材料与设备按估计值使用。导出 JSON 含请求、结果与审计信息，可能包含私有数据和音频样本。</p>
 </div></div>`
 document.body.append(panel)
 const $=id=>document.getElementById(id), val=id=>$('ae'+id).value
 const number=id=>{const el=$('ae'+id);if(!el.checkValidity()||!Number.isFinite(Number(el.value)))throw Error('请检查「'+el.parentNode.firstChild.textContent+'」的取值');return +el.value}
 const fmt=(x,k=2)=>Number.isFinite(x)?x.toFixed(k):'—', db=x=>x>0?10*Math.log10(x/4e-10):null, rms=z=>Math.hypot(...z)
 const show=(id,v)=>$(id).hidden=!v, set=(id,v)=>$(id).textContent=v, message=v=>set('aeState',v)
 const download=(name,blob)=>{const a=document.createElement('a');a.download='RoomTone-'+name;a.href=URL.createObjectURL(blob);a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)}
 const save=(name,x)=>download(name+'.json',new Blob([JSON.stringify(x)],{type:'application/json'}))
 const head=(node,value)=>{node.textContent=String(value);return node}
 let selected='',seq=0,active=null,last=null,csv=[],plot=null
 const stop=id=>api('/v2/jobs/'+id+'/cancel',{}).catch(()=>{})
 function reset(note){
  seq++
  if(active!=null)stop(active)
  active=null;last=null;csv=[];plot=null
  window.aeAudio?.reset()
  window.aeVolume?.clear?.()
  for(const id of ['aeApply','aeSave','aeCsv','aeCancel'])$(id).disabled=true
  for(const id of ['aeView','aeResult','aeMap','aePlot','aeLayerLabel'])show(id,false)
  for(const id of ['aeTable','aeAudit','aeRaw','aeSummary','aeNotes','aePlot'])set(id,'')
  $('aeMore').open=$('aeRawBox').open=false
  message(note);set('aeOpen','声学分析')
 }
 function select(tab){
  if(selected===tab)return
  selected=tab
  reset('选择计算项目')
  for(const p of panel.querySelectorAll('[data-pane]'))p.hidden=p.dataset.pane!==tab
  for(const p of panel.querySelectorAll('[data-tab]'))p.setAttribute('aria-pressed',p.dataset.tab===tab)
  if(['exchange','expert'].includes(tab))set('aeInfo',tab==='exchange'?'独立模型 · 主工程保持不变':'独立请求 · 请核对输入')
  else if(typeof s!=='undefined'&&s)info(effective())
  show('aeCommon',!['fly','expert','exchange'].includes(tab))
  $('aeOrder').parentNode.hidden=['uncertainty','room'].includes(tab)
  $('aeCorrelation').parentNode.hidden=['room','mix'].includes(tab)||!!window.aeMixBox?.enabled()
  if(tab==='fly')window.aeAudio.setup();if(tab==='mix')window.aeMixBox.setup();if(tab==='exchange')window.aeExchangeBox.setup()
  panel.scrollTop=0
 }
 const cases=window.engineCases
 const request=(method,input,options={level:val('Level'),backend:'cpu'})=>({schema:'roomtone.compute/2.0',method,input,options,include_request:true})
 function current(a){
  const original=structuredClone(a||effective()), {scene,names}=toAcousticScene(original)
  if(window.aeMixBox?.enabled())window.aeMixBox.apply(scene,names);else if(+val('Correlation'))for(const source of scene.sources){source.group='studio';source.shared_fraction=+val('Correlation')}
  const settings={method:'geometric',order:+val('Order')}
  return {scene,names,original,settings}
 }
 function info(a){
  set('aeInfo',a.room.size.join(' × ')+' m　 /　'+a.sources.length+' 声源　'+a.receivers.length+' 听点　'+a.screens.length+' 隔断')
 }
 const loadEditor=q=>{reset('请求已载入');$('aeEditor').value=JSON.stringify(q,null,2)}
 function custom(){
  const req=JSON.parse(val('Editor'))
  if(req?.schema!=='roomtone.compute/2.0'||!req.method||!req.input)throw Error('需要 roomtone.compute/2.0 请求')
  req.include_request=true;return req
 }
 async function compute(req,stamp,tag=''){
  if(seq!==stamp)throw Error('请求已失效')
  let j=await api('/v2/jobs',req)
  if(seq!==stamp){stop(j.id);throw Error('请求已失效')}
  active=j.id
  const route='/v2/jobs/'+active,deadline=Date.now()+(req.options?.timeout_ms||120000)+30000
  while(['queued','running'].includes(j.state||j.status)){
   if(Date.now()>deadline)throw Error('已超过运行时限，请减小计算规模')
   message(tag+'计算中　'+j.done+' / '+j.total)
   await new Promise(r=>setTimeout(r,65))
   if(seq!==stamp)throw Error('请求已失效')
   j=await api(route)
   if(seq!==stamp)throw Error('请求已失效')
  }
  const y=await api(route+'/result')
  if(seq!==stamp)throw Error('请求已失效')
  active=null
  if(!y.ok)throw Error(y.error?.message||j.error||JSON.stringify(y.error))
  return y
 }
 function inputs(action,a){
  const {scene,settings,original}=a,size=scene.room.size_m,grid=original.grid
  const args={scene,settings}
  if(action==='solve')return request('solve',args)
  if(action==='probe'||action==='local')return window.aeVolume.query(action,args,request);
  if(action==='field'){
   const k=axes[grid.plane][2]
   return request('field',{...args,grid:size.map((_,i)=>i===k?1:grid.n),min_m:size.map((_,i)=>i===k?grid.fixed:.15),max_m:size.map((l,i)=>i===k?grid.fixed:l-.15)})
  }
  if(['volume','adaptive'].includes(action)){
   const sample=action==='volume'?{grid:size.map(()=>+val('Grid'))}:{depth:+val('Depth'),threshold_db:number('Gate'),max_points:30000}
   return request('field',{...args,min_m:size.map(()=>.15),max_m:size.map(x=>x-.15),...sample})
  }
  if(action==='statistics')return request(action,{scene})
  if(action==='modes')return request(action,{scene,max_hz:number('MaxHz')})
  if(action==='self_echo')return request(action,{scene,order:Math.max(1,settings.order)})
  if(action==='uncertainty'){
   const geometry=order=>({method:'geometric',order})
   scene.sources[0].gain_db??=0
   return request(action,{analysis:{scene,models:[0,1].map(order=>({settings:geometry(order),weight:.5,reference:'Studio order sensitivity, equal weights'})),
     factors:[{path:'/sources/0/gain_db',sigma:number('Sigma'),reference:'Studio gain sensitivity assumption'},{path:'/environment/temperature_c',sigma:number('Temp'),reference:'Studio temperature sensitivity assumption'}],correlation:[[1,0],[0,1]],samples:+val('Samples'),independent_meter_sigma_db:number('Meter')},refined:[geometry(1),geometry(2)]})
  }
  if(action==='tune'){
   if(window.aeMixBox?.enabled())throw Error('请先关闭设备页的路由应用，再试算工程增益。')
   const variables=scene.sources.map(z=>({id:z.id,axis:'gain_db',min:-12,max:12,step:3,resolution:.1}))
   if(variables.length>48)throw Error('请先将启用声源控制在 48 个以内，或在算法工作台指定变量。')
   return request(action,{model:args,variables,target_db:hz.map(f=>number('T'+f)),spread_weight:number('Spread'),max_evaluations:Math.min(1000,variables.length*24+12)})
  }
  throw Error('未知分析方法')
 }
 async function wave(action,a,stamp){
  const f=number('WaveHz'),{scene}=a,size=scene.room.size_m
  const env=await compute(request('environment',{environment:scene.environment,hz:[f]}),stamp,'空气参数 · ')
  const {air,z0_pa_s_m:z}=env.result,boundaries={}
  const divisions=size.map(x=>Math.max(2,Math.round(number('Mesh')*x/Math.max(...size))))
  const faces=['west','east','back','front','floor','ceiling']
  scene.room.walls.forEach((id,i)=>{
   const m=scene.materials.find(x=>x.id===id),r=Math.sqrt(1-m.spectrum.alpha[0])
   if(r<1)boundaries['box.'+faces[i]]={impedance_pa_s_m:[[z*(1+r)/(1-r),0]]}
  })
  return request(action,{domain:{kind:'box',size_m:size,divisions},hz:[f],speed_m_s:air.speed_m_s,density_kg_m3:air.density_kg_m3,boundaries,sources:[{pos_m:scene.sources[0].pos_m,strength_pa_m:[[1,0]]}],probes_m:scene.receivers.map(r=>r.pos_m)},{level:val('Level'),backend:'cpu',memory_mib:512,max_work:5000000000})
 }


 function table(headers,rows){
  csv=[headers,...rows]
  const el=$('aeTable');el.replaceChildren()
  const h=el.createTHead().insertRow()
  for(const k of headers)h.append(head(document.createElement('th'),k))
  const body=el.createTBody()
  for(const row of rows.slice(0,600)){
   const tr=body.insertRow()
   for(const t of row)head(tr.insertCell(),t??'—')
  }
  if(rows.length>600)el.createCaption().textContent='显示前 600 条，CSV 包含全部 '+rows.length+' 条'
 }
 async function showResult(record){
  const {request:q,response:y,names,original,action}=record,r=y.result,m=q.method,quality=y.audit.run.quality
  show('aeResult',true);set('aeResultTitle',labels[m]||m)
  set('aeTime',y.audit.run.elapsed_ms.toFixed(1)+' ms · '+y.version)
  set('aeAudit',JSON.stringify(quality,null,2))
  const raw=(r.samples?.length>12000||r.foa_wyzx?.length>12000)?JSON.stringify({...r,samples:r.samples?.slice(0,32),foa_wyzx:r.foa_wyzx?.slice(0,32),preview:'仅预览 32 个样本，导出可得完整结果'}):JSON.stringify(r)
  set('aeRaw',raw.slice(0,45000)+(raw.length>45000?'\n仅预览前 45000 字符，完整结果请导出。':''))
  const alerts=[...quality.restrictions,...quality.warnings]
  set('aeNotes',alerts.length?'注意　'+alerts.slice(0,3).join(' / ')+(alerts.length>3?' …':''):'')
  set('aeSummary','')
  let tip='查阅质量与适用范围，检查模型假设和原始数据来源。'
  const alias=id=>Object.hasOwn(names,id)?names[id]:id
  if(m==='solve'){
   const cols=r.receivers[0].bands.map(b=>b.hz+' Hz')
   table(['听点',...cols],r.receivers.flatMap(t=>(t.bands[0].voltage_rms!=null?['全向 dB','设备 dB','电压 mV']:['全向 dB','设备 dB']).map((str,j)=>[alias(t.receiver)+' · '+str,...t.bands.map(b=>j===2?fmt(1000*b.voltage_rms,5):fmt(j?db(b.indicated_mean_square_pa2):b.spl_z_db))])))
   const values=r.receivers.map(a=>a.bands[Math.min(1,cols.length-1)]?.spl_z_db).filter(Number.isFinite)
   set('aeSummary',values.length?`${cols[Math.min(1,cols.length-1)]}　${values.length} 个有效点　·　全向极差 ${fmt(Math.max(...values)-Math.min(...values))} dB`:'声压为零时不显示对数值')
   const changes=r.receivers.flatMap(t=>t.bands.flatMap(b=>b.channels.map(c=>c.truncation_relative))).filter(Number.isFinite)
   if(changes.length)set('aeSummary',$('aeSummary').textContent+' · 相邻阶次最大相对变化 '+fmt(100*changes.reduce((s,x)=>Math.max(s,x),0),1)+'%（敏感性提示）')
   tip=values.length<2?'在主工作台增加听点后，可比较不同位置的覆盖差异。':'极差反映不同听点的覆盖差异。可试算阵列增益并查看各频带是否同时改善。'
  }else if(m==='field'){
   aeVolume.render(record)
   tip='颜色来自能量换算。灰色表示遮挡或无有效样本。等值面按线性能量插值，精确位置请用探针直接重算。'
  }else if(m==='self_echo'){
   table(['声源','路径','首达 ms',...r.hz.map(f=>f+' Hz · m⁻¹')],r.rows.map(b=>[alias(b.source),b.reflections,b.first_geometric_s==null?'—':fmt(b.first_geometric_s*1000),...b.magnitude_per_m.map(x=>fmt(x,5))]))
   tip='仅看返回点的散射场。反射路径短时，可在最近墙面试加吸声并复算。'
  }else if(m==='statistics'){
   table(['Hz','等效吸声量 m²','Sabine · s','Eyring · s','Millington · s'],r.bands.map(b=>[b.hz,fmt(b.absorption_area_m2),fmt(b.sabine_s),fmt(b.eyring_s),fmt(b.millington_sette_s)]))
   tip='扩散场假设下，增大相应频带的吸声量通常会缩短衰减时间。这里没有座位间差异。'
  }else if(m==='modes'){
   table(['频率 Hz','阶次','类型'],r.modes.map(x=>[fmt(x.hz),x.index.join(' · '),({axial:'轴向',tangential:'切向',oblique:'斜向',uniform:'均匀'})[x.class]]))
   tip='密集低频峰值得复查。对照多个听点的波动结果，空房本征频率无法直接给出峰值声级。'
  }else if(m==='fem'||m==='bem'){
   set('aeSummary',r.unknowns+' 个未知量 · '+r.linear_solver+' · 最大边长 '+fmt(r.max_edge_m,3)+' m')
   table(['频率 Hz','探针','|p| Pa','相位 °','残差','每波长单元'],r.bands.flatMap(b=>b.pressure_pa.map((p,k)=>[b.hz,original?.receivers[k]?.id||k+1,fmt(rms(p),6),fmt(Math.atan2(p[1],p[0])*180/Math.PI),b.residual.toExponential(2),fmt(b.ppw)])))
   tip='线性残差只度量方程组求解。请用更细网格复算同一位置，并比较压力变化。'
  }else if(m==='tune'){
   table(['声源','增益变化 dB'],r.values.map((x,j)=>[alias(r.variables[j].id),fmt(x-r.initial_values[j])]))
   set('aeSummary','目标损失 '+fmt(r.initial.loss)+' → '+fmt(r.best.loss)+'　·　'+r.evaluations+' 次求解')
   $('aeApply').disabled=action!=='tune'||r.improvement<=0
   tip='目标值越小越好，请同时检查最大增益及各频带误差。局部搜索不保证全局最优。'
  }else if(m==='uncertainty'||m==='ensemble'){
   table(['听点 · Hz','预测 dB','输入 σ','模型 σ','合成 σ','比较 σ','均值标准误','阶数变化'],r.rows.map((b,j)=>[b.receiver?alias(b.receiver)+' · '+b.hz:j+1,...[b.mean_z_db,b.within_input_sd_db,b.between_models_sd_db,b.prediction_sd_db,b.comparison_sd_db,b.monte_carlo_mean_se_db,b.order_sensitivity_rms_db].map(x=>fmt(x,3))]))
   tip='输入和模型的标准差均以 dB 表示。若阶数变化较大，请增加反射阶数检查稳定性。该差值不是置信区间。'
  }else if(m==='flythrough'){
   set('aeSummary',r.frames+' 帧 · '+r.sample_rate_hz+' Hz · 峰值 '+fmt(r.max_abs,4)+' · 多普勒比 '+r.doppler_ratio.map(x=>fmt(x,5)).join(' – '))
   if(action==='fly'){await aeAudio.render(record);if(last!==record)return}
   tip='方向声场为一阶 Ambisonics。立体声预听仅用于比较，不能代替个体化双耳响应。'
  }else if(m==='validate'){
   table(['表面','面积 m²','法线'],r.panels.map(p=>[p.id,fmt(p.area_m2),p.normal.map(x=>fmt(x,3)).join(', ')]))
   set('aeSummary','几何校验通过　·　'+(r.volume_m3==null?'开放边界':fmt(r.volume_m3)+' m³'))
   tip='几何检查不包含材料真实性。确认尺寸和材料映射后再计算听点。'
  }else $('aeRawBox').open=true
  set('aeTip','参考建议　'+tip)
  $('aeCsv').disabled=!csv.length;$('aeSave').disabled=false
 }
 async function run(a,action='solve',override){
  reset('准备计算…');const stamp=seq
  $('aeCancel').disabled=false
  try{
   const base=override||action==='custom'?{}:action==='fly'?{original:effective(),...toAcousticScene(effective())}:current(a)
   let req
   if(override)req=override
   else if(action==='custom')req=custom()
   else{
    info(base.original)
    req=['fem','bem'].includes(action)?await wave(action,base,stamp):action==='fly'?await aeAudio.input(base):inputs(action,base)
   }
   const response=await compute(req,stamp)
   if(stamp!==seq)return
   last={action,original:base.original,names:base.names||{},request:req,response}
   await showResult(last);if(stamp!==seq)return
   message('完成 · '+(labels[req.method]||req.method)+' · '+(req.options?.level||'L2'))
   set('aeOpen','声学分析 ✓')
   return last
  }catch(e){
   if(stamp===seq){
    if(action==='solve'&&window.aeMixBox?.enabled())document.getElementById('mxOn').checked=false
    reset('失败 · '+e.message)
    set('aeOpen','声学分析 · 请检查')
   }
  }finally{if(stamp===seq)$('aeCancel').disabled=true}
 }
 $('aeApply').onclick=async()=>{
  const item=last
  if(item?.action!=='tune'||item.response.result.improvement<=0)return
  try{
   const next=structuredClone(s),r=item.response.result
   r.values.forEach((x,j)=>{
    const id=item.names[r.variables[j].id],src=next.sources.find(z=>z.id===id)
    if(!src)throw Error('找不到工程声源 '+id)
    src.level_db+=x-r.initial_values[j]
   })
   await api('/v1/validate',Coupling.compile(next,docState))
   if(item!==last)return
   panel.close();s=next;controls();update();await solve()
  }catch(e){message('无法应用 · '+e.message)}
 }
 const list=$('aeCases')
 for(const [key,x]of Object.entries(cases))list.add(new Option((labels[x.method]||x.method)+' · '+key,key))
 list.value='05-array';loadEditor(cases[list.value])
 list.onchange=()=>loadEditor(cases[list.value])
 $('aeCurrent').onclick=()=>{try{loadEditor(inputs('solve',current()))}catch(e){message(e.message)}}
 $('aeInput').onclick=()=>{try{save('请求',custom())}catch(e){message(e.message)}}
 $('aeEditor').oninput=()=>reset('请求已改动')
 $('aeImport').onclick=()=>$('aeFile').click()
 $('aeFile').onchange=async e=>{
  const file=e.target.files[0];if(!file)return
  try{
   if(file.size>32*1024*1024)throw Error('请求超过 32 MiB')
   const version=seq,x=JSON.parse(await file.text()),q=x.request||x.audit?.request||x
   if(version!==seq)return
   if(q.schema!=='roomtone.compute/2.0')throw Error('请求格式错误')
   loadEditor(q)
  }catch(e){message(e.message)}finally{e.target.value=''}
 }
 $('aeSave').onclick=()=>{if(last)save(last.request.method,last)}
 $('aeCsv').onclick=()=>{
  const cell=x=>'"'+String(x).replace(/^[\s]*[=+@\t]|^\s*-(?!\d)/,"'$&").replaceAll('"','""')+'"'
  download('结果.csv',new Blob(['\ufeff'+csv.map(r=>r.map(cell).join(',')).join('\r\n')],{type:'text/csv'}))
 }
 $('aeCancel').onclick=()=>reset('已请求取消')
 $('aeClose').onclick=()=>panel.close()
 $('aeOpen').onclick=()=>{if(!panel.open)panel.showModal();if(s&&!['exchange','expert'].includes(selected))info(effective());if(selected==='points'&&!last&&$('aeCancel').disabled&&out?.grid)run(null,'solve')}
 panel.onclose=()=>{aeAudio.stop();if(!$('aeCancel').disabled)reset('已取消')}
 for(const el of panel.querySelectorAll('[data-tab]'))el.onclick=()=>select(el.dataset.tab)
 for(const el of panel.querySelectorAll('[data-run]'))el.onclick=()=>run(null,el.dataset.run)
 for(const el of panel.querySelectorAll('.aeOpts :is(input,select)'))el.oninput=()=>reset('参数已变化，请复算')
 addEventListener('roomtone-edit',()=>{reset('工程已变更，请重新计算');window.aeMixBox?.invalidate();window.aeExchangeBox?.invalidate()})
 window.aeLab={run,reset,select,request,current,compute,showResult,message,download,save,table,fmt,db,num,show,set,number,get stamp(){return seq},get record(){return last},loadEditor}
 window.studio7=(a,action)=>{if(selected!=='points')select('points');return run(a,action)}
 select('points')
})()
