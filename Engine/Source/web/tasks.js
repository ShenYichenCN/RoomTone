'use strict';
function unpack(bytes){
 const d=new DataView(bytes);
 if(d.byteLength<12||d.getUint32(0)!==0x52544731)throw Error('网格标识无效');
 const offset=d.getUint32(4,true)+12,n=d.getUint32(8,true);
 if(n>40401||offset+73*n!==d.byteLength)throw Error('网格长度不符');
 const v=JSON.parse(new TextDecoder().decode(new Uint8Array(bytes,12,offset-12)));
 if(n!==v.input.grid.n**2||v.grid.length)throw Error('网格与场景不一致');
 const triple=i=>[d.getFloat64(i,true),d.getFloat64(i+8,true),d.getFloat64(i+16,true)];
 for(let i=offset;i<d.byteLength;i+=73){
  const mask=d.getUint8(i);if(mask>1)throw Error('遮罩无效');
  v.grid.push(mask?{direct:triple(i+1),early:triple(i+25),total:triple(i+49)}:null)
 }
 return v
}
const api=async(url,data,timing)=>{
 const start=performance.now();
 const r=await fetch(url,data===undefined?(timing?{headers:{Accept:'application/vnd.roomtone.rtg1'}}:{}):{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
 const bytes=await r.arrayBuffer(),download=performance.now();
 const binary=r.headers.get('Content-Type')==='application/vnd.roomtone.rtg1';
 const v=binary?unpack(bytes):JSON.parse(new TextDecoder().decode(bytes));
 if(timing)Object.assign(timing,{binary,http_ms:download-start,parse_ms:performance.now()-download,bytes:bytes.byteLength});if(!r.ok)throw Error(v.error||'引擎拒绝请求');return v
};
const cancel=id=>id?api('/v1/jobs/'+id+'/cancel',{}).catch(()=>{}):null;
function done(){job=null;$('stop').disabled=true;$('run').disabled=false;$('progress').hidden=true}
function signalScene(){window.dispatchEvent(new Event('roomtone-edit'))}
function reset(msg='输入已变更，请重新计算'){
 signalScene();resetProducts();++epoch;cancel(job);done();out=null;lastTiming=null;err('');$('stats').textContent='';$('cursor').textContent='XY 平面可拖动标记';$('state').textContent=msg;$('export').disabled=true;readings();draw()
}
let revision=0,lastTiming=null;
function update(){workspaceExtras();changed();++loading;++revision;reset();queueDraft();refreshExtras();moveAudio()}

async function solve(){
 if(!s)return;
 reset('提交中');const stamp=epoch,t0=performance.now();
 $('run').disabled=true;$('stop').disabled=false;$('progress').hidden=false;$('progress').value=0;
 try{
 const input=effective();const submitted=performance.now();let j=await api('/v1/jobs',input);const input_ms=performance.now()-submitted;
 if(stamp!==epoch){cancel(j.id);return}
 job=j.id;
 while(j.state==='queued'||j.state==='running'){
 $('progress').value=j.done/Math.max(1,j.total);$('state').textContent=(j.state==='queued'?'已排队':'计算中')+' '+Math.round($('progress').value*100)+'%';
 await new Promise(r=>setTimeout(r,j.done===0?8:22));if(stamp!==epoch)return;
 j=await api('/v1/jobs/'+j.id);if(stamp!==epoch)return
 }
 if(j.state!=='done')throw Error(j.error||j.state);
 const timing={};const answer=await api('/v1/jobs/'+j.id+'/result',undefined,timing);if(stamp!==epoch)return;
 if(answer.input.schema!==s.schema)throw Error('返回协议与当前场景不一致');out=answer;$('export').disabled=false;
 $('state').textContent=j.cache_hit?'已复用缓存':j.grid_hit?'已复用切片':'计算完成';
 $('stats').textContent='任务 '+j.id+'　'+out.grid.length.toLocaleString()+' 格点　'+out.workers+' 线程　'+(j.cache_hit?'原计算 ':'计算 ')+out.compute_ms.toFixed(2)+' ms　请求至读取 '+(performance.now()-t0).toFixed(0)+' ms';
 const beforeDraw=performance.now();readings();draw();
 lastTiming={...timing,input_ms,queue_ms:j.queue_ms,encode_ms:j.encode_ms,cache:j.cache_hit,grid_hit:j.grid_hit,draw_ms:performance.now()-beforeDraw,total_ms:performance.now()-t0};finishProducts(j);
 }catch(e){if(stamp===epoch){err(e.message);$('state').textContent='计算失败'}}
 finally{if(stamp===epoch)done()}
}
