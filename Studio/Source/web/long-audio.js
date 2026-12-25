// File-backed audio. No PCM is stored on a long recording's project object.
(function(root){
  'use strict';
  const PCM=typeof module==='object'&&module.exports?require('./pcm-timeline.js'):root.RoomPCM;
  const FS=PCM.rate,MiB=1048576;
  const error=msg=>{throw new Error(msg);};
  function check(s){if(s?.aborted)throw new DOMException('已取消','AbortError');}
  function guard(s,job){
    check(s);if(!s)return job;
    return new Promise((ok,no)=>{
      const stop=()=>no(new DOMException('已取消','AbortError'));
      s.addEventListener('abort',stop,{once:true});
      Promise.resolve(job).then(ok,no).finally(()=>s.removeEventListener('abort',stop));
    });
  }
  function budget(){
    const mem=root.performance?.memory,gb=root.navigator?.deviceMemory||4;
    const spare=mem?.jsHeapSizeLimit-mem?.usedJSHeapSize;
    if(Number.isFinite(spare)&&spare<24*MiB)error('内存余量过低，请关闭其他工程再试。');
    return Math.min(gb<=2?24:gb<=4?48:96,Number.isFinite(spare)?spare/(6*MiB):96)*MiB;
  }
  async function read(file,a,n,signal){
    check(signal);if(!Number.isSafeInteger(a)||a<0||n<0||n>4*MiB||a+n>file.size)error('音频块超出实际文件范围');
    const buf=await guard(signal,file.slice(a,a+n).arrayBuffer());check(signal);
    if(buf.byteLength!==n)error('原文件已改变或读取不完整，请重新载入。');
    return new DataView(buf);
  }
  const tag=(d,i)=>String.fromCharCode(...new Uint8Array(d.buffer,d.byteOffset+i,4));
  async function wave(file,signal){
    const top=await read(file,0,12,signal),kind=tag(top,0);
    if(!['RIFF','RF64'].includes(kind))return null;
    if(tag(top,8)!=='WAVE')error('不是有效的 WAVE 文件');
    let end=top.getUint32(4,true)+8,format=null,data=null,wide=null,declaredFrames=0;
    if(kind==='RF64'){
      const d=await read(file,12,36,signal);
      if(tag(d,0)!=='ds64'||d.getUint32(4,true)<28)error('RF64 缺少长度表');
      end=Number(d.getBigUint64(8,true))+8;wide=Number(d.getBigUint64(16,true));
      declaredFrames=Number(d.getBigUint64(24,true));
      if(!Number.isSafeInteger(wide)||wide<=0)error('RF64 音频大小无效');
    }
    if(!Number.isSafeInteger(end)||end<36||end>file.size)error('WAV 长度与磁盘大小不符，文件可能被截断');
    for(let p=12,k=0;p<end;){
      if(++k>4096||p+8>end)error('WAV 块表损坏或过于复杂');
      const head=await read(file,p,8,signal),id=tag(head,0),start=p+8;let n=head.getUint32(4,true);
      if(n===0xffffffff&&id==='data'&&wide)n=wide;
      if(n>end-start)error('音频块被截断');
      if(id==='fmt '){
        if(n<16||format)error('WAV 格式块异常');
        const f=await read(file,start,Math.min(n,40),signal),get=i=>f.getUint16(i,true);
        let code=get(0);const channels=get(2),rate=f.getUint32(4,true),align=get(12),bits=get(14);
        const validBits=code===65534&&n>=40?get(18):bits;
        if(code===65534){
          if(n<40||get(16)<22||get(18)>bits||![0,0,16,0,128,0,0,170,0,56,155,113].every((x,i)=>f.getUint8(28+i)===x))error('不支持的扩展 WAV 格式');
          code=f.getUint32(24,true);
          if(!validBits||code===3&&validBits!==bits||get(16)>n-18)error('扩展 WAV 有效位或附加字段异常');
        }
        if(channels<1||channels>2)error('请使用单声道或双声道素材');
        if(rate<8000||rate>192000)error('WAV 采样率应在 8–192 kHz 之间');
        if(!((code===1&&[8,16,24,32].includes(bits))||(code===3&&[32,64].includes(bits))))error('WAV 请使用 PCM 8/16/24/32 位或 32/64 位浮点');
        if(align!==channels*bits/8||f.getUint32(8,true)!==rate*align)error('WAV 帧对齐或字节率错误');
        format={rate,channels,bits,validBits,align,code};
      }else if(id==='data'){
        if(data||!n)error('WAV 数据区重复或为空');data={start,bytes:n};
      }
      p=start+n+(n&1);
    }
    if(!format||!data||data.bytes%format.align)error('WAV 缺少数据区或包含不完整采样帧');
    const frames=data.bytes/format.align,duration=frames/format.rate;
    if(declaredFrames&&declaredFrames!==frames)error('RF64 样本数与数据区不符');
    PCM.frames(frames,format.rate);
    return {kind:'pcm',container:kind,file,...data,...format,frames,duration};
  }
  async function readNative(clip,first,count,signal){
    const {file,start,align,bits,channels,code,frames}=clip;
    if(!Number.isInteger(first)||first<0||!Number.isInteger(count)||count<0||first+count>frames||count>1920000)error('读取窗口或起点无效');
    if(clip.planes){
      check(signal);
      // Resident reads would otherwise keep the main thread in a microtask loop.
      if(root.scheduler?.yield)await root.scheduler.yield();else await new Promise(ok=>setTimeout(ok,0));
      check(signal);return clip.planes.map(x=>x.subarray(first,first+count));
    }
    const out=Array.from({length:channels},()=>new Float32Array(count)),stride=bits/8,step=Math.floor(MiB/align);
    for(let i=0;i<count;i+=step){
      const n=Math.min(count-i,step),d=await read(file,start+(first+i)*align,n*align,signal);
      const sample=code===3?(bits===32?i=>d.getFloat32(i,true):i=>d.getFloat64(i,true)):bits===8?i=>(d.getUint8(i)-128)/128:bits===16?i=>d.getInt16(i,true)/32768:bits===24?i=>(d.getUint16(i,true)+65536*d.getInt8(i+2))/8388608:i=>d.getInt32(i,true)/2147483648;
      for(let j=0,off=0;j<n;j++,off+=align){
        const l=sample(off),r=channels===2?sample(off+stride):l;
        if(!Number.isFinite(l)||!Number.isFinite(r)||Math.max(Math.abs(l),Math.abs(r))>64)error('音频中含有无效或异常大的浮点采样');
        out[0][i+j]=l;if(channels===2)out[1][i+j]=r;
      }
    }
    return out;
  }
  function readAt(clip,first,count,signal,planar=false){return PCM.readAt(clip,first,count,signal,readNative,planar);}
  async function mono(clip,first,count,signal){
    if(clip.native)return readAt(clip,first,count,signal);
    const [l,r]=await readNative(clip,first,count,signal);
    if(r)for(let i=0;i<count;i++)l[i]=(l[i]+r[i])*.5;
    return l;
  }
  function release(el,url){el.pause();el.removeAttribute('src');el.load();URL.revokeObjectURL(url);}
  async function mediaInfo(file,signal){
    const el=new Audio(),url=URL.createObjectURL(file);let timer;
    try{
      await guard(signal,new Promise((ok,no)=>{
        el.preload='auto';el.onloadeddata=ok;el.onerror=()=>no(Error('无法解码该格式，文件可能损坏。请尝试 PCM WAV。'));
        timer=setTimeout(()=>no(Error('读取音频元数据超时，请检查磁盘和格式。')),12000);el.src=url;
      }));
      const duration=el.duration;
      if(!Number.isFinite(duration)||duration<=0||!Number.isSafeInteger(Math.ceil(duration*FS)))error('文件时长异常或无法定位');
      return {kind:'media',file,duration,rate:null,channels:null};
    }finally{clearTimeout(timer);el.onerror=el.onloadeddata=null;release(el,url);}
  }
  async function open(file,signal,decode,used=0){
    if(!file||!Number.isSafeInteger(file.size)||file.size<12)error('文件为空、过短或大小异常');
    const memory=budget();check(signal);
    const pcm=await wave(file,signal);
    if(!pcm&&/\.(wav|wave|rf64)$/i.test(file.name))error('WAV 文件头损坏，请检查原文件');
    const clip=pcm?PCM.describe(pcm):await mediaInfo(file,signal);check(signal);
    // The legacy codec only embeds 30s. Longer inputs are linked, never rejected here.
    const bytes=(clip.frames??Math.ceil(clip.duration*FS))*4*(clip.channels||2);
    const embed=decode&&clip.duration<=30&&file.size<=Math.min(memory/2,16*MiB)&&bytes*3+used<=memory&&(!pcm||pcm.bits!==64&&pcm.rate<=96000&&pcm.start<MiB);
    if(embed&&pcm){
      const channels=await readAt(clip,0,clip.frames,signal,true);check(signal);
      return {customAudio:{channels,sampleRate:FS,meta:clip.meta},duration:clip.duration};
    }
    if(embed){
      const raw=await guard(signal,file.arrayBuffer());check(signal);
      const b=await guard(signal,decode(raw));check(signal);
      if(!b.length||b.numberOfChannels>2||!Number.isFinite(b.duration)||b.duration<=0)error('仅支持有效的单声道、双声道录音');
      if(b.duration<=30&&b.length*b.numberOfChannels*4+used<=memory){
        const channels=Array.from({length:b.numberOfChannels},(_,i)=>b.getChannelData(i).slice());
        if(channels.some(a=>!a.every(v=>Number.isFinite(v)&&Math.abs(v)<=64)))error('音频包含非有限数或过大采样');
        return {customAudio:{channels,sampleRate:b.sampleRate},duration:b.duration};
      }
    }
    if(pcm){
      const n=Math.min(2048,pcm.frames);
      for(const i of new Set([0,Math.floor((pcm.frames-n)/2),pcm.frames-n]))await readNative(pcm,i,n,signal);
    }
    check(signal);return {linkedAudio:clip,duration:clip.duration};
  }
  function track(id,a){
    if(a.linkedAudio)return {id,linkedAudio:a.linkedAudio};
    if(a.rate!==FS)return {id,linkedAudio:PCM.embedded(a.channels,a.rate)};
    return {id,rate:FS,samples:root.RoomAudio.downmixToMono(a.channels)};
  }
  const recordingScheme='rt-file-blocks-v1';
  function checkedRecording(ref){
    if(!ref||ref.scheme!==recordingScheme||!Number.isSafeInteger(ref.bytes)||ref.bytes<12||
      typeof ref.digest!=='string'||!/^[0-9a-f]{64}$/.test(ref.digest))throw Error('录音身份记录无效，原工程未替换。');
    return {scheme:recordingScheme,bytes:ref.bytes,digest:ref.digest};
  }
  async function identify(file,signal,progress){
    const block=4*MiB,n=file.size;
    check(signal);
    if(!Number.isSafeInteger(n)||n<12)error('文件长度无效');
    if(!root.crypto?.subtle?.digest)error('当前环境不能核对文件内容，请使用本机 Edge 或安全上下文。');
    const format=new TextEncoder().encode(recordingScheme+':'+n+':'+block+':');
    const parts=Math.ceil(n/block);
    if(parts>1048576)error('文件身份索引超过本次内存预算');
    const digests=new Uint8Array(format.length+parts*32);digests.set(format);
    for(let i=0;i<parts;i++){
      const offset=i*block,view=await read(file,offset,Math.min(block,n-offset),signal);
      const result=await guard(signal,root.crypto.subtle.digest('SHA-256',view));
      check(signal);digests.set(new Uint8Array(result),format.length+32*i);
      if(i%8===0||i===parts-1)progress?.(i+1,parts);
    }
    const final=await guard(signal,root.crypto.subtle.digest('SHA-256',digests));check(signal);
    return {scheme:recordingScheme,bytes:n,digest:Array.from(new Uint8Array(final),b=>b.toString(16).padStart(2,'0')).join('')};
  }
  function matches(expected,actual){
    const a=checkedRecording(expected),b=checkedRecording(actual);return a.bytes===b.bytes&&a.digest===b.digest;
  }
  const api={open,wave,mono,readAt,track,budget,check,guard,release,identify,checkedRecording,matches};
  if(typeof module==='object'&&module.exports)module.exports=api;else root.RoomLong=api;
})(globalThis);
