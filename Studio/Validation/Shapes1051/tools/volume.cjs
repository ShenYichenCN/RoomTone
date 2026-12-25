require('./harness.cjs')(async({p,c,dir,assert,fs})=>{
 const count=7200,repeat='声场试算α测试字'.repeat(34)
 await p.click('#labOpen');await p.click('#labSwitch')
 await p.evaluate(({repeat,count})=>{
  for(let i=1;i<=count;i++){
   $('labNote').value=repeat+' · '+i
   $('labAdd').click()
  }
  $('labSwitch').click()
 },{repeat,count})
 await p.reload();await p.waitForFunction(()=>out?.grid.length===6561)
 await p.click('#labOpen');await p.waitForFunction(()=>$('labRows').textContent.includes('结束'))
 await p.fill('#labSearch','试字 · 7200');await p.waitForFunction(()=>$('labRows').textContent.includes('匹配 1 条'))
 await p.fill('#labSearch','试字 · 1');await p.waitForFunction(()=>$('labRows').textContent.includes('匹配 1111 条'))
 await p.click('#labFormats button:text-is("JSON")')
 await p.waitForSelector('#labParts:visible')
 const segments=[]
 for(let i=0;i<100;i++){
  await p.waitForFunction(k=>$('labExportState').textContent.includes('分段预览 '+k+' /'),i+1)
  segments.push(await p.inputValue('#labHistory textarea'))
  if(await p.isDisabled('#labNext'))break
  await p.click('#labNext')
 }
 assert(segments.length>20)
 const [download]=await Promise.all([p.waitForEvent('download'),p.click('#labDownload')])
 await download.saveAs(dir+'/large.json')
 const f=fs.readFileSync(dir+'/large.json','utf8')
 assert(segments.join('')===f,'UTF-8 preview loss')
 const x=JSON.parse(f)
 assert.equal(x.count,x.events.length)
 assert(x.events.every((e,i)=>e.seq===i+1))
 const notes=x.events.filter(e=>e.note)
 assert.equal(notes.length,count);assert(notes.every((e,i)=>e.note===repeat+' · '+(i+1)))
 const summary={count:x.count,notes:notes.length,segments:segments.length,bytes:Buffer.byteLength(f),matched:1111,heap:x.metrics.peakHeap}
 console.log(summary)
 fs.writeFileSync(dir+'/summary.json',JSON.stringify(summary))
 await p.screenshot({path:dir+'/segment.png'})
})
