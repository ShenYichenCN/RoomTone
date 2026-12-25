'use strict';
// Only descriptors enter project snapshots. File objects stay in the current page.
const links=new Map();
let transfer;
function closeRecording(){if(transfer)transfer.abort();links.clear()}
function recording(id){
 const a=docState.clips[id];
 if(!a?.ref||$('stim').value!=='file')return null;
 const clip=links.get(a.ref.digest);if(!clip)throw Error('请先重连原录音 '+a.name);
 return clip
}
async function mediaStep(work){
 if(transfer)throw Error('请先取消当前音频任务');
 const c=transfer=new AbortController(),stamp=editNumber,src=sourceId,rx=$('rx').value;
 function verify(){
 RoomLong.check(c.signal);
 if(stamp!==editNumber||sourceId!==src||rx!==$('rx').value)throw Error('输入已变化，已放弃录音操作')
 }
 const progress=(label,i,n)=>{verify();$('playing').textContent=label+' '+(i+1)+' / '+n};
 $('abortMedia').hidden=false;err('');
 try{await work(c.signal,verify,progress)}
 catch(e){$('playing').textContent='任务结束';throw e}
 finally{transfer=null;$('abortMedia').hidden=true}
}
async function bindRecording(f){
 const id=sourceId,a=docState.clips[id];
 if(a&&!a.ref)throw Error('请先解绑内嵌音频');
 await mediaStep(async(signal,verify,progress)=>{
 const {linkedAudio:linked}=await RoomLong.open(f,signal);
 if(linked.kind!=='pcm')throw Error('长录音请选择 PCM 或浮点 WAV');
 const ref=await RoomLong.identify(f,signal,(i,n)=>progress('核对文件',i-1,n));
 verify();if(a?.ref&&!RoomLong.matches(a.ref,ref))throw Error('文件与原录音不符，未替换关联');
 links.set(ref.digest,linked);stopAudio();docState.clips[id]={name:f.name,ref};
 changed();refreshExtras();queueDraft();$('stim').value='file';$('playing').textContent='已关联 '+num(linked.duration,1)+' s'
 })
}
function scanCheckpoint(key){
 const name=draftKey+'-peak-v1';
 return {key,
 async read(id){try{const {row,digest}=JSON.parse(localStorage.getItem(name)||'{}');if(row?.id===id&&await checksum(row)===digest)return row}catch{}},
 async write(row){try{const digest=await checksum(row);localStorage.setItem(name,JSON.stringify({row,digest}))}catch{}},
 clear(){try{if(JSON.parse(localStorage.getItem(name)||'{}').row?.id.startsWith(key+'/'))localStorage.removeItem(name)}catch{}}
 }
}
async function renderLinked(linked){
 const body=analysisBody(true),c=audioContext();stopAudio();
 await mediaStep(async(signal,verify,progress)=>{
 // Reserve four seconds for the longest allowed folded response.
 const large=(linked.frames+199200)*6>64*1024*1024;
 if(large&&!window.showSaveFilePicker)throw Error('超过 64 MiB 的输出需要文件写入支持，请使用本机 Edge 或拆分素材');
 const target=large?await window.showSaveFilePicker({suggestedName:linked.frames*6+1195272>0xffffffff?'RoomTone-render.rf64':'RoomTone-render.wav',types:[{description:'WAV 24 bit',accept:{'audio/wav':['.wav','.rf64']}}]}):null;
 const ir=await api('/v1/analyze',body);verify();
 const mix=RoomLong.plan([{linkedAudio:linked}],[makeIR(c,ir)]);
 const checkpoint=scanCheckpoint(await checksum([navigator.userAgent,docState.clips[body.source].ref,ir.left,ir.right]));
 const plan=await RoomLong.prepare(mix,signal,progress,checkpoint),parts=[];
 try{
 verify();
 const sink=target||{name:'RoomTone-render.wav',createWritable:async()=>({write:async bytes=>{parts.push(bytes)},abort:async()=>{parts.length=0},close:async()=>{}})};
 await plan.write(sink,()=>{verify();$('abortMedia').hidden=true});
 if(!target)download('RoomTone-render.wav',new Blob(parts,{type:'audio/wav'}));
 checkpoint.clear();
 $('playing').textContent=(target?'WAV 写入完成':'已请求保存 WAV')+' · 增益 '+num(plan.gain,4)+' · 复用扫描 '+plan.skipped+' 块'
 }catch(e){if(e.message.includes('峰值复核失败'))checkpoint.clear();throw e}finally{plan.dispose()}
 })
}
function wireRecording(){
 $('abortMedia').onclick=()=>transfer?.abort();
 $('linkAudio').onclick=()=>$('longFile').click();
 $('longFile').onchange=async()=>{const f=$('longFile').files[0];$('longFile').value='';if(f)try{await bindRecording(f)}catch(e){err(e.message)}};
 $('unlink').onclick=()=>{const a=docState.clips[sourceId];if(!a)return;stopAudio();delete docState.clips[sourceId];changed();queueDraft();refreshExtras()}
}
