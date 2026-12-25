export function client(base){
 async function call(path,body){
 const r=await fetch(new URL('/v2/jobs'+path,base),body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 const data=await r.json();if(!r.ok)throw Object.assign(Error(data.error),{code:data.code});return data
 }
 const submit=q=>call('',q), status=id=>call('/'+id),cancel=id=>call('/'+id+'/cancel',{}),result=id=>call('/'+id+'/result');
 async function compute(method,input,options={},signal,onProgress){
 signal?.throwIfAborted();
 const {id}=await submit({schema:'roomtone.compute/2.0',method,input,options});
 try{for(;;){
 signal?.throwIfAborted();const j=await status(id);onProgress?.(j);
 if(!['running','queued'].includes(j.state))return await result(id);
 await new Promise(r=>setTimeout(r,20))
 }}catch(e){await cancel(id).catch(()=>{});throw e}
 }
 return {compute,submit,status,cancel,result}
}