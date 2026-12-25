require('./harness.cjs')(async({p,b,fs,assert,dir})=>{
 const ev=(f,a)=>p.evaluate(f,a)
 await p.selectOption('#tier','pro')
 await ev(async()=>{
  await load('blank')
  s.algorithms=['direct@1'];s.grid.n=41
  s.receivers[0].pos=[1,1,1.2];s.sources[0].pos=[1,1.2,1.5]
  for(let i=1;i<4;i++){
   const x=structuredClone(s.sources[0]);x.id='S'+(i+1);x.pos[0]+=i*2
   s.sources.push(x)
  }
  controls();update();await solve()
 })
 const before=await ev(()=>packProject())
 await p.click('#arrayOpen');await p.fill('#array_cols','32');await p.fill('#array_rows','32')
 await p.click('#arrayAdd')
 await p.waitForFunction(()=>$('arrayState').textContent.includes('1024'))
 assert.deepEqual(await ev(()=>packProject()),before)
 await p.fill('#array_cols','31');await p.fill('#array_rows','33')
 const start=Date.now()
 await p.click('#arrayAdd')
 await p.waitForFunction(()=>out?.pairs.length===4096&&out.receivers.length===1024)
 const stats=await ev(()=>({n:out.receivers.length,grid:out.grid.length,pairs:out.pairs.length,ms:lastTiming.total_ms,draw:lastTiming.draw_ms,workers:out.workers}))
 stats.wall=Date.now()-start
 console.log(stats)
 await p.click('#arrayOpen');await p.selectOption('#arraySort','up');await p.selectOption('#arrayBand',{index:1})
 const lowest=await ev(()=>out.receivers.map((v,i)=>[s.receivers[i].id,db(v.total[1])]).sort((a,b)=>a[1]-b[1])[0])
 assert.equal(await p.innerText('#arrayView tbody tr:first-child td:first-child'),lowest[0])
 await p.screenshot({path:dir+'/array.png'})
 await p.click('#arrayNext');assert((await p.innerText('#arrayPage')).includes('2 / 26'))
 await p.fill('#arrayQuery','R1024')
 assert.equal(await p.locator('#arrayView tbody tr').count(),1)
 const [file]=await Promise.all([p.waitForEvent('download'),p.click('#arrayCSV')])
 await file.saveAs(dir+'/receivers.csv')
 const lines=fs.readFileSync(dir+'/receivers.csv','utf8').trim().split(/\r?\n/)
 assert.equal(lines.length,1025)
 const compare=await ev(()=>out.receivers.map(v=>[...v.direct,...v.early,...v.total]))
 for(const [i,row] of lines.slice(1).entries()){
  const cells=row.split(',')
  assert.equal(cells.length,22)
  for(let j=0;j<9;j++){
   const v=compare[i][j];assert.equal(+cells[4+2*j],v)
   if(v>0)assert(Math.abs(+cells[5+2*j]-10*Math.log10(v))<1e-8)
   else assert.equal(cells[5+2*j],'')
  }
 }
 await p.click('#arrayView tbody tr button');assert.equal(await p.inputValue('#rx'),'R1024')
 const after=await ev(()=>packProject())
 await p.click('#undo');assert.deepEqual(await ev(()=>packProject()),before)
 await p.click('#redo');assert.deepEqual(await ev(()=>packProject()),after)
 await ev(async()=>{s.sources.push({...structuredClone(s.sources[0]),id:'S5'});await solve()})
 assert((await p.innerText('#error')).includes('4096'))
 await ev(async()=>{s.sources.pop();await solve()})
 assert.equal(await ev(()=>out?.pairs.length),4096)
 console.log('4096/4096 pairs · 1024 rows x 9 powers and dB fields matched · 5120 rejected and recovered')
 fs.writeFileSync(dir+'/summary.json',JSON.stringify({stats,lowest,checksum:after.checksum,rows:lines.length-1},null,2))
})
