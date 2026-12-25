/* Small dependency-free audio helpers shared by the browser app and Node tests. */
(function(root){
  'use strict';
  function downmixToMono(channels){
    if(!Array.isArray(channels)||channels.length===0)throw new TypeError('至少需要一个音频声道');
    const n=Math.max(...channels.map(a=>a&&Number.isInteger(a.length)?a.length:0));
    if(!n)throw new TypeError('音频声道不能为空');
    const valid=channels.filter(a=>a&&Number.isInteger(a.length));
    const mono=new Float32Array(n),norm=1/Math.max(1,valid.length);
    for(const ch of valid)for(let i=0;i<ch.length;i++)mono[i]+=ch[i]*norm;
    return mono;
  }
  function encodeWav24(left,right,sampleRate,seed){
    if(!left||!right||left.length!==right.length||left.length===0)throw new TypeError('WAV 需要长度相同且非空的左右声道');
    const fs=Math.round(Number(sampleRate)),frames=left.length,channels=2,block=6,dataBytes=frames*block,total=44+dataBytes;
    if(!(fs>=8000&&fs<=192000)||!Number.isSafeInteger(dataBytes)||total>0xffffffff)throw new RangeError('WAV 长度或采样率超出 RIFF 范围');
    const out=new Uint8Array(total),view=new DataView(out.buffer),text=(offset,value)=>{for(let i=0;i<value.length;i++)view.setUint8(offset+i,value.charCodeAt(i));};
    text(0,'RIFF');view.setUint32(4,total-8,true);text(8,'WAVE');text(12,'fmt ');view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,channels,true);view.setUint32(24,fs,true);view.setUint32(28,fs*block,true);view.setUint16(32,block,true);view.setUint16(34,24,true);text(36,'data');view.setUint32(40,dataBytes,true);
    let state=(seed===undefined?0x524f4f4d:Number(seed))>>>0;
    const random=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296;};
    let offset=44;
    for(let i=0;i<frames;i++)for(const raw of [left[i],right[i]]){
      const x=Number.isFinite(raw)?Math.max(-1,Math.min(1,raw)):0;
      const dither=random()-random();
      const q=x<=-1?-8388608:x>=1?8388607:Math.max(-8388608,Math.min(8388607,Math.round((x<0?x*8388608:x*8388607)+dither)));
      const v=q<0?q+0x1000000:q;out[offset++]=v&255;out[offset++]=(v>>>8)&255;out[offset++]=(v>>>16)&255;
    }
    return {out,state};
  }
  function writeWav24(left,right,sampleRate,seed){return encodeWav24(left,right,sampleRate,seed).out;}
  function streamWav24(rate,seed){
    return (left,right)=>{const next=encodeWav24(left,right,rate,seed);seed=next.state;return next.out.subarray(44);};
  }
  const api={downmixToMono,writeWav24,streamWav24};root.RoomAudio=api;if(typeof module==='object'&&module.exports)module.exports=api;
})(typeof self!=='undefined'?self:globalThis);
