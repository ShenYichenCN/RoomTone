const fs=require('fs'),cp=require('child_process'),{chromium}=require('playwright-core'),assert=require('node:assert/strict')
const baseDir='Validation/Shapes1051/evidence'
const dir=baseDir+'/'+(process.argv[2]||('run-'+Date.now()))
fs.mkdirSync(dir,{recursive:true})
async function run(fn){
 const errors=[]
 let b,engine
 try{
  let base=process.env.STUDIO_URL
  if(!base){
   engine=cp.spawn('Engine/roomtone-engine.exe',['serve','0'],{windowsHide:true})
   base=(await require('events').once(engine.stdout,'data'))[0].toString().trim()
  }
  b=await chromium.launch({channel:'msedge'})
  const c=await b.newContext({viewport:{width:1500,height:940},acceptDownloads:true})
  const page=async()=>{
   const p=await c.newPage()
   p.setDefaultTimeout(10500)
   p.on('pageerror',e=>{errors.push(e.stack);console.log('pageerror',e.stack?.slice(0,450))})
   if(!process.env.STUDIO_URL)await p.route('**/*',r=>{
    const file=new URL(r.request().url()).pathname.slice(1)||'index.html'
    if(!file.includes('/')&&fs.existsSync('Source/web/'+file))return r.fulfill({path:'Source/web/'+file})
    return r.continue()
   })
   await p.goto(base);await p.waitForFunction(()=>typeof out!=='undefined'&&out?.grid?.length)
   return p
  }
  console.log('Edge',b.version(),process.platform,process.version,base,dir)
  const p=await page()
  try{await fn({p,page,base,dir,assert,fs,b,c})}
  catch(e){console.error(e.stack?.slice(0,1500));console.log(await p.evaluate(()=>[document.querySelector('#error')?.textContent,document.querySelector('#state')?.textContent]).catch(()=>{}));await p.screenshot({path:dir+'/failure.png'}).catch(()=>{});process.exitCode=1}
  assert.deepEqual(errors,[])
 }finally{await b?.close();engine?.kill()}
}
module.exports=(fn)=>run(fn).catch(e=>{console.error(e);process.exitCode=1})
