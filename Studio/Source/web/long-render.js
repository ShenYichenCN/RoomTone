// File-backed WAV export. Each segment has enough left history for the entire IR.
(() => {
  'use strict';
  const A=RoomLong,fs=48000;
  // A cache belongs to one render plan and one snapshot of its source list.
  // Retain copies, never subarrays backed by an entire offline render.
  function workspace(tracks,frames,history,limit,blockFrames){
    const cap=Math.min(24*1048576,Math.floor(limit*.4));
    // The existing source window requests an extra 128 samples; allow for ceil.
    const overlap=history*fs+129;
    const sizes=tracks.map(t=>t.linkedAudio?Math.min(overlap,t.linkedAudio.frames):0);
    const cost=sizes.reduce((n,x)=>n+4*x,0);
    const slots=[],pairs=[];
    let bytes=0,peak=0,read=0,reused=0,closed=false;
    // Reserve history for each track before picking a suffix of complete stereo
    // blocks. Below 2/3 coverage prefer only rolling history: a long export
    // must not pin most of the cache during an unbounded file-picker wait.
    const chunks=Math.ceil(frames/blockFrames);
    const freeFrames=Math.floor(Math.max(0,cap-cost)/8);
    let first=Math.max(0,Math.ceil((frames-freeFrames)/blockFrames));
    if(first*blockFrames*3>frames)first=chunks;
    let kept=0,rolling=cost<=cap;
    function reserve(n){bytes+=n;peak=Math.max(peak,bytes);}
    function reset(){for(const v of slots)if(v)bytes-=v.data.byteLength;slots.length=0;}
    function dispose(){closed=true;reset();pairs.length=0;bytes=0;}
    async function samples(i,clip,start,n,signal){
      const slot=slots[i];
      const use=slot&&slot.start<=start?Math.max(0,Math.min(n,slot.end-start)):0;
      const fresh=n>use?await A.readAt(clip,start+use,n-use,signal):null;
      A.check(signal);
      if(closed)throw new DOMException('已取消','AbortError');
      read+=n-use;reused+=use;
      const value=use?new Float32Array(n):fresh;
      if(use){value.set(slot.data.subarray(start-slot.start,start-slot.start+use));if(fresh)value.set(fresh,use);}
      if(rolling){
        if(!slot){
          try{slots[i]={data:new Float32Array(sizes[i])};}
          catch(err){
            if(!(err instanceof RangeError))throw err;
            rolling=false;reset();return value;
          }
          reserve(slots[i].data.byteLength);
        }
        const v=slots[i],keep=Math.min(n,v.data.length);
        v.data.set(value.subarray(n-keep));v.end=start+n;v.start=v.end-keep;
      }
      return value;
    }
    function save(index,pair){
      if(index<first)return;
      try{
        pairs[index]=[pair[0].slice(),pair[1].slice()];
        reserve(pair[0].byteLength*2);kept++;
      }catch(err){
        if(!(err instanceof RangeError))throw err;
        first=chunks;kept=0;pairs.length=0;reset();bytes=0;
      }
    }
    function take(index){
      const pair=pairs[index];
      if(pair){pairs[index]=null;bytes-=pair[0].byteLength*2;}
      return pair;
    }
    return {samples,save,take,reset,dispose,stats:()=>({cap,bytes,peak,read,reused,closed,
      retain:first===0,mode:first===0?'full':first<chunks?'suffix':rolling?'rolling':'uncached',kept,first,chunks})};
  }
  function plan(tracks,ir=tracks.map(t=>t.ir)){
    if(!tracks.length||tracks.length!==ir.length)throw Error('声源与响应数量不符');
    const media=tracks.some(t=>t.linkedAudio?.kind==='media');
    const external=tracks.some(t=>t.linkedAudio&&!t.linkedAudio.native?.planes);
    const input=media?null:Math.max(...tracks.map(t=>t.linkedAudio?.frames??RoomPCM.frames(t.samples.length,t.rate)));
    const tail=Math.max(...ir.map(x=>x.length));
    return {tracks,ir,media,external,frames:media?null:RoomPCM.length(input,tail),tail:tail/fs};
  }
  // Same ordering, inputs and convolution for the whole and the windowed executor.
  async function blockAudio(mix,begin,length,signal,cache){
    A.check(signal);A.budget();
    const Context=window.OfflineAudioContext||window.webkitOfflineAudioContext;
    if(!Context)throw Error('当前浏览器不支持离线渲染');
    const ctx=new Context(2,length,fs);
    for(const [i,t] of mix.tracks.entries()){
      const a=t.linkedAudio,rate=a?.rate||t.rate,start=begin*rate;
      const n=Math.min((a?.frames??t.samples.length)-start,Math.ceil(length/fs*rate)+128);
      if(n<=0)continue;
      const samples=!a?t.samples.subarray(start,start+n):cache?await cache.samples(i,a,start,n,signal):await A.readAt(a,start,n,signal);
      A.check(signal);
      const src=ctx.createBufferSource();src.buffer=ctx.createBuffer(1,n,rate);src.buffer.copyToChannel(samples,0);
      const conv=ctx.createConvolver();conv.normalize=false;conv.buffer=mix.ir[i];
      src.connect(conv);conv.connect(ctx.destination);src.start(0);
    }
    const data=await ctx.startRendering();A.check(signal);return data;
  }
  function measure(pair,peak=0){
    for(const x of pair)for(let j=0;j<x.length;j++)peak=Math.max(peak,Math.abs(x[j]));
    if(!Number.isFinite(peak))throw Error('音频电平异常，已停止渲染。');
    return peak;
  }
  function protection(peak){
    if(peak<1e-10)throw Error('输出为静音，请检查素材、反射次数或反相抵消。');
    return Math.min(1,.985/peak);
  }
  function apply(pair,gain){
    if(gain!==1)for(const x of pair)for(let i=0;i<x.length;i++)x[i]*=gain;
  }
  // Window placement is part of the DSP contract. Native convolution can
  // round differently when its first FFT block starts at a different frame.
  function windows(mix,signal){
    const {tracks,frames,tail}=mix;
    const cost=tracks.reduce((v,t)=>v+4*(t.linkedAudio?.rate||t.rate),0);
    const block=Math.max(1,Math.min(4,Math.floor(A.budget()/(cost*3+fs*24))-Math.ceil(tail)));
    const history=Math.ceil(tail)+1;
    if((block+history)*cost>A.budget()*1.6)throw Error('当前可用内存不足，请减少同时启用的声源。');
    const chunks=Math.ceil(frames/(fs*block));
    const cache=workspace(tracks,frames,history,A.budget(),block*fs);
    function dispose(){signal?.removeEventListener('abort',dispose);cache.dispose();}
    A.check(signal);signal?.addEventListener('abort',dispose,{once:true});
    async function part(index){
      A.check(signal);A.budget();
      const at=index*block,begin=Math.max(0,at-history),offset=(at-begin)*fs;
      const count=Math.min(block*fs,frames-at*fs);
      const data=await blockAudio(mix,begin,offset+count,signal,cache);
      return [0,1].map(i=>data.getChannelData(i).subarray(offset,offset+count));
    }
    return {chunks,part,cache,dispose,blockFrames:block*fs};
  }
  async function whole(mix,signal){
    if(mix.external)throw Error('外部录音需要按段处理');
    const {chunks,part,dispose,blockFrames}=windows(mix,signal);
    try{
      const buffer=new AudioBuffer({numberOfChannels:2,length:mix.frames,sampleRate:fs});
      let peak=0;
      for(let i=0;i<chunks;i++){
        const pair=await part(i);A.check(signal);
        peak=measure(pair,peak);
        buffer.copyToChannel(pair[0],0,i*blockFrames);
        buffer.copyToChannel(pair[1],1,i*blockFrames);
      }
      const limiter=protection(peak);
      apply([buffer.getChannelData(0),buffer.getChannelData(1)],limiter);
      return {buffer,limiter};
    }finally{dispose();}
  }
  // Do not race an in-flight write against abort. Commit is the last boundary
  // at which cancellation can be accepted for either executor.
  async function publish(handle,signal,commit,body){
    A.check(signal);
    const stream=await handle.createWritable();
    try{
      A.check(signal);await body(stream);A.check(signal);commit();await stream.close();
    }catch(err){
      try{await stream.abort();}catch{throw Error('写入未完成，无法确认临时文件清理，请检查保存位置。');}
      throw err;
    }
  }
  function header24(frames){
    const bytes=frames*6;
    if(!Number.isSafeInteger(bytes+80)||frames<1)throw Error('音频长度无效');
    const head=RoomAudio.writeWav24(new Float32Array(1),new Float32Array(1),fs).slice(0,44);
    const view=new DataView(head.buffer,head.byteOffset,44);
    if(bytes+36<=0xffffffff){view.setUint32(4,bytes+36,true);view.setUint32(40,bytes,true);return head}
    const dst=new Uint8Array(80),d=new DataView(dst.buffer),str=(i,v)=>dst.set(new TextEncoder().encode(v),i);
    str(0,'RF64');d.setUint32(4,0xffffffff,true);str(8,'WAVEds64');d.setUint32(16,28,true);
    d.setBigUint64(20,BigInt(bytes+72),true);d.setBigUint64(28,BigInt(bytes),true);d.setBigUint64(36,BigInt(frames),true);
    dst.set(head.subarray(12),48);d.setUint32(76,0xffffffff,true);return dst
  }
  async function prepare(mix,signal,progress,resume){
    const {tracks,frames}=mix;
    let used=false;
    if(mix.media)throw Error('完整离线导出请先转成 PCM WAV。');
    const bytes=frames*6,head=header24(frames);
    const {chunks,part,cache,dispose,blockFrames}=windows(mix,signal);
    let gain,skipped=0;
    try{
      let peak=0;
      const id=resume&&[resume.key,frames,blockFrames].join('/');
      const saved=resume&&await resume.read(id);
      if(saved&&Number.isInteger(saved.next)&&saved.next>0&&saved.next<=chunks&&Number.isFinite(saved.peak)&&saved.peak>=0){
        skipped=saved.next;peak=saved.peak;progress('恢复峰值扫描',skipped-1,chunks)
      }
      for(let i=skipped;i<chunks;i++){
        progress('扫描峰值',i,chunks);
        const pair=await part(i);A.check(signal);
        peak=measure(pair,peak);
        cache.save(i,pair);
        if(resume)await resume.write({id,next:i+1,peak});
      }
      cache.reset();
      gain=protection(peak);
    }catch(err){dispose();throw err;}
    async function write(handle,commit){
      A.check(signal);
      if(used||cache.stats().closed)throw Error('导出计划已结束，请重新导出。');
      used=true;
      try{
        if(tracks.some(t=>t.linkedAudio?.file&&t.linkedAudio.file.name.toLowerCase()===handle.name?.toLowerCase()))throw Error('为保护原录音，请将成品另存为不同文件名。');
        await publish(handle,signal,commit,async stream=>{
          const encode=RoomAudio.streamWav24(fs);await stream.write(head);
          for(let i=0;i<chunks;i++){
            progress('写入 WAV',i,chunks);A.check(signal);A.budget();
            const pair=cache.take(i)||await part(i);
            A.check(signal);
            if(measure(pair)*gain>0.9851)throw Error('峰值复核失败，请重做扫描');
            apply(pair,gain);await stream.write(encode(...pair));
          }
        });
      }finally{dispose();}
    }
    return {bytes,write,dispose,stats:cache.stats,skipped,gain};
  }
  Object.assign(A,{header24,plan,whole,publish,prepare,render:async(tracks,ir,signal,progress)=>prepare(plan(tracks,ir),signal,progress)});
})();
