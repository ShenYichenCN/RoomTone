// Positions are absolute frame indices. A frame belongs to [0,N) iff its
// time is earlier than the end of the recording. Never round each block.
(function(root){
  'use strict';
  const rate=48000, phases=960, banks=new Map();
  function frames(n,hz){
    if(!Number.isSafeInteger(n)||n<0||!Number.isInteger(hz)||hz<8000||hz>192000)throw RangeError('音频帧数或采样率无效');
    const v=Math.floor(n/hz)*rate+Math.ceil((n%hz)*rate/hz);
    if(!Number.isSafeInteger(v))throw RangeError('时间轴超出安全计数范围');
    return v;
  }
  function length(inputFrames,irFrames){
    const n=inputFrames+irFrames+7200;
    if(!Number.isSafeInteger(n)||inputFrames<1||irFrames<1)throw RangeError('输出帧数无效');
    return Math.max(rate,n);
  }
  // A centred Blackman-windowed low pass, DC-normalised for each phase.
  // The clock has 50 ticks per table interval. The common 44.1/48/96 kHz
  // family lands exactly on entries; interpolate for other integer rates.
  function bank(hz){
    if(banks.has(hz))return banks.get(hz);
    const scale=Math.min(1,rate/hz),radius=Math.ceil(48/scale),cut=.94*scale;
    const table=[];
    function kernel(index){
      if(table[index])return table[index];
      const row=new Float64Array(2*radius);let sum=0;
      for(let i=0;i<row.length;i++){
        const x=i+1-radius-index/phases,p=Math.PI*x/radius;
        const tap=(x===0?cut:Math.sin(Math.PI*x*cut)/(Math.PI*x))*(.42+.5*Math.cos(p)+.08*Math.cos(2*p));
        sum+=tap;row[i]=tap;
      }
      for(let i=0;i<row.length;i++)row[i]/=sum;
      return table[index]=row;
    }
    if(banks.size>=2)banks.delete(banks.keys().next().value);
    const b={radius,kernel};banks.set(hz,b);return b;
  }
  const time=(i,hz)=>Math.floor(i/rate)*hz+Math.floor((i%rate)*hz/rate);
  function resample(input,hz,first,count,base,output,offset){
    if(hz===rate){output.set(input.subarray(first-base,first-base+count),offset);return;}
    const {radius,kernel}=bank(hz);
    let center=time(first,hz),tick=((first%rate)*hz)%rate;
    for(let i=0;i<count;i++){
      const ix=Math.floor(tick/50),a=kernel(ix),frac=(tick%50)/50;
      const start=center-base-radius+1,lo=Math.max(0,-start),end=Math.min(a.length,input.length-start);
      let sum=0;
      if(frac===0){
        for(let j=lo;j<end;j++)sum+=input[start+j]*a[j];
      }else{
        const b=kernel(ix+1);
        for(let j=lo;j<end;j++)sum+=input[start+j]*(a[j]+frac*(b[j]-a[j]));
      }
      output[offset+i]=sum;tick+=hz;center+=Math.floor(tick/rate);tick%=rate;
    }
  }
  function describe(raw){
    const n=frames(raw.frames,raw.rate);
    return {kind:'pcm',file:raw.file,rate,frames:n,channels:raw.channels,duration:n/rate,native:raw,
      meta:{container:raw.container,codec:raw.code===3?'float':'pcm',bits:raw.bits,validBits:raw.validBits,channels:raw.channels,
        nativeHz:raw.rate,nativeFrames:raw.frames,rate,frames:n,src:raw.rate===rate?'identity':'blackman-48-v1'}};
  }
  // The caller provides the same raw planar reader for either storage policy.
  // Never retain a recording in the filter bank. The halo is zero only at EOF/SOF.
  async function readAt(clip,first,count,signal,reader,planar=false){
    const raw=clip.native;
    if(!raw||!Number.isSafeInteger(first)||first<0||!Number.isSafeInteger(count)||count<0||count>1920000||first>clip.frames-count)throw RangeError('音频窗口超出范围');
    signal?.throwIfAborted();
    const out=Array.from({length:planar?raw.channels:1},()=>new Float32Array(count));
    const hz=raw.rate,halo=hz===rate?0:bank(hz).radius;
    for(let i=0;i<count;){
      const size=Math.min(16384,count-i),k=first+i;
      const base=Math.max(0,time(k,hz)-halo),end=Math.min(raw.frames,time(k+size-1,hz)+halo+1);
      const data=await reader(raw,base,end-base,signal);signal?.throwIfAborted();
      resample(data[0],hz,k,size,base,out[0],i);
      if(raw.channels===2){
        if(planar)resample(data[1],hz,k,size,base,out[1],i);
        else{
          const right=new Float32Array(size);resample(data[1],hz,k,size,base,right,0);
          for(let j=0;j<size;j++)out[0][i+j]=(out[0][i+j]+right[j])*.5;
        }
      }
      i+=size;
    }
    return planar?out:out[0];
  }
  // A borrowed native view. Neither the resampled data nor the view is ever
  // assigned to source.customAudio: round trips keep the original V1/V2 bytes.
  function embedded(channels,hz){
    const n=channels[0]?.length;
    if(!n||channels.length>2||channels.some(x=>!(x instanceof Float32Array)||x.length!==n))throw Error('工程录音声道无效');
    return describe({container:'project',code:3,bits:32,validBits:32,rate:hz,frames:n,channels:channels.length,planes:channels});
  }
  const api={rate,frames,length,describe,readAt,embedded};
  if(typeof module==='object'&&module.exports)module.exports=api;else root.RoomPCM=api;
})(globalThis);
