'use strict'
// Add receiver arrays through the same validation, undo, export and solve path as hand-placed receivers.
;(()=>{
 const trigger=document.createElement('button')
 trigger.id='arrayOpen';trigger.className='advanced';trigger.textContent='听点阵列与数据表'
 $('resolution').after(trigger)
 const box=document.createElement('dialog')
 box.id='arrayView'
 box.innerHTML=`<div class="catalogHead"><div><h2>听点阵列</h2><p id="arraySummary"></p></div><button id="arrayClose">关闭</button></div>
 <details id="arraySetup"><summary>添加矩形听点阵列</summary>
 <p>在 XY 面追加等间距听点，复制当前听点的指向性。可先在平面图框选范围。原有听点保留，完全同位的新增点跳过。</p>
 <div class="gridChooser"></div><p id="arrayHint"></p>
 <button id="arrayAdd" class="primary">添加并重算</button> <output id="arrayState" role="status"></output></details>
 <div class="cluster">
 <select aria-label="听点排序" id="arraySort"><option value="default">工程顺序</option><option value="up">由弱到强</option><option value="down">由强到弱</option></select>
 <select aria-label="排序频带" id="arrayBand"><option>125 Hz</option><option>1 kHz</option><option>4 kHz</option></select>
 <input type="search" id="arrayQuery" placeholder="搜索听点 ID" aria-label="搜索听点">
 <button id="arrayCSV">导出全部数据</button></div>
 <p id="arrayReport"></p>
 <div class="wide"><table><thead><tr><th>听点</th><th>坐标 XYZ / m</th><th>125 Hz</th><th>1 kHz</th><th>4 kHz</th><th>操作</th></tr></thead><tbody></tbody></table></div>
 <div class="cluster"><button id="arrayPrev">上一页</button><output id="arrayPage"></output><button id="arrayNext">下一页</button></div>`
 document.body.append(box)
 const content=box.querySelector('.gridChooser'),body=box.querySelector('tbody'),add=$('arrayAdd')
 const inputs={}
 const pageSize=40
 let page=0,revisionAtOpen=0,seq=0,rows=[]
 for(const [key,title] of Object.entries({x1:'起始 X / m',x2:'结束 X / m',cols:'X 向列数',y1:'起始 Y / m',y2:'结束 Y / m',rows:'Y 向行数',z:'听点高度 / m'})){
  const label=document.createElement('label'),n=document.createElement('input')
  label.textContent=title;n.type='number';n.id='array_'+key;n.required=true
  if(['cols','rows'].includes(key)){n.min=1;n.max=1024;n.step=1}else{n.min=.15;n.step='any'}
  label.append(n);content.append(label);inputs[key]=n;n.oninput=hint
 }
 function hint(){
  const a=+inputs.cols.value,b=+inputs.rows.value
  const src=s.sources.length-docState.muted.length
  const count=s.algorithms.length,limit=Math.min(1024,Math.floor((count>=4?192:count===3?1024:4096)/Math.max(src,1)))
  $('arrayHint').textContent='计划追加 '+(a*b||0)+' 点。'+src+' 个启用声源、'+(count-1)+' 阶镜像还可添加 '+Math.max(0,limit-s.receivers.length)+' 点。单行或单列取范围中点。'
 }
 const num=x=>+x.toFixed(6)
 function populate(){
  revisionAtOpen=editNumber;page=0
  $('arrayQuery').value='';$('arrayState').textContent='';add.disabled=false
  $('arrayBand').selectedIndex=band
  let [w,h]=s.room.size
  const xy=regionBox&&s.grid.plane==='xy'
  let rect=[.15*w,.85*w,.15*h,.85*h]
  if(xy){
   const coords=([x,y])=>[.15+x*(w-.3)/(s.grid.n-1),.15+y*(h-.3)/(s.grid.n-1)]
   const [a,b]=regionBox.map(coords)
   rect=[Math.min(a[0],b[0]),Math.max(a[0],b[0]),Math.min(a[1],b[1]),Math.max(a[1],b[1])]
  }
  const [x1,x2,y1,y2]=rect
  const values={x1,x2,y1,y2,z:s.receivers[$('rx').selectedIndex]?.pos[2]||1.2,cols:3,rows:3}
  for(const [name,input] of Object.entries(inputs)){
   if(name!=='cols'&&name!=='rows')input.max=s.room.size['xyz'.indexOf(name[0])]-.15
   input.value=Number.isFinite(values[name])?num(values[name]):''
  }
  $('arraySetup').open=!!xy||s.receivers.length<4
  $('arraySummary').textContent=s.receivers.length+' 个听点 · 三带直达加反射 · 全部启用声源 · 相对 dB'
  rows=s.receivers.map((o,i)=>({id:o.id,position:o.pos,total:out?.receivers[i]?.total.map(v=>v>0?db(v):null)||[null,null,null]}))
  $('arrayCSV').disabled=!out;hint();render()
 }
 function render(){
  const term=$('arrayQuery').value.trim().toLowerCase(),order=$('arraySort').value,index=$('arrayBand').selectedIndex
  const hits=rows.filter(o=>o.id.toLowerCase().includes(term))
  const values=hits.map(o=>o.total[index]).filter(Number.isFinite)
  if(order!=='default')hits.sort((a,b)=>{
   const x=a.total[index],y=b.total[index]
   return x==null?(y==null?0:1):y==null?-1:(order==='up'?x-y:y-x)
  })
  const hi=Math.max(...values),lo=Math.min(...values)
  $('arrayReport').textContent=!out?'请先计算声场。':values.length?freq[index]+' · '+values.length+' 个有效点，最低 '+lo.toFixed(2)+'，最高 '+hi.toFixed(2)+'，相差 '+(hi-lo).toFixed(2)+' dB。此处只统计筛选匹配的听点。':'无有效读数'
  body.replaceChildren()
  for(const item of hits.slice(page*pageSize,(page+1)*pageSize)){
   const row=body.insertRow()
   row.insertCell().textContent=item.id;row.insertCell().textContent=item.position.map(x=>x==null?'—':num(x)).join(' / ')
   item.total.forEach((v,i)=>{const td=row.insertCell();td.textContent=v==null?'—':v.toFixed(2);if(i===index)td.className='bandCell'})
   const b=document.createElement('button');b.textContent='定位';b.onclick=()=>{box.close();$('object').value=item.id;$('object').dispatchEvent(new Event('change'))}
   row.insertCell().append(b)
  }
  $('arrayPage').textContent=(hits.length?page+1:0)+' / '+Math.ceil(hits.length/pageSize)+' 页 · '+hits.length+' 点'
  $('arrayPrev').disabled=!page;$('arrayNext').disabled=(page+1)*pageSize>=hits.length
 }
 trigger.onclick=()=>{if(!s)return;populate();box.showModal()}
 $('arrayPrev').onclick=()=>{page--;render()}
 $('arrayNext').onclick=()=>{page++;render()}
 $('arrayBand').onchange=$('arraySort').onchange=$('arrayQuery').oninput=()=>{page=0;render()}
 $('arrayCSV').onclick=()=>{
  const labels=['id','x_m','y_m','z_m']
  for(const k of ['direct','early','total'])for(const hz of Coupling.bands)labels.push(k+'_'+hz+'_power',k+'_'+hz+'_dB')
  csvData('receivers',[labels,...rows.map(({id,position},i)=>{
   const row=[id,...position]
   for(const k of ['direct','early','total'])for(const v of out.receivers[i][k])row.push(v,v>0?db(v):'')
   return row
  })])
 }
 $('arrayClose').onclick=()=>box.close()
 box.onclose=()=>{++seq;rows=[]}
 window.addEventListener('roomtone-edit',()=>{if(box.open)box.close()})
 add.onclick=async()=>{
  const token=++seq
  try{
   if(!Object.values(inputs).every(o=>o.checkValidity()))throw Error('请核对行列整数和坐标，离边界至少 0.15 m。')
   const {x1,x2,y1,y2,z,cols,rows:height}=Object.fromEntries(Object.entries(inputs).map(([k,v])=>[k,v.valueAsNumber]))
   if(cols*height>1024)throw Error('一次最多布置 1024 个听点。')
   if(x1>x2||y1>y2)throw Error('起始值不能大于结束值。')
   const origin=s.receivers[$('rx').selectedIndex]||s.receivers[0]
   const next=structuredClone(s),used=new Set(allIds()),known=new Set(s.receivers.map(p=>p.pos.join('/')))
   const at=(a,b,k,n)=>num(n===1?(a+b)/2:a+(b-a)*k/(n-1))
   let key=1,first
   for(let j=0;j<height;j++)for(let i=0;i<cols;i++){
    const pos=[at(x1,x2,i,cols),at(y1,y2,j,height),z]
    if(known.has(pos.join('/')))continue
    while(used.has('R'+key))key++
    const id='R'+key++;known.add(pos.join('/'));first??=id
    next.receivers.push({id,pos,device:structuredClone(origin.device)})
   }
   if(!first)throw Error('听点与现有位置完全相同。')
   add.disabled=true;$('arrayState').textContent='核对点位、隔断与计算预算…'
   await api('/v1/validate',Coupling.compile(next,docState))
   if(token!==seq||!box.open||revisionAtOpen!==editNumber)return
   box.close();s=next;EditSpace.reset();selection=first;controls();$('rx').value=first;update();await solve()
  }catch(e){if(token===seq)$('arrayState').textContent=e.message}
  finally{if(token===seq)add.disabled=false}
 }
})()
