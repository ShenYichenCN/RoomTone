require('./harness.cjs')(async({p,fs,dir,assert})=>{
 const shots=[]
 const shoot=async name=>{
  await p.waitForTimeout(270)
  await p.screenshot({path:dir+'/'+name+'.png'})
  const dims=await p.evaluate(()=>[document.documentElement.scrollWidth-innerWidth,...[...document.querySelectorAll('dialog[open]')].map(e=>e.scrollWidth-e.clientWidth),...['modelDetail','modelList'].map(id=>$(id).scrollWidth-$(id).clientWidth)])
  const painted=await p.evaluate(()=>document.querySelectorAll('dialog[open] canvas[data-painted]').length)
  shots.push({name,dims,painted});console.log(name,dims,painted)
 }
 await shoot('home')
 await p.click('#showroomOpen')
 await p.waitForSelector('[data-rendered="crescent"]')
 await shoot('models')
 await p.selectOption('#modelGroup','乐器与演奏')
 await p.click('[data-part=grand]');await shoot('piano')
 await p.click('#exitModels')
 await p.click('#galleryOpen');await shoot('rooms')
 await p.click('#room2d');await shoot('plans')
 await p.click('#room3d');await p.click('#galleryExit')
 await p.click('#dimension');await p.click('#layoutLook')
 for(const n of [18,19,22,25,26,28,29,30,39,41]){
  const r=await p.evaluate(async n=>{await load('suite'+n);return [docState.template?.id,out?.grid?.length,MeshRender.status(),$('error').textContent]},n)
  console.log(n,r);assert.equal(r[0],'suite'+n);assert.equal(r[1],1681)
  if(n===18){await shoot('furnished');await p.click('#focusScene')}
  await shoot('space'+n)
 }
 await p.click('#focusScene');await p.click('#palette summary');await shoot('shelf')
 await p.click('#palette summary')
 for(const width of [1024,768,390,320]){
  await p.setViewportSize({width,height:865})
  await p.click('#showroomOpen');await shoot('models'+width);await p.click('#exitModels')
  await p.click('#galleryOpen');await shoot('rooms'+width);await p.click('#galleryExit')
 }
 fs.writeFileSync(dir+'/sizes.json',JSON.stringify(shots,null,2))
 assert(!shots.some(x=>x.dims.some(num=>num>0)))
})
