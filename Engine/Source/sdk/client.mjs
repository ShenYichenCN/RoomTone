// Fetch is built into modern browsers and Node. Use a same-origin base in a browser.
export async function calculate(base,scene,timeout=30000){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeout+2000);
 let job;
 async function call(route,data){
  const res=await fetch(new URL('/v1/'+route,base),{signal:controller.signal,method:data===undefined?'GET':'POST',
  headers:{'Content-Type':'application/json','X-Timeout-Ms':String(timeout)},body:JSON.stringify(data)});
  const result=await res.json();
  if(!res.ok)throw Object.assign(Error(result.error||res.statusText),{code:result.code});
  return result;
 }
 try{
  await call('validate',scene);job=await call('jobs',scene);
  while(['running','queued'].includes(job.state)){
   await new Promise(resolve=>setTimeout(resolve,12));job=await call('jobs/'+job.id)
  }
  if(job.state!=='done')throw Error(job.error||job.state);
  return await call('jobs/'+job.id+'/result')
 }finally{clearTimeout(timer)}
}
