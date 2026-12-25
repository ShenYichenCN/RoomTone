// Optional reciprocal, order-limited energy estimator. All distances in m, times in s.
// Each mixed path is indexed by its LAST diffuse event; earlier events are sampled
// by ray walking. Image sources account for *all* later specular bounces.
(function(root){
  'use strict';
  const node=typeof module==='object'&&module.exports;
  const F=node?require('./field.js'):root.RoomField;
  const low=[0,3,4],high=[1,2,5];
  function random(seed){
    return ()=>{let x=seed=(seed+0x6d2b79f5)|0;x=Math.imul(x^x>>>15,x|1);x^=x+Math.imul(x^x>>>7,x|61);return ((x^x>>>14)>>>0)/4294967296;};
  }
  const shellSize=k=>k===0?1:4*k*k+2;
  function tile(k,i,out){
    if(i<2){out[0]=i?k:-k;out[1]=out[2]=0;return;}
    const h=Math.min(k,Math.floor((1+Math.sqrt(i-1))*.5));
    const u=i-2-4*h*(h-1),v=u%(4*h),quadrant=Math.floor(v/h),a=v%h;
    out[0]=(u>=4*h?-1:1)*(k-h);
    out[1]=quadrant===0?h-a:quadrant===1?-a:quadrant===2?a-h:a;
    out[2]=quadrant===0?a:quadrant===1?h-a:quadrant===2?-a:a-h;
  }
  const mirror=(t,L,v)=>t%2?(t+1)*L-v:t*L+v;
  const margin=(s,p)=>Math.min(...p,...p.map((v,i)=>s[i]-v));
  function weights(scatter,order){
    const logQ=Math.log1p(-scatter),specular=Math.exp(order*logQ);
    return {specular,mixed:-Math.expm1(order*logQ)};
  }
  function suffix(u,logQ,mixed,k){
    if(logQ===-Infinity)return 0;
    return Math.max(0,Math.min(k-1,Math.floor(Math.log1p(-u*mixed)/logQ)));
  }
  function trace(room,c,windowSeconds,deposit,seed=0,report){
    const {field,size:s,rays:N,bounces:max,source:src,listener:mic}=room;
    const faces=field?.faceScatter;
    const barriers=(node?require('./folded-loss.js'):root.RoomFoldedLoss).create(field,s);
    if(faces&&(!Array.isArray(faces)||faces.length!==6||!Array.from(faces).every(v=>Number.isFinite(v)&&v>=0&&v<=1)))throw Error('无效逐面散射率');
    const uneven=faces&&faces.some(x=>x!==faces[0]);
    // The mean controls only the proposal distribution, never the physical weight.
    const sc=uneven?faces.reduce((a,x)=>a+x,0)/6:faces?faces[0]:room.scatter;
    const reflect=uneven?faces.map(v=>Float64Array.from({length:(max>>1)+2},(_,n)=>(1-v)**n)):null;
    const earlyScattered=[0,0,0],earlyByOrder=Array.from({length:5},()=>[0,0,0]);
    const bands=F.effectiveWalls(s,room.walls,field);
    const source=field?.source,receiver=field?.receiver,air=field?.air||[0,0,0];
    const directional=source&&receiver&&(source.pattern!=='omni'||receiver.pattern!=='omni');
    const multiBeam=F.hasBandCoverage(field);
    const powers=bands.map(face=>face.map(a=>Float64Array.from({length:(max>>1)+2},(_,n)=>(1-a)**n)));
    const logQ=Math.log1p(-sc),parts=Array.from({length:max+1},(_,k)=>k?weights(sc,k):null);
    const rays=[],firstBounceFaceCounts=new Uint32Array(6);
    const totals=[new Float64Array(3),new Float64Array(3)];
    const orders=Array.from({length:max+1},()=>[0,0,0]);
    const spec=[0,0,0],sample=[0,0,0];
    // The receiving end contributes a 1/r² kernel with high variance near a plane.
    // Fixed geometry-only mixing, not a sample/energy-dependent rejection or clamp.
    const a=margin(s,mic)**2,b=margin(s,src)**2,forward=a/(a+b);
    let truncated=false;
    function record(k,d,w,x,y,z,side,origin,priorMask=0){
      if(!(w>0))return;
      if(d>=c*windowSeconds){truncated=true;return;}
      const v=[x*w,y*w,z*w],mix=side<0?1:side===0?forward:1-forward;
      // The prefix is already in energy[j]; only the image connection remains.
      if(barriers)barriers.fold(side<0?mic:origin,q,v,priorMask);
      for(let i=0;i<3;i++){
        const v0=v[i]*Math.exp(-Math.LN10*.1*d*air[i]);
        if(k<=4){earlyScattered[i]+=v0*mix;earlyByOrder[k][i]+=v0*mix;continue;}
        if(side<0){spec[i]+=v0;totals[0][i]+=v0;totals[1][i]+=v0;}
        else{totals[side][i]+=v0;sample[i]+=v0*mix;}
        orders[k][i]+=v0*mix;
      }
      // Engine applies air attenuation exactly once. Independent diagnostics above
      // include the same attenuation but never enter the rendered impulse twice.
      deposit(d/c,mix,v[0],v[1],v[2],k);
    }
    function factor(t,i,band){const q=Math.abs(t),h=q>>1;return powers[low[i]][band][h+(t<0?q%2:0)]*powers[high[i]][band][h+(t>0?q%2:0)];}
    function loss(v,i){return factor(v[0],0,i)*factor(v[1],1,i)*factor(v[2],2,i);}
    // Each crossed seam attenuates the specular suffix by that face's own (1-s).
    function keep(tile){
      let w=1;
      for(let i=0;i<3;i++){
        const t=tile[i],q=Math.abs(t),n=q>>1;
        w*=reflect[low[i]][n+(t<0?q%2:0)]*reflect[high[i]][n+(t>0?q%2:0)];
      }
      return w;
    }
    const idx=[0,0,0],q=[0,0,0];
    // One canonical orientation for specular subsampling; the reciprocal image
    // reverses signs on even tile numbers and keeps signs on odd tile numbers.
    const reverse=src[0]>mic[0]||src[0]===mic[0]&&(src[1]>mic[1]||src[1]===mic[1]&&src[2]>mic[2]);
    const specRng=random(0x2893a5^seed);
    for(let k=5;k<=max&&(uneven||parts[k].specular>0);k++){
      if(report)report(.03+.36*(k-5)/(max-4),'镜像反射');
      const count=shellSize(k),n=Math.min(N,count);
      for(let i=0;i<n;i++){
        tile(k,n===count?i:Math.floor((i+specRng())*count/n),idx);
        for(let j=0;j<3;j++){
          if(reverse&&idx[j]%2===0)idx[j]=-idx[j];
          q[j]=mirror(idx[j],s[j],src[j])-mic[j];
        }
        const mirrorShare=uneven?keep(idx):parts[k].specular;
        if(!mirrorShare)continue;
        const d=Math.hypot(...q);let g=1;
        if(directional){
          const inDir=q.map(x=>x/d),outDir=inDir.map((x,i)=>idx[i]%2?x:-x);
          const tx=F.polar(source,outDir),rx=F.polar(receiver,inDir);
          if(multiBeam){
            const band=b=>(tx[b]*rx[b])**2*loss(idx,b);
            if(tx.some((a,b)=>a*rx[b]!==0))record(k,d,mirrorShare*count/(n*d*d),band(0),band(1),band(2),-1);
            continue;
          }
          g=(tx[1]*rx[1])**2;
        }
        record(k,d,mirrorShare*count*g/(n*d*d),loss(idx,0),loss(idx,1),loss(idx,2),-1);
      }
    }
    function walk(from,to,tx,rx,side){
      const length=new Float64Array(max+1),face=new Uint8Array(max+1),mask=new Uint32Array(max+1);
      const hits=Array.from({length:max+1},()=>[0,0,0]);
      const energy=Array.from({length:max+1},()=>[0,0,0]);
      const golden=Math.PI*(3-Math.sqrt(5));
      for(let ri=0;ri<N;ri++){
        if(report&&ri%16===0)report(.39+side*.24+.24*ri/N,side?'反向追踪':'正向追踪');
        const recordRay=side===0&&Math.floor((ri+1)*64/N)!==Math.floor(ri*64/N);
        const rng=random(0x524f4f4d^seed^Math.imul(ri+1,2654435761));
        const connect=random(0x39a5c31b^seed^Math.imul(ri+1,2246822519));
        const z=1-2*(ri+.5)/N,rr=Math.sqrt(1-z*z),phi=ri*golden+(seed>>>0)*1.46291808e-9;
        const dir=[rr*Math.cos(phi),rr*Math.sin(phi),z];
        const path=recordRay?[from.slice()]:null;
        let origin=from,last=0;
        if(directional){
          const gains=F.polar(tx,dir);
          for(let b=0;b<3;b++)energy[0][b]=gains[b]**2;
        }else energy[0].fill(1);
        const radiated=energy[0][0]||energy[0][1]||energy[0][2];
        for(let j=1;j<=max;j++){
          let dt=Infinity,axis=-1;
          for(let i=0;i<3;i++){
            const v=dir[i];if(Math.abs(v)<1e-14)continue;
            const t=((v>0?s[i]:0)-origin[i])/v;
            if(t>0&&t<dt){dt=t;axis=i;}
          }
          if(axis<0)break;
          const f=face[j]=dir[axis]>0?high[axis]:low[axis];
          const hit=hits[j];length[j]=length[j-1]+dt;
          let edge=false;
          for(let i=0;i<3;i++){
            hit[i]=i===axis?(dir[i]>0?s[i]:0):Math.max(0,Math.min(s[i],origin[i]+dt*dir[i]));
            if(i!==axis&&(hit[i]===0||hit[i]===s[i]))edge=true;
          }
          if(j===1&&!side)firstBounceFaceCounts[f]++;
          if(recordRay&&j<=11)path.push(hit.slice());
          if(edge)break;
          if(length[j]>=c*windowSeconds){if(sc&&(faces||max>=5))truncated=true;break;}
          const alpha=field?.patches.length?F.materialAt(field,f,hit,room.walls[f]):room.walls[f];
          for(let i=0;i<3;i++)energy[j][i]=energy[j-1][i]*(1-alpha[i]);
          if(barriers&&sc)mask[j]=barriers.segment(origin,hit,energy[j],mask[j-1]);
          last=j;
          if(sc&&rng()<(faces?faces[f]:sc)){
            const u=rng(),ang=2*Math.PI*rng(),r=Math.sqrt(u);
            dir[axis]=(f===high[axis]?-1:1)*Math.sqrt(1-u);dir[(axis+1)%3]=r*Math.cos(ang);dir[(axis+2)%3]=r*Math.sin(ang);
          }else dir[axis]*=-1;
          origin=hit;
        }
        if(recordRay&&path.length>1)rays.push(path);
        if(!sc||!radiated)continue;
        // Sample earlier orders with a separate stream: adding this option must
        // not shift the uniform-field fifth-order estimator's random sequence.
        const early=faces?random(0x73ad1b^seed^Math.imul(ri+1,2246822519)):null;
        for(let k=faces?1:5;k<=max;k++){
          const rand=k<=4?early:connect;
          const u=rand(),mixed=parts[k].mixed;
          // Mixture proposal: 1/4 uniform keeps every suffix in support even
          // where a long sequence of locally smooth surfaces is likely.
          const l=uneven&&u<.25?Math.floor(4*u*k):suffix(uneven?(u-.25)/.75:u,logQ,mixed,k),j=k-l;
          if(j>last)continue;
          const count=shellSize(l),f=face[j],axis=f>>1;
          tile(l,Math.floor(rand()*count),idx);
          let share=mixed;
          if(uneven){
            const probability=.25/k+.75*sc*Math.exp(logQ*l)/mixed;
            share=faces[f]*keep(idx)/probability;
            if(!share)continue;
          }
          for(let i=0;i<3;i++)q[i]=mirror(idx[i],s[i],to[i])-hits[j][i];
          const height=q[axis]*(f===high[axis]?-1:1);if(height<=0)continue;
          const d=Math.hypot(...q),gain=directional?F.polar(rx,q.map((x,i)=>(idx[i]%2?x:-x)/d)):null;
          const en=energy[j];
          if(multiBeam){
            const a=en[0]*gain[0]**2,b=en[1]*gain[1]**2,h=en[2]*gain[2]**2;
            if(a||b||h)record(k,length[j]+d,share*count*4*height/(N*d*d*d),a*loss(idx,0),b*loss(idx,1),h*loss(idx,2),side,hits[j],mask[j]);
          }else{
            const w=share*count*4*height*(gain?gain[1]**2:1)/(N*d*d*d);
            record(k,length[j]+d,w,en[0]*loss(idx,0),en[1]*loss(idx,1),en[2]*loss(idx,2),side,hits[j],mask[j]);
          }
        }
      }
    }
    walk(src,mic,source,receiver,0);
    if((faces||max>=5)&&sc>0)walk(mic,src,receiver,source,1);
    return {rays,firstBounceFaceCounts,truncated,diagnostics:{...(faces?{earlyScattered,earlyByOrder}:{}),forward,byOrder:orders,mirror:spec,scattered:sample,estimates:totals.map(x=>Array.from(x))}};
  }
  const api={trace,weights,suffix,tile,shellSize};if(node)module.exports=api;else root.RoomTransport=api;
})(globalThis);
