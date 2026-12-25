'use strict';
// Values are authored interpolation anchors for scenario studies only.
const Surfaces=(()=>{
 const source='RoomTone Studio 1.0.5 · 三带设计估值，非实测'
 const assets={
  gypsum:['涂装石膏板',[.12,.07,.08],.1,[10,21,28],'假设空腔安装'],
  glass:['玻璃面',[.12,.04,.03],.05,[12,22,26],'假设封闭窗扇'],
  plaster:['硬质抹灰',[.03,.04,.05],.07,[16,26,35],'假设实墙基层'],
  timber:['木饰面',[.18,.11,.09],.14,[8,14,18],'假设薄板空腔'],
  wood:['木地面',[.12,.08,.09],.09,[12,20,26],'假设硬基层'],
  stone:['石材面',[.02,.02,.03],.04,[18,30,38],'假设硬基层'],
  felt:['织物饰面',[.14,.46,.58],.2,[1,4,8],'假设软包及空气层'],
  carpet:['满铺地毯',[.06,.29,.58],.12,[1,3,5],'假设硬地面铺装'],
  wool:['多孔吸声面',[.24,.74,.87],.18,[1,3,7],'假设有空气层，未定义产品型号'],
  tile:['吸声吊顶',[.29,.63,.7],.2,[3,8,11],'假设吊装空腔'],
  slat:['木条扩散面',[.12,.21,.27],.55,[5,10,14],'平均散射，忽略细部方向响应'],
  curtain:['重帘',[.1,.48,.7],.21,[1,3,7],'假设褶皱悬挂']
 }
 function material(k,id='ST_'+k){
  const [name,alpha,scatter,tl_db,conditions]=assets[k]
  return {id,name,alpha:alpha.slice(),scatter,tl_db:tl_db.slice(),kind:'estimated',origin:source,conditions,confidence:0}
 }
 const finishes=[
 ['gypsum','glass','gypsum','timber','wood','gypsum'],
 ['gypsum','gypsum','timber','glass','wood','gypsum'],
 ['gypsum','glass','plaster','gypsum','wood','gypsum'],
 ['timber','timber','slat','felt','wood','tile'],
 ['felt','felt','wool','felt','carpet','tile'],
 ['timber','slat','felt','plaster','wood','tile'],
 ['felt','felt','slat','wool','wood','tile'],
 ['timber','timber','slat','felt','wood','gypsum'],
 ['felt','wool','felt','glass','carpet','tile'],
 ['glass','gypsum','plaster','gypsum','carpet','tile'],
 ['glass','timber','gypsum','gypsum','carpet','tile'],
 ['glass','plaster','gypsum','plaster','wood','tile'],
 ['timber','timber','felt','plaster','carpet','tile'],
 ['plaster','plaster','curtain','timber','wood','gypsum'],
 ['timber','timber','slat','timber','wood','plaster'],
 ['timber','timber','felt','curtain','carpet','gypsum'],
 ['stone','stone','plaster','plaster','stone','plaster'],
 ['gypsum','timber','slat','plaster','wood','tile']
 ]
 for(const item of ExtraSpaces.list)finishes.push(item.finishes)
 function apply(scene,i){
  for(const k of new Set(finishes[i]))scene.materials.push(material(k))
  scene.room.walls=finishes[i].map(k=>'ST_'+k)
 }
 function mount(){
  const table=document.createElement('div')
  table.id='surfaceBank'
  table.innerHTML='<h3>三带参考材料</h3><div class="pair"><select aria-label="参考材料"></select><button>加入材料</button></div><p></p><div class="pair"><select aria-label="应用表面"></select><button>应用到该面</button></div>'
  $('materials').before(table)
  const [choose,face]=table.querySelectorAll('select'),[add,put]=table.querySelectorAll('button')
  opts(choose,Object.keys(assets),'gypsum',k=>assets[k][0])
  opts(face,[0,1,2,3,4,5],'0',k=>names[k])
  choose.onchange=()=>{const m=material(choose.value)
   table.querySelector('p').textContent='α '+m.alpha.join(' / ')+' · 散射 '+m.scatter+'。'+m.conditions+'。模拟参考，非实测。'}
  choose.onchange()
  function assign(use){
   const candidate=material(choose.value)
   const old=s.materials.findIndex(m=>m.origin===source&&m.name===candidate.name&&JSON.stringify(m.alpha)===JSON.stringify(candidate.alpha)&&m.scatter===candidate.scatter&&JSON.stringify(m.tl_db)===JSON.stringify(candidate.tl_db))
   if(old<0){
    if(s.materials.length>=64)return err('材料已达 64 项上限')
    if(allIds().includes(candidate.id))candidate.id=nextId('M')
    s.materials.push(candidate);mat=s.materials.length-1
   }else mat=old
   if(use)s.room.walls[+face.value]=s.materials[mat].id
   controls();update()
   table.querySelector('p').textContent=(use?names[+face.value]+' 已使用 ':'已选中 ')+candidate.name+' · 参考值，非实测'
  }
  add.onclick=()=>assign(false);put.onclick=()=>assign(true)
 }
 return {apply,mount,material,assets}
})()
