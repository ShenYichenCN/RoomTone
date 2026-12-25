import {client} from '/v2/sdk.mjs'
const $=id=>document.getElementById(id),api=client(location.origin),ed=$('editor'),list=$('presets'),fmt=x=>JSON.stringify(x,null,2),cv=$('chart'),ctx=cv.getContext('2d'),probe=$('probe')
const labels={self_echo:'同点回声',ports:'多端口耦合',convergence:'网格收敛',flythrough:'动态空间音频',uncertainty:'不确定度分解',validate:'场景验证',environment:'空气与环境',assembly:'多层材料',solve:'阵列频率响应',optimize:'阵列方案',design:'多目标设计',motion:'空间响应',rir:'房间脉冲响应',tune:'自动参数搜索',sensitivity:'输入敏感性',echogram:'到达声能',coupled:'双向耦合',ensemble:'相关不确定度',travel:'动态传播',field:'三维声场切片',modes:'低频模态',hybrid:'混合求解',review_geometry:'几何审查',catalog:'接口目录',extensions:'算法插件',zones:'多区域交换',statistics:'混响时间',rays:'射线追踪',transform:'频域与卷积',ir_metrics:'脉冲指标',calibrate:'校准验证',meter:'数字声级',compare_measurements:'测点对照'}
let cases,record,controller
const status=s=>$('status').textContent=s
function clear(){record=null;$('export').disabled=true;$('headline').textContent='等待计算';for(const k of ['raw','audit','note','info'])$(k).textContent='';cv.style.display='none';probe.hidden=true;probe.replaceChildren();$('progress').value=0;$('data').open=false;$('quality').open=false}
function load(x){clear();ed.value=fmt(x);$('level').value=x.options?.level??'L2';$('backend').value=x.options?.backend??'cpu';$('hint').textContent=x.method==='calibrate'?'合成校准算例，非实测数据':(x.method==='coupled'?'单平面波端口 · 低于横模截止频率':'编辑完整请求 JSON 或导入文件');status('已就绪')}
function read(){let x=JSON.parse(ed.value);if(x?.schema!=='roomtone.compute/2.0'||typeof x.method!=='string'||!x.input)throw Error('需要 roomtone.compute/2.0 完整计算请求');return x}
function download(x,name){let u=URL.createObjectURL(new Blob([fmt(x)],{type:'application/json'})),a=document.createElement('a');a.href=u;a.download=name+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(u),5000)}
function plot(values,labels,unit,grid){
 let data=values.filter(Number.isFinite);if(!data.length)return
 let min=Infinity,max=-Infinity;for(let v of data){min=Math.min(min,v);max=Math.max(max,v)}
 cv.style.display='block';ctx.clearRect(0,0,1080,460);ctx.font='20px Consolas,monospace';ctx.fillStyle='#bad2e3'
 ctx.fillText(unit,16,25)
 if(grid){
 const [w,h]=grid
 for(let i=0;i<values.length;i++){let v=values[i],t=(v-min)/(max-min||1);ctx.fillStyle=v==null?'#33404b':'hsl('+(225-190*t)+',75%,'+(33+t*26)+'%)';ctx.fillRect(35+i%w*1000/w,44+(h-1-Math.floor(i/w))*360/h,1000/w+.5,360/h+.5)}
 ctx.fillStyle='#bad2e3';ctx.fillText('MIN '+min.toFixed(2)+'     MAX '+max.toFixed(2)+'     '+w+' × '+h,36,444);return}
 const pad=(max-min)*.13||1;max+=pad;min-=pad
 const X=i=>100+930*(values.length===1?.5:i/(values.length-1)),Y=v=>385-320*(v-min)/(max-min)
 for(let j=0;j<=4;j++){const v=min+(max-min)*j/4;ctx.fillStyle='#9ab6c9';ctx.fillText(v.toFixed(1),12,Y(v)+6);ctx.fillStyle='#344252';ctx.fillRect(100,Y(v),930,1)}
 ctx.strokeStyle='#77e7c9';ctx.lineWidth=3;ctx.beginPath();let pen=false
 values.forEach((v,i)=>{if(!Number.isFinite(v)){pen=false;return}if(pen)ctx.lineTo(X(i),Y(v));else ctx.moveTo(X(i),Y(v));pen=true});ctx.stroke()
 ctx.textAlign='center'
 values.forEach((v,i)=>{if(i%Math.ceil(values.length/8)===0){ctx.fillStyle='#9ab6c9';ctx.fillText(String(labels?.[i]??i),X(i),430)}if(values.length<=18&&Number.isFinite(v)){ctx.fillStyle='#77e7c9';ctx.beginPath();ctx.arc(X(i),Y(v),6,0,7);ctx.fill();ctx.fillText(v.toFixed(2),X(i),Y(v)-17)}});ctx.textAlign='start'
}
function render(y){
 record=y;$('export').disabled=false
 const r=y.result,m=y.method,run=y.audit?.run,q=run?.quality
 const raw=fmt(r??y.error);$('raw').textContent=raw.slice(0,60000)+(raw.length>60000?'\n预览已截断，请导出完整记录。':'')
 $('audit').textContent=fmt(y.audit??{}).slice(0,60000)
 $('note').textContent=[...q?.restrictions??[],...q?.warnings??[]].join('\n')
 $('info').textContent=[m,run?.elapsed_ms?.toFixed(2)+' ms',q?.grade].join('   /   ')
 if(!y.ok){$('headline').textContent=y.error.message;status(y.error.code==='cancelled'?'已取消':'计算未通过');$('data').open=true;return}
 status('计算完成');$('progress').value=1
 const title=s=>$('headline').textContent=s
 title(labels[m]??m)
 function pick(names,draw){probe.replaceChildren(...names.map((n,i)=>new Option(n,i)));probe.hidden=names.length<2;probe.onchange=()=>draw(+probe.value);draw(0)}
 if(m==='solve')pick(r.receivers.map(t=>t.receiver),i=>{const t=r.receivers[i];title((t.distinct_tone_z_db?.toFixed(2)??'—')+' dB(Z)  ·  '+t.receiver);plot(t.bands.map(b=>b.spl_z_db),t.bands.map(b=>b.hz),'SPL  /  dB(Z)                                      Hz')})
 else if(m==='field'&&r.grid_xyz?.includes(1))pick(r.hz.map(f=>f+' Hz'),i=>{title('声场切片 · '+r.hz[i]+' Hz');plot(r.samples.map(a=>a[1]?.[i]>0?10*Math.log10(a[1][i]/4e-10):null),null,'dB(Z)',r.grid_xyz.filter(x=>x>1).concat([1,1]))})
 else if(m==='travel')plot(r.frames.map(f=>f.delay_samples),null,'Delay / samples')
 else if(m==='rir')pick(r.channels.map(t=>t.source+' → '+t.receiver),i=>plot(r.channels[i].ir_per_m,null,'IR / m⁻¹'))
 else if(m==='statistics')plot(r.bands.map(b=>b.eyring_s),r.bands.map(b=>b.hz),'Eyring / s')
 else if(m==='echogram')pick(r.rows.map(t=>t.receiver+' · '+t.hz+' Hz'),i=>plot(r.rows[i].bins_pa2,null,'Energy / Pa²'))
 else if(m==='design'||m==='optimize'){title('推荐方案 '+r.best_index+' · 目标改善 '+r.improvement.toFixed(3));plot((r.rows??r.candidates).map(v=>v.score),null,'Score')}
 else if(m==='self_echo')pick(r.rows.map(x=>x.source),i=>plot(r.rows[i].magnitude_per_m,r.hz,'Echo / m⁻¹'))
 else if(m==='ports')plot(r.bands[0].ports.map(a=>a.net_power_w),r.bands[0].ports.map(a=>a.tag),'Net power / W')
 else if(m==='flythrough')plot(r.foa_wyzx.map(a=>a[0]),null,'ACN 0 / W')
 else if(m==='convergence')plot(r.steps.map(a=>Math.hypot(...a.bands[0].pressure_pa[0])),r.steps.map(a=>a.unknowns),'Pressure / Pa')
 else if(m==='ensemble'||m==='uncertainty')plot(r.rows.map(t=>t.prediction_sd_db),null,'σ / dB')
 else if(m==='fdtd')plot(r.samples_pa_time_major.filter((_,i)=>i%y.audit.request.input.probes.length===0),null,'Probe 1 / Pa')
 if(cv.style.display==='none')$('data').open=true
}
async function execute(){
 if(controller)return
 clear()
 const ac=new AbortController;controller=ac;const controls=[list,ed,...['run','import','reset','format','level','backend','save'].map($)];controls.forEach(e=>e.disabled=true);$('stop').disabled=false;status('正在提交');$('progress').removeAttribute('value')
 let id
 try{
 let x=read();x.include_request=true
 id=(await api.submit(x)).id
 for(;;){
 if(ac.signal.aborted){await api.cancel(id);status('已请求取消');return}
 const j=await api.status(id)
 if(!['queued','running'].includes(j.state)){render(await api.result(id));return}
 status(j.state==='queued'?'排队中':'计算中 · '+Math.round(j.elapsed_ms)+' ms')
 if(j.total)$('progress').value=Math.min(1,j.done/j.total)
 await new Promise(r=>setTimeout(r,45))
 }
 }catch(e){if(id)await api.cancel(id).catch(()=>{});status('请求失败');$('note').textContent=e.message}
 finally{controller=null;controls.forEach(e=>e.disabled=false);$('stop').disabled=true;if(!record?.ok)$('progress').value=0}
}
$('stop').onclick=()=>controller?.abort()
$('run').onclick=execute
$('reset').onclick=list.onchange=()=>load(cases[list.value])
$('export').onclick=()=>download(record,'RoomTone-'+record.method)
$('import').onclick=()=>$('file').click()
$('file').onchange=async e=>{try{const f=e.target.files[0];if(!f)return;if(f.size>32*1024*1024)throw Error('超过 32 MiB');let x=JSON.parse(await f.text());x=x.audit?.request??x;if(x.schema!=='roomtone.compute/2.0'||!x.method||!x.input)throw Error('仅接受 v2 请求或含请求的记录');if(!controller){cases.imported=x;if(!list.querySelector('option[value=imported]'))list.add(new Option('导入请求','imported'));list.value='imported';list.selectedOptions[0].textContent='导入请求 · '+x.method;load(x);status('已导入 '+x.method)}}catch(e){status(e.message)}finally{e.target.value=''}}
$('save').onclick=()=>{try{download(read(),'RoomTone-input')}catch(e){status(e.message)}}
$('format').onclick=()=>{try{load(read())}catch(e){status(e.message)}}
ed.oninput=()=>{clear();status('输入已更改');try{let x=read();$('level').value=x.options?.level??'L2';$('backend').value=x.options?.backend??'cpu'}catch{}}
for(const k of ['level','backend'])$(k).onchange=()=>{try{const x=read();x.options={...x.options,[k]:$(k).value};load(x)}catch(e){status(e.message)}}
try{
 cases=await (await fetch('/v2/examples.json')).json()
 for(const [name,x] of Object.entries(cases))list.add(new Option((labels[x.method]??x.method.toUpperCase())+'  ·  '+name,name))
 list.value='05-array';load(cases[list.value])
 const cat=await api.compute('catalog',{})
 $('nav').textContent='本机引擎在线  /  '+cat.result.builtins.length+' 个接口'
 await execute()
}catch(e){status(e.message)}

