(async()=>{
 const pause=ms=>new Promise(r=>setTimeout(r,ms))
 const wait=async fn=>{for(let i=0;i<300;i++){if(fn())return;await pause(50)}throw Error(String(fn))}
 const report={frames:[],failures:[]}
 window.addEventListener('error',e=>report.failures.push(e.message))
 try{
  await wait(()=>out?.grid?.length&&analysed)
  report.default=out.grid.length;report.title=document.title
  report.view=[innerWidth,innerHeight,devicePixelRatio]
  $('labOpen').click();await wait(()=>!$('labSwitch').disabled)
  $('labPerf').checked=true;$('labSwitch').click();$('labClose').click()
  for(const id of ['suite3','suite4']){
   await load(id);await wait(()=>out?.grid.length&&analysed?.ir)
   const packed=await packProject(),same=await unpackProject(packed)
   const original=JSON.stringify(effective())
   for(const tier of ['basic','advanced','pro']){
    $('tier').value=tier;$('tier').dispatchEvent(new Event('change'))
    if(JSON.stringify(effective())!==original)throw Error('mode changed input')
   }
   report.frames.push({id,grid:out.grid,receivers:out.receivers,points:out.pairs.length,rt:analysed.rt60_s,metrics:analysed.ir.metrics,scene:effective(),checksum:packed.checksum,items:same.meta.furniture.length})
   if(id==='suite3'){
    $('fullSave').click()
    await wait(()=>$('draft').textContent.includes('已请求'))
   }
  }
  $('dimension').click();$('perspective').click()
  await sampleSpace();await wait(()=>volume?.length===9)
  report.cloud=volume.map(x=>x.grid.length)
  await pause(250)
  chrome.webview.postMessage('sampled')
  await pause(670)
  clearVolume();draw()
  $('labOpen').click()
  await wait(()=>$('labRows').textContent.includes('进程采样'))
  $('labSwitch').click()
  await wait(()=>$('labRows').textContent.includes('结束'))
  document.querySelector('#labFormats button').click()
  await wait(()=>!$('labDownload').hidden)
  const log=JSON.parse(document.querySelector('#labHistory textarea').value)
  report.log=log
  if(!log.events.every((x,i)=>x.seq===i+1)||log.completed!==11)throw Error('desktop log mismatch: '+log.completed)
  $('labClose').click()
  $('openLevels').click();document.querySelector('#tf .solveBar button').click()
  await wait(()=>!$('texport').disabled)
  report.spl=$('ts').innerText
  $('tx').click()
  await pause(320)
  let reply
  chrome.webview.addEventListener('message',e=>{reply=e.data})
  async function screen(key){
   reply=null;await pause(350)
   chrome.webview.postMessage(key)
   await wait(()=>reply==='saved-'+key)
  }
  $('showroomOpen').click()
  await wait(()=>$('spin').dataset.rendered==='crescent'&&document.querySelector('#modelList canvas[data-painted]'))
  report.models={count:$('modelList').children.length,first:$('showModelName').textContent,mode:MeshRender.status()}
  if(report.models.count!==128||report.models.first!=='月牙沙发')throw Error('unavailable showroom')
  await screen('models')
  $('modelShape').value='异形精选';$('modelShape').dispatchEvent(new Event('change'))
  report.models.shapes=$('modelList').children.length
  if(report.models.shapes!==72)throw Error('shape filter mismatch')
  $('modelExamples').click()
  await wait(()=>$('gallery').open&&document.querySelector('#gallery .layouts article canvas[data-painted]'))
  report.models.examples=document.querySelectorAll('#gallery article').length
  if(report.models.examples!==4||!document.querySelector('#gallery article[data-suite="suite18"]'))throw Error('missing crescent examples')
  $('galleryExit').click();await wait(()=>!$('gallery').open&&$('showroom').open)
  $('modelReset').click()
  $('exitModels').click()
  if($('space').hidden)$('dimension').click()
  if(!layoutOnly())$('layoutLook').click()
  if(!document.body.classList.contains('drawingMode'))$('focusScene').click()
  for(const id of ['suite18','suite26','suite29','suite41']){
   await load(id)
   await wait(()=>out?.grid.length===1681&&analysed?.ir)
   const packed=await packProject(),same=await unpackProject(packed)
   if(docState.template.id!==id||conflicts().length||JSON.stringify(effective())!==JSON.stringify(Coupling.compile(same.scene,same.meta)))throw Error('desktop round-trip '+id)
   report.frames.push({id,grid:out.grid,receivers:out.receivers,points:out.pairs.length,rt:analysed.rt60_s,metrics:analysed.ir.metrics,scene:effective(),checksum:packed.checksum,items:same.meta.furniture.length})
   if(id==='suite18'){
    $('fullSave').click();await wait(()=>$('draft').textContent.includes('已请求'));await pause(230)
   }
   await screen(id)
  }
  report.finish=MeshRender.status()
  if(document.body.classList.contains('drawingMode'))$('focusScene').click()
  $('layoutLook').click()
  await load('suite4')
  await wait(()=>out?.grid.length&&analysed?.ir);await pause(200)
 }catch(e){report.error=String(e)+' '+e.stack}
 chrome.webview.postMessage(JSON.stringify(report))
})()
