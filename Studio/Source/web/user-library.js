;(()=>{
 const panel=document.createElement('dialog')
 panel.id='userLibrary'
 panel.innerHTML='<button>关闭</button><h2>我的模板</h2><p>房间模板保存当前完整工程，可能包括导入的音频。仅保存在本机当前浏览器。加载前请先保存正在编辑的工程。</p><input maxlength="48" placeholder="模板名称"><button>保存房间</button><button>收藏当前组合</button><p></p><select size="6" aria-label="已存模板"></select><button>载入所选</button><button>删除所选</button><output></output>'
 document.body.append(panel)
 const [close,saveRoom,saveParts,apply,remove]=panel.querySelectorAll('button')
 const list=panel.querySelector('select'),name=panel.querySelector('input'),msg=panel.querySelector('output')
 const entry=document.createElement('button')
 entry.textContent='我的模板';entry.id='myTemplates';$('preset').after(entry)
 const db=new Promise((resolve,reject)=>{
  const op=indexedDB.open('studio105-library',1)
  op.onupgradeneeded=()=>op.result.createObjectStore('items',{keyPath:'id'})
  op.onsuccess=()=>resolve(op.result);op.onerror=()=>reject(op.error)
 })
 db.catch(()=>{})
 async function request(method,arg){
  const conn=await db
  return new Promise((resolve,reject)=>{
   const tx=conn.transaction('items',method==='get'||method==='getAllKeys'?'readonly':'readwrite')
   const op=tx.objectStore('items')[method](arg)
   tx.oncomplete=()=>resolve(op.result);tx.onabort=()=>reject(tx.error)
  })
 }
 async function refresh(id){
  const keys=await request('getAllKeys',undefined)
  list.replaceChildren(...keys.map(k=>new Option(k,k,false,k===id)))
 }
 function bind(button,fn){
  button.onclick=async()=>{button.disabled=true;msg.textContent=''
   try{await fn()}catch(e){msg.textContent=e.message}finally{button.disabled=false}}
 }
 close.onclick=()=>panel.close()
 bind(entry,async()=>{panel.showModal();await refresh()})
 for(const [button,room] of [[saveRoom,true],[saveParts,false]])bind(button,async()=>{
  const title=name.value.trim()
  if(!title)throw Error('请填写名称')
  const id=(room?'房间 · ':'组合 · ')+title
  const data=room?await packProject():JSON.parse(localStorage.getItem('studio105.parts'))
  if(!data)throw Error('请先在物件组合中保存一个组合')
  if(await request('get',id)&&!confirm('替换同名模板？'))return
  await request('put',{id,room,data});await refresh(id);msg.textContent='已保存'
 })
 bind(apply,async()=>{
  const item=await request('get',list.value)
  if(!item)throw Error('请选择模板')
  if(item.room){await unpackProject(item.data);panel.close();await load('custom',item.data)}
  else{
   const old=localStorage.getItem('studio105.parts')
   try{
    localStorage.setItem('studio105.parts',JSON.stringify(item.data))
    panel.close();$('objectHelp').nextElementSibling.click()
    document.querySelector('[aria-label="陈设列表"]').closest('dialog').querySelector('p:last-of-type button:last-child').click()
   }finally{if(old==null)localStorage.removeItem('studio105.parts');else localStorage.setItem('studio105.parts',old)}
  }
 })
 bind(remove,async()=>{if(list.value&&confirm('删除所选本地模板？')){await request('delete',list.value);await refresh()}})
})()
