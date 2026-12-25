/* RoomTone — deterministic, dependency-free geometric room-acoustics core.
 * The same file is intentionally a browser Worker script and a CommonJS module. */
(function (root) {
  'use strict';
  const F=typeof module==='object'&&module.exports?require('./field.js'):root.RoomField;

  const clamp = (x, a, b) => Math.max(a, Math.min(b, Number(x) || 0));
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const scale = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const len = a => Math.sqrt(dot(a, a));
  const norm = a => { const n = len(a) || 1; return scale(a, 1 / n); };
  // Surface order follows the editor: X0, Xmax, Ymax, Y0, Z0, Zmax.
  const LOW_FACE=[0,3,4], HIGH_FACE=[1,2,5];

  function sanitize(room, source) {
    const size = [6,8,3].map((fallback,i)=>clamp(room?.size?.[i]??fallback,1,i===2?20:60));
    const faces = Array.from({length: 6}, (_,f) => {
      const fallback = [0.14, 0.36, 0.62];
      const row = room && room.walls && room.walls[f];
      return [0,1,2].map(b => clamp(row && row[b] !== undefined ? row[b] : fallback[b], 0, 0.98));
    });
    const p = (v, d) => Array.from({length: 3}, (_,i)=>clamp(v && v[i] !== undefined ? v[i] : d[i], 0.15, size[i]-0.15));
    const listener = p(room && room.listener, [size[0]*0.5,size[1]*0.68,size[2]*0.48]);
    const temperature = clamp(room && room.temp !== undefined ? room.temp : 20, -10, 40);
    return {
      size, walls: faces, listener,field:room?.field,
      yaw: ((Number(room && room.yaw) || 0) % 360 + 360) % 360,
      rays: Math.round(clamp(room && room.rays || 128, 32, 8192)),
      bounces: Math.round(clamp(room && room.bounces !== undefined ? room.bounces : 32, 0, 256)),
      temp: temperature, scatter: clamp(room && room.scatter !== undefined ? room.scatter : 0.2, 0, 1),
      source: p(source || room && room.source, [size[0]*0.5,size[1]*0.34,size[2]*0.48])
    };
  }

  function speed(temp) { return 331.3 + 0.606 * clamp(temp, -10, 40); }
  function wallArea(size,f) { return f<2 ? size[1]*size[2] : f<4 ? size[0]*size[2] : size[0]*size[1]; }
  function rt60Raw(room) {
    const s = room.size, volume=s[0]*s[1]*s[2];
    const walls=F.effectiveWalls(s,room.walls,room.field);
    const totalArea = 2*(s[0]*s[1]+s[0]*s[2]+s[1]*s[2]);
    const out = [];
    for(let band=0;band<3;band++) {
      let abs=0;
      for(let f=0;f<6;f++) abs+=wallArea(s,f)*walls[f][band];
      const alpha=abs/totalArea;
      const lossArea=-totalArea*Math.log1p(-alpha)+4*volume*(room.field?.air[band]||0)*Math.LN10/10;
      out.push(lossArea===0?30:Math.min(30,24*Math.log(10)*volume/(speed(room.temp)*lossArea)));
    }
    return out;
  }

  function directRaw(room, src) {
    const p=room.listener, dir=sub(src,p), d=Math.max(0.25,len(dir));
    const earYaw=room.yaw*Math.PI/180;
    // 0° points toward -Y; positive yaw turns toward +X.
    const front=[Math.sin(earYaw),-Math.cos(earYaw),0];
    const right=[Math.cos(earYaw),Math.sin(earYaw),0];
    const pan=clamp(dot(norm(dir),right),-1,1);
    const angle=Math.asin(pan), itd=0.00065*Math.sin(angle);
    const mid=Math.min(2,1/d);
    const sideLoss=0.82+0.18*Math.sqrt(Math.max(0,1-Math.abs(pan)));
    const left=pan>0?mid*sideLoss:mid;
    const rightGain=pan<0?mid*sideLoss:mid;
    const bands=F.pathPressure(room.field,[src,p],len(dir));
    return {left,right:rightGain,ms:d/speed(room.temp)*1000,distance:d,geometricDistance:len(dir),pan,itd,bands,frontDot:dot(norm(dir),front)};
  }

  // Enumerate unfolded mirror-source paths up to fourth order. Tile index
  // +/-1 is a first bounce; signs alternate physical faces at each tile seam.
  function imagePaths(room, src, c) {
    const s=room.size, p=room.listener, max=Math.min(4,room.bounces), paths=[];
    if(max<1)return paths;
    const limit=max;
    for(let tx=-limit;tx<=limit;tx++)for(let ty=-limit;ty<=limit;ty++)for(let tz=-limit;tz<=limit;tz++) {
      const order=Math.abs(tx)+Math.abs(ty)+Math.abs(tz);
      if(order<1||order>max)continue;
      const ts=[tx,ty,tz], virtual=ts.map((t,a)=>((Math.abs(t)%2===0)?t*s[a]+src[a]:(t+1)*s[a]-src[a]));
      const dvec=sub(virtual,p), d=len(dvec);
      if(d<1e-7)continue;
      const events=[];
      for(let a=0;a<3;a++) {
        const t=ts[a]; if(!t)continue;
        if(t>0)for(let k=1;k<=t;k++)events.push({u:(k*s[a]-p[a])/dvec[a],axis:a,k,sgn:1});
        else for(let k=0;k>=t+1;k--)events.push({u:(k*s[a]-p[a])/dvec[a],axis:a,k,sgn:-1});
      }
      events.sort((a,b)=>a.u-b.u);
      if(events.some(e=>e.u<=1e-7||e.u>=1-1e-7))continue;
      let invalid=false;
      // u is a fraction of the entire unfolded ray. Resolve separate near-edge
      // bounces in metres; only merge intersections within floating-point noise.
      const coincidenceM=64*Number.EPSILON*Math.max(1,d,...s);
      for(let i=1;i<events.length;i++)if(Math.abs(events[i].u-events[i-1].u)*d<=coincidenceM)invalid=true;
      if(invalid)continue;
      // Events run from listener to image; reverse to obtain source->listener.
      const hits=[]; let product=[1,1,1];
      for(let j=events.length-1;j>=0;j--) {
        const e=events[j];
        const q=add(p,scale(dvec,e.u)), point=[];
        for(let a=0;a<3;a++) {
          let tile=Math.floor(q[a]/s[a]);
          if(a===e.axis){point[a]=Math.abs(e.k)%2?s[a]:0;continue;}
          let local=q[a]-tile*s[a];
          if(tile%2!==0)local=s[a]-local;
          point[a]=clamp(local,0,s[a]);
        }
        // Cell seams alternate the physical low/high face in both directions.
        const f=Math.abs(e.k)%2?HIGH_FACE[e.axis]:LOW_FACE[e.axis];
        const a=F.materialAt(room.field,f,point,room.walls[f]);
        const coherent=1-(room.field?.faceScatter?.[f]??0);
        for(let b=0;b<3;b++)product[b]*=Math.sqrt((1-a[b])*coherent);
        hits.push({point,face:f});
      }
      const points=[src,...hits.map(h=>h.point),p];
      const factors=F.pathPressure(room.field,points,d);
      const pan=clamp(dot(norm(sub(points.at(-2),p)),F.dir(room.yaw+90)),-1,1);
      const shadow=.82+.18*Math.sqrt(1-Math.abs(pan));
      const absorb=product.map((x,b)=>x*factors[b]);
      const amp=absorb[1]/Math.max(.7,d);
      paths.push({points,order,ms:d/c*1000,gain:d,absorb,pan,itd:.00065*pan,left:amp*(pan>0?shadow:1),right:amp*(pan<0?shadow:1)});
    }
    return paths;
  }

  function mulberry32(a){return function(){let t=a+=0x6D2B79F5;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296;};}

  function solve(roomInput, sourceInput, sampleRate, report) {
    report?.(0,'镜像反射');
    const room=sanitize(roomInput,sourceInput), src=room.source, fs=Math.round(clamp(sampleRate||48000,8000,96000)), c=speed(room.temp), direct=directRaw(room,src), early=imagePaths(room,src,c), rt=rt60Raw(room);
    const duration=Math.min(4,Math.max(1.25,Math.max(...early.map(e=>e.ms),0)/1000+.01,Math.max(...rt)*1.55+direct.ms/1000+0.1));
    const n=Math.ceil(duration*fs), bandsL=[new Float32Array(n),new Float32Array(n),new Float32Array(n)], bandsR=[new Float32Array(n),new Float32Array(n),new Float32Array(n)];
    const emit=(ms,pan,itd,levels,seed)=>{
      if(ms<0||ms>=duration*1000)return;
      const shadow=0.82+0.18*Math.sqrt(Math.max(0,1-Math.abs(pan)));
      const lg=pan>0?shadow:1, rg=pan<0?shadow:1;
      const center=ms*fs/1000, side=Math.abs(itd)*fs;
      for(let b=0;b<3;b++) {
        const a=center+(itd>0?side:0), z=center+(itd<0?side:0), v=levels[b]*(seed||1);
        const ai=Math.floor(a),zi=Math.floor(z),af=a-ai,zf=z-zi;
        if(ai<n){bandsL[b][ai]+=v*lg*(1-af);if(ai+1<n)bandsL[b][ai+1]+=v*lg*af;}
        if(zi<n){bandsR[b][zi]+=v*rg*(1-zf);if(zi+1<n)bandsR[b][zi+1]+=v*rg*zf;}
      }
    };
    for(let i=0;i<early.length;i++) {
      const e=early[i];
      const levels=e.absorb.map(v=>v/Math.max(0.7,e.gain));
      emit(e.ms,e.pan,e.itd,levels,1);
    }
    // Diffuse geometric tail: equal-solid-angle deterministic rays, specular
    // plus random-walk scattering. Beyond the exact image-method early field,
    // track per-band energy and synthesize decorrelated signed arrivals.
    const rays=[], target=Math.round(room.rays), bounces=room.bounces, golden=Math.PI*(3-Math.sqrt(5));
    const firstBounceFaceCounts=new Uint32Array(6), scatter=room.scatter;
    // Integrate squared pressure in short time cells, not amplitude per sample.
    const hop=Math.max(1,Math.round(fs*.002)), cells=Math.ceil(n/hop), hist=Array.from({length:3},()=>new Float64Array(cells));
    const firstSample=new Int32Array(cells).fill(n), lateEnergy=[0,0,0];
    const field=room.field;
    const airRate=field?.air.map(v=>v*Math.LN10/10*c);
    let tailTruncated=false,lateStartMs=null;
    function deposit(t,w,e0,e1,e2,order=5){
      if(!(w>0))return;
      if(t>=duration){tailTruncated=true;return;}
      if(airRate){e0*=Math.exp(-t*airRate[0]);e1*=Math.exp(-t*airRate[1]);e2*=Math.exp(-t*airRate[2]);}
      const i=Math.min(n-1,Math.ceil(t*fs)), j=Math.floor(i/hop);
      firstSample[j]=Math.min(firstSample[j],i);
      if(order>=5&&(lateStartMs===null||1000*t<lateStartMs))lateStartMs=1000*t;
      hist[0][j]+=w*e0;hist[1][j]+=w*e1;hist[2][j]+=w*e2;
      if(order>=5){lateEnergy[0]+=w*e0;lateEnergy[1]+=w*e1;lateEnergy[2]+=w*e2;}
    }
    let transport=null;
    // Both solvers share the arrival bins, air absorption and crossover. They are
    // mutually exclusive: do not add two estimates of the same late paths.
    if(field?.faceScatter&&bounces>0||field?.lateModel==='reciprocal'&&bounces>=5){
      const tracer=typeof module==='object'&&module.exports?require('./transport.js'):root.RoomTransport;
      const traced=tracer.trace(room,c,duration,deposit,0,report);
      rays.push(...traced.rays);firstBounceFaceCounts.set(traced.firstBounceFaceCounts);
      tailTruncated=tailTruncated||traced.truncated;
      transport=traced.diagnostics;
    }else{
    // The coherent (never-scattered) fraction uses unfolded image-shell energy.
    // A radius-k Manhattan shell contains 4k²+2 images. Stratify by its flat
    // index when it exceeds the ray budget; do not allocate an O(k³) lattice.
    const srng=mulberry32(0x19c2ac), s=room.size,p=room.listener;
    const barriers=(typeof module==='object'&&module.exports?require('./folded-loss.js'):root.RoomFoldedLoss).create(field,s);
    function specular(t,w,x,y,z,dx,dy,dz){
      if(!barriers||!(w>0)||t>=duration)return deposit(t,w,x,y,z);
      const e=barriers.fold(p,[dx,dy,dz],[x,y,z]);
      deposit(t,w,e[0],e[1],e[2]);
    }
    const powers=F.effectiveWalls(s,room.walls,field).map(face=>face.map(alpha=>Array.from({length:129},(_,k)=>(1-alpha)**k)));
    const directional=field&&(field.source.pattern!=='omni'||field.receiver.pattern!=='omni');
    const multiBeam=F.hasBandCoverage(field);
    function tileCoord(t,a){return (Math.abs(t)%2===0?t*s[a]+src[a]:(t+1)*s[a]-src[a])-p[a];}
    function loss(t,a,b){const h=Math.abs(t)>>1,odd=Math.abs(t)%2;return powers[LOW_FACE[a]][b][h+(t<0?odd:0)]*powers[HIGH_FACE[a]][b][h+(t>0?odd:0)];}
    for(let k=5;k<=bounces;k++){
      if(report)report(.03+.36*(k-5)/(bounces-4),'镜像反射');
      const spec=(1-scatter)**k; if(!spec)break;
      const count=4*k*k+2,N=Math.min(count,target),scaleW=spec*count/N;
      for(let m=0;m<N;m++){
        const idx=N===count?m:Math.floor((m+srng())*count/N);
        let x,y=0,z=0;
        if(idx<2)x=idx?k:-k;
        else {
          const h=Math.min(k,Math.floor((1+Math.sqrt(1+idx-2))/2)), u=idx-2-4*h*(h-1), v=u%(4*h), quadrant=Math.floor(v/h), a=v%h;
          x=(u>=4*h?-1:1)*(k-h);
          y=quadrant===0?h-a:quadrant===1?-a:quadrant===2?a-h:a;
          z=quadrant===0?a:quadrant===1?h-a:quadrant===2?-a:a-h;
        }
        const dx=tileCoord(x,0),dy=tileCoord(y,1),dz=tileCoord(z,2),d2=dx*dx+dy*dy+dz*dz,d=Math.sqrt(d2),t=d/c;
        let anglePower=1;
        if(directional){
          const arrival=[dx/d,dy/d,dz/d];
          const departure=arrival.map((a,i)=>[x,y,z][i]%2?a:-a);
          const tx=F.polar(field.source,departure),rx=F.polar(field.receiver,arrival);
          if(multiBeam){
            const bandEnergy=b=>(tx[b]*rx[b])**2*loss(x,0,b)*loss(y,1,b)*loss(z,2,b);
            if(tx.some((a,b)=>a*rx[b]!==0))specular(t,scaleW/d2,bandEnergy(0),bandEnergy(1),bandEnergy(2),dx,dy,dz);
            continue;
          }
          anglePower=(tx[1]*rx[1])**2;
        }
        specular(t,anglePower*scaleW/d2,loss(x,0,0)*loss(y,1,0)*loss(z,2,0),loss(x,0,1)*loss(y,1,1)*loss(z,2,1),loss(x,0,2)*loss(y,1,2)*loss(z,2,2),dx,dy,dz);
      }
    }
    for(let ri=0;ri<target;ri++) {
      if(report&&ri%16===0)report(.39+.48*ri/target,'射线追踪');
      const rng=mulberry32(0x524f4f4d^Math.imul(ri+1,2654435761));
      const z=1-2*(ri+0.5)/target, r=Math.sqrt(Math.max(0,1-z*z)), phi=ri*golden;
      let dir=[r*Math.cos(phi),r*Math.sin(phi),z], origin=src.slice(), energy=[1,1,1], elapsed=0;
        if(directional){const g=F.polar(field.source,dir);for(let b=0;b<3;b++)energy[b]=g[b]**2;}
      const path=[src.slice()];let priorMask=0;
      for(let bounce=1;bounce<=bounces;bounce++) {
        let dt=Infinity, face=-1;
        for(let a=0;a<3;a++) {
          const v=dir[a]; if(Math.abs(v)<1e-10)continue;
          const t=(v>0?room.size[a]-origin[a]:-origin[a])/v;
          if(t>1e-6&&t<dt){dt=t;face=v>0?HIGH_FACE[a]:LOW_FACE[a];}
        }
        if(face<0||!Number.isFinite(dt))break;
        const hit=add(origin,scale(dir,dt)); elapsed+=dt/c;
        for(let a=0;a<3;a++)hit[a]=clamp(hit[a],0,room.size[a]);
        if(Math.floor((ri+1)*64/target)!==Math.floor(ri*64/target)&&path.length<12)path.push(hit.slice());
        if(bounce===1)firstBounceFaceCounts[face]++;
        const a=field?.patches.length?F.materialAt(field,face,hit,room.walls[face]):room.walls[face];
        for(let b=0;b<3;b++)energy[b]*=1-a[b];
        if(barriers&&scatter&&bounces>=5)priorMask=barriers.segment(origin,hit,energy,priorMask);
        const axis=Math.floor(face/2), sn=face===HIGH_FACE[axis]?-1:1;
        if(bounce>=5 && scatter>0){
          const d=Math.hypot(p[0]-hit[0],p[1]-hit[1],p[2]-hit[2]);
          const weight=(1-(1-scatter)**bounce)*4*Math.abs(p[axis]-hit[axis])/(target*d*d*d);
          const rx=directional?F.polar(field.receiver,F.unit(p,hit)):null;
          const received=barriers?energy.slice():energy;
          if(barriers)barriers.segment(hit,p,received,priorMask);
          if(multiBeam){
            const a=received[0]*rx[0]**2,b=received[1]*rx[1]**2,h=received[2]*rx[2]**2;
            if(a||b||h)deposit(elapsed+d/c,weight,a,b,h);
          }else deposit(elapsed+d/c,weight*(rx?rx[1]**2:1),received[0],received[1],received[2]);
        }
        if(elapsed>=duration){if(scatter>0&&bounces>=5)tailTruncated=true;break;}
        if(scatter>0 && rng()<scatter){
          const u=rng(), phi=2*Math.PI*rng(),rho=Math.sqrt(u);
          dir[axis]=sn*Math.sqrt(1-u);dir[(axis+1)%3]=rho*Math.cos(phi);dir[(axis+2)%3]=rho*Math.sin(phi);
        }else dir[axis]*=-1;
        origin=hit;
      }
      if(path.length>1)rays.push(path);
    }
    }
    // Random signs retain *exactly* the estimated per-cell energy per ear
    // before the crossover. No extra RT multiplier and no energy past the
    // last requested order (apart from 2 ms binning and filter ring-down).
    report?.(.87,'合成响应');
    // Keep signed statistical midband arrivals separate from coherent images.
    // Borrow the final output arrays until each corresponding frame is consumed.
    const left=new Float32Array(n), right=new Float32Array(n);
    const noise=mulberry32(0x3522dd);
    for(let j=0;j<cells;j++){
      const start=firstSample[j],end=Math.min(n,(j+1)*hop);if(start>=end)continue;
      for(let b=0;b<3;b++){
        const amp=Math.sqrt(hist[b][j]/(end-start));
        const dstL=b===1?left:bandsL[b],dstR=b===1?right:bandsR[b];
        for(let i=start;i<end;i++){
          dstL[i]+=(noise()<.5?-amp:amp);dstR[i]+=(noise()<.5?-amp:amp);
        }
      }
    }
    // Coherent pressure uses H350 + (H2200-H350) + (1-H2200) = 1 for
    // equal bands. The legacy 0.75 applies only to the statistical midband;
    // uncorrelated signs do not obey the coherent reconstruction identity.
    const statisticalMidWeight=0.75;
    const a350=1-Math.exp(-2*Math.PI*350/fs), a2200=1-Math.exp(-2*Math.PI*2200/fs);
    let ll350=0,lm350=0,lm2200=0,lh2200=0,ls350=0,ls2200=0;
    let rl350=0,rm350=0,rm2200=0,rh2200=0,rs350=0,rs2200=0;
    for(let i=0;i<n;i++) {
      ll350+=a350*(bandsL[0][i]-ll350);
      lm350+=a350*(bandsL[1][i]-lm350);lm2200+=a2200*(bandsL[1][i]-lm2200);
      lh2200+=a2200*(bandsL[2][i]-lh2200);
      ls350+=a350*(left[i]-ls350);ls2200+=a2200*(left[i]-ls2200);
      rl350+=a350*(bandsR[0][i]-rl350);
      rm350+=a350*(bandsR[1][i]-rm350);rm2200+=a2200*(bandsR[1][i]-rm2200);
      rh2200+=a2200*(bandsR[2][i]-rh2200);
      rs350+=a350*(right[i]-rs350);rs2200+=a2200*(right[i]-rs2200);
      left[i]=ll350 + (lm2200-lm350) + statisticalMidWeight*(ls2200-ls350) + (bandsL[2][i]-lh2200);
      right[i]=rl350 + (rm2200-rm350) + statisticalMidWeight*(rs2200-rs350) + (bandsR[2][i]-rh2200);
      if(tailTruncated && n-1-i<fs*.03){const fade=.5-.5*Math.cos(Math.PI*(n-1-i)/(fs*.03));left[i]*=fade;right[i]*=fade;}
    }
    const first=early.length?Math.min(...early.map(e=>e.ms)):null;
    const outEarly=[{points:[src.slice(),room.listener.slice()],order:0,ms:direct.ms,gain:direct.distance,bands:direct.bands.slice()}];
    for(const e of early){const geom=e.points.slice(1,-1);outEarly.push({points:[src.slice(),...geom,room.listener.slice()],order:e.order,ms:e.ms,gain:1/Math.max(.1,e.gain),level:e.absorb[1],bands:e.absorb});}
    return {left,right,early:outEarly,rays,directMs:direct.ms,firstMs:first,distance:direct.distance,geometricDistance:direct.geometricDistance,rt60:rt,rt60Capped:rt.map(t=>t>=30),duration,sampleRate:fs,rayCount:target,bounceCount:bounces,listener:room.listener,yaw:room.yaw,simulatedPaths:early.length,exactOrder:Math.min(4,bounces),tailTruncated,lateStartMs,lateEnergy,transport,firstBounceFaceCounts:Array.from(firstBounceFaceCounts),meanFreePath:4*(room.size[0]*room.size[1]*room.size[2])/(2*(room.size[0]*room.size[1]+room.size[0]*room.size[2]+room.size[1]*room.size[2]))};
  }

  function preview(input,source){
    const r=sanitize(input,source);r.bounces=Math.min(1,r.bounces);
    const direct=directRaw(r,r.source);
    const early=imagePaths(r,r.source,speed(r.temp));
    return {...direct,left:direct.left*direct.bands[1],right:direct.right*direct.bands[1],early};
  }
  // A geometric path is not necessarily excited: a speaker can face away from
  // the listener. Preserve fractional time for a non-null direct arrival, but
  // for a null use the first actual sample, including any statistical arrivals.
  function arrivalReference(left,right,fs,d){
    const first=left.findIndex((v,i)=>v!==0||right[i]!==0);
    if(first<0)return {onset:null,onsetMs:null,origin:'silent'};
    const direct=d.bands.some(g=>g!==0)&&(d.left!==0||d.right!==0);
    return {onset:first,onsetMs:direct?d.ms:first*1000/fs,origin:direct?'direct':'signal'};
  }
  function completeResponse(input,source,result){
    const room=sanitize(input,source),d=directRaw(room,room.source),fs=result.sampleRate;
    const left=result.left.slice(),right=result.right.slice();
    F.directFIR(left,right,d.ms,d,fs);
    return {left,right,fs,...arrivalReference(left,right,fs,d)};
  }
  function analyze(input,source,result,lab){
    const room=sanitize(input,source),d=directRaw(room,room.source),fs=result.sampleRate;
    const left=new Float32Array(result.left.length),right=new Float32Array(result.right.length);
    F.directFIR(left,right,d.ms,d,fs);
    let wet=0,dry=0;
    for(let i=0;i<left.length;i++){
      wet+=result.left[i]**2+result.right[i]**2;dry+=left[i]**2+right[i]**2;
      left[i]+=result.left[i];right[i]+=result.right[i];
    }
    const timing=arrivalReference(left,right,fs,d);
    const firstWet=result.left.findIndex((v,i)=>v!==0||result.right[i]!==0);
    return {...lab.metrics(left,right,fs,timing.onsetMs),...timing,firstWetMs:firstWet<0?null:firstWet*1000/fs,
      fr:timing.onset===null?[]:lab.frequencyResponse(left,right,fs),rt:result.rt60[1],drr:dry&&wet?10*Math.log10(dry/wet):null};
  }
  const api={solve,preview,analyze,completeResponse,rt60(input){return rt60Raw(sanitize(input, input&&input.source));},direct(input,src){const room=sanitize(input,src);return directRaw(room,room.source);},speedOfSound:speed,sanitize};
  root.RoomEngine=api;
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(typeof root.postMessage==='function'&&typeof root.document==='undefined') {
    root.onmessage=e=>{
      const d=e.data||{};let last=-Infinity;
      const report=d.progress?(progress,stage)=>{
        const now=performance.now();if(now-last<60)return;last=now;
        root.postMessage({id:d.id,progress,stage});
      }:null;
      try{
        const result=solve(d.room||{},d.source,d.sampleRate,report);
        report?.(.94,'分析响应');
        result.analysis=analyze(d.room,d.source,result,root.RoomLab);
        root.postMessage({id:d.id,result},[result.left.buffer,result.right.buffer]);
      }catch(err){root.postMessage({id:d.id,error:String(err&&err.message||err)});}
    };
  }
})(typeof self!=='undefined'?self:globalThis);
