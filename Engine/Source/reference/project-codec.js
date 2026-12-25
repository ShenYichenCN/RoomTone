// RoomTone V1 wire format: padded Base64 of little-endian IEEE-754 float32 PCM.
(() => {
  'use strict';
  const MAX_PROJECT_BYTES = 128 * 1024 * 1024;
  const MAX_FRAMES = 96000 * 30;
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const digits = new Int8Array(128).fill(-1);
  for (let i = 0; i < alphabet.length; i++) digits[alphabet.charCodeAt(i)] = i;
  const littleEndian = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1;
  const rays = [32,64,128,256,512,1024,2048,4096,8192];
  const bounces = [0,1,2,4,8,16,32,64,128,256];
  // First eight keys are accepted for file compatibility only. Never supply default spectra for them.
  const materials = ['carpet','concrete','plaster','glass','wood','curtain','absorber','upholstered',...Array.from({length:8},(_,i)=>'flat'+(i+1)*10)];
  function fail(path, reason) { throw new Error(`RoomTone 工程 ${path}：${reason}`); }
  function record(v,p) { if (v === null || typeof v !== 'object' || Array.isArray(v)) fail(p,'应为对象'); return v; }
  function range(v,min,max,p) { if (!Number.isFinite(v) || v < min || v > max) fail(p,`应为 ${min} 至 ${max} 的有限数值`); return v; }
  function text(v,max,p,allowEmpty=false) { if (typeof v !== 'string' || (!allowEmpty && !v.trim()) || v.length > max) fail(p,`应为不超过 ${max} 字符的文本`); return v; }
  function bool(v,p) { if (typeof v !== 'boolean') fail(p,'应为布尔值'); return v; }
  function choice(v,choices,p) { if (!choices.includes(v)) fail(p,'不是工程支持的选项'); return v; }
  function array(v,min,max,p) {
    if (!Array.isArray(v) || v.length < min || v.length > max) fail(p,'数组长度无效');
    for(let i=0;i<v.length;i++) if (!Object.hasOwn(v,i)) fail(p,'数组缺少成员');
    return v;
  }
  function frameLimit(limits) {
    const cap = limits.maxFrames === undefined ? MAX_FRAMES : limits.maxFrames;
    if (!Number.isSafeInteger(cap) || cap < 1 || cap > MAX_FRAMES) fail('maxFrames','帧数上限无效');
    return cap;
  }
  function finitePCM(v) {
    for (let i=0;i<v.length;i++) if (!Number.isFinite(v[i])) fail('customAudio','音频包含非有限浮点样本');
    return v;
  }
  function decodeAudioChannel(s,limits={}) {
    const cap = frameLimit(limits);
    if (typeof s !== 'string' || !s.length) fail('customAudio','音频通道为空或不是 Base64 文本');
    if (s.length > 4*Math.ceil(cap*4/3)) fail('customAudio','超过音频帧数上限');
    if (s.length%4) fail('customAudio','Base64 长度无效');
    const pad = s.endsWith('==') ? 2 : s.endsWith('=') ? 1 : 0;
    const size = (s.length/4)*3-pad;
    if (size%4) fail('customAudio','PCM 字节数未对齐至 4 字节');
    if (size/4 > cap) fail('customAudio','超过音频帧数上限');
    const bytes = new Uint8Array(size), stop=s.length-pad;
    let bits=0, carry=0, out=0;
    for (let i=0;i<stop;i++) {
      const c=s.charCodeAt(i), digit=c<128 ? digits[c] : -1;
      if (digit<0) fail('customAudio','Base64 字符或填充无效');
      carry=(carry<<6)|digit; bits+=6;
      if(bits>=8) { bits-=8; bytes[out++]=carry>>bits; carry&=(1<<bits)-1; }
    }
    if(carry!==0) fail('customAudio','Base64 尾部填充位无效');
    if(littleEndian) return finitePCM(new Float32Array(bytes.buffer));
    const view=new DataView(bytes.buffer);
    return finitePCM(Float32Array.from({length:size/4},(_,i)=>view.getFloat32(4*i,true)));
  }
  function encodeAudioChannel(v) {
    if (!(v instanceof Float32Array) || !v.length || v.length>MAX_FRAMES) fail('customAudio','应为非空且未超限的 Float32Array');
    finitePCM(v);
    let bytes = new Uint8Array(v.buffer,v.byteOffset,v.byteLength);
    if (!littleEndian) { bytes=new Uint8Array(v.byteLength); const view=new DataView(bytes.buffer); v.forEach((x,i)=>view.setFloat32(4*i,x,true)); }
    const parts=[], scratch=new Uint8Array(16384);
    // Convert bounded ASCII chunks, without retaining a string node per quartet.
    for (let start=0;start<bytes.length;start+=12288) {
      const end=Math.min(bytes.length,start+12288); let out=0;
      for(let i=start;i<end;i+=3) {
        const n=(bytes[i]<<16)|((bytes[i+1]||0)<<8)|(bytes[i+2]||0);
        scratch[out++]=alphabet.charCodeAt(n>>>18); scratch[out++]=alphabet.charCodeAt((n>>>12)&63);
        scratch[out++]=i+1<end?alphabet.charCodeAt((n>>>6)&63):61; scratch[out++]=i+2<end?alphabet.charCodeAt(n&63):61;
      }
      parts.push(String.fromCharCode(...scratch.subarray(0,out)));
    }
    return parts.join('');
  }
  function makeStableSourceIds(input) {
    const list=array(input,1,8,'sources');
    const valid=id=>typeof id==='string' && /^[A-Za-z0-9_-]{1,64}$/.test(id);
    const reserved=new Set(list.map((s,i)=>record(s,`sources[${i}]`).id).filter(valid));
    const used=new Set(),idMap=new Map(); let n=1;
    const sources=list.map(s=>{
      let id=s.id;
      if(!valid(id)||used.has(id)) { do {id='s'+n++;} while(reserved.has(id)||used.has(id)); }
      used.add(id); if(!idMap.has(s.id)) idMap.set(s.id,id);
      return {...s,id};
    });
    return {sources,idMap};
  }
  function convert(p,mode,maxBytes) {
    record(p,'project'); if(p.version!==1) fail('version','仅支持版本 1');
    const name=text(p.name,64,'name'), preset=choice(p.preset,['studio','meeting','hall','custom'],'preset');
    const r=record(p.room,'room');
    const vec=(v,path,fn)=>array(v,3,3,path).map((x,i)=>fn(x,i,`${path}[${i}]`));
    const size=vec(r.size,'room.size',(x,i,k)=>range(x,1,i===2?20:60,k));
    const pos=(v,k)=>vec(v,k,(x,i,path)=>range(x,.15,size[i]-.15,path));
    const room={size,listener:pos(r.listener,'room.listener'),yaw:range(r.yaw,0,359,'room.yaw'),temp:range(r.temp,-10,40,'room.temp'),rays:choice(r.rays,rays,'room.rays'),bounces:choice(r.bounces,bounces,'room.bounces'),scatter:range(r.scatter,0,1,'room.scatter'),walls:array(r.walls,6,6,'room.walls').map((w,i)=>{
      const k=`room.walls[${i}]`;record(w,k); return {material:choice(w.material,materials,k+'.material'),alpha:vec(w.alpha,k+'.alpha',(x,_i,path)=>range(x,0,.98,path))};
    })};
    const {sources:stable,idMap}=makeStableSourceIds(p.sources);
    if (!idMap.has(p.selectedId)) fail('selectedId','所选声源不在工程内');
    const selectedId=idMap.get(p.selectedId),coincident=bool(p.coincident,'coincident');
    // Measure Base64 payload separately; file bytes (including formatting) are checked by the UI.
    range(maxBytes,1,MAX_PROJECT_BYTES,'maxBytes'); let payloadBytes=0;
    const sources=stable.map((s,i)=>{
      const k=`sources[${i}]`;
      const copy={id:s.id,name:text(s.name,48,k+'.name'),pos:pos(s.pos,k+'.pos'),enabled:bool(s.enabled,k+'.enabled'),level:range(s.level,-24,12,k+'.level'),stimulus:choice(s.stimulus,['clap','tone','sweep','noise'],k+'.stimulus'),audioName:text(s.audioName,120,k+'.audioName',true),customAudio:null};
      if(s.customAudio!==null && mode!=='omit') {
        const a=record(s.customAudio,k+'.customAudio'), rate=range(a.sampleRate,8000,96000,k+'.sampleRate');
        if (!Number.isInteger(rate)) fail(k+'.sampleRate','采样率应为整数');
        const channels=array(a.channels,1,2,k+'.channels');
        const cap=rate*30; let frames=null;
        copy.customAudio={sampleRate:rate,channels:channels.map(ch=>{
          let result,len;
          if(mode==='load') {
            if(typeof ch!=='string') fail(k+'.channels','音频必须编码为 Base64');
            payloadBytes+=ch.length; if(payloadBytes>maxBytes) fail('customAudio','工程音频总量超限');
            result=decodeAudioChannel(ch,{maxFrames:cap}); len=result.length;
          } else {
            if(!(ch instanceof Float32Array)||!ch.length||ch.length>cap) fail(k+'.channels','通道类型或音频时长无效（最多 30 秒）');
            payloadBytes+=4*Math.ceil(ch.byteLength/3); if(payloadBytes>maxBytes) fail('customAudio','工程音频总量超限');
            result=encodeAudioChannel(ch);len=ch.length;
          }
          if(frames!==null && len!==frames) fail(k+'.channels','音频通道长度不一致');
          frames=len;return result;
        })};
      }
      return copy;
    });
    if(coincident) room.listener=sources.find(s=>s.id===selectedId).pos.slice();
    return {version:1,name,preset,room,sources,selectedId,coincident};
  }
  function validateProject(raw,{maxBytes=MAX_PROJECT_BYTES}={}) { return convert(raw,'load',maxBytes); }
  function serializeProject(project,withAudio=true) { return convert(project,bool(withAudio,'withAudio')?'save':'omit',MAX_PROJECT_BYTES); }
  const api={MAX_PROJECT_BYTES,decodeAudioChannel,encodeAudioChannel,makeStableSourceIds,validateProject,serializeProject};
  if(typeof module==='object' && module.exports) module.exports=api;
  else globalThis.RoomProject=api;
})();
