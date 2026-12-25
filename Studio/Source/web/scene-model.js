// This extension owns geometry and acoustic assignments. V1 wire format stays frozen.
(function(root){
  'use strict';
  const common=typeof module==='object'&&module.exports;
  const P=common?require('./project-codec.js'):root.RoomProject;
  const F=common?require('./field.js'):root.RoomField;
  const library={
    panel:['吸音板',[1.2,.05,.6],'patch','#41878a',[.25,.72,.85]],
    cloud:['吸声云顶面投影',[1.6,1.2,.08],'patch','#459391',[.23,.65,.78]],
    trap:['低频处理面',[.65,.15,1.2],'patch','#627cb4',[.36,.55,.6]],
    window:['玻璃窗',[1.6,.04,1.2],'patch','#8db7c3',[0.1,0.1,0.1]],
    door:['木门',[.9,.05,2.1],'patch','#a57b58',[0.2,0.2,0.2]],
    partition:['隔断',[1.8,.08,1.8],'screen','#946646',[3,10,17]],
    table:['工作台',[1.5,.75,.78],'visual','#ac8565'],
    chair:['座椅',[.48,.5,.9],'visual','#806d86'],
    stage:['舞台',[3,1.6,.4],'visual','#927457'],
    rack:['音频设备架',[.6,.55,1.1],'visual','#5f6b75']
  };
  function requireThat(ok,why){if(!ok)throw new Error('三维工程：'+why);}
  const range=(x,a,b,k)=>{requireThat(Number.isFinite(x)&&x>=a&&x<=b,k+' 超出范围');return x;};
  function vector(v,a,b,k){requireThat(Array.isArray(v)&&v.length===3,k+' 需要三项');return v.map(x=>range(x,a,b,k));}
  function device(d,receiver=false){
    requireThat(d&&['omni','cardioid','super','speaker'].includes(d.pattern),'指向类型无效');
    const x={pattern:d.pattern,pitch:range(d.pitch,-90,90,'俯仰')};
    if(!receiver)x.yaw=range(d.yaw,0,359,'水平角');
    if(!receiver||d.pattern==='speaker'){
      x.horizontal=range(d.horizontal,10,170,'水平覆盖');x.vertical=range(d.vertical,10,170,'垂直覆盖');
    }
    if(Object.hasOwn(d,'beamBands')){
      requireThat(d.pattern==='speaker'&&d.beamBands&&typeof d.beamBands==='object','三频覆盖仅适用于定向波束');
      x.beamBands={};
      for(const axis of ['horizontal','vertical']){
        const a=d.beamBands[axis];requireThat(Array.isArray(a)&&a.length===3,'三频覆盖需要三项');
        const validated=Array.from(a,v=>range(v,10,170,'三频覆盖角'));
        requireThat(validated[1]===x[axis],'中频与标称覆盖角不一致');x.beamBands[axis]=validated;
      }
    }
    return x;
  }
  function fit(o,size){
    const w=o.size,ac=o.acoustic,patch=ac.mode==='patch';
    if(patch)o.yaw=0;
    const a=o.yaw*Math.PI/180,c=Math.abs(Math.cos(a)),s=Math.abs(Math.sin(a));
    const ex=w[0]*c+w[1]*s,ey=w[0]*s+w[1]*c;
    const scale=Math.min(1,size[0]/ex,size[1]/ey);w[0]*=scale;w[1]*=scale;w[2]=Math.min(size[2],w[2]);
    const dims=[ex*scale,ey*scale,w[2]];
    for(let i=0;i<3;i++)o.pos[i]=Math.max(dims[i]/2,Math.min(size[i]-dims[i]/2,o.pos[i]));
    if(patch){const axis=Math.floor(ac.face/2);ac.gap=Math.min(ac.gap,Math.max(0,size[axis]-w[axis]));const t=w[axis]/2+ac.gap;o.pos[axis]=[1,2,5].includes(ac.face)?size[axis]-t:t;}
    return o;
  }
  function add(scene,kind,size,seed){
    requireThat(scene.objects.length<24,'上限 24 个物件');requireThat(Object.hasOwn(library,kind),'没有该物件');
    const [name,shape,mode,color,coef]=library[kind];
    const o={id:crypto.randomUUID(),name,kind,color,pos:seed?seed.slice():[size[0]/2,size[1]/2,mode==='patch'?size[2]/2:shape[2]/2],size:shape.slice(),yaw:0,acoustic:{mode,face:kind==='cloud'?5:3,gap:0,alpha:mode==='patch'?coef.slice():[0,0,0],tl:mode==='screen'?coef.slice():[0,0,0]}};
    scene.objects.push(fit(o,size));return o;
  }
  function checkScene(value,size){
    requireThat(value&&typeof value.airEnabled==='boolean','缺少环境信息');
    requireThat(Array.isArray(value.objects)&&value.objects.length<=24,'物件列表无效');
    requireThat(Array.isArray(value.probes)&&value.probes.length<=8,'测点列表无效');
    const ids=new Set();
    const objects=value.objects.map(o=>{
      requireThat(o&&typeof o.id==='string'&&/^[\w-]{1,64}$/.test(o.id)&&!ids.has(o.id),'物件标识冲突');ids.add(o.id);
      requireThat(typeof o.name==='string'&&o.name.trim()&&o.name.length<=48&&Object.hasOwn(library,o.kind),'物件名称或类型无效');
      const a=o.acoustic;requireThat(a&&a.mode===library[o.kind][2]&&Number.isInteger(a.face),'物件物理模型不匹配');
      const out={id:o.id,name:o.name,kind:o.kind,color:/^#[\da-f]{6}$/i.test(o.color)?o.color:library[o.kind][3],pos:vector(o.pos,0,60,'物件中心'),size:vector(o.size,.000001,60,'物件尺寸'),yaw:range(o.yaw,0,359,'旋转角'),acoustic:{mode:a.mode,face:range(a.face,0,5,'安装面'),gap:range(a.gap,0,5,'空气层'),alpha:vector(a.alpha,0,.98,'吸声'),tl:vector(a.tl,0,100,'透射损失')}};
      fit(out,size);requireThat(out.size.every((x,i)=>Math.abs(x-o.size[i])<1e-6)&&out.pos.every((x,i)=>Math.abs(x-o.pos[i])<1e-6)&&out.yaw===o.yaw&&out.acoustic.gap===a.gap,'物件超出房间或安装位置错误');return out;
    });
    const probes=value.probes.map(p=>vector(p,.15,60,'测点').map((v,i)=>range(v,.15,size[i]-.15,'测点')));
    requireThat(value.lateModel===undefined||['standard','reciprocal'].includes(value.lateModel),'未知晚场算法');
    const model=value.lateModel===undefined?{}:{lateModel:value.lateModel};
    if(Object.hasOwn(value,'screenPaths')){
      requireThat(typeof value.screenPaths==='boolean','统计路径隔断开关须为布尔值');model.screenPaths=value.screenPaths;
    }
    if(Object.hasOwn(value,'faceScatter')){
      requireThat(Array.isArray(value.faceScatter)&&value.faceScatter.length===6,'逐面散射需要六项');
      model.faceScatter=Array.from(value.faceScatter,v=>range(v,0,1,'逐面散射率'));
    }
    return {...model,humidity:range(value.humidity,0,100,'相对湿度'),pressure:range(value.pressure,80,110,'气压'),airEnabled:value.airEnabled,receiver:device(value.receiver,true),objects,probes};
  }
  function ensure(project){project.scene??=F.defaults();for(const s of project.sources)s.device??=F.sourceDevice();return project;}
  function copyRecording(from,to){
    if(!Object.hasOwn(from,'recordingRef'))return;
    requireThat(!!to.audioName,'录音标识缺少文件名');
    const ref=from.recordingRef;
    requireThat(ref?.scheme==='rt-file-blocks-v1'&&Number.isSafeInteger(ref.bytes)&&ref.bytes>=12&&
      typeof ref.digest==='string'&&/^[0-9a-f]{64}$/.test(ref.digest),'录音身份记录无效');
    to.recordingRef={scheme:ref.scheme,bytes:ref.bytes,digest:ref.digest};
  }
  function load(raw){
    requireThat(raw&&[1,2].includes(raw.version),'仅支持版本 1 和 2');
    const model=P.validateProject({...raw,version:1});
    model.sources.forEach((s,i)=>copyRecording(raw.sources[i],s));
    if(raw.version===1){ensure(model);model.scene.airEnabled=false;return model;}
    model.scene=checkScene(raw.scene,model.room.size);model.sources.forEach((s,i)=>{s.device=device(raw.sources[i].device);});return model;
  }
  function save(project,audio=true){
    const p=P.serializeProject(project,audio);p.version=2;p.scene=checkScene(project.scene,p.room.size);
    p.sources.forEach((s,i)=>{s.device=device(project.sources[i].device);copyRecording(project.sources[i],s);});return p;
  }
  const api={library,fit,add,checkScene,device,ensure,load,save};if(common)module.exports=api;else root.RoomScene=api;
})(globalThis);
