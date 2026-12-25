'use strict';
let motionBusy=false,motionPending=false,motionIndex=0;
let ac,player,bus,startAt=0,offset=0,lengthSec=0,audioEpoch=0,motionTimer,currentClip,wireNodes=[],playingSource,analysed,analysisEpoch=0,referenceWave;
function audioContext(){return ac??=new AudioContext({sampleRate:48000})}
let pendingPCM,partition,partitionLevel,tailTimer,tailEnd=0,tailSeconds=0;
function closePartition(node,level){
 node.port.onmessage=node.onprocessorerror=null;
 node.port.postMessage({stop:true});node.port.close();node.disconnect();level.disconnect()
}
function stopAudio(keep=false){
 clearTimeout(tailTimer);tailEnd=tailSeconds=0;
 pendingPCM?.abort();pendingPCM=null;
 if(partition){closePartition(partition,partitionLevel);partition=partitionLevel=null}
 ++audioEpoch;++motionIndex;motionPending=false;clearTimeout(motionTimer);if(player){player.onended=null;try{if(player.stream)player.stream.stop();else player.stop()}catch{}player.disconnect();player=null}
 for(const x of wireNodes){x.disconnect();x.gainNode.disconnect()}wireNodes=[];if(bus){bus.disconnect();bus.limiter.disconnect();bus=null}currentClip=null;
 if(!keep){$('clock').textContent='0.0 s';offset=0;$('seek').value=0}
 $('listen').textContent=keep?'继续':'试听';$('playing').textContent=keep?'已暂停':'已停止'
}
function selected(){return s.sources.find(t=>t.id===sourceId)||s.sources[0]}
function analysisBody(fast=false){
 const scene=effective(),source=selected().id;if(!scene.sources.some(v=>v.id===source))throw Error('请先启用所选声源');
 return {...responseOptions(scene),scene,source,receiver:$('rx').value,fast}
}
function makeIR(c,m){
 const a=c.createBuffer(2,m.left.length,m.fs);
 a.copyToChannel(Float32Array.from(m.left),0);a.copyToChannel(Float32Array.from(m.right),1);return a
}
// Keep both convolution branches connected. Only replace the buffer on a
// silent branch, after the last fade has actually finished on the audio clock.
let fadeUntil=0;
function linkedFilter(m,duration){
 // Rust supplies arrays at 48 kHz. Never allocate a temporary native
 // AudioBuffer or edit the rendering graph on a partition update.
 if(m.fs!==48000||m.left.length!==m.right.length)throw Error('响应通道或采样率无效');
 const ears=[m.left,m.right].map(RoomFFT.encode),filter={ears,fade:Math.round(duration*ac.sampleRate)};
 if(!partition){
   const node=partition=new AudioWorkletNode(ac,'roomtone-partition-v1',{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[2],channelCount:1,channelCountMode:'explicit',processorOptions:{initial:filter}});
   const fault=()=>{if(node===partition){stopAudio();err('卷积处理异常，请重新试听')}};
   node.onprocessorerror=fault;
   node.port.onmessage=({data})=>{if(data?.queued!=null)node.queued=data.queued;else fault()};
   partitionLevel=ac.createGain();
   player.connect(node);node.connect(partitionLevel);partitionLevel.connect(bus)
 }else{
   partition.port.postMessage({...filter,token:revision},ears.map(a=>a.buffer))
 }
 fadeUntil=ac.currentTime+duration
}
function listenFilter(m,duration){
 if(partition&&!m.transport&&m.left.length<=16384)return linkedFilter(m,duration);
 // When a room edit crosses the partition limit, prime the native filter
 // before fading out the old response. Keep this take on the native path.
 const retiring=partition,level=partitionLevel;
 const buffer=makeIR(ac,m);
 const create=()=>{
  const wet=ac.createConvolver(),level=ac.createGain();
  wet.normalize=false;wet.gainNode=level;level.gain.value=0;
  player.connect(wet);wet.connect(level);level.connect(bus);
  return wet
 };
 const initial=!wireNodes.length;
 if(initial)wireNodes=[create(),create()];
 const [old,next]=wireNodes;
 next.buffer=buffer;
 const t=ac.currentTime;
 const switchAt=t+(initial&&!retiring?0:Math.max(0,m.arrivals[0].ms/1000)+.006);
 fadeUntil=switchAt+duration;
 const prior=old.gainNode.gain,now=next.gainNode.gain;
 prior.cancelAndHoldAtTime(switchAt);prior.linearRampToValueAtTime(0,fadeUntil);
 now.cancelScheduledValues(t);now.setValueAtTime(0,t);now.setValueAtTime(0,switchAt);
 now.linearRampToValueAtTime(1,fadeUntil);
 wireNodes=[next,old];
 if(retiring){
   partition=partitionLevel=null;
   level.gain.setValueAtTime(1,switchAt);
   level.gain.linearRampToValueAtTime(0,fadeUntil);
   const end=fadeUntil,stamp=audioEpoch;
   function retire(){
     if(stamp===audioEpoch&&ac.currentTime<end){setTimeout(retire,30);return}
     if(stamp===audioEpoch)player.disconnect(retiring);
     closePartition(retiring,level)
   }
   setTimeout(retire,Math.max(1,(end-t)*1000))
 }
}
function moveAudio(){
 clearTimeout(motionTimer);if(!player||tailEnd||!$('wet').checked)return;
 ++motionIndex;
 if(motionBusy){motionPending=true;return}
 motionTimer=setTimeout(motionRequest,45)
}
async function motionRequest(){
 if(!player||tailEnd||!$('wet').checked)return;
 const stamp=audioEpoch,r=revision,who=$('rx').value,seq=motionIndex,start=performance.now();
 const live=()=>!tailEnd&&stamp===audioEpoch&&seq===motionIndex&&r===revision&&who===$('rx').value&&player;
 motionBusy=true;motionPending=false;
 try{
 if(playingSource!==sourceId)throw Error('声源变更，请重新试听');
 const m=await api('/v1/analyze',analysisBody(true));
 while(live()&&ac.currentTime<fadeUntil)await new Promise(resolve=>setTimeout(resolve,12));
 if(live()){listenFilter(m,.035);tailSeconds=m.left.length/m.fs;$('playing').textContent='动态更新 · r'+r+' · 请求 '+Math.round(performance.now()-start)+' ms'}
 }catch(e){if(live()){stopAudio();err(e.message)}}
 finally{motionBusy=false;if(motionPending&&player)moveAudio()}
}
function stim(c){
 const b=c.createBuffer(1,96000,48000),a=b.getChannelData(0);let seed=73;
 for(let i=0;i<a.length;i++){const t=i/48000;seed=(Math.imul(seed,1664525)+1013904223)>>>0;
 const noise=seed/2147483648-1;
 a[i]=.32*Math.min(1,(2-t)*50)*($('stim').value==='tone'?Math.sin(2*Math.PI*440*t):$('stim').value==='sweep'?Math.sin(2*Math.PI*(80*t+900*t*t)):$('stim').value==='noise'?noise:noise*Math.exp(-30*(t%.5)))}
 return b
}
async function getClip(c,id){
 const a=docState.clips[id];if(!a||$('stim').value!=='file')return stim(c);
 if(a.legacyIndex!==undefined){
 const pcm=RoomScene.load(docState.imported).sources[a.legacyIndex].customAudio;
 const buf=c.createBuffer(1,pcm.channels[0].length,pcm.sampleRate);const v=buf.getChannelData(0);
 for(const ch of pcm.channels)for(let i=0;i<v.length;i++)v[i]+=ch[i]/pcm.channels.length;return buf
 }
 const data=Uint8Array.from(atob(a.data),x=>x.charCodeAt(0));const sample=await c.decodeAudioData(data.buffer);
 if(sample.duration>600)throw Error('试听最长 10 分钟，长文件仍可在原版处理');
 if(sample.numberOfChannels===1)return sample;
 const b=c.createBuffer(1,sample.length,sample.sampleRate),v=b.getChannelData(0);
 for(let j=0;j<sample.numberOfChannels;j++){const q=sample.getChannelData(j);for(let i=0;i<v.length;i++)v[i]+=q[i]/sample.numberOfChannels}
 return b
}
async function playClip(){
 if(tailEnd){stopAudio();return}
 if(player){offset=Math.max(0,ac.currentTime-startAt)%lengthSec;stopAudio(true);return}
 pendingPCM?.abort();pendingPCM=null;
 const stamp=++audioEpoch,r=revision,who=$('rx').value;const c=audioContext();await c.resume();
 if(stamp!==audioEpoch||r!==revision||who!==$('rx').value)return;
 const body=analysisBody(true);const wet=$('wet').checked;const linked=recording(body.source);
 const [clip,m]=await Promise.all([linked||getClip(c,body.source),wet?api('/v1/analyze',body):null]);
 if(stamp!==audioEpoch||r!==revision||who!==$('rx').value)return;currentClip=clip;playingSource=body.source;
 let playPCM;
 const legacyStream=linked?.kind==='pcm'&&(!c.audioWorklet||!globalThis.AudioWorkletNode||c.sampleRate!==48000);
 if(linked?.kind==='pcm'&&!legacyStream){
   const ctrl=pendingPCM=new AbortController();
   try{
     playPCM=await RoomStream.prepare(c,linked,offset%clip.duration,$('repeat').checked,ctrl.signal);
     if(stamp!==audioEpoch||r!==revision||who!==$('rx').value){ctrl.abort();if(ctrl===pendingPCM)pendingPCM=null;return}
   }catch(e){if(!ctrl.signal.aborted){stopAudio();throw e}return}
 }
 try{
 player=linked?c.createGain():c.createBufferSource();if(!linked){player.buffer=clip;player.loop=$('repeat').checked;}bus=c.createGain();bus.gain.value=+$('volume').value;
 const limiter=c.createDynamicsCompressor();limiter.threshold.value=-6;limiter.ratio.value=18;bus.limiter=limiter;bus.connect(limiter);limiter.connect(c.destination);
 if(wet&&playPCM&&!m.transport&&m.left.length<=16384)linkedFilter(m,.012);
 else if(wet)listenFilter(m,.012);else player.connect(bus);
 tailSeconds=wet?m.left.length/m.fs:0;
 player.onended=()=>{
  if(stamp!==audioEpoch)return;
  if(!playPCM){stopAudio();return}
  // Let the final partial quantum, full response and compressor look-ahead
  // drain on the audio clock. A manual stop invalidates this timer.
  tailEnd=Math.max(c.currentTime,startAt+lengthSec)+tailSeconds+.012;
  function drain(){
    if(stamp!==audioEpoch)return;
    if(c.currentTime>=tailEnd)stopAudio();
    else tailTimer=setTimeout(drain,Math.max(12,(tailEnd-c.currentTime)*1000))
  }
  drain()
 };
 lengthSec=clip.duration;offset=offset%lengthSec;startAt=c.currentTime-offset;
 if(linked){
 startAt+=.12;
 const fail=e=>{if(stamp===audioEpoch){stopAudio();err(e.message)}};
 player.stream=playPCM?playPCM(player,startAt+offset,player.onended,fail):RoomStream.start(c,[{linkedAudio:linked}],[{source:player}],startAt+offset,offset,lengthSec,$('repeat').checked,player.onended,fail)
 }else player.start(0,offset);
 $('listen').textContent='暂停';$('playing').textContent=(wet?(body.transport?'输运双耳':'早期双耳'):'干声')+' · '+body.source+(legacyStream?' · 兼容分块模式，时钟未验证':'')
 }catch(e){if(stamp===audioEpoch)stopAudio();throw e}
}
function wav(left,right,fs){
 const n=left.length,buf=new ArrayBuffer(44+6*n),v=new DataView(buf);
 const str=(i,x)=>[...x].forEach((a,j)=>v.setUint8(i+j,a.charCodeAt(0))),u=(i,x)=>v.setUint32(i,x,true),h=(i,x)=>v.setUint16(i,x,true);
 str(0,'RIFF');u(4,buf.byteLength-8);str(8,'WAVEfmt ');u(16,16);h(20,1);h(22,2);u(24,fs);u(28,6*fs);h(32,6);h(34,24);str(36,'data');u(40,n*6);
 let peak=0;for(let i=0;i<n;i++)peak=Math.max(peak,Math.abs(left[i]),Math.abs(right[i]));
 if(!Number.isFinite(peak))throw Error('异常音频电平');
 peak=Math.max(1,peak/.985);
 for(let i=0,k=44;i<n;i++)for(const a of [left,right]){const x=Math.round(a[i]/peak*8388607);v.setUint8(k++,x);v.setUint8(k++,x>>8);v.setUint8(k++,x>>16)}
 if(peak>1)$('playing').textContent='导出峰值保护 × '+(1/peak).toPrecision(4);
 return new Blob([buf],{type:'audio/wav'})
}
async function exportAudio(){
 const linked=recording(sourceId);if(linked)return renderLinked(linked);
 const stamp=revision,generation=editNumber,body=analysisBody(true),clip=await getClip(audioContext(),body.source);
 if(clip.duration>90)throw Error('单次离线合成最多 90 秒。请分段或使用旧版长音频工作流');
 const m=await api('/v1/analyze',body);
 const c=new OfflineAudioContext(2,Math.ceil(clip.duration*48000)+m.left.length,48000),p=c.createBufferSource(),f=c.createConvolver();f.normalize=false;f.buffer=makeIR(c,m);p.buffer=clip;p.connect(f);f.connect(c.destination);p.start();
 const a=await c.startRendering();if(stamp!==revision||editNumber!==generation||body.source!==sourceId||body.receiver!==$('rx').value)throw Error('输入变化，已放弃旧渲染');
 download(body.transport?'RoomTone-mixed.wav':'RoomTone-early.wav',wav(a.getChannelData(0),a.getChannelData(1),48000))
}
async function measureReference(){
 if(!referenceWave)throw Error('请先导入参考 IR');
 const token=++refEpoch,wave=referenceWave;const pos=+$('startSample').value;if(!Number.isInteger(pos)||pos<0||pos>=wave.left.length)throw Error('起点样本超出波形');
 const m=await api('/v1/ir',{...wave,direct_ms:pos/wave.fs*1000,onset_mode:$('onsetMode').value});
 if(token!==refEpoch||wave!==referenceWave)return;
 $('startSample').value=Math.round(m.direct_ms*wave.fs/1000);
 $('onsetRead').textContent=m.onset?'候选 '+m.onset.candidate+' 帧 · 传统 '+m.onset.legacy+' 帧 · 提前 '+num(m.onset.shiftMs,3)+' ms\n阈值 '+num(m.onset.gateDb)+' dB · '+(m.onset.flags.join(' / ')||'无标记'):'静音';
 $('refRead').textContent='参考 IR · '+measureText(m.metrics);
 $('windows').textContent=m.windows.map((v,i)=>[100,75,50][i]+'% 窗 · T20 '+num(v?.t20,3)+' s · EDT '+num(v?.edt,3)+' s').join('\n');$('refRead').dataset.record=JSON.stringify(m);plotSpectrum()
}
function wireSound(){
 const safe=f=>async()=>{try{await f()}catch(e){err(e.message)}};
 $('listen').onclick=safe(playClip);$('quiet').onclick=()=>stopAudio();
 $('volume').oninput=()=>{if(bus)bus.gain.setTargetAtTime(+$('volume').value,ac.currentTime,.018)};
 $('repeat').onchange=safe(async()=>{if(player?.stream){await playClip();await playClip()}else if(player)player.loop=$('repeat').checked});
 $('seek').onchange=safe(async()=>{const active=!!player;stopAudio(true);offset=lengthSec*+$('seek').value;if(active)await playClip()});
 $('stim').onchange=$('wet').onchange=()=>stopAudio();
 $('chooseAudio').onclick=()=>$('soundFile').click();
 $('soundFile').onchange=safe(async()=>{
 const f=$('soundFile').files[0];if(!f)return;if(docState.clips[sourceId]?.ref)throw Error('请先解绑外部录音');$('soundFile').value='';
 if(f.size>32*1024*1024)throw Error('内嵌音频上限 32 MiB，长文件请关联 WAV');
 const id=sourceId,order=editNumber,ab=await f.arrayBuffer(),decoded=await audioContext().decodeAudioData(ab.slice(0));
 if(decoded.duration>600)throw Error('音频超过 10 分钟');
 if(order!==editNumber||sourceId!==id)throw Error('工程已切换，未附加音频');
 let str='';const bytes=new Uint8Array(ab);for(let i=0;i<bytes.length;i+=16384)str+=String.fromCharCode(...bytes.subarray(i,i+16384));
 stopAudio();docState.clips[id]={data:btoa(str),name:f.name};changed();refreshExtras();queueDraft();$('stim').value='file'
 });
 $('renderAudio').onclick=safe(exportAudio);
 $('irSave').onclick=safe(()=>{if(!analysed)throw Error('请先计算并选择分析');download(analysed.transport?'RoomTone-mixed-IR.wav':'RoomTone-early-IR.wav',wav(analysed.left,analysed.right,analysed.fs))});
 $('refFile').onchange=safe(async()=>{
 const token=++refEpoch,file=$('refFile').files[0];if(!file)return;$('refFile').value='';
 if(file.size>16*1024*1024)throw Error('参考 IR 文件超过 16 MiB');
 const a=await audioContext().decodeAudioData(await file.arrayBuffer());
 if(token!==refEpoch)return;if(a.length>480000)throw Error('参考 IR 解码后超过 480000 帧');
 delete $('refRead').dataset.record;$('onsetRead').textContent=$('windows').textContent=$('refRead').textContent='';plotSpectrum();
 referenceWave={left:Array.from(a.getChannelData(0)),right:Array.from(a.getChannelData(a.numberOfChannels>1?1:0)),fs:a.sampleRate};
 $('startSample').value=0;await measureReference()
 });
 $('remeasure').onclick=safe(measureReference);
 $('refSave').onclick=()=>{if($('refRead').dataset.record)save('IR-review',{reference:JSON.parse($('refRead').dataset.record),simulation:analysed?.ir||null});else err('尚无参考 IR')};
 setInterval(()=>{if(player){const time=tailEnd?lengthSec:Math.max(0,ac.currentTime-startAt)%lengthSec;$('seek').value=time/lengthSec;$('clock').textContent=time.toFixed(1)+' / '+lengthSec.toFixed(1)+' s'}},160)
}
