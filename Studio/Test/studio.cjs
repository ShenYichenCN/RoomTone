'use strict'
const {chromium}=require('playwright-core'),fs=require('node:fs'),assert=require('node:assert/strict'),path=require('node:path')
const channel=process.argv[2]||'chrome',root='Test/output/'+(process.argv[3]||('studio-'+Date.now()))
fs.mkdirSync(root,{recursive:true})
const log={channel,errors:[],actions:{},checks:[]}
const record=()=>fs.writeFileSync(root+'/results.json',JSON.stringify(log,null,2))
;(async()=>{
 const host=process.env.STUDIO_URL?{url:process.env.STUDIO_URL,close(){}}:await require('../Source/browser/serve.cjs').start(0)
 let b,p
 try{
 b=await chromium.launch({channel,args:['--mute-audio']});log.browser=b.version()
 p=await b.newPage({viewport:{width:1440,height:940}})
 p.on('pageerror',e=>{console.error(e.stack);log.errors.push(e.message)})
 p.on('request',r=>{if(/^https?:/.test(r.url())&&!r.url().startsWith(host.url.replace(/\/$/,'' )+'/'))log.errors.push('external request: '+r.url())})
 p.setDefaultTimeout(12000)
 await p.goto(host.url);await p.waitForFunction(()=>typeof out!=='undefined'&&out?.grid&&window.aeLab?.record)
 const ev=(f,x)=>p.evaluate(f,x),click=id=>p.locator('#'+id).click(),tab=id=>click('tab_'+id),shot=async(name,id)=>{
  if(id)await p.locator('#'+id).scrollIntoViewIfNeeded()
  await p.waitForTimeout(95);await p.screenshot({path:root+'/'+name+'.png'})
 }
 async function download(id){
  const [data]=await Promise.all([p.waitForEvent('download'),click(id)])
  const file=path.join(root,data.suggestedFilename());await data.saveAs(file);return file
 }
 const check=(ok,k)=>{if(!ok){log.errors.push(k);console.error(k)}else log.checks.push(k);record()}
 async function action(id,key=id){
  const row=await ev(async id=>{
   const el=document.getElementById(id)
   const before=aeLab.stamp
   el.click()
   for(let n=0;n<1200;n++){
    await new Promise(r=>setTimeout(r,25))
    if($('aeCancel').disabled&&(aeLab.stamp!==before||n>6))break
   }
   const m=aeLab.record
   return {state:$('aeState').textContent,summary:$('aeSummary').textContent,method:m?.request.method,hash:m?.response.audit.result_sha256,ms:m?.response.audit.run.elapsed_ms,rows:$('aeTable').rows.length}
  },id)
  log.actions[key]=row;console.log(key,row.state,row.summary)
  check(row.state.startsWith('完成'),key+' completed')
  return row
 }
 fs.writeFileSync(root+'/inventory.json',JSON.stringify(await ev(()=>({parts:Coupling.inventory(),materials:effective().materials})),null,2))
 await shot('home')
 for(const t of ['basic','advanced','pro']){
  await p.selectOption('#tier',t);await shot(t)
 }
 await click('aeOpen')
 await action('aeSolve');await action('aeSelf_echo')
 await tab('room')
 for(const actionId of ['aeStatistics','aeModes','aeFem','aeBem'])await action(actionId)
 await tab('uncertainty');await action('aeUncertainty');await shot('uncertainty')
 await tab('tune');await action('aeTune')
 await tab('mix');await click('mxDiscover')
 await p.selectOption('#mxMode','aes')
 await action('mxRun')
 const before=await ev(()=>aeLab.record?.response.result.receivers[0].bands[1])
 check(before?.voltage_rms>0&&await ev(()=>$('aeTable').textContent.includes('电压')),'mic volts')
 await p.locator('#mxTx input[type=number]').nth(1).fill('6')
 await action('mxRun','gain')
 const after=await ev(()=>aeLab.record?.response.result.receivers[0].bands[1])
 check(Math.abs(after?.spl_z_db-before?.spl_z_db-6)<1e-7,'linear gain to SPL')
 const mixFile=await download('mxExport'),sdp=fs.readFileSync(await download('mxSdp'),'utf8')
 check(sdp.includes('L24/48000/1')&&sdp.includes('a=ptime:1'),'sample SDP')
 await p.selectOption('#mxClock','lost')
 await click('mxRun');check((await p.innerText('#aeState')).includes('失锁'),'clock loss')
 await click('mxClear');await p.setInputFiles('#mxFile',mixFile)
 await p.waitForFunction(()=>$('aeState').textContent.includes('载入'))
 check(await ev(()=>aeMixBox.data().outputs[0].gain===6),'template round trip')
 const invalid=JSON.parse(fs.readFileSync(mixFile));invalid.outputs[0].q=0
 await p.setInputFiles('#mxFile',{name:'invalid.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(invalid))})
 await p.waitForFunction(()=>$('aeState').textContent.includes('范围'))
 check(await ev(()=>aeMixBox.data().outputs[0].gain===6&&aeMixBox.data().outputs[0].q===1),'invalid template rollback')
 await p.selectOption('#mxMode','dante');await action('mxRun','dante')
 await shot('mixer');await click('mxClear')
 await tab('field')
 await action('aeVolume');await shot('pointCloud','vCanvas')
 const a=await ev(()=>{
  const {samples,masked}=aeVolume.state.data
  return [samples.length,masked,samples[0]]
 })
 check(a[0]===4913&&a[1]>0,'masked regular samples')
 const map=await p.locator('#aeCanvas')
 await map.scrollIntoViewIfNeeded()
 await map.click({position:{x:2,y:2}})
 const probe=await ev(async()=>{
  const pos=['X','Y','Z'].map(x=>+$('aeP'+x).value)
  const sample=aeVolume.state.data.samples[8*17*17+16*17]
  $('aeProbeRun').click()
  for(let i=0;i<300&&!$('aeCancel').disabled;i++)await new Promise(r=>setTimeout(r,20))
  return [pos,sample,aeLab.record?.probe?.response?.result?.receivers[0].bands.map(b=>b.spl_z_db),$('aeDirect').textContent]
 })
 log.probe=probe
 check(probe[0].every((v,j)=>Math.abs(v-probe[1][0][j])<1e-7)&&probe[2]?.every((x,j)=>Math.abs(x-10*Math.log10(probe[1][1][j]/4e-10))<1e-6),'slice click and solve agree')
 for(const curve of ['A','C','Z']){
  await p.selectOption('#aeBand',curve)
  check(await ev(curve=>{
   const i=8*17*17+16*17,bands=aeLab.record.probe.response.result.receivers[0].bands
   const expected=bands.reduce((s,b)=>s+4e-10*10**(b['spl_'+curve.toLowerCase()+'_db']/10),0)
   return Math.abs(aeVolume.state.vals[i]/expected-1)<1e-7
  },curve),'energy sum matches engine '+curve)
 }
 await p.selectOption('#aeBand','1000')
 for(const style of ['vox','iso']){
  await p.selectOption('#vStyle',style);await p.locator('#vCanvas').press('ArrowRight');await shot(style,'vCanvas')
  check(await ev(()=>aeVolume.state.objects.length>0&&$('vCaption').textContent.includes('排除')),'visible '+style)
 }
 const clip=await ev(()=>{const p=Array.from({length:8},(_,i)=>[i&1,(i>>1)&1,(i>>2)&1]);return aeVolume.contour(p,p.map(x=>x[0]),.23).flat().every(v=>Math.abs(v[0]-.23)<1e-12)&&!aeVolume.safe([0,0,0],[1,1,1],[[[.5,0,0],[.5,1,1]]])})
 check(clip,'iso pressure squared and mask exclusion')
 await p.selectOption('#vMetric','pa');await p.selectOption('#vMetric','power')
 await click('aeCenter');await action('aeLocal');await action('aeAdaptive')
 await p.selectOption('#vStyle','vox');await shot('adaptive','vCanvas')
 await p.selectOption('#aeGrid','41');await action('aeVolume','ultra')
 check(await ev(()=>aeVolume.state?.data.samples.length===68921),'41 cubed')
 await tab('exchange');await shot('venue')
 for(let j=0;j<6;j++){
  await p.selectOption('#exVenue',String(j));await click('exPreset')
  await action('exCheck','venueCheck'+j)
  await p.check('#exConfirm');await action('exSolve','venueSolve'+j)
  if(j===1||j===5){
   await action('exField','venueField'+j)
   await p.locator('#aeCanvas').click()
   await click('aeMapRun')
   await p.waitForFunction(()=>$('aeCancel').disabled)
   check(await ev(()=>aeLab.record?.probe?.request.input.scene.revision==='studio-simulated'),'same probe scene '+j)
  }
  fs.copyFileSync(await download('exSave'),root+'/venue'+j+'.json')
 }
 for(const format of ['obj','dxf','gbxml']){
  await p.setInputFiles('#exFile','Exchange/room.'+format)
  await p.waitForFunction(f=>$('exTitle').textContent.startsWith(f)||$('aeState').textContent.includes('请检查'),format.toUpperCase())
  check((await p.innerText('#exTitle')).startsWith(format.toUpperCase()),'import '+format)
  await action('exCheck',format)
  check(await ev(()=>Math.abs(aeLab.record?.response.result.volume_m3-144)<1e-8),'volume '+format)
  await p.check('#exConfirm');await action('exSolve','solve '+format)
  if(format==='obj'){
   const exported=fs.readFileSync(await download('exObj'),'utf8')
   check(await ev(t=>Math.abs(RoomExchange.parse('obj',t).report.volume_m3-144)<1e-8,exported),'OBJ round trip')
  }
 }
 const proto=await ev(([obj,dxf,gb])=>{
  const fail=(f,t)=>{try{RoomExchange.parse(f,t);return false}catch{return true}}
  return [fail('obj',obj.slice(0,obj.lastIndexOf('f '))),fail('obj',obj.replace('f -8','f -99')),fail('obj',obj+'f 1 2 3\n'),fail('dxf',dxf.replace('3DFACE','LINE')),fail('gbxml','<!DOCTYPE gbXML>'+gb),fail('gbxml',gb.replace('Meters','error').replace('Meters','error')),RoomExchange.parse('obj',obj,{axis:'Y'}).size_m.join()==='6,3,8']
 },['obj','dxf','gbxml'].map(f=>fs.readFileSync('Exchange/room.'+f,'utf8')))
 log.geometry=proto;check(proto.every(Boolean),'topology, units, axes and invalid data')
 await p.locator('#exPhotos summary').click()
 await p.setInputFiles('#exPics',['Source/web/RT64.png',root+'/home.png'])
 await p.setInputFiles('#exJson','Exchange/photo.json')
 await p.waitForFunction(()=>$('aeState').textContent.includes('候选'))
 await click('exManual');await action('exCheck','photo')
 check(await ev(()=>$('exGallery').children.length===2&&aeExchangeBox.scene().materials.every(m=>!m.evidence.reviewed)&&aeExchangeBox.scene().room.screens.length===1),'manual draft review')
 await p.check('#exConfirm');await action('exSolve','photoSolve')
 const project=JSON.parse(fs.readFileSync(await download('exStudio'),'utf8'))
 const restored=await ev(async data=>{const t=await unpackProject(data);return [t.scene.room.size,t.scene.screens.length,t.scene.receivers.length]},project)
 check(restored[0].join()==='6,8,3'&&restored[1]===1&&restored[2]===1,'rectangular project round trip')
 await tab('fly')
 await action('faRender')
 if(await ev(()=>aeAudio.ready)){
  for(const [id,ch,bits]of [['faFOA',4,32],['faOct',6,32],['faBRIR',2,24],['faStereo',2,24]]){
   const b=fs.readFileSync(await download(id))
   check(b.readUInt16LE(22)===ch&&b.readUInt16LE(34)===bits&&b.length>500&&b.readUInt32LE(4)+8===b.length&&b.subarray(64).some(x=>x!==0),id+' WAV')
  }
  check(await ev(()=>{const [f,l,b,r,u,d]=aeAudio.octa([1,.5,.25,.125]);return Math.abs(f+b+l+r+u+d-1)<1e-12&&Math.abs(f-b-.125)<1e-12&&Math.abs(l-r-.5)<1e-12&&Math.abs(u-d-.25)<1e-12}),'octahedron pressure and vector')
  await ev(()=>{ac=new AudioContext({sinkId:{type:'none'},sampleRate:48000})})
  for(let j=0;j<8;j++){await click(j%2?'faB':'faA');await p.waitForTimeout(70)}
  check(await ev(()=>ac.state==='running'&&ac.currentTime>.42),'silent live A/B audio clock')
  await click('faStop')
 }
 await p.selectOption('#faKind','hrtf');await p.setInputFiles('#faHrir','Exchange/impulse-hrir.json')
 await p.locator('#aeFly summary').click();await p.fill('#aeFlyRX','7.45');await action('faRender','hrir');await shot('hrir')
 check(await ev(()=>aeLab.record?.hrir?.lr.length===4&&aeAudio.ready),'external HRIR')
 await tab('expert')
 await click('aeCurrent');await action('aeCustom')
 await p.setViewportSize({width:690,height:670});await shot('narrow')
 await p.setViewportSize({width:420,height:780});await tab('exchange');await shot('phone')
 check(await ev(()=>$('aePanel').scrollWidth<=$('aePanel').clientWidth+1),'narrow reflow')
 await p.setViewportSize({width:1260,height:810})
 await tab('points');await click('aeClose')
 await ev(async()=>{await load('suite4')});await p.waitForFunction(()=>aeLab.record)
 await click('aeOpen');await tab('mix')
 await click('mxStereo');await action('mxRun','cross')
 check(await ev(()=>aeLab.record?.request.input.scene.sources[0].dsp.some(x=>x.kind==='lowpass')),'linked crossover')
 const coherence=await ev(async()=>{
  const base=aeLab.current(),scene=base.scene
  const a=scene.sources[0]
  a.dsp=[];a.group='left'
  scene.sources=[a,{...a,id:'duplicate'}]
  const q=aeLab.request('solve',{scene,settings:base.settings})
  const level=async()=>{const item=await aeLab.run(null,'custom',structuredClone(q));return item.response.result.receivers[0].bands[1].mean_square_pa2}
  const same=await level();scene.sources[1].group='right';const diff=await level()
  scene.sources[1].group='left';scene.sources[1].dsp=[{kind:'polarity'}]
  return [same/diff,(await level())/diff]
 })
 log.coherence=coherence;check(Math.abs(coherence[0]-2)<1e-10&&coherence[1]<1e-15,'coherent sum and polarity null')
 await click('mxClear')
 log.memory=await ev(()=>performance.memory?.usedJSHeapSize)
 assert.deepEqual(log.errors,[])
 }catch(e){log.failure=String(e);await p?.screenshot({path:root+'/failure.png'});throw e}
 finally{record();await b?.close();host.close()}
})()
