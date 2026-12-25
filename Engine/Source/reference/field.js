// Coordinates are metres. +X right, +Y rear, +Z up. Angles in degrees.
// Gains in this module are signed pressure ratios, never power ratios.
(function(root){
  'use strict';
  const rad=Math.PI/180;
  const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
  const unit=(a,b)=>{const d=b.map((x,i)=>x-a[i]),n=Math.hypot(...d);return n?d.map(x=>x/n):[0,0,0];};
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const dir=(yaw,pitch=0)=>[Math.sin(yaw*rad)*Math.cos(pitch*rad),-Math.cos(yaw*rad)*Math.cos(pitch*rad),Math.sin(pitch*rad)];
  const bands=[125,1000,4000];
  const all=[1,1,1];
  // Nominal full coverage is measured between the half-pressure points.
  const exponent=w=>Math.log(.5)/Math.log(Math.cos(w*rad/2));
  const widths=Array.from({length:171},(_,i)=>i>=10?exponent(i):0);
  const power=w=>Number.isInteger(w)&&w>=10&&w<=170?widths[w]:exponent(w);
  function hasBandCoverage(field){
    return !!field&&[field.source,field.receiver].some(d=>d?.pattern==='speaker'&&d.beamBands);
  }
  function polar(device,v){
    if(!device||device.pattern==='omni'||!Math.hypot(...v))return all;
    const {yaw=0,pitch=0,pattern}=device;
    const cos=clamp(dot(dir(yaw,pitch),v),-1,1);
    if(pattern==='speaker'){
      if(cos<=0)return [0,0,0];
      const h=dot(dir(yaw+90),v),z=dot(dir(yaw,pitch+90),v);
      if(device.beamBands){
        const {horizontal,vertical}=device.beamBands;
        const horizontalCos=cos/Math.hypot(cos,h),verticalCos=cos/Math.hypot(cos,z);
        return bands.map((_,b)=>Math.pow(horizontalCos,power(horizontal[b]))*Math.pow(verticalCos,power(vertical[b])));
      }
      const axis=(x,width)=>Math.pow(cos/Math.hypot(cos,x),Math.log(.5)/Math.log(Math.cos(width*rad/2)));
      const beam=axis(h,device.horizontal)*axis(z,device.vertical);
      // Older projects have a single, frequency-independent coverage pair.
      return [beam,beam,beam];
    }
    const g=pattern==='super'?.37+.63*cos:.5+.5*cos;
    return [g,g,g];
  }
  function air(am,d,b){return Math.exp(-Math.LN10/20*am[b]*d);}
  // One rotation per immutable statistical screen, never cached across solves.
  function screenRotation(o){return {c:Math.cos(o.yaw*rad),s:Math.sin(o.yaw*rad)};}
  function pointInsideSegmentBox(a,b,o,rotation){
    const c=rotation?rotation.c:Math.cos(o.yaw*rad),s=rotation?rotation.s:Math.sin(o.yaw*rad);
    const ax=a[0]-o.pos[0],ay=a[1]-o.pos[1],bx=b[0]-o.pos[0],by=b[1]-o.pos[1];
    // Transform each endpoint before subtraction. Rearranging these products can
    // change which side of the open boundary a grazing segment lies on.
    const x=c*ax+s*ay,dx=(c*bx+s*by)-x,hx=o.size[0]/2;
    let lo=0,hi=1;
    if(Math.abs(dx)<1e-10){if(Math.abs(x)>=hx-1e-12)return false;}
    else{
      const t=(-hx-x)/dx,u=(hx-x)/dx;
      lo=Math.max(lo,Math.min(t,u));hi=Math.min(hi,Math.max(t,u));if(hi-lo<1e-8)return false;
    }
    const y=-s*ax+c*ay,dy=(-s*bx+c*by)-y,hy=o.size[1]/2;
    if(Math.abs(dy)<1e-10){if(Math.abs(y)>=hy-1e-12)return false;}
    else{
      const t=(-hy-y)/dy,u=(hy-y)/dy;
      lo=Math.max(lo,Math.min(t,u));hi=Math.min(hi,Math.max(t,u));if(hi-lo<1e-8)return false;
    }
    const z=a[2]-o.pos[2],dz=(b[2]-o.pos[2])-z,hz=o.size[2]/2;
    if(Math.abs(dz)<1e-10){if(Math.abs(z)>=hz-1e-12)return false;}
    else{
      const t=(-hz-z)/dz,u=(hz-z)/dz;
      lo=Math.max(lo,Math.min(t,u));hi=Math.min(hi,Math.max(t,u));
    }
    return hi-lo>1e-8 && (Math.abs(dx)>1e-7||Math.abs(dy)>1e-7||Math.abs(dz)>1e-7||Math.hypot(dx,dy,dz)>1e-8);
  }
  function pathPressure(field,points,distance,probe){
    if(!field)return all;
    const n=points.length-1;
    const emitted=polar(field.source,unit(points[0],points[1]));
    const received=polar(field.receiver,unit(points[n],points[n-1]));
    const g=emitted.map((x,i)=>x*received[i]*air(field.air,distance,i));
    for(const o of field.screens)for(let j=1;j<=n;j++){
      if(pointInsideSegmentBox(points[j-1],points[j],o)){
        if(probe)probe.hits++;
        for(let i=0;i<3;i++){
          g[i]*=10**(-o.acoustic.tl[i]/20);
          if(probe)probe.loss[i]+=o.acoustic.tl[i];
        }
      }
    }
    return g;
  }
  // Wall patches: UV are the two ascending global axes other than the normal.
  function uv(face){return face<2?[1,2]:face<4?[0,2]:[0,1];}
  function materialAt(field,face,point,base){
    if(!field)return base;
    const [u,v]=uv(face);
    for(let k=field.patches.length-1;k>=0;k--){
      const o=field.patches[k];if(o.acoustic.face!==face)continue;
      if(Math.abs(point[u]-o.pos[u])<=o.size[u]/2+1e-9&&Math.abs(point[v]-o.pos[v])<=o.size[v]/2+1e-9)return o.acoustic.alpha;
    }
    return base;
  }
  function effectiveWalls(size,walls,field){
    if(!field?.patches.length)return walls;
    return walls.map((base,face)=>{
      const patches=field.patches.filter(o=>o.acoustic.face===face);if(!patches.length)return base;
      const [u,v]=uv(face),sum=[0,0,0];
      const edges=a=>Array.from(new Set([0,size[a],...patches.flatMap(o=>[-1,1].map(k=>clamp(o.pos[a]+k*o.size[a]/2,0,size[a])))] )).sort((a,b)=>a-b);
      const x=edges(u),y=edges(v),point=[0,0,0];
      for(let i=1;i<x.length;i++)for(let j=1;j<y.length;j++){
        point[u]=(x[i-1]+x[i])/2;point[v]=(y[j-1]+y[j])/2;
        const w=(x[i]-x[i-1])*(y[j]-y[j-1])/(size[u]*size[v]);
        const a=materialAt(field,face,point,base);for(let b=0;b<3;b++)sum[b]+=w*a[b];
      }
      return sum;
    });
  }
  // Complementary one-pole crossover. Unity triplet reconstructs the input.
  function directFIR(left,right,ms,d,fs,level=1){
    const g=d.bands||all,k1=1-Math.exp(-2*Math.PI*350/fs),k2=1-Math.exp(-2*Math.PI*2200/fs);
    function put(a,gain,lag){
      const t=(ms/1000+lag)*fs,ix=Math.floor(t),f=t-ix;
      let lp=0,hp=0;
      for(let j=0;j<Math.ceil(fs*.012)&&ix+j<a.length;j++){
        const x=j===0?1-f:j===1?f:0;lp+=k1*(x-lp);hp+=k2*(x-hp);
        a[ix+j]+=level*gain*(lp*g[0]+(hp-lp)*g[1]+(x-hp)*g[2]);
      }
    }
    put(left,d.left,Math.max(0,d.itd));put(right,d.right,Math.max(0,-d.itd));
  }
  function sourceDevice(){return {pattern:'omni',yaw:0,pitch:0,horizontal:90,vertical:60};}
  function defaults(){return {humidity:50,pressure:101.325,airEnabled:true,receiver:{pattern:'omni',pitch:0},objects:[],probes:[]};}
  function prepare(project,src,lab){
    const cfg=project.scene||defaults(),room=project.room;
    const coeff=cfg.airEnabled?lab.airLoss(room.temp,cfg.humidity,cfg.pressure):[0,0,0];
    return {...(cfg.screenPaths?{screenPaths:true}:{}),lateModel:cfg.lateModel??'standard',...(cfg.faceScatter?{faceScatter:cfg.faceScatter.slice()}:{}),air:Array.from(coeff),source:src?.device||sourceDevice(),receiver:{...cfg.receiver,yaw:room.yaw},patches:cfg.objects.filter(o=>o.acoustic.mode==='patch'),screens:cfg.objects.filter(o=>o.acoustic.mode==='screen')};
  }
  const api={bands,unit,dir,polar,hasBandCoverage,air,screenRotation,pointInsideSegmentBox,pathPressure,materialAt,effectiveWalls,uv,directFIR,prepare,defaults,sourceDevice};
  if(typeof module==='object'&&module.exports)module.exports=api;else root.RoomField=api;
})(globalThis);
