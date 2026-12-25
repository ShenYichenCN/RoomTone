'use strict';
window.RoomMeter=function(section,position){
  section.innerHTML='<summary>录音分析 · 文件读数与空间预测</summary><p>WAV / RF64 按块读取，统一为 48 kHz。其他格式使用浏览器解码，文件上限 32 MiB。选择分析区间或留空直到结尾。</p><input type="file" accept="audio/*,.rf64" id="pcmFile"><div class="audioParams"><label>输入声道<input type="number" id="pcmCh" value="1" min="1" required></label><label>起点 s<input type="number" id="pcmStart" min="0" value="0" step="any" required></label><label>时长 s<input type="number" id="pcmDuration" value="10" min="0.001" max="21600" step="any"></label><label>Pa/FS<input id="pcmPa" type="number" step="any" min="0.00000001" max="100000000" placeholder="可选"></label><label>窗口 ms<select id="pcmWindow"><option>125</option><option>50</option><option>1000</option></select></label></div><div class="cluster"><select id="pcmMode"><option value="file">原文件读数</option><option value="mono">选中声道驱动全部声源</option><option value="stereo">左右声道分别驱动两个启用源</option></select><label id="pcmRmsLabel" hidden>参考 RMS / FS<input type="number" step="any" min="0.000001" max="1" id="pcmRms" value="0.3535533905932738" required></label></div><p id="pcmHint"></p><div class="cluster"><button id="pcmRun">分析录音</button><button id="pcmStop" disabled>停止</button><button id="pcmSave" disabled>导出时间序列</button></div><pre id="pcmRead" role="status"></pre><canvas width="820" height="150" hidden></canvas><output id="pcmCursor"></output>'
  const file=$('pcmFile'),ch=$('pcmCh'),start=$('pcmStart'),duration=$('pcmDuration'),pa=$('pcmPa'),rms=$('pcmRms'),mode=$('pcmMode')
  const button=$('pcmRun'),read=$('pcmRead'),plot=section.querySelector('canvas'),saveBtn=$('pcmSave'),cancel=$('pcmStop')
  let run,locationKey,site='',result
  const cursor=$('pcmCursor')
  function reset(msg=''){
    cursor.textContent='';plot.onpointermove=null
    run?.abort();run=null;button.disabled=false;cancel.disabled=true
    read.textContent=msg;plot.hidden=true;saveBtn.disabled=true;result=null
  }
  function hint(){
    const spatial=mode.value!=='file'
    pa.disabled=spatial
    ch.disabled=mode.value==='stereo'
    $('pcmRmsLabel').hidden=!spatial
    $('pcmHint').textContent=spatial?'空间模拟 · '+(site||'请先计算并选点')+'。参考 RMS 为产生各源参考 SPL 的数字有效值。按真实波形叠加，忽略静态 ρ。仅早期路径，20–4000 Hz 以外沿用端点幅值。':'未标定仅显示 dBFS。Pa/FS 必须对应原采集链路。窗口极值与样本峰值不等于时间计权极值或重建真峰值。'
  }
  function resetSpatial(){site='';if(mode.value!=='file')reset();hint()}
  function locate(pos,name){
    const label=name+' · '+pos.map(v=>v.toFixed(2)).join(' / ')+' m'
    if(locationKey!==JSON.stringify(pos)&&mode.value!=='file')reset()
    locationKey=JSON.stringify(pos)
    site=label;hint()
  }
  section.oninput=()=>{reset('参数已变更');hint()}
  cancel.onclick=()=>reset('已停止')
  saveBtn.onclick=()=>{if(result)save('RoomTone-recording',result)}
  button.onclick=async()=>{
    reset();const ctrl=new AbortController(),signal=ctrl.signal,stream=crypto.randomUUID();run=ctrl
    const post=body=>api('/v1/stream',{stream,...body})
    button.disabled=true;cancel.disabled=false;read.textContent='读取中'
    let ready=false
    try{
      const f=file.files[0],spatial=mode.value!=='file',stereo=mode.value==='stereo'
      if(!f)throw Error('请先选择本地录音')
      if(!start.checkValidity()||!duration.checkValidity()||!ch.checkValidity()||!pa.checkValidity()||spatial&&!rms.checkValidity())throw Error('检查通道、起点、时长和标定')
      const config={window_ms:+$('pcmWindow').value,rate:48000}
      if(spatial){
        const input=position()
        if(!input)throw Error('请先分析声场并选择有效点位')
        if(stereo&&input.drives.length!==2)throw Error('立体声要求恰好两个启用声源')
        config.spatial={...input,rms_fs:+rms.value,channels:stereo?[0,1]:input.drives.map(()=>0)}
      }else if(pa.value)config.pa_per_fs=+pa.value
      let raw=null
      try{raw=await RoomLong.wave(f,signal)}catch(e){if(f.size>33554432||signal.aborted)throw e}
      if(!raw&&f.size>33554432)throw Error('长录音请使用单声道或双声道 PCM WAV / RF64')
      const clip=raw?RoomPCM.describe(raw):await new OfflineAudioContext(1,1,48000).decodeAudioData(await f.arrayBuffer())
      signal.throwIfAborted()
      const n=raw?clip.channels:clip.numberOfChannels,indices=stereo?[0,1]:[+ch.value-1]
      if(indices.some(i=>i>=n||i<0||!Number.isInteger(i)))throw Error('录音没有所选声道')
      const first=Math.floor(+start.value*48000),available=(raw?clip.frames:clip.length)-first
      const frames=Math.min(available,duration.value?Math.round(+duration.value*48000):available)
      if(frames<=0||frames>21600*48000)throw Error('请选择文件内的有效区间，单次分析至多 6 小时')
      const history=[]
      const init=await post({start:config});ready=true
      let r
      for(let i=0;i<frames;){
        signal.throwIfAborted()
        const length=Math.min(init.max_frames,frames-i)
        const data=raw?await RoomLong.readAt(clip,first+i,length,signal,true):null
        const pcm=indices.map(j=>Array.from(raw?data[j]:clip.getChannelData(j).subarray(first+i,first+i+length)))
        signal.throwIfAborted()
        r=await post({pcm,offset:i,last:i+length===frames})
        signal.throwIfAborted()
        if(r.input_frames!==i+length)throw Error('分块位置不符')
        history.push(...r.history);i+=length
        read.textContent='已处理 '+(i/48000).toFixed(2)+' / '+(frames/48000).toFixed(2)+' s'
      }
      ready=false
      const fmt=x=>x==null?'−∞':x.toFixed(2)
      result={...r,history,config,first,indices,name:f.name,mode:mode.value,nativeRate:raw?.rate??null}
      saveBtn.disabled=false
      read.textContent=[spatial?'空间模拟 · '+site+' · '+r.paths+' 条路径\n':'',r.unit,r.samples+' 帧',r.unit==='dBFS'?'数字 RMS':spatial?'预测 Leq(Z)':'用户标定 Leq(Z)',fmt(r.leq),'样本峰值',fmt(r.sample_peak),'窗口最小 / 最大',fmt(r.min),fmt(r.max),r.full_scale?'输入触及满幅，请检查削波':''].join('  ')
      plot.hidden=false
      const describe=i=>{
        const a=i*r.window_frames/r.rate,b=Math.min(r.samples,(i+1)*r.window_frames)/r.rate
        cursor.textContent='相对时间 '+a.toFixed(3)+'–'+b.toFixed(3)+' s   '+fmt(history[i])+' '+r.unit
      }
      describe(0)
      plot.onpointermove=e=>describe(Math.min(history.length-1,Math.max(0,Math.floor(e.offsetX*r.samples/plot.clientWidth/r.window_frames))))
      cursor.scrollIntoView({block:'nearest'})
      const g=plot.getContext('2d'),top=Math.ceil(r.max??0)
      g.fillStyle='#081923';g.fillRect(0,0,820,150);g.fillStyle='#7ee8d1'
      history.forEach((x,k)=>{if(x!=null){const h=Math.max(0,100+x-top);g.fillRect(820*k*r.window_frames/r.samples,111-h,Math.max(1,820*r.window_frames/r.samples),h)}})
      g.font='14px monospace';g.fillText('0 s    /    '+(r.samples/r.rate).toFixed(3)+' s    ·    '+(top-100)+' … '+top+' '+r.unit,6,138)
    }catch(e){if(!signal.aborted){read.textContent=e.message;read.scrollIntoView({block:'nearest'})}}
    finally{
      if(ready)await post({cancel:true}).catch(()=>{})
      if(run===ctrl){button.disabled=false;cancel.disabled=true;run=null}
    }
  }
  hint()
  return {reset,resetSpatial,locate}
}