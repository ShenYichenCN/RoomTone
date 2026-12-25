'use strict';
// Extended muted-sink stress using L11 as a separate, unchanged gate. Usage: node soak-clock.cjs path/to/roomtone-engine.exe new-result.json
const {chromium}=require('playwright-core'),fs=require('node:fs'),path=require('node:path'),{spawn}=require('node:child_process'),{once}=require('node:events'),assert=require('node:assert/strict');
(async()=>{
 const exe=path.resolve(process.argv[2]),dest=process.argv[3],p=spawn(exe,['serve','0'],{windowsHide:true});let browser,server;
 const record={sha256:require('node:crypto').createHash('sha256').update(fs.readFileSync(exe)).digest('hex'),errors:[]};
 try{
 const uri=String((await once(p.stdout,'data'))[0]).trim();
 browser=await chromium.launch({channel:'msedge',headless:true,chromiumSandbox:true,args:['--enable-precise-memory-info','--mute-audio','--autoplay-policy=no-user-gesture-required']});
 const tab=await browser.newPage();record.edge=browser.version();tab.on('pageerror',e=>record.errors.push(String(e)));
 // Instrument the running application with a downstream sample tap. Do not change signal processing.
 const moduleCode="registerProcessor('capture',class extends AudioWorkletProcessor{process(i){if(i[0]?.length)this.port.postMessage({at:currentFrame,l:i[0][0],r:i[0][1]||i[0][0]});return true}})";
 const http=require('node:http');
 // Serve just the test meter locally. All page assets and API bodies come from the original package.
 server=http.createServer((req,res)=>{
   if(req.url==='/tap-test.js'){res.writeHead(200,{'Content-Type':'text/javascript'});return res.end(moduleCode)}
   const url=new URL(uri);const headers={...req.headers,host:url.host};if(headers.origin)headers.origin=url.origin;
   const u=http.request({host:'127.0.0.1',port:url.port,method:req.method,path:req.url,headers},r=>{res.writeHead(r.statusCode,r.headers);r.pipe(res)});
   u.on('error',e=>res.destroy(e));req.pipe(u)
 });server.listen(0,'127.0.0.1');await once(server,'listening');
 await tab.goto('http://127.0.0.1:'+server.address().port+'/');await tab.waitForFunction(()=>!!analysed&&!!out);
 record.signal=await tab.evaluate(async()=>{
 const wait=ms=>new Promise(r=>setTimeout(r,ms)),ctx=audioContext();
 await ctx.setSinkId({type:'none'});await ctx.resume();
 if(ctx.sinkId.type!=='none'||ctx.sampleRate!==48000)throw Error('Requires the silent sink at 48 kHz');
 await ctx.audioWorklet.addModule('/tap-test.js');
 const rate=48000,hz=437,sec=190;
 const signal=Float32Array.from({length:rate*sec},(_,j)=>.2*Math.cos(2*Math.PI*hz*j/rate));
 const f=new File([wav(signal,signal,rate)],'synthetic.wav');
 await bindRecording(f);$('volume').value='0.4';$('repeat').checked=false;
 async function test(wet){
  $('wet').checked=wet;await playClip();
  if(!player.stream)throw Error('no stream');
  const start=Math.round(startAt*rate),capture=new AudioWorkletNode(ctx,'capture'),events=[];
  const node=wet?bus.limiter:player;
  const osc=ctx.createOscillator(),monitor=new AudioWorkletNode(ctx,'capture'),ref={jumps:[],count:0};osc.frequency.value=317;
  let prevEnd;
  monitor.port.onmessage=({data:{at,l}})=>{if(at-start<rate/2||at-start+l.length>rate*(wet?180:30))return;if(prevEnd!==undefined&&at!==prevEnd)ref.jumps.push({want:prevEnd-start,at:at-start});ref.count+=l.length;prevEnd=at+l.length};
  osc.connect(monitor);monitor.connect(ctx.destination);osc.start();
  const tap={heap:[],wet,frames:0,discontinuities:0,empty:0,peak:0,delta:0,maxError:0,channelDiff:0,events};
  let last=null,prev=0,base=null;tap.jumps=[];tap.sequenceError=0;tap.totalRawError=0;tap.badClockSamples=0;
  capture.port.onmessage=({data:{at,l,r}})=>{
   const offset=at-start;
   if(offset<rate/2||offset+l.length>rate*(wet?180:30))return;
   if(base===null)base=offset;
   if(last!==null&&offset!==last){tap.discontinuities++;tap.jumps.push({want:last,at:offset,frame:tap.frames,size:l.length});}
   last=offset+l.length;let energy=0;
   for(let j=0;j<l.length;j++){
    if(!(Number.isFinite(l[j])&&Number.isFinite(r[j])))throw Error('nonfinite');
    tap.peak=Math.max(tap.peak,Math.abs(l[j]),Math.abs(r[j]));
    tap.channelDiff=Math.max(tap.channelDiff,Math.abs(l[j]-r[j]));
    if(tap.frames)tap.delta=Math.max(tap.delta,Math.abs(l[j]-prev));
    if(!wet){const raw=Math.abs(l[j]-signal[offset+j]);tap.maxError=Math.max(tap.maxError,raw);tap.sequenceError=Math.max(tap.sequenceError,Math.abs(l[j]-signal[base+tap.frames]));if(raw>=2e-7)tap.badClockSamples++}
    prev=l[j];energy+=l[j]*l[j]+r[j]*r[j];tap.frames++
   }
   if(energy===0)tap.empty++;
  };
  node.connect(capture);capture.connect(ctx.destination);
  const stop=wet?180.2:30.2;
  for(let k=0;ctx.currentTime-startAt<stop;k++){
   if(k%100===0)tap.heap.push({frame:Math.round(ctx.currentTime*rate)-start,jsHeap:performance.memory?.usedJSHeapSize})
   if(wet&&k>=4&&k<=1600&&k%8===4){
    const a=k%16===4?s.sources[0]:s.receivers[0];a.pos[0]+=(k%32<16?1:-1)*.03;update();events.push({frame:Math.round(ctx.currentTime*rate)-start,id:a.id,x:a.pos[0],revision})
   }
   if(k>3000||!player)throw Error('unexpected stop '+$('error').textContent);await wait(100)
  }
  osc.stop();monitor.disconnect();tap.independent=ref;tap.start=start;tap.base=base;tap.end=last;tap.status=$('playing').textContent;tap.ack=partition?.queued;node.disconnect(capture);capture.disconnect();stopAudio();return tap
 }
 const dry=await test(false),wet=await test(true);await ctx.close();return {rate,hz,sec,dry,wet}
 });
 const {dry,wet}=record.signal;
 assert.deepEqual(record.errors,[]);
 for(const test of [dry,wet])assert.ok(test.peak>0&&test.peak<1&&test.discontinuities===0&&test.empty===0);
 assert.ok(dry.frames>29*48000&&dry.maxError<2e-7);
 assert.ok(wet.frames>179*48000&&wet.channelDiff>0&&wet.events.length===200&&wet.status.includes('r'+wet.events.at(-1).revision+' ·'));
 assert.ok(wet.ack===wet.events.at(-1).revision);assert.deepEqual(wet.independent.jumps,[]);assert.deepEqual(dry.independent.jumps,[]);
 record.pass=true;console.log('PASS',dry.frames,dry.maxError,wet.frames,wet.status);
 }finally{fs.writeFileSync(dest,JSON.stringify(record,null,2),{flag:'wx'});await browser?.close();server?.close();p.kill()}
})().catch(e=>{console.error(e);process.exitCode=1})
