'use strict';
const E=require('../reference/engine.js'),F=require('../reference/field.js'),A=require('../reference/atlas-core.js');
const amp=x=>10**(x/20);
function context(s,src,receiver){
 const m=id=>s.materials.find(x=>x.id===id);
 const dev=d=>d.pattern==='speaker'?{...d,beamBands:{horizontal:d.horizontal,vertical:d.vertical}}:d;
 const field={source:dev(src.device),receiver:dev(receiver),faceScatter:s.room.walls.map(x=>m(x).scatter),air:s.room.air_db_m,patches:[],
 screens:s.screens.map(b=>({...b,acoustic:{tl:m(b.material).tl_db}}))};
 return {size:s.room.size,temp:s.room.temperature_c,bounces:s.algorithms.includes('image1@1')?1:0,field,walls:s.room.walls.map(x=>m(x).alpha)}
}
function point(s,p,receiver={pattern:'omni'},prepared=null){
 let direct=[0,0,0],early=[0,0,0],pairs=[];
 for(const [i,src] of s.sources.entries()){
 const room=prepared?prepared[i]:context(s,src,receiver);
 room.listener=p;
 const d=E.direct(room,src.pos),images=room.bounces?E.preview(room,src.pos).early:[];
 const gain=src.spectrum_db.map(v=>amp(v+src.level_db)),base=Math.max(d.left,d.right);
 const pressure=d.bands.map((b,i)=>b*base*gain[i]);
 const hits=room.field.screens.filter(o=>F.pointInsideSegmentBox(src.pos,p,o)).length;
 const earlyPaths=images.map(path=>{
 const via=path.points[1];
 const face=[via[0],via[0]-room.size[0],via[1]-room.size[1],via[1],via[2],via[2]-room.size[2]].findIndex(v=>Math.abs(v)<1e-9);
 return {face,delay_ms:path.ms,geometric_m:path.gain,pressure:path.absorb.map((a,b)=>a*gain[b]/Math.max(.7,path.gain))}
 }).sort((a,b)=>a.face-b.face);
 for(let b=0;b<3;b++){direct[b]+=pressure[b]**2;for(const path of earlyPaths)early[b]+=path.pressure[b]**2}
 pairs.push({direct:{geometric_m:d.geometricDistance,model_m:d.distance,delay_ms:d.ms,spreading:base,hits,pressure},early:earlyPaths})
 }
 return {pairs,power:{direct,early,total:direct.map((v,i)=>v+early[i])}}
}
function grid(s){
 const g=s.grid,grid=A.grid(s.room,g.plane,g.fixed,g.n,false);
 const pre=s.sources.map(a=>context(s,a,{pattern:'omni'})),arr=[];
 for(let i=0;i<grid.count;i++){
 const p=grid.point(i);
 arr.push(pre[0].field.screens.some(o=>A.isSolid(o,p))?null:point(s,p,{},pre).power)
 }
 return arr
}
module.exports={point,grid};
