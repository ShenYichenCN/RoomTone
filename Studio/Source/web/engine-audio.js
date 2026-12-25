'use strict'
;(()=>{
 const {run,num,number,download,message,reset,set,fmt}=aeLab,$=id=>document.getElementById(id)
 const fs=48000
 $('aeFly').innerHTML=`<p>比较两种响应。A 使用主工程所选声源和听点的静态双耳响应，B 从相同位置出发，以恒速移动。空输入使用单位脉冲。文件只在本机解码，取前四秒并混合为单声道。</p>
 <div class="aeOpts"><label>本地音频<input type="file" id="faClip" accept="audio/wav,audio/flac,audio/ogg"></label><label>解码方式<select id="faKind"><option value="stereo">一阶虚拟心形对</option><option value="hrtf">外部 HRIR · 四个方向</option></select></label><label>HRIR 数据<input type="file" id="faHrir" accept=".json"></label></div>
 <details><summary>轨迹与渲染条件</summary><p id="faFrom"></p>
 <div class="aeOpts">${['S','R'].map((t,k)=>['X','Y','Z'].map(a=>num('Fly'+t+a,(k?'听点':'声源')+'终点 '+a+' · m',1,.001,10000)).join('')).join('')}${num('FlyTime','移动时长 · s',1,.1,4)}</div>
 <p>B 使用全向点源和六面一阶反射，以 1 kHz 吸声及散射估计镜面压力系数。仅计算矩形房间，不计家具、贴片、屏障和晚期混响。A 与 B 的物理模型有差别。HRIR 输入按前、左、后、右四方位，六扬声器版为正八面体基本解码，通道依次为前、左、后、右、上、下，无低音管理。浮点导出保留原幅度，播放前请先检查峰值。</p></details>
 <div class="aeBar"><button id="faRender" class="aePrimary">生成 A / B</button><button id="faA" disabled>听 A · 静态</button><button id="faB" disabled>听 B · 动态</button><button id="faStop">停止</button><button id="faBRIR" disabled>双耳响应 WAV</button><button id="faFOA" disabled>四声道 FOA</button><button id="faOct" disabled>六扬声器解码</button><button id="faStereo" disabled>B 立体声</button></div>
 <p id="faInfo"></p>`
 let src,rx,audio,reference,buffer,hrir,graph
 let playVersion=0
 function stop(){playVersion++;if(graph){for(const n of graph.nodes)try{n.stop()}catch{}graph=null}}
 function clear(){
  stop();audio=reference=buffer=null
  for(const k of ['A','B','BRIR','FOA','Oct','Stereo'])$('fa'+k).disabled=true
  set('faInfo','建议从低音量开始。A / B 使用同一保护增益。')
 }
 function setup(){
  clear()
  const a=effective();src=a.sources.find(s=>s.id===selected().id)||a.sources[0];rx=a.receivers.find(r=>r.id===$('rx').value)||a.receivers[0]
  for(const [t,p]of [['S',src],['R',rx]])['X','Y','Z'].forEach((v,j)=>$('aeFly'+t+v).value=p.pos[j])
  set('faFrom',src.id+' ['+src.pos+'] → '+rx.id+' ['+rx.pos+']　·　单位 m')
 }
 function track(a,t,duration){
  const to=['X','Y','Z'].map(v=>number('Fly'+t+v))
  return [{time_s:0,pos_m:a.pos},{time_s:duration,pos_m:to}]
 }
 const offline=(len=1)=>new OfflineAudioContext(2,len,fs)
 async function input(base){
  const f=$('faClip').files[0],bank=$('faHrir').files[0],duration=number('FlyTime'),stamp=aeLab.stamp
  let samples=[1]
  if(f){
   if(f.size>32*1048576)throw Error('文件超过 32 MiB')
   const pcm=await offline().decodeAudioData(await f.arrayBuffer())
   const n=Math.min(pcm.length,4*fs);samples=new Array(n).fill(0)
   for(let j=0;j<pcm.numberOfChannels;j++){const ch=pcm.getChannelData(j);for(let k=0;k<n;k++)samples[k]+=ch[k]/pcm.numberOfChannels}
   if(samples.some(x=>Math.abs(x)>1||!Number.isFinite(x)))throw Error('输入超过满刻度，请先调整增益')
  }
  let filters=null
  if($('faKind').value==='hrtf'){
   if(!bank||bank.size>4e6)throw Error('请选择 48 kHz 四方向 HRIR 数据')
   filters=JSON.parse(await bank.text())
   if(filters.schema!=='roomtone.hrir/1'||!filters.reference?.trim()||filters.rate!==fs||!Array.isArray(filters.lr)||filters.lr.length!==4||filters.lr.some(pair=>!Array.isArray(pair)||pair.length!==2||pair.some(a=>!Array.isArray(a)||!a.length||a.length>4096||a.some(x=>!Number.isFinite(x)||Math.abs(x)>10))))throw Error('HRIR 格式、采样率或数值不正确')
  }
  if(stamp!==aeLab.stamp)throw Error('输入已变更')
  const a=base.original
  const m=await api('/v1/analyze',{...responseOptions(structuredClone(a)),scene:a,source:src.id,receiver:rx.id,fast:true})
  if(stamp!==aeLab.stamp)throw Error('输入已变更')
  reference=m;hrir=filters
  const reflection=a.room.walls.map(id=>{const mat=a.materials.find(v=>v.id===id);return Math.sqrt((1-mat.alpha[1])*(1-mat.scatter))})
  return requestBody(base.scene,reflection,samples,duration)
 }
 function requestBody(scene,reflection,samples,duration){
  return aeLab.request('flythrough',{environment:scene.environment,size_m:scene.room.size_m,reflection,reference_hz:1000,reference:'Studio 1 kHz specular estimate, positive real pressure',receiver:track(rx,'R',duration),pose:{yaw_deg:rx.device.yaw,pitch_deg:rx.device.pitch},sample_rate_hz:fs,first_frame:0,frames:Math.min(262144,Math.ceil(Math.max(samples.length,fs*duration)+fs*.4)),voices:[{source:track(src,'S',duration),samples,start_frame:0,gain_db:0}]})
 }
 function convolve(c,data,ir){
  const p=c.createBufferSource(),f=c.createConvolver()
  f.normalize=false;f.buffer=ir;p.buffer=c.createBuffer(1,data.length,fs);p.buffer.copyToChannel(Float32Array.from(data),0)
  p.connect(f).connect(c.destination);p.start()
 }
 async function render(rec){
  const stamp=aeLab.stamp,m=reference,h=hrir
  const result=rec.response.result,foa=result.foa_wyzx,x=rec.request.input.voices[0].samples
  const n=Math.max(x.length-1+Math.ceil(m.left.length*fs/m.fs),foa.length+(h?Math.max(...h.lr.flat().map(v=>v.length))-1:0))
  const ca=offline(n);convolve(ca,x,makeIR(ca,m))
  const a=await ca.startRendering()
  let b
  if(h){
   const cb=offline(n)
   for(let k=0;k<4;k++){
    const [l,r]=h.lr[k],ir=cb.createBuffer(2,Math.max(l.length,r.length),fs)
    ir.copyToChannel(Float32Array.from(l),0);ir.copyToChannel(Float32Array.from(r),1)
    const angle=k*Math.PI/2
    convolve(cb,foa.map(([w,y,z,x])=>(w+2*y*Math.sin(angle)+2*x*Math.cos(angle))/4),ir)
   }
   b=await cb.startRendering()
   rec.hrir=h
  }else{
   b=ca.createBuffer(2,n,fs)
   const l=b.getChannelData(0),r=b.getChannelData(1)
   for(let i=0;i<foa.length;i++){const [w,y,z,x]=foa[i];l[i]=.5*w+.353553*(x+y);r[i]=.5*w+.353553*(x-y)}
  }
  if(stamp!==aeLab.stamp)return
  let peak=0
  for(const clip of [a,b])for(const j of [0,1])for(const x of clip.getChannelData(j)){if(!Number.isFinite(x))throw Error('渲染出现非有限值');peak=Math.max(peak,Math.abs(x))}
  audio=[a,b];buffer=foa;audio.gain=.16/Math.max(1,peak)
  rec.static={render_peak:peak,source:src.id,receiver:rx.id,frames:m.left.length,fs:m.fs,decode:h?'four HRIR':'cardioid pair'}
  set('faInfo',`A / B 已就绪　·　${fmt(n/fs,2)} s　·　A 双耳响应 ${m.left.length} 帧　·　B ${h?'四方位 HRIR':'立体声解码'}　·　共同试听增益 ${fmt(audio.gain,4)}`)
  for(const k of ['A','B','BRIR','FOA','Oct','Stereo'])$('fa'+k).disabled=false
 }
 async function play(index){
  const clips=audio,c=audioContext(),version=playVersion;await c.resume()
  if(!clips||clips!==audio||version!==playVersion)return
  const t=c.currentTime
  if(!graph){
   const nodes=clips.map(clip=>{const n=c.createBufferSource();n.buffer=clip;n.loop=true;return n})
   const gains=nodes.map(n=>{const g=c.createGain();g.gain.value=0;n.connect(g).connect(c.destination);return g})
   nodes.forEach(n=>n.start(t+.02));graph={nodes,gains}
  }
  graph.gains.forEach((g,k)=>{g.gain.cancelAndHoldAtTime(t);g.gain.linearRampToValueAtTime(index===k?clips.gain:0,t+.03)})
 }
 function octa([w,y,z,x]){
  return [x,y,-x,-y,z,-z].map(d=>(w+3*d)/6)
 }
 function floatWav(rows){
  const channels=rows[0].length,stride=channels*4
  const b=new ArrayBuffer(44+stride*rows.length),v=new DataView(b)
  function txt(i,t){for(let k=0;k<t.length;k++)v.setUint8(i+k,t.charCodeAt(k))}
  const u=(i,n)=>v.setUint32(i,n,true),h=(i,n)=>v.setUint16(i,n,true)
  txt(0,'RIFF');u(4,b.byteLength-8);txt(8,'WAVEfmt ');u(16,16);h(20,3);h(22,channels);u(24,fs);u(28,fs*stride);h(32,stride);h(34,32);txt(36,'data');u(40,b.byteLength-44)
  let p=44;for(const row of rows)for(const x of row){v.setFloat32(p,x,true);p+=4}
  return new Blob([b],{type:'audio/wav'})
 }
 $('faRender').onclick=()=>run(null,'fly')
 $('faA').onclick=()=>play(0).catch(e=>message(e.message));$('faB').onclick=()=>play(1).catch(e=>message(e.message))
 $('faStop').onclick=stop
 function export24(name,l,r,rate){
  let peak=1
  for(const ch of [l,r])for(const x of ch)peak=Math.max(peak,Math.abs(x))
  const trim=a=>peak>1?Float32Array.from(a,x=>x/peak):a
  download(name+'.wav',wav(trim(l),trim(r),rate))
  if(peak>1)message(name+' 防过载缩放 × '+fmt(1/peak,6))
 }
 $('faBRIR').onclick=()=>export24('BRIR',reference.left,reference.right,reference.fs)
 $('faStereo').onclick=()=>export24('stereo',audio[1].getChannelData(0),audio[1].getChannelData(1),fs)
 $('faFOA').onclick=()=>download('ACN-SN3D.wav',floatWav(buffer))
 $('faOct').onclick=()=>download('octahedron-FLBRUD.wav',floatWav(buffer.map(octa)))
 $('aeFly').oninput=()=>reset('音频输入已变更')
 window.aeAudio={setup,octa,input,render,stop,reset:clear,get ready(){return !!audio}}
})()
