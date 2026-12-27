'use strict';
function opts(el,list,value,format=v=>v){
 el.replaceChildren(...list.map(v=>new Option(format(v),v)));el.value=value
}
function fields(host,specs){
 const row=document.createElement('div');row.className='fields';row.style.setProperty('--n',specs.length);
 for(const [txt,obj,key,options,after,format] of specs){
 const label=document.createElement('label');label.textContent=txt;
 const el=document.createElement(options?'select':'input');
 if(options)opts(el,options,obj[key],format);
 else{el.type=typeof obj[key]==='string'?'text':'number';if(el.type==='number')el.step='any';el.value=obj[key]??''}
 el.setAttribute('aria-label',txt);
 el.addEventListener(options?'change':'input',()=>{
 obj[key]=options||el.type==='text'?el.value:(el.value===''?null:el.valueAsNumber);if(after)after()
 const current=groups().find(o=>o.id===selection)
 if(host==='editor'&&!current&&s.physics.patches.some(p=>p.id===selection))patchEditor()
 if(host==='patches'&&s.physics.patches[patchIndex]?.id===selection)editor()
 if((host==='equivalent'||host==='editor'&&key!=='name')&&docState.evidence?.['f_'+selection])docState.evidence['f_'+selection].status='未核验'
 if(host==='editor'&&current?.device&&docState.evidence?.['d_'+selection])docState.evidence['d_'+selection].status='未核验'
 update()
 });
 label.append(el);row.append(label)
 }
 $(host).append(row)
}
function vector(host,v,keys=abc,changed){fields(host,keys.map((t,i)=>[t,v,i,null,changed]))}
function subhead(host,txt){const h=document.createElement('p');h.textContent=txt;$(host).append(h)}
function editor(){
 $('editor').replaceChildren();const a=groups().find(o=>o.id===selection)
 if(!a){
  const p=s.physics.patches.find(v=>v.id===selection)
  if(p)SurfaceEdit.render(p)
  return
 }
 vector('editor',a.pos,['X / m','Y / m','Z / m']);
 if(a.device){
 const d=a.device;
 fields('editor',[['指向性',d,'pattern',Object.keys(labels),editor,x=>labels[x]],['朝向 °',d,'yaw'],['俯仰 °',d,'pitch']]);
 if(s.sources.includes(a)){
 sourceExtras(a);
 const gainStart=$('editor').children.length;
 fields('editor',[['声源增益 dB',a,'level_db']]);subhead('editor','各频带附加增益 dB');vector('editor',a.spectrum_db,freq);
 for(const el of [...$('editor').children].slice(gainStart))el.classList.add('advanced')
 }
 if(d.pattern==='speaker'){subhead('editor','水平覆盖角 °');vector('editor',d.horizontal,freq);subhead('editor','垂直覆盖角 °');vector('editor',d.vertical,freq)}
 }else{
 vector('editor',a.size,['X 尺寸 m','Y 尺寸 m','Z 尺寸 m']);fields('editor',[['旋转 °',a,'yaw'],...(docState.furniture.includes(a)?[['陈设名称',a,'name']]:[['材料',a,'material',s.materials.map(m=>m.id)]])])
 }
 window.partInspector?.(a);
 $('remove').disabled=(s.sources.includes(a)&&s.sources.length===1)||(s.receivers.includes(a)&&s.receivers.length===1)
}
function material(){
 $('materials').replaceChildren();let m=s.materials[mat],ids=s.materials.map(x=>x.id);
 const pick=document.createElement('select');pick.setAttribute('aria-label','编辑材料');pick.style.width='100%';
 opts(pick,ids,m.id,id=>id+' · '+s.materials.find(x=>x.id===id).name);
 pick.onchange=()=>{mat=pick.selectedIndex;material()};$('materials').append(pick);
 const change=()=>{if(docState.evidence?.['m_'+m.id])docState.evidence['m_'+m.id].status='未核验';m.kind='estimated';m.origin='User-edited estimate';m.confidence=0;$('matOrigin').textContent='已编辑 · 推算，可信度待核';for(const [label,k] of [['数据来源','origin'],['证据类型','kind'],['可信度 0–1','confidence']]){const el=$('materials').querySelector('[aria-label="'+label+'"]');if(el)el.value=m[k]}};
 subhead('materials',m.kind+' · '+m.origin+' · '+m.confidence);$('materials').lastChild.id='matOrigin';
 subhead('materials','表面吸声系数 0–0.98');vector('materials',m.alpha,freq,change);
 fields('materials',[['表面散射比例 0–1',m,'scatter',null,change]]);
 subhead('materials','隔断透射损失 dB');vector('materials',m.tl_db,freq,change);
 fields('materials',[['材料名称',m,'name']]);
 fields('materials',[['证据类型',m,'kind',['estimated','theory','manufacturer','measured'],null,x=>({estimated:'推算',theory:'理论',manufacturer:'厂家',measured:'测量'})[x]],['可信度 0–1',m,'confidence']]);
 fields('materials',[['数据来源',m,'origin']]);
 const aux={value:m.conditions||''};
 fields('materials',[['适用条件',aux,'value',null,()=>{if(aux.value)m.conditions=aux.value;else delete m.conditions}]]);
 const ren={id:m.id};
 fields('materials',[['材料 ID',ren,'id',null,()=>{
 const old=m.id,id=ren.id;
 if(!/^[a-zA-Z0-9_-]{1,48}$/.test(id)||allIds().includes(id)&&id!==old)return;
 if(id!==old&&docState.evidence?.['m_'+old]){docState.evidence['m_'+id]=docState.evidence['m_'+old];delete docState.evidence['m_'+old]}
 m.id=id;s.room.walls=s.room.walls.map(v=>v===old?id:v);
 for(const o of [...s.screens,...s.physics.patches])if(o.material===old)o.material=id;
 }]]);
 const identifier=$('materials').querySelector('[aria-label="材料 ID"]');
 identifier.onchange=()=>{if(ren.id!==m.id)err('ID 无效或重复，保留 '+m.id);editor();material();patchEditor()};
 button($('materials'),'newMat','＋ 新建材料',()=>{
 const id=nextId('M');s.materials.push({id,name:'新材料 '+id,alpha:[0,0,0],tl_db:[0,0,0],scatter:0,kind:'estimated',origin:'用户初始值，待核',confidence:0});mat=s.materials.length-1;controls();update()
 }).disabled=ids.length>=64;
 subhead('materials','材料 ID 全局唯一。修改频带后按推算处理，请重新核对来源。');
 for(let i=0;i<6;i+=2)fields('materials',[i,i+1].map(j=>[['左墙','右墙','后墙 +Y','前墙 −Y','地面','天花板'][j],s.room.walls,j,ids]));
}
function objectMenu(){
 const descriptions=new Map()
 for(const o of s.sources)descriptions.set(o.id,o.id+' · 声源')
 for(const o of s.receivers)descriptions.set(o.id,o.id+' · 听点')
 for(const o of s.screens)descriptions.set(o.id,o.id+' · 隔断')
 for(const o of docState.furniture)descriptions.set(o.id,o.id+' · '+o.name+' · '+Coupling.labels[o.binding?.role||'visual'])
 for(const o of s.physics.patches)descriptions.set(o.id,SurfaceEdit.describe(o))
 opts($('object'),[...descriptions.keys()],selection,id=>descriptions.get(id))
}
function controls(){
 $('room').replaceChildren();vector('room',s.room.size,['宽 X / m','长 Y / m','高 Z / m']);
 fields('room',[['温度 °C',s.room,'temperature_c'],['每轴采样数',s.grid,'n']]);
 $('air').replaceChildren();atmosphere();
 fields('air',[['并行线程上限 1–8',s,'threads']]);
 objectMenu();
 const ids=s.receivers.map(v=>v.id);opts($('rx'),ids,ids.includes($('rx').value)?$('rx').value:ids[0]);
 $('reflect').checked=s.algorithms.includes('image1@1');$('mode').options[2].disabled=!$('reflect').checked;$('plane').value=s.grid.plane;$('fixed').value=s.grid.fixed;
 $('sliceLabel').textContent=abc[axes[s.grid.plane][2]];editor();material();patchEditor();$('second').checked=s.algorithms.includes('image2@1');$('second').disabled=!$('reflect').checked;$('higher').value=Math.max(2,s.algorithms.length-1);$('higher').disabled=!$('second').checked;
}
function add(kind){
 if(s[kind].length>=({sources:16,receivers:1024,screens:24})[kind])return err('已达到该对象数量上限');
 const prefix=kind==='sources'?'S':kind==='receivers'?'R':'B';let n=1;
 while(allIds().includes(prefix+n))n++;
 let pos=s.room.size.map((x,i)=>+(x*[.38,.31,.5][i]).toFixed(3));
 let obj=kind==='screens'?{size:[.1,Math.min(1,s.room.size[1]/3),s.room.size[2]*.8],yaw:0,material:s.materials.at(-1).id}:structuredClone(s[kind][0]);
 for(let i=0;i<30;i++){
 if(!groups().some(o=>Math.hypot(o.pos[0]-pos[0],o.pos[1]-pos[1])<.35))break;
 pos[0]=+(s.room.size[0]*(.2+(i%6)*.1)).toFixed(3);pos[1]=+(s.room.size[1]*(.25+Math.floor(i/6)*.12)).toFixed(3)
 }
 obj.id=prefix+n;obj.pos=pos;s[kind].push(obj);selection=obj.id;if(kind==='sources')sourceId=obj.id;controls();if(kind==='receivers')$('rx').value=selection;update()
}

function allIds(){return [...groups(),...s.materials,...s.physics.patches].map(v=>v.id)}
function nextId(prefix){let n=1;while(allIds().includes(prefix+n))n++;return prefix+n}
function button(el,id,text,fn){
 const b=document.createElement('button');b.textContent=text;b.id=id;b.onclick=fn;el.append(b);return b
}
function atmosphere(){
 const e=s.physics;
 fields('air',[['空气衰减模式',e,'air_mode',['auto','fixed','off'],controls,x=>({auto:'按气象计算',fixed:'固定系数',off:'关闭吸收'})[x]]]);
 if(e.air_mode==='auto')fields('air',[['湿度 %',e,'humidity_pct'],['气压 kPa',e,'pressure_kpa']]);
 if(e.air_mode==='fixed'){subhead('air','固定衰减 dB/m，改温度只影响声速');vector('air',s.room.air_db_m,freq)}
 if(e.air_mode==='off')subhead('air','已关闭空气吸收，温度仍影响声速。');
}
let patchIndex=0;
const names=['左墙','右墙','后墙','前墙','地面','天花板'];
function patchEditor(){
 const host=$('patches'),arr=s.physics.patches;
 host.replaceChildren();$('patchCount').textContent=arr.length;
 const row=document.createElement('div');row.className='pair';host.append(row);
 const uv=face=>face<2?[1,2]:face<4?[0,2]:[0,1];
 const center=p=>{p.center=uv(p.face).map(a=>s.room.size[a]/2);p.size=p.center.map(v=>Math.min(v,1))};
 button(row,'addPatch','＋ 贴片',()=>{const p={id:nextId('T'),face:0,material:s.materials[mat].id};center(p);arr.push(p);SurfaceEdit.choose(p);controls();update()}).disabled=arr.length>=96;
 subhead('patches','按实际反射点匹配。后项优先，贴片替换吸声系数，散射取整面。');
 if(!arr.length)return;
 patchIndex=Math.min(patchIndex,arr.length-1);
 const p=arr[patchIndex],pick=document.createElement('select');pick.setAttribute('aria-label','当前贴片');
 opts(pick,arr.map(x=>x.id),p.id,id=>id+' · '+names[arr.find(x=>x.id===id).face]);
 pick.onchange=()=>{SurfaceEdit.choose(arr[pick.selectedIndex]);controls();draw()};row.prepend(pick);
 button(row,'raisePatch','置顶',()=>{arr.push(...arr.splice(patchIndex,1));patchIndex=arr.length-1;patchEditor();update()}).disabled=patchIndex===arr.length-1;
 button(row,'removePatch','移除',()=>SurfaceEdit.remove(p));
 SurfaceEdit.fieldsFor(p,'patches')
}
