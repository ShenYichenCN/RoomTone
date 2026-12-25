'use strict'
// Optional local browser entry. Node.js built-ins only. The engine runs in a separate process.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto')
const http=require('node:http'),cp=require('node:child_process'),readline=require('node:readline')
const web=path.resolve(__dirname,'../web')
const binary=path.resolve(__dirname,'../../Engine/roomtone-engine.exe')
const known=fs.readFileSync(path.join(path.dirname(binary),'engine.sha256'),'utf8').trim().toLowerCase()
const types={'.css':'text/css','.js':'application/javascript','.png':'image/png','.html':'text/html','.svg':'image/svg+xml'}
function reply(res,code,error){
 if(res.headersSent){res.destroy();return}
 res.writeHead(code,{'Content-Type':'application/json;charset=utf-8'})
 res.end(JSON.stringify({error}))
}
async function start(port=19125){
 const address='127.0.0.1'
 if(!Number.isInteger(port)||port<0||port>65535)throw Error('本机端口无效')
 if(crypto.createHash('sha256').update(fs.readFileSync(binary)).digest('hex')!==known)throw Error('未找到配套的 Acoustic Engine 2.0，请重新解压。')
 const files=new Map()
 for(const entry of fs.readdirSync(web,{withFileTypes:true})){
  const type=types[path.extname(entry.name)]
  if(entry.isFile()&&type)files.set('/'+entry.name,{type,body:fs.readFileSync(path.join(web,entry.name))})
 }
 const service=cp.spawn(binary,['serve','0'],{windowsHide:true,stdio:['ignore','pipe','inherit']})
 const reader=readline.createInterface({input:service.stdout})
 let stopping=false,server
 const kill=()=>{if(service.exitCode===null&&!service.killed)service.kill()}
 process.once('exit',kill)
 function close(){
  if(stopping)return
  stopping=true
  if(server){server.close();server.closeAllConnections()}
  reader.close()
  kill()
  process.removeListener('exit',kill)
 }
 try{
  const engine=await new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>reject(Error('引擎启动超时')),10000)
   const fail=()=>{clearTimeout(timer);reject(Error('本地引擎未启动'))}
   reader.once('line',line=>{clearTimeout(timer);try{resolve(new URL(line.trim()))}catch(e){reject(e)}})
   service.once('error',fail);service.once('exit',fail)
  })
  if(engine.hostname!==address||engine.protocol!=='http:'||!engine.port)throw Error('本机引擎地址无效')
  service.on('exit',()=>{if(!stopping){console.error('本机引擎已停止，请重启服务。');process.exitCode=1;close()}})
  server=http.createServer((req,res)=>{
   const site='http://'+address+':'+server.address().port
   res.setHeader('Cache-Control','no-store')
   res.setHeader('X-Content-Type-Options','nosniff')
   res.setHeader('X-Frame-Options','DENY')
   res.setHeader('Referrer-Policy','no-referrer')
   const headers=req.headers
   if('http://'+headers.host!==site||(headers.origin&&headers.origin!==site)||
      (headers['sec-fetch-site']&&!['none','same-origin'].includes(headers['sec-fetch-site'])))return reply(res,403,'仅允许本机工作台请求')
   if(!['GET','POST'].includes(req.method))return reply(res,405,'该方法不支持')
   const resource=req.url.split('?')[0]
   if(resource==='/studio/runtime')return reply(res,501,'额外进程计数在 Windows 宿主中可用')
   if(req.method==='GET'&&files.has(resource==='/'?'/index.html':resource)){
    const {body,type}=files.get(resource==='/'?'/index.html':resource)
    res.writeHead(200,{'Content-Type':type,'Content-Length':body.length});res.end(body);return
   }
   if(!(/^\/v2\/jobs(?:\/[\w-]+(?:\/(?:result|cancel))?)?$/.test(resource)||/^\/v1\/[a-zA-Z0-9_/-]+$/.test(resource)||(req.method==='GET'&&['/studio.json','/patches.json','/screen.json'].includes(resource))))return reply(res,404,'找不到资源')
   const forward={accept:headers.accept||'*/*'}
   if(req.method==='POST'){
    const length=Number(headers['content-length'])
    if(headers.origin!==site||headers['content-type']?.split(';')[0]!=='application/json'||!Number.isSafeInteger(length)||length<0||length>67108864)return reply(res,400,'请求正文无效')
    forward['content-type']='application/json';forward['content-length']=length
   }
   const request=http.request({host:address,port:engine.port,path:req.url,method:req.method,headers:forward,agent:false},r=>{
    res.writeHead(r.statusCode,{'Content-Type':r.headers['content-type']||'application/json'})
    r.on('error',()=>res.destroy());r.pipe(res)
   })
   request.on('error',()=>reply(res,502,'引擎未响应'))
   res.once('close',()=>{if(!res.writableEnded)request.destroy()})
   req.pipe(request)
  })
  await new Promise((resolve,reject)=>{
   server.once('error',reject);server.listen(port,address,resolve)
  })
  return {url:'http://'+address+':'+server.address().port+'/',close}
 }catch(e){close();throw e}
}
module.exports={start}
if(require.main===module){
 start().then(({url,close})=>{
  console.log('RoomTone Studio 1.0.5.1 × Engine 2.0\n请在本机浏览器打开 '+url+'\n退出前保存工程。按 Ctrl+C 停止。')
  process.once('SIGINT',close);process.once('SIGTERM',close)
 }).catch(e=>{console.error(e.code==='EADDRINUSE'?'19125 端口被占用，请检查是否已经启动。':e.message);process.exitCode=1})
}
