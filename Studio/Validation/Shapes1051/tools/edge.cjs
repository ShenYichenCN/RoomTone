require('./harness.cjs')(async({p,assert,fs,dir})=>{
 const evalp=(f,a)=>p.evaluate(f,a)
 const report={}
 const file=path=>p.setInputFiles('#file',path)
 const download=async (button,name)=>{const [x]=await Promise.all([p.waitForEvent('download'),p.click(button)]);await x.saveAs(dir+'/'+name);return fs.readFileSync(dir+'/'+name,'utf8')}
 const record=(k,data)=>{report[k]=data;console.log(k,JSON.stringify(data).slice(0,350));fs.writeFileSync(dir+'/edges.json',JSON.stringify(report,null,2))}
 await file(__dirname+'/fixtures/NativeTest.rtp')
 await p.waitForFunction(()=>$('preset').value==='custom'&&out?.grid.length===6561)
 record('oldDesktop',await evalp(()=>[s.schema,docState.title,out.grid.length]))
 const legacy=await evalp(async()=>{
  const counts=[]
  for(let i=0;i<42;i++){
   await load('suite'+i,null,'legacy')
   const x=await unpackProject(await packProject())
   if(x.meta.furniture.some(o=>o.binding&&o.binding.role!=='visual')||x.meta.furniture.length!==5||out?.grid.length!==1681)throw Error('legacy '+i)
   counts.push(x.meta.furniture.length)
  }
  return counts
 })
 record('legacy',legacy)
 const test=await evalp(async()=>{
  await load('suite5')
  for(const [key,v] of [['transportMode','mixed'],['rayCount',128],['rayOrder',12],['rayWindow',.45],['raySeed',52],['scatterAll',.18]]){
   $(key).value=v;$(key).dispatchEvent(new Event('change'))
  }
  s.threads=3;s.physics.humidity_pct=72;s.room.temperature_c=18;s.grid.n=15
  s.sources[0].level_db=3.25;s.sources[1].spectrum_db=[-4,1,5]
  controls();update();await solve()
  const state=JSON.stringify(capture())
  const inputs=[]
  for(let i=0;i<35;i++){
   const tier=['basic','advanced','pro'][i%3];$('tier').value=tier;$('tier').dispatchEvent(new Event('change'))
   if(state!==JSON.stringify(capture()))throw Error('mode loss at '+i)
   inputs.push(await checksum(effective()))
  }
  return [new Set(inputs).size,docState.response,out.receivers[0].total]
 })
 assert.equal(test[0],1);assert.equal(test[1].raySeed,'52')
 record('preserve35',test)
 await p.waitForFunction(()=>analysed?.transport)
 const txt=await download('#fullSave','roundtrip.rtp')
 const packed=JSON.parse(txt)
 await evalp(()=>load('suite0'))
 await file(dir+'/roundtrip.rtp')
 await p.waitForFunction(()=>out?.grid.length===225&&analysed?.transport)
 const imported=await evalp(()=>packProject())
 assert.deepEqual(imported,packed)
 const blocked=JSON.parse(txt);blocked.scene.room.size[0]=0
 await file({name:'damaged.rtp',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(blocked))})
 await p.waitForFunction(()=>$('error').textContent.includes('校验和'))
 assert.deepEqual(await evalp(()=>packProject()),packed)
 await p.screenshot({path:dir+'/rejected.png'})
 await file({name:'invalid.rtp',mimeType:'application/json',buffer:Buffer.from('{')})
 await p.waitForFunction(()=>$('error').textContent.includes('解析失败'))
 assert.deepEqual(await evalp(()=>packProject()),packed)
 record('rtp',packed.checksum)
 await p.selectOption('#tier','pro')
 await p.click('#scanOpen')
 const results={}
 for(const [key,vals] of [['seed','0,1,52,52,4294967295,4294967296'],['order','0,1,2,3,4,5'],['gain','-2,1,3,10'],['x','0,1,2'],['y','2,3,4']]){
  await p.selectOption('#scanKey',key);await p.fill('#scanValues',vals);await p.click('#scanRun')
  await p.waitForFunction(()=>!$('scanRun').disabled)
  results[key]=await evalp(()=>[...document.querySelectorAll('#scanDialog tbody tr')].map(r=>[...r.cells].map(c=>c.textContent)))
  assert.equal(results[key].length,vals.split(',').length)
  await download('#scanExport',key+'.csv')
 }
 record('scans',results)
 assert.deepEqual(results.seed[2].slice(1,4),results.seed[3].slice(1,4))
 assert(results.seed.slice(0,5).every(a=>a.at(-1)==='统计输运'))
 assert(results.seed[5].at(-1).includes('整数'))
 assert(results.order.slice(0,5).every(a=>/已计算|缓存/.test(a.at(-1))))
 assert(results.order[5].at(-1).includes('整数'))
 await p.fill('#scanValues',Array(33).fill('2').join(','))
 await p.click('#scanRun');await p.waitForFunction(()=>$('scanState').textContent.includes('32'))
 await p.fill('#scanValues',Array(30).fill('1').join(','));await p.click('#scanRun');await p.click('#scanStop')
 const count=await p.locator('#scanDialog tbody tr').count()
 await p.waitForTimeout(150);assert.equal(await p.locator('#scanDialog tbody tr').count(),count)
 assert(count<30)
 await p.click('#scanClose');assert.deepEqual(await evalp(()=>packProject()),packed)
 const last=await evalp(async()=>{
  await Promise.all(Array.from({length:18},(_,n)=>load('suite'+n)))
  return [docState.template?.id,out?.grid.length]
 })
 record('quickSwitch',last);assert.deepEqual(last,['suite17',1681])
 await evalp(async()=>{Advisor.run();$('stopTrials').click()})
 await p.waitForTimeout(100)
 assert((await p.innerText('#trialState')).includes('已停止'))
 await p.click('#leaveTrials')
 await evalp(async()=>{Advisor.run();s.threads=3;update()})
 await p.waitForTimeout(200)
 assert(!await p.isVisible('#alternatives'))
 assert.equal(await evalp(()=>out),null)
 await evalp(()=>solve())
 await p.waitForFunction(()=>out?.grid.length===1681)
 record('cancellation',{scanRows:count,adviceInterrupted:true})
 const recover=await evalp(async()=>{
  await load('suite3')
  $('projectTitle').value='草稿版本一';$('projectTitle').dispatchEvent(new Event('change'))
  await writeDraft(editNumber)
  $('projectTitle').value='草稿版本二';$('projectTitle').dispatchEvent(new Event('change'))
  await writeDraft(editNumber)
  await restoreDraft('-older');const first=docState.title
  await restoreDraft()
  return [first,docState.title]
 })
 assert.deepEqual(recover,['草稿版本一','草稿版本二'])
 record('draft',recover)
})
