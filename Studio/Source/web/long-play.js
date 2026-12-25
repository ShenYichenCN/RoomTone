// Long recordings feed the existing Web Audio graph, one bounded queue per voice.
// File references never enter the Worker message or a serialised PCM channel.
(() => {
  'use strict';
  const A=RoomLong;
  function start(ctx,tracks,voices,at,offset,duration,loop,done,fail){
    const lifetime=new AbortController(),sig=lifetime.signal,active=new Set(),players=[];
    let timer,working=false,ended=false;
    const initial=at-offset;
    function stop(){
      if(sig.aborted)return;
      lifetime.abort();clearInterval(timer);
      for(const node of active){node.onended=null;try{node.stop();}catch{}node.disconnect();}
      active.clear();
      for(const {node,el,url} of players){el.onerror=null;node.disconnect();A.release(el,url);}
      players.length=0;
    }
    function error(e){if(sig.aborted)return;stop();fail(e);}
    const enqueue=(data,rate,time,destination)=>{
      A.check(sig);
      const skip=Math.max(0,ctx.currentTime-time);
      if(skip>=data.length/rate)return;
      const source=ctx.createBufferSource();
      source.buffer=ctx.createBuffer(1,data.length,rate);source.buffer.copyToChannel(data,0);
      source.connect(destination);active.add(source);
      source.onended=()=>{source.disconnect();active.delete(source);};
      source.start(time+skip,skip);
    };
    const jobs=tracks.map((t,i)=>{
      const clip=t.linkedAudio,rate=clip?.rate||t.rate,port=voices[i].source;
      port.channelCount=1;port.channelCountMode='explicit';port.channelInterpretation='speakers';
      let cycle=0,cursor=Math.round(offset*rate);
      if(clip?.kind==='media'){
        const el=new Audio(),url=URL.createObjectURL(clip.file);
        let node;
        try{node=ctx.createMediaElementSource(el);node.connect(port);}catch(e){A.release(el,url);throw e;}
        players.push({el,node,url});el.preload='auto';el.src=url;
        el.onerror=()=>error(Error('无法继续解码录音，请检查原文件及格式。'));
        let started=-1;
        return async now=>{
          if(now<initial)return;
          const n=loop?Math.floor((now-initial)/duration):0;
          const pos=now-initial-n*duration;
          if(pos>=clip.duration){if(!el.paused)el.pause();return;}
          if(el.readyState<1)return;
          if(started!==n){started=n;el.currentTime=pos;el.play().catch(error);}
          else if(!el.seeking&&!el.ended&&Math.abs(el.currentTime-pos)>.28)el.currentTime=pos;
        };
      }
      const frames=clip?clip.frames:t.samples.length;
      return async now=>{
        while(!sig.aborted){
          if(cursor>=frames){if(!loop)return;cycle++;cursor=0;}
          const origin=initial+cycle*duration;
          if(origin+cursor/rate>now+1.6)return;
          if(origin+cursor/rate<now-.1)cursor=Math.max(cursor,Math.floor((now-origin)*rate));
          if(cursor>=frames)continue;
          const n=Math.min(frames-cursor,Math.ceil(rate*.5));
          const pcm=clip?await A.readAt(clip,cursor,n,sig):t.samples.subarray(cursor,cursor+n);
          enqueue(pcm,rate,origin+cursor/rate,port);cursor+=n;
        }
      };
    });
    async function pump(){
      if(working||sig.aborted||ended)return;
      working=true;
      try{
        const now=ctx.currentTime;
        if(!loop&&now>=initial+duration){ended=true;clearInterval(timer);done();return;}
        await Promise.all(jobs.map(job=>job(now)));
      }catch(e){error(e);}finally{working=false;}
    }
    timer=setInterval(pump,80);pump();return {stop};
  }
  const modules=new WeakMap();
  // One mono reader per linked WAV. Four half-second blocks at most, also
  // for short loops. Seek and pause dispose of the previous queue atomically.
  async function prepare(ctx,clip,offset,loop,signal) {
    if(!ctx.audioWorklet||!globalThis.AudioWorkletNode||ctx.sampleRate!==48000)
      throw Error('关联 WAV 试听需要本机 48 kHz AudioWorklet 环境');
    if(!modules.has(ctx)){
      const mod=ctx.audioWorklet.addModule('/pcm-voice.js').catch(e=>{modules.delete(ctx);throw e});
      modules.set(ctx,mod);
    }
    await modules.get(ctx);A.check(signal);
    const block=24000;
    let cursor=Math.min(clip.frames-1,Math.round(offset*48000));
    let slots=4,ended=false,loading=false,closed=false,short;
    if(loop&&clip.frames<=block)short=await A.readAt(clip,0,clip.frames,signal);
    A.check(signal);
    const node=new AudioWorkletNode(ctx,'roomtone-pcm-v1',{numberOfInputs:0,numberOfOutputs:1,outputChannelCount:[1]});
    const stop=()=>{
      if(closed)return;
      closed=true;short=null;
      node.onprocessorerror=null;node.port.onmessage=null;
      node.port.postMessage({stop:true});node.disconnect();node.port.close();
      signal.removeEventListener('abort',stop);
    };
    signal.addEventListener('abort',stop,{once:true});
    async function refill(){
      if(loading||closed||ended)return;
      loading=true;
      try{
        while(slots>0&&!closed&&!ended){
          const n=loop?block:Math.min(block,clip.frames-cursor);
          const data=new Float32Array(n);
          let written=0;
          while(written<n){
            const count=Math.min(clip.frames-cursor,n-written);
            const pcm=short?short.subarray(cursor,cursor+count):await A.readAt(clip,cursor,count,signal);
            A.check(signal);if(closed)return;
            data.set(pcm,written);written+=count;cursor+=count;
            if(cursor===clip.frames){
              if(!loop){ended=true;break}
              cursor=0;
            }
          }
          --slots;
          node.port.postMessage({block:data,last:ended},[data.buffer]);
        }
      }finally{loading=false}
    }
    try{await refill();A.check(signal)}catch(e){stop();throw e}
    return (port,at,done,fail)=>{
      A.check(signal);
      function error(e){if(!closed){stop();fail(e)}}
      node.onprocessorerror=()=>error(Error('音频处理异常，请重新试听'));
      node.port.onmessage=({data})=>{
        if(closed)return;
        if(data==='next'){++slots;refill().catch(error)}
        else if(data==='ended'){stop();done()}
        else error(Error('音频缓冲不足，已停止，请重新试听'));
      };
      port.channelCount=1;port.channelCountMode='explicit';port.channelInterpretation='speakers';
      node.port.postMessage({start:Math.round(at*48000)});
      node.connect(port);
      return {stop};
    };
  }
  globalThis.RoomStream={start,prepare};
})();
