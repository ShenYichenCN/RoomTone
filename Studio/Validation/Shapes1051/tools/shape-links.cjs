'use strict'
require('./harness.cjs')(async({p,fs,dir,assert})=>{
 const snap=async name=>{await p.waitForTimeout(160);await p.screenshot({path:dir+'/'+name+'.png'})}
 const modelCount=async n=>assert.equal(await p.locator('#modelList button').count(),n)
 const shotInfo=[],map={}
 const original=await p.evaluate(async()=>({hash:(await packProject()).checksum,output:JSON.stringify(out.grid)}))
 await p.click('#galleryOpen')
 await p.selectOption('#finish','bare');await p.fill('#gallery input','爵士')
 await p.click('#roomNew')
 // A search checks both the name and actual equipment in each template.
 const matches=()=>p.locator('#gallery article').evaluateAll(list=>list.map(e=>e.dataset.suite))
 assert.deepEqual(await matches(),['suite26','suite35'])
 await p.fill('#gallery input','爵士俱乐部');assert.equal(await p.locator('#gallery article').count(),1)
 await p.fill('#gallery input','爵士')
 await p.click('#galleryExit')
 await p.click('#showroomOpen')
 await modelCount(128)
 await p.focus('#modelShape');await p.keyboard.press('F1')
 assert((await p.innerText('#termsDB details[open]')).includes('异形精选'))
 await p.keyboard.press('Escape');assert(await p.isVisible('#showroom'))
 await p.selectOption('#modelShape','异形精选')
 await modelCount(72)
 await p.click('#modelNew');await modelCount(72)
 await snap('shapes')
 for(const [theme,n] of [['曲面与弧线',24],['不对称与错层',17],['镂空与框架',18],['折面与拼接',11],['螺旋与环形',9],['自然轮廓',14]]){
  await p.selectOption('#modelShape',theme);await modelCount(n)
  const ids=await p.locator('#modelList button').evaluateAll(bs=>bs.map(b=>b.dataset.part))
  map[theme]=ids
 }
 assert.equal(new Set(Object.values(map).flat()).size,72)
 await p.selectOption('#modelGroup','扬声器')
 await modelCount(1);assert.equal(await p.innerText('#showModelName'),'海螺形音箱')
 await p.selectOption('#modelShape','螺旋与环形')
 await p.fill('#modelQuery','蜗牛');await modelCount(1)
 await p.click('#saveModel');await p.click('#modelStarred');await modelCount(1)
 await snap('shapes-conch')
 await p.click('#modelExamples')
 assert.equal(await p.locator('#gallery article').count(),1)
 assert.equal(await p.locator('#gallery article').getAttribute('data-suite'),'suite23')
 assert.equal(await p.locator('#gallery .catalogFilters').isVisible(),false)
 assert.match(await p.locator('#gallery .planInfo span').innerText(),/18 件/)
 await snap('examples')
 await p.keyboard.press('Escape')
 assert(await p.isVisible('#showroom'));assert(!await p.isVisible('#gallery'))
 await modelCount(1)
 assert.equal(await p.inputValue('#modelShape'),'螺旋与环形')
 assert.equal(await p.inputValue('#modelQuery'),'蜗牛')
 await p.click('#saveModel');await modelCount(0)
 await p.click('#modelReset');await modelCount(128)
 assert.equal(await p.inputValue('#modelShape'),'')
 const cross=await p.evaluate(()=>{
  const expected=new Map([...Collection.entries.keys()].map(k=>[k,new Set()]))
  for(let i=0;i<studioRooms.length;i++){
   const {meta}=Layouts.sceneAt(i)
   for(const v of meta.furniture)expected.get(v.kind)?.add('suite'+i)
   for(const k of Object.values(meta.rigs))expected.get(k)?.add('suite'+i)
  }
  const results=[]
  for(const [k,sets] of expected){
   const model=document.querySelector('#modelList [data-part="'+k+'"]')
   model.click()
   const count=Catalog.countExamples(k)
   if(count!==sets.size||$('modelExamples').hidden!==!count)throw Error('bad count '+k)
   if(count){
    $('modelExamples').click()
    const ids=[...document.querySelectorAll('#gallery article')].map(x=>x.dataset.suite)
    if(ids.length!==count||ids.some(id=>!sets.has(id)))throw Error('wrong rooms for '+k)
    $('galleryExit').click()
   }
   results.push({k,count,suites:[...sets]})
  }
  return results
 })
 assert.equal(cross.filter(x=>x.count).length,118)
 assert.equal(cross.length,128)
 await p.fill('#modelQuery','不规则');await modelCount(72)
 await p.fill('#modelQuery','弧形 沙发');assert(await p.locator('[data-part=crescent]').isVisible())
 await p.fill('#modelQuery','');await modelCount(128)
 await p.selectOption('#modelShape','异形精选')
 for(const width of [1500,1131,1024,768,720,520,390,320]){
  await p.setViewportSize({width,height:845});await p.waitForTimeout(70)
  const sizes=await p.evaluate(()=>{
   const fields=['#showroom','.modelFilters','#modelList','#modelDetail','.formInfo','.modelBank','#modelShape','#modelGroup','#modelQuery','#modelExamples']
   return fields.map(q=>{
    const el=document.querySelector(q)
    return [q,el.clientWidth,el.scrollWidth-el.clientWidth,el.clientHeight]
   })
  })
  shotInfo.push({width,sizes})
  if(sizes.some(row=>row[2]>1))throw Error(width+' '+JSON.stringify(sizes))
  if([1500,1024,768,520,390,320].includes(width))await snap('width-'+width)
 }
 await p.setViewportSize({width:1500,height:940})
 await p.click('#exitModels')
 await p.click('#galleryOpen')
 assert.equal(await p.inputValue('#finish'),'bare');assert.equal(await p.inputValue('#gallery input'),'爵士')
 assert.equal(await p.getAttribute('#roomNew','aria-pressed'),'true')
 assert.deepEqual(await matches(),['suite26','suite35'])
 await p.fill('#gallery input','爵士俱乐部')
 assert.equal(await p.locator('#gallery article').count(),1)
 await p.fill('#gallery input','异形')
 assert((await p.locator('#gallery article').count())>=18)
 await p.click('#galleryExit')
 await p.click('#palette summary');await p.fill('#palette input','异形')
 assert.equal(await p.locator('#palette [data-kind]').count(),72)
 await p.click('#goShowroom');await modelCount(72)
 assert.equal(await p.inputValue('#modelShape'),'')
 await p.fill('#modelQuery','月牙')
 await p.click('#modelExamples')
 assert(await p.isVisible('#gallery'))
 assert.deepEqual(await p.evaluate(async()=>({hash:(await packProject()).checksum,output:JSON.stringify(out.grid)})),original)
 await p.click('[data-suite=suite18] .roomArt')
 await p.waitForFunction(()=>!$('showroom').open&&!$('gallery').open&&docState.template?.id==='suite18'&&docState.furniture.some(o=>o.kind==='crescent')&&out?.grid?.length===1681&&layoutOnly())
 assert.equal(await p.evaluate(()=>docState.furniture.length),17)
 await snap('loaded')
 fs.writeFileSync(dir+'/shape-links.json',JSON.stringify({map,shotInfo,cross},null,2))
 console.log('All shape groups, 72 unique picks, compound filters, bookmarks, 128 model links, exact 118 reverse searches, gallery preference and scene preservation, click-to-open full layout, 8 widths OK')
})

