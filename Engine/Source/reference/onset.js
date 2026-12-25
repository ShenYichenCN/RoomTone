// Arrival review of a deconvolved stereo/mono IR. No noise gating or trimming of source data.
(function(root){
  'use strict';
  const db=(v,p)=>v>0?20*Math.log10(v/p):null;
  function median(a){a.sort((x,y)=>x-y);const k=a.length>>1;return a.length%2?a[k]:(a[k-1]+a[k])/2;}
  function floorEstimate(ch,n){
    const head=Array.from(ch.subarray(0,n));const centre=median(head);
    return {centre,sigma:1.4826022185*median(head.map(x=>Math.abs(x-centre)))};
  }
  function inspect({left,right,fs}={}){
    if(!(left instanceof Float32Array)||!(right instanceof Float32Array)||!left.length||left.length!==right.length||!Number.isInteger(fs)||fs<8000||fs>192000||left.length>fs*10)throw Error('参考 IR 的声道、采样率或长度无效');
    let peak=0,peakFrame=0;
    const env=i=>Math.max(Math.abs(left[i]),Math.abs(right[i]));
    for(let i=0;i<left.length;i++){
      const v=env(i);if(!Number.isFinite(v))throw Error('参考 IR 含非有限采样');
      if(v>peak){peak=v;peakFrame=i;}
    }
    if(!peak)throw Error('参考 IR 为静音');
    let legacy=0;while(legacy<peakFrame&&env(legacy)<peak*.1)legacy++;
    // Use only the prefix ahead of the conventional crossing, capped at 20 ms.
    // MAD is robust to sparse impulses but cannot identify room noise by itself.
    const headFrames=Math.min(legacy,Math.round(.020*fs));
    const flags=[];const longHead=headFrames>=Math.ceil(.004*fs);
    const quiet={centre:0,sigma:0};
    const l=longHead?floorEstimate(left,headFrames):quiet,r=longHead?floorEstimate(right,headFrames):quiet;
    const noise=Math.max(l.sigma,r.sigma),offset=Math.max(Math.abs(l.centre),Math.abs(r.centre));
    const threshold=Math.max(peak*.001,8*noise+offset);
    if(!longHead)flags.push('short-prefix');
    if(offset>.01*peak)flags.push('dc-offset');
    if(noise*8+offset>=peak*.05)flags.push('high-floor');
    let candidate=legacy;
    // Refuse to move an onset on evidence from a noisy or very short prefix.
    if(!flags.length){
      for(let i=0;i<legacy;i++)if(env(i)>=threshold){candidate=i;break;}
    }
    if(candidate<Math.ceil(.002*fs)&&longHead)flags.push('early-boundary');
    if(candidate<legacy){
      if(legacy-candidate>=fs*.001)flags.push('earlier-event');
      let support=0;const end=Math.min(left.length,candidate+Math.ceil(.0008*fs));
      for(let i=candidate;i<end;i++)if(env(i)>=threshold*.5)support++;
      if(support<2)flags.push('isolated');
    }
    if((left.length-candidate)/fs<.1)flags.push('short-window');
    return {legacy,candidate,peakFrame,peak,flags,method:candidate===legacy?'peak-10pct':'prefix-mad',
      fs,headFrames,noiseDb:longHead?db(noise,peak):null,offsetDb:longHead?db(offset,peak):null,
      gateDb:db(threshold,peak),shiftMs:(legacy-candidate)*1000/fs};
  }
  function bins(ir,from,to,count){
    if(!Number.isInteger(count)||count<=0||count>8192||!Number.isInteger(from)||!Number.isInteger(to)||from<0||to>ir.left.length||from>=to)throw Error('波形窗口无效');
    const out=new Float32Array(count);
    for(let i=from;i<to;i++){
      const k=Math.floor((i-from)*count/(to-from));out[k]=Math.max(out[k],Math.abs(ir.left[i]),Math.abs(ir.right[i]));
    }
    return out;
  }
  function selection(info,choice,manual,n){
    if(!['manual','candidate','legacy'].includes(choice))throw Error('未知起点模式');
    const frame=choice==='manual'?manual:info[choice];
    if(!Number.isInteger(frame)||frame<0||frame>=n)throw Error('请填写有效的整数帧号');
    return {frame,ms:frame*1000/info.fs,choice};
  }
  const api={inspect,bins,selection};if(typeof module==='object'&&module.exports)module.exports=api;else root.RoomOnset=api;
})(globalThis);