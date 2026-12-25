require('./harness.cjs')(async({p,assert,dir,fs})=>{
await p.evaluate(()=>load('suite4'))
await p.waitForFunction(()=>analysed)
const records=[]
for(let i=0;i<5;i++){
 await p.evaluate(async i=>{const goal=document.querySelector('#advice select');goal.selectedIndex=i;goal.dispatchEvent(new Event('change'));await Advisor.run()},i)
 const frame=await p.evaluate(()=>({state:$('trialState').textContent,count:document.querySelectorAll('#alternatives tbody tr').length,rows:document.querySelector('#alternatives tbody').innerText,has:!$('trialExport').disabled}))
 console.log(i,frame.count,frame.state)
 records.push(frame);fs.writeFileSync(dir+'/advice.json',JSON.stringify(records,null,2))
 if(!frame.has)console.log(frame.rows)
 if(i===3)await p.screenshot({path:dir+'/advice.png'})
 await p.click('#leaveTrials')
}
assert(records.every(r=>r.has&&r.count>=4))
const before=await p.evaluate(()=>JSON.stringify(effective()))
await p.evaluate(async()=>{document.querySelector('#advice select').selectedIndex=0;await Advisor.run()})
p.on('dialog',d=>d.accept())
await p.locator('#alternatives tbody td:last-child button').first().click()
await p.waitForFunction(()=>out?.grid.length)
assert.notEqual(before,await p.evaluate(()=>JSON.stringify(effective())))
await p.click('#undo');assert.equal(before,await p.evaluate(()=>JSON.stringify(effective())))
console.log('undo OK')
})
