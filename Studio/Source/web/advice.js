'use strict'
const CoverageStats=(()=>{
 const cache=new WeakMap()
 function forScene(out){
  if(cache.has(out.grid))return cache.get(out.grid)
  const totals=[[],[],[]]
  for(const point of out.grid)if(point)for(let i=0;i<3;i++)if(point.total[i]>0)totals[i].push(point.total[i])
  const result=totals.map(arr=>{
   if(!arr.length)return null
   arr.sort((a,b)=>a-b)
   const q=r=>db(arr[Math.floor((arr.length-1)*r)])
   return q(.9)-q(.1)
  })
  cache.set(out.grid,result)
  return result
 }
 return {forScene}
})()
;(()=>{
 const card=document.createElement('details')
 card.id='advice'
 card.innerHTML='<summary>场景参考建议</summary><select aria-label="分析目标"><option>均匀覆盖</option><option>语音清晰</option><option>多源监听</option></select><p></p><small></small>'
 $('results').after(card)
 const insight=document.createElement('div')
 insight.id='plainResult'
 insight.innerHTML='<strong>读懂这张图</strong><p></p><button id="seePlan">看建议与试算</button>'
 $('results').before(insight)
 $('seePlan').onclick=()=>{card.open=true;card.scrollIntoView({block:'center'})}
 const goal=card.querySelector('select'),body=card.querySelector('p'),basis=card.querySelector('small')
 function interpret(){
  const text=insight.querySelector('p')
  $('seePlan').disabled=!out
  if(!out){text.textContent='修改完成后点击“计算声场”。暖色表示同一色标内声级较高。';return}
  const r=$('rx').selectedIndex
  const val=out.receivers[r]?.[mode()]?.[band]
  const values=out.receivers.map(v=>v[mode()][band]).filter(v=>v>0)
  const range=values.length>1?db(Math.max(...values))-db(Math.min(...values)):null
  text.textContent=!(val>0)?'当前频带无正能量读数。检查反射开关、遮挡和输入。':
   $('rx').value+' 在 '+freq[band]+' 的相对声级为 '+fmt(val)+' dB。'+
    (range==null?'再放一个听点可以比较不同座位。':'各听点相差最多 '+range.toFixed(1)+' dB。')+' 负值表示低于参考值，不代表无声。'
 }
 function refresh(){
  if(!s)return
  interpret()
  if(!out){body.textContent='先核对房间尺寸、声源和听点，再点击计算声场。';basis.textContent='';return}
  const spread=CoverageStats.forScene(out)[1]
  const input=out.input,n=input.sources.length,r=input.receivers[$('rx').selectedIndex]||input.receivers[0]
  const advice=[
   spread===null?'切片无有效读数。请检查切片位置和遮挡。':spread>6?'覆盖差异较大，可能与距离或遮挡有关。将声源朝低声级区转动 10°（全向源请改位置），重算并比较差值是否缩小。':'在听音区边缘增设听点，检查局部低谷。可尝试移动听点 0.2 m 后复算。',
   '检查听点与声源之间的遮挡。对比增加侧墙吸声贴片前后的 C50，早期能量占比增加通常有利于语音。仅凭切片无法判断清晰度。',
   n>1?'逐个停用声源并记录听点声级，再到干涉与 SPL 页比较相位。移动一只音箱 0.1 m 后复算，检查低谷是否移动。':'先添加第二个声源，保持参考电平一致，再比较单源与双源。',
   '估算值高于目标时，可比较增加多孔材料前后的差值。低于目标时，先排查是否重复布置了软装。',
   '检查低频模态与听点单音曲线。先小幅移动听点，复核低谷是否随位置迁移。'
  ]
  body.textContent=advice[goal.selectedIndex]
  basis.textContent='本地规则建议 · 可信度有限，需复算。'+(document.body.dataset.tier==='basic'?'':input.room.size.join(' × ')+' m · '+n+' 源 · '+r.id+' · 总场正能量格点 P90 − P10，6 dB 为经验提示值。')+(document.body.dataset.tier==='pro'?input.algorithms.join(' / ')+' · '+out.compute_ms.toFixed(2)+' ms':'')
 }
 window.refreshInterpretation=interpret
 window.refreshAdvice=goal.onchange=refresh
 for(const id of ['tier','rx'])$(id).addEventListener('change',refresh)
 $('bands').addEventListener('click',interpret)
 $('mode').addEventListener('change',interpret)
})()
