const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{spawn}=require('node:child_process'),{once}=require('node:events');
const {chromium}=require('playwright-core');
(async()=>{
 const engine=spawn(path.resolve(process.argv[2]||'target/release/roomtone-engine.exe'),['serve','0'],{windowsHide:true});
 let browser;
 try{
 const base=(await once(engine.stdout,'data'))[0].toString().trim();
 const dir=process.argv[3]||'evidence';const to=f=>path.join(dir,f);
 const log=[];engine.stderr.on('data',b=>log.push(b.toString().trim()));
 browser=await chromium.launch({channel:'msedge',headless:true,chromiumSandbox:true,args:['--disable-background-networking','--disable-component-update','--no-first-run']});
 const ctx=await browser.newContext({viewport:{width:1440,height:939},acceptDownloads:true});
 const p=await ctx.newPage();p.setDefaultTimeout(6000);const errors=[],network=[];
 p.on('pageerror',e=>errors.push(e.message));p.on('request',r=>{if(!r.url().startsWith(base))network.push(r.url())});
await p.goto(base);await p.waitForFunction(()=>typeof s!=='undefined'&&s?.sources?.length);
await p.getByText('干涉与 SPL',{exact:true}).click()
await p.click('details:has(#pcmFile) summary')
const b=Buffer.alloc(96044)
b.write('RIFF');b.writeUInt32LE(96036,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(48000,24);b.writeUInt32LE(96000,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(96000,40)
for(let i=0;i<48000;i++)b.writeInt16LE(Math.round(16384*Math.sin(i*Math.PI/24)),44+i*2)
await p.setInputFiles('#pcmFile',{name:'sine.wav',mimeType:'audio/wav',buffer:b})
for(const [k,expected] of [['','-9.03'],['2','90.97']]){
await p.fill('details:has(#pcmFile) input[placeholder]',k);await p.click('#pcmRun');await p.waitForFunction(()=>!document.querySelector('#pcmRun').disabled)
const txt=await p.textContent('#pcmRead');console.log(txt);assert(txt.includes(expected))}
await p.screenshot({path:dir+'/meter.png'})
assert.deepEqual(errors,[])
}finally{await browser?.close();engine.kill()}
})().catch(e=>{console.error(e);process.exitCode=1})
