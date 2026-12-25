(async()=>{
 const report={actions:[],errors:[]}
 const pause=ms=>new Promise(r=>setTimeout(r,ms))
 async function wait(fn){for(let i=0;i<500;i++){if(fn())return;await pause(60)}throw Error('Timeout '+String(fn))}
 const click=id=>$(id).click()
 async function calculate(id){
  const stamp=aeLab.stamp
  click(id)
  await wait(()=>aeLab.stamp!==stamp&&$('aeCancel').disabled)
  if(!$('aeState').textContent.startsWith('完成'))throw Error(id+' '+$('aeState').textContent)
  report.actions.push({id,hash:aeLab.record.response.audit.result_sha256,method:aeLab.record.request.method})
 }
 addEventListener('error',event=>report.errors.push(event.message))
 try{
  await wait(()=>out?.grid?.length&&window.aeLab?.record)
  report.grid=out.grid.length
  await unpackProject(await packProject())
  click('aeOpen');click('tab_mix');$('mxMode').value='aes'
  await calculate('mxRun')
  report.mic=aeLab.record.response.result.receivers[0].bands[1].voltage_rms
  click('mxClear');click('tab_exchange')
  $('exVenue').value='1';click('exPreset')
  await calculate('exCheck');$('exConfirm').checked=true
  await calculate('exSolve')
  report.seats=aeLab.record.response.result.receivers.length
  click('tab_fly');await calculate('faRender')
  report.audio=aeAudio.ready
  click('tab_field');await calculate('aeVolume')
  report.samples=aeVolume.state.data.samples.length
  $('vCanvas').scrollIntoView({block:'center'})
  await pause(240)
  chrome.webview.postMessage('sampled')
  await pause(720)
  $('vStyle').value='vox';$('vStyle').dispatchEvent(new Event('change'))
  report.voxels=aeVolume.state.objects.length
  await pause(250)
  if(report.grid!==6561||report.samples!==4913||report.seats!==12||!(report.mic>0)||!report.audio||!report.voxels)throw Error('Unexpected values')
 }catch(e){report.errors.push(String(e))}
 chrome.webview.postMessage(JSON.stringify(report))
})()
