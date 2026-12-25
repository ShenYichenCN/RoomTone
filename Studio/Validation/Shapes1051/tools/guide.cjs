require('./harness.cjs')(async({p,fs,dir,assert})=>{
 await p.selectOption('#tier','pro')
 await p.evaluate(async()=>{
  await load('suite4')
  $('transportMode').value='mixed';$('transportMode').dispatchEvent(new Event('change'))
  $('air').closest('details').open=true
  $('mat').open=true;$('patchBlock').open=true
  Catalog.place('panel')
  $('object').value='V11';$('object').dispatchEvent(new Event('change'))
  document.querySelectorAll('#editor details').forEach(d=>d.open=true)
  $('openLevels').click()
 })
 await p.waitForTimeout(450)
 const row=await p.evaluate(()=>{
  const items=Array.from(document.querySelectorAll('input:not([type=file]):not([type=hidden]),select')).map(n=>{
   const parent=n.closest('label')
   const key=parent?.querySelector('.termHelp')||n.previousElementSibling?.matches('.termHelp')&&n.previousElementSibling
   return [n.id,n.getAttribute('aria-label')||parent?.textContent.replaceAll('?','').trim()||n.placeholder||n.options?.[0]?.textContent||n.type,n.closest('dialog')?.id||'',key?.getAttribute?.('aria-label')||(n.dataset.glossary?'F1 '+document.querySelectorAll('#termsDB summary')[+n.dataset.glossary].textContent:'')]
  })
  return {terms:[...document.querySelectorAll('#termsDB summary')].map(x=>x.textContent),items}
 })
 fs.writeFileSync(dir+'/terms.json',JSON.stringify(row,null,2))
 console.log(row.terms.length,'concepts;',row.items.length,'controls; missing',row.items.filter(x=>!x[3]).length)
 console.log([...new Set(row.items.filter(x=>!x[3]).map(v=>v[0]+' '+v[1]))].join(' | '))
 await p.click('#tx')
 await p.evaluate(()=>$('mat').open=true)
 const key=p.locator('#materials label').filter({hasText:'散射'}).locator('button')
 await key.click();assert((await p.innerText('#termsDB details[open]')).includes('散射'))
 await p.click('#termsDB>button')
 await p.selectOption('#tier','basic')
 await p.focus('#plane');await p.keyboard.press('F1')
 assert((await p.innerText('#termsDB details[open]')).includes('色标'))
 assert(!await p.isVisible('#termsDB details[open] small'))
 await p.click('#guideLevel')
 assert(await p.isVisible('#termsDB details[open] small'))
 await p.keyboard.press('Escape')
 await p.hover('#plane');await p.click('#fieldGuide')
 assert((await p.innerText('#termsDB details[open]')).includes('色标'))
 console.log('Help opens correct concept for scatter, plane, F1 and beginner/pro detail depth')
})
