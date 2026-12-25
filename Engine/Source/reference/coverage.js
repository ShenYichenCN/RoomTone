// Direct pressure at a probe, relative to a unit source at one metre.
(function(root){
  'use strict';
  const node=typeof module==='object'&&module.exports;
  const F=node?require('./field.js'):root.RoomField,E=node?require('./engine.js'):root.RoomEngine;
  const cols=42,rows=28;
  function at(room,s,point){
    if(!Array.isArray(point)||point.length!==3||!point.every(Number.isFinite))throw Error('无效探针坐标');
    const p=point.map((v,i)=>Math.max(.15,Math.min(room.size[i]-.15,v)));
    const d=Math.hypot(s.pos[0]-p[0],s.pos[1]-p[1],s.pos[2]-p[2]);
    const q={point:p,distance:d,delayMs:1000*Math.max(.25,d)/E.speedOfSound(room.temp),hits:0,loss:[0,0,0]};
    const pressure=F.pathPressure(room.field,[s.pos,p],d,q);
    q.levels=pressure.map(v=>s.enabled&&v!==0?s.level+20*Math.log10(Math.abs(v)/Math.max(.5,d)):null);
    q.status=!s.enabled?'disabled':q.levels.some(Number.isFinite)?'ok':'null';
    return q;
  }
  function grid(room,s,z){
    const size=room.size.slice(),cells=[];
    z=Math.max(.15,Math.min(size[2]-.15,z));
    for(let j=0;j<rows;j++)for(let i=0;i<cols;i++)cells.push(at(room,s,[.15+(i+.5)/cols*(size[0]-.3),size[1]-.15-(j+.5)/rows*(size[1]-.3),z]));
    return {size,z,cols,rows,cells};
  }
  function csv(g,probe){
    if(probe.point[2]!==g.z)throw Error('探针高度已变化，请刷新覆盖图');
    const head='kind,x_m,y_m,z_m,db_125,db_1000,db_4000,tl_125,tl_1000,tl_4000,hits,distance_m,delay_ms,status';
    return [head,...[probe,...g.cells].map((v,i)=>[i?'cell':'probe',...v.point,...v.levels,...v.loss,v.hits,v.distance,v.delayMs,v.status].join(','))].join('\r\n')+'\r\n';
  }
  const api={at,grid,csv};if(node)module.exports=api;else root.RoomCoverage=api;
})(globalThis);
