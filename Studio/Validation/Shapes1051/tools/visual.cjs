require('./harness.cjs')(async({p,dir,assert})=>{
 const shoot=async name=>{await p.waitForTimeout(180);await p.screenshot({path:dir+'/'+name+'.png'});console.log(name,await p.evaluate(()=>[innerWidth,document.documentElement.scrollWidth,...Array.from(document.querySelectorAll('dialog[open]'),d=>[d.clientWidth,d.scrollWidth])]))}
 await shoot('home')
 await p.click('#galleryOpen');await shoot('gallery');await p.click('#galleryExit')
 await p.selectOption('#preset','suite4');await p.waitForFunction(()=>out?.input.sources.length===6)
 await p.selectOption('#tier','pro');await shoot('cinema')
 await p.click('#dimension');await shoot('perspective')
 await p.click('#palette summary');await shoot('palette');await p.click('#sourcesBook');await shoot('registry');await p.keyboard.press('Escape')
 await p.click('#palette summary');await p.click('#labOpen');await p.click('#labSwitch');await p.click('#labClose')
 await p.evaluate(()=>solve());await p.click('#labOpen');await p.click('#labSwitch');await shoot('lab');await p.click('#labClose')
 await p.click('header .termHelp');await p.fill('#termsDB input','RT60');await shoot('terms');await p.click('#termsDB>button')
 await p.evaluate(()=>{document.querySelector('#air').closest('details').open=true;document.querySelector('#air').scrollIntoView({block:'center'})});await shoot('air')
 await p.evaluate(()=>{$('mat').open=true;$('materials').scrollIntoView({block:'start'})});await shoot('material')
 await p.click('#openLevels');await shoot('spl');await p.click('#tx')
 for(const width of [1024,768,390,320]){
  await p.setViewportSize({width,height:865})
  await p.evaluate(()=>scrollTo(0,0))
  await shoot('window'+width);await p.click('#galleryOpen');await shoot('gallery'+width);await p.click('#galleryExit')
 }
})
