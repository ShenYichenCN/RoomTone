// Transmission of statistical energy. Geometry is in metres, TL is per leg in dB.
(function(root){
  'use strict';
  const node=typeof module==='object'&&module.exports;
  const F=node?require('./field.js'):root.RoomField;
  function create(field,size){
    if(!field?.screenPaths)return null;
    const boxes=field.screens.filter(o=>o.acoustic.tl.some(v=>v>0)).map(o=>{
      const a=o.yaw*Math.PI/180,c=Math.abs(Math.cos(a)),s=Math.abs(Math.sin(a));
      const [x,y,z]=o.size,half=[(x*c+y*s)/2,(x*s+y*c)/2,z/2];
      // Keep the original join angle (yaw * PI / 180) separate from the
      // narrow phase (yaw * (PI / 180)): they can differ by one ulp.
      return {o,c:Math.cos(a),s:Math.sin(a),rotation:F.screenRotation(o),min:o.pos.map((v,i)=>v-half[i]-1e-10),max:o.pos.map((v,i)=>v+half[i]+1e-10),gain:o.acoustic.tl.map(v=>10**(-v/10))};
    });
    if(!boxes.length)return null;
    // AABB rejection before the same open-interior test used for early pressure.
    // A wall can split a single traversal inside a partition. A bit denotes
    // that the preceding segment reached the join inside that very box.
    // The scene format limits the entire object list to 24 objects.
    function segment(a,b,e,prior=0){
      let nextMask=0;
      const x0=Math.min(a[0],b[0]),x1=Math.max(a[0],b[0]);
      const y0=Math.min(a[1],b[1]),y1=Math.max(a[1],b[1]);
      const z0=Math.min(a[2],b[2]),z1=Math.max(a[2],b[2]);
      for(let j=0;j<boxes.length;j++){
        const box=boxes[j];
        if(x1<box.min[0]||x0>box.max[0]||y1<box.min[1]||y0>box.max[1]||z1<box.min[2]||z0>box.max[2])continue;
        if(!F.pointInsideSegmentBox(a,b,box.o,box.rotation))continue;
        const flag=1<<j;
        if(!(prior&flag))for(let i=0;i<3;i++)e[i]*=box.gain[i];
        const o=box.o,x=b[0]-o.pos[0],y=b[1]-o.pos[1];
        if(Math.abs(box.c*x+box.s*y)<=o.size[0]/2+1e-12&&
           Math.abs(box.c*y-box.s*x)<=o.size[1]/2+1e-12&&
           Math.abs(b[2]-o.pos[2])<=o.size[2]/2+1e-12)nextMask|=flag;
      }
      return nextMask;
    }
    // Unfolded segment parameter u runs from 0 to 1. Reflect velocity on all
    // tied axes together; never count a zero-length leg at an edge or corner.
    const velocity=[0,0,0],next=[0,0,0],period=[0,0,0],p=[0,0,0],q=[0,0,0];
    function fold(start,delta,e,prior=0){
      for(let i=0;i<3;i++){
        const d=velocity[i]=delta[i];p[i]=start[i];
        next[i]=d?((d>0?size[i]:0)-p[i])/d:Infinity;
        period[i]=d?size[i]/Math.abs(d):Infinity;
      }
      let u=0,a=p,b=q;
      while(u<1){
        const t=Math.min(1,next[0],next[1],next[2]);
        for(let i=0;i<3;i++){
          if(next[i]<=t+1e-14){
            b[i]=velocity[i]>0?size[i]:0;
            velocity[i]=-velocity[i];next[i]+=period[i];
          }else b[i]=a[i]+(t-u)*velocity[i];
        }
        if(t>u)prior=segment(a,b,e,prior);
        if(t>=1||!(e[0]||e[1]||e[2]))break;
        u=t;const swap=a;a=b;b=swap;
      }
      return e;
    }
    return {segment,fold};
  }
  if(node)module.exports={create};else root.RoomFoldedLoss={create};
})(globalThis);
