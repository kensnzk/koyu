import { formBodies } from "../core/bodies.js";
import { roomCells } from "../core/room-cells.js";
import type { Form,FormOpening } from "../core/derive.js";
import { type Model,type Pt,rectToPoly,displayName,canonicalBoundaryOrder } from "../core/model.js";
import { area,signedArea } from "../core/poly.js";
import { plane } from "../core/plenum.js";
import { openingRun } from "../core/placements.js";
import type { Measurements } from "./drafting.js";
import { stairView } from "./stair.js";
import { runPoint } from "../core/vertical.js";
import { plot } from "./plot.js";
import { visibleFaces } from "./visible.js";
import { jointMarks } from "../core/placed-details.js";
import { detailPath } from "./detail.js";
import { wording,type Language } from "./language.js";
import { r2,subjectAttrs } from "./sheet.js";
import { openingGroups } from "./schedule.js";

function box(x:number,y:number,r:number,t:number) {
  return rectToPoly({x1:x,y1:y,x2:r,y2:t});
}

function stationCells(f:Form,target:string) {
  const space=f.spaces.find(s=>s.path===target);
  const bodies=formBodies(f).filter(b=>b.of==="space" && b.ref===target);
  // On an ordinary storey the room volume includes the ceiling board.
  const finish=!f.storeys && !space?.heightRegions
    ? f.slabs.find(s=>s.space===target && s.kind==="ceiling")?.z0 : undefined;
  return roomCells(bodies).map(({base,head})=>{
    const ring=base.datumRing??base.poly;
    const bottom=plane(ring,base.bottom);
    const top=plane(ring,finish===undefined ? head.top : ring.map(()=>finish));
    return {ring,bottom,top};
  });
}

// Intersect directed stations with the room cells at the wall datum.
function sectionStrip(a:Pt,b:Pt,u:number,v:number,room:ReturnType<typeof stationCells>) {
  const result:Pt[][]=[];
  for(const {ring,bottom,top} of room) {
    let left=0,right=1;
    for(const [i,p] of ring.entries()){
      const q=ring[(i+1)%ring.length]!;
      const side=(r:Pt)=>(q.x-p.x)*(r.y-p.y)-(q.y-p.y)*(r.x-p.x);
      const snap=(d:number)=>Math.abs(d)<=1e-5*Math.hypot(q.x-p.x,q.y-p.y) ? 0 : d;
      const start=snap(side(a)),end=snap(side(b));
      if(Math.max(start,end)<0) { right=0;break; }
      if(Math.abs(end-start)<1e-6) continue;
      if(end>start) left=Math.max(left,-start/(end-start));
      else right=Math.min(right,-start/(end-start));
    }
    if((right-left)*(v-u)<.0001) continue;
    function at(t:number,face:typeof top){
      return {x:u+t*(v-u),y:face.at({x:a.x+t*(b.x-a.x),y:a.y+t*(b.y-a.y)})};
    }
    result.push([at(left,bottom),at(right,bottom),at(right,top),at(left,top)]);
  }
  return result;
}

export function interior(m:Model,f:Form,target:string,face:string|undefined,scale:number,lang:Language,
  show:(o:FormOpening)=>boolean, showJoint:(d:{name:string})=>boolean=()=>true) {
  const t=wording(lang),source=m.spaces.get(target);
  const room=stationCells(f,target);
  if(!source || !room.length) throw Error("Missing room volume "+target);
  const walls=canonicalBoundaryOrder(m),codes=openingGroups(m,f);
  const opposite={S:"N",N:"S",W:"E",E:"W"};
  const sides=f.boundaries.flatMap((b,i)=>{
    if(!b.material || (b.a!==target && b.b!==target)) return [];
    const s=b.segment;
    const side=s.edgeOfA && (b.a===target ? s.edgeOfA : opposite[s.edgeOfA]);
    if(face && face!==side) return [];
    const trace=f.storeys?.traces[i];
    if(trace && trace.ref!==b.ref) throw Error("Mismatched wall trace "+b.ref);
    const line=trace?.line??[{x:s.x1,y:s.y1},{x:s.x2,y:s.y2}];
    const end=line.at(-1)!,start=line[0]!;
    const len=trace?.len??Math.hypot(end.x-start.x,end.y-start.y);
    const stations=trace?.distances??[0,len];
    const reverse=side==="S"?end.x>start.x:side==="N"?end.x<start.x:side==="E"?end.y>start.y:end.y<start.y;
    const panels:Pt[][]=[];
    for(let k=1;k<line.length;k++) {
      const strips=sectionStrip(line[k-1]!,line[k]!,stations[k-1]!,stations[k]!,room);
      for(const strip of strips) {
        for(const p of strip) p.y=Math.max(b.material.z0,Math.min(b.material.z1,p.y));
        if(area(strip)>.001) panels.push(strip);
      }
    }
    if(!panels.length) throw Error("Missing inside wall face "+b.ref);
    const openings=f.openings.filter(o=>o.boundary===b.boundary &&
      (trace?trace.openings.some(h=>h.ref===o.ref):o.segment.x1===s.x1&&o.segment.y1===s.y1&&o.segment.x2===s.x2&&o.segment.y2===s.y2));
    return [{b,side,reverse,len,panels,openings,spec:walls[b.boundary]?.attrs}];
  }).sort((a,b)=>"NESW".indexOf(a.side??"")-"NESW".indexOf(b.side??""));
  if(!sides.length) throw Error("No wall for "+target+" "+(face??""));
  let cursor=0;
  const strips=sides.map(side=>{
    const base=cursor;
    cursor+=side.len+42/scale;
    const station=(u:number)=>base+(side.reverse?side.len-u:u);
    const cells=side.panels.map(poly=>({of:"boundary" as const,class:"cut" as const,ref:side.b.ref,depth:0,
      polygon:poly.map(p=>({u:station(p.x),z:p.y}))}));
    const rings=visibleFaces(cells,new Set()).flatMap(([,loops])=>loops);
    const intervals=side.panels.map(p=>[p[0]!.x,p[1]!.x] as const).sort((a,b)=>a[0]-b[0]);
    let end=0;
    for(const [a,b] of intervals){
      if(a-end>.01) throw Error("Gap in developed wall "+side.b.ref+" at "+r2(end));
      end=Math.max(end,b);
    }
    if(side.len-end>.01) throw Error("Incomplete wall "+side.b.ref);
    const marks=(f.joints??[]).flatMap(d=>{
      if(d.boundaryRef!==side.b.ref || d.room!==target || !showJoint(d)) return [];
      return jointMarks(d,"elevation",p=>({x:station(d.station+p.x),y:p.y+d.datum}))
        .map(mark=>({...mark,ref:d.ref}));
    });
    return {...side,rings,station,marks};
  });
  const points=strips.flatMap(s=>[...s.rings,...s.marks.map(m=>m.points)]).flat();
  const g=plot(points,scale,lang,t("INTERIOR")+"   "+displayName(source),80);
  for(const {rings,station,b,side,spec,openings,len,marks} of strips) {
    g.shape("wall",b.ref,rings,"#f5f7f7",`data-length="${len}" stroke-width="1.5"`);
    for(const mark of marks)
      g.shape("joint",mark.ref,[mark.points],"none",'stroke-width=".85"',mark.kind==="part");
    const lo=rings.flat().reduce((z,p)=>Math.min(z,p.y),Infinity);
    const finish=spec?.["finish.wall"]??source.attrs["finish.wall"]??spec?.spec;
    g.label({x:station(len/2),y:lo},[t(side??"WALL")+"   "+r2(len)+" mm",...finish?[String(finish)]:[]],10,0,32);
    for(const o of openings){
      const h=openingRun(f,o).openings.find(q=>q.ref===o.ref)!;
      const frame=box(station(h.from),o.z0,station(h.to),o.z1);
      if(signedArea(frame)<0) frame.reverse();
      g.shape("opening",o.ref,[frame],o.kind==="door"?"white":"#e2edef",`data-width="${o.w}" stroke-width="1.4"`);
      const group=codes.find(c=>c.members.some(x=>x.ref===o.ref))!;
      if(group.front.length && show(o)){
        const xy=(p:Pt)=>{
          const q=g.pos({x:station(h.from+p.x-group.origin),y:o.z0-group.sill+p.y});
          return q.x+" "+q.y;
        };
        for(const shape of group.front) g.out.push(`<path ${subjectAttrs(shape.kind,shape.id)} stroke="#1a3442" stroke-width=".85" fill="none" d="${detailPath(shape,xy,scale,station(1)-station(0))}"/>`);
      }else for(let i=1;i<(o.panels??1);i++){
        const x=station(h.from+o.w*i/o.panels!);
        g.shape("panel",o.ref,[[{x,y:o.z0},{x,y:o.z1}]],"none","",false);
      }
      g.label({x:station((h.from+h.to)/2),y:(o.z0+o.z1)/2},[group.code,r2(o.w)+" × "+r2(o.z1-o.z0)]);
    }
  }
  return g.sheet();
}

export function stairDetail(form:Form,target:string,scale:number,lang:Language,opts=new Map<string,string>(),measure?:Measurements,inspect?:import("./prepare.js").InspectProjection) {
  const r=form.runs.find(q=>q.path===target && q.device==="stair");
  if(!r) throw Error("Unknown stair run "+target);
  if(opts.has("view") || r.form==="path") return stairView(form,r,scale,lang,opts,measure,inspect);
  const solids=r.solids.filter(s=>!s.component || s.component==="stair");
  const t=wording(lang),plan=solids.map(s=>s.outline??rectToPoly(s.rect));
  const right=Math.max(...plan.flat().map(p=>p.x)),base=Math.min(...plan.flat().map(p=>p.y));
  const offset=right+70/scale;
  // Project the same tread and landing boxes onto the direction of the
  // first flight. On a return stair the second flight runs back over it.
  function along(p:Pt){
    switch(r!.up){
      case "N":return p.y-r!.rect.y1;
      case "S":return r!.rect.y2-p.y;
      case "E":return p.x-r!.rect.x1;
      case "W":return r!.rect.x2-p.x;
    }
  }
  const profile=solids.map(s=>{
    if(s.top && s.bottom && s.outline) {
      const local=s.outline.map(p=>{
        if(!r.frame) return p;
        const o=runPoint(r,0,0),e=runPoint(r,1,0);
        return {x:(p.x-o.x)*(e.x-o.x)+(p.y-o.y)*(e.y-o.y),y:0};
      });
      const xs=local.map(p=>r.frame?p.x:along(p));
      const l=xs.indexOf(Math.min(...xs)),h=xs.indexOf(Math.max(...xs));
      const point=(i:number,z:number)=>({x:offset+xs[i]!,y:base+z-r.z0});
      return [point(l,s.bottom[l]!),point(h,s.bottom[h]!),point(h,s.top[h]!),point(l,s.top[l]!)];
    }
    const xs=rectToPoly(s.rect).map(along);
    return box(offset+Math.min(...xs),base+s.z0-r.z0,offset+Math.max(...xs),base+s.z1-r.z0);
  });
  const title=t("STAIR")+"   "+target+"   "+r.level+" – "+r.upper+"    "+t("RISE")+" "+r2(r.rise)+"   "+r.risers+" × "+r2(r.riser);
  const first=r.parts[0]!, last=r.parts.at(-1)!;
  const floors=[{t:first.t0,z:0,label:r.level,back:true},
    {t:last.reversed?last.t0:last.t1,z:r.rise,label:r.upper!,back:last.reversed}].map(f=>{
    const end=offset+f.t, from=f.back?offset:end, to=f.back?end:offset+r.length;
    const h=form.levels.find(l=>l.name===f.label)?.slab;
    return {...f,end,from,to,y:base+f.z,h};
  });
  const g=plot([...plan.flat(),...profile.flat(),...floors.flatMap(f=>[
    {x:f.from,y:f.y-(f.h??0)},{x:f.to,y:f.y}])],scale,lang,title,76,measure);
  for(const f of floors) {
    if(f.h && f.to>f.from)
      g.shape("stair-floor",target,[box(f.from,f.y-f.h,f.to,f.y)],"#dce4e6",'stroke-width="1"');
    g.shape("stair-level",target,[[{x:f.end,y:f.y},{x:f.end+(f.back?-1:1)*Math.max(52/scale,f.to-f.from),y:f.y}]],"none",'stroke-width=".8"',false);
    g.label({x:f.end,y:f.y},[f.label+"  FL "+r2(r.z0+f.z)],9,f.back?-33:33,-9);
  }
  plan.forEach((p,i)=>{
    g.shape("tread-plan",target,[p],"#f5f7f7",'stroke-width=".95"');
    g.shape("tread-profile",target,[profile[i]!],"#edf3f3",'stroke-width=".85"');
  });
  for(const part of r.parts) {
    const ring=part.outline??rectToPoly(part.rect);
    const centre=ring.reduce((a,p)=>({x:a.x+p.x/ring.length,y:a.y+p.y/ring.length}),{x:0,y:0});
    const width=r2(part.s1-part.s0);
    if(part.kind==="landing") g.label(centre,[t("LANDING")+" "+width+" × "+r2(part.t1-part.t0),"Z "+r2(part.z0)]);
    else {
      const s=(part.s0+part.s1)/2,sign=part.reversed?-1:1;
      const tip=(part.reversed?part.t0:part.t1)-sign*5/scale,tail=(part.reversed?part.t1:part.t0)+sign*5/scale;
      const at=(t:number,v=0)=>runPoint(r,t,s+v/scale);
      g.shape("stair-up",target,[[at(tail),at(tip)],[at(tip-sign*7/scale,-3),at(tip),at(tip-sign*7/scale,3)]],"none",'stroke-width="1.25"',false);
      const start=at(part.t0),ahead=at(part.t0+1);
      g.label(start,[t("TREAD")+" "+r2(part.tread!),t("STAIR_WIDTH").replace("_"," ")+" "+width],
        10,(start.x-ahead.x)*41,(ahead.y-start.y)*27);
      g.label({x:offset+(part.t0+part.t1)/2,y:base+(part.z0+part.z1)/2-r.z0},
        [part.risers+" × "+r2(r.riser)+" = "+r2(Math.abs(part.z1-part.z0))],10,0,part.reversed?-56:56);
    }
  }
  return g.sheet();
}
