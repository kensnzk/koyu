import { formBodies, type FormBody } from "./bodies.js";
import type { Form, FormRun } from "./derive.js";
import { jointScope, resolveDetail, type DetailHost } from "./detail.js";
import { type Model, type Pt, SourceError, srcRef } from "./model.js";
import { plane } from "./plenum.js";
import { rectToPoly, splitByConvex } from "./poly.js";
import { centre, distance, noses, postStations, sidePoint, slopeRise, stairId, stations, type Station } from "./stairs.js";
import type { RunPart } from "./vertical.js";

function clearance(run:FormRun,bodies:FormBody[],minimum:number) {
  const layered=run.parts.some(p=>p.openFrom);
  const obstacles=bodies.filter(b=>["beam","slab","roof"].includes(b.of) ||
    (b.of==="run" && (layered || b.ref!==run.path) && b.kind==="stair"));
  for(const q of run.solids) {
    if(q.component && q.component!=="stair") continue;
    for(const b of obstacles) {
      if(Math.max(...b.top)<=q.z1+.001 || Math.min(...b.bottom)>=q.z1+minimum-.001) continue;
      const hits=splitByConvex([q.outline??rectToPoly(q.rect)],b.poly).inside;
      if(!hits.length) continue;
      const base=plane(b.poly,b.bottom),top=plane(b.cap??b.poly,b.top);
      for(const hit of hits) {
        const room=Math.min(...hit.filter(p=>top.at(p)>q.z1+.001).map(p=>base.at(p)-q.z1));
        if(room<minimum-.001) throw Error("Stair clearance "+Number(room.toFixed(2))+" below "+minimum+
          " mm at "+run.path+" "+q.part+" step "+(q.step??"landing")+" under "+b.ref);
      }
    }
  }
}

export function finishStairs(m:Model,f:Form) {
  let bodies:FormBody[]|undefined;
  for(const run of f.runs) {
    const room=m.spaces.get(run.path)!, spec=room.stair;
    if(!spec) continue;
    const build=run.build;
    if(build?.clearance) {
      bodies??=formBodies(f);
      try { clearance(run,bodies,build.clearance); }
      catch(e) {
        if(e instanceof Error && e.constructor===Error) throw new SourceError(spec.buildLine??room.line,e.message,room.file);
        throw e;
      }
    }
    if(build?.rail || build?.curb || build?.wall) {
      const plan=f.plans.find(p=>p.level===run.level)!;
      for(const p of run.parts) if(p.kind==="flight") {
        const at=stations(run,p);
        for(const side of ["left","right"] as const) {
          if(build.side && build.side!=="both" && side!==build.side) continue;
          const lines=at.slice(1).flatMap((s,i)=>{
            if(Math.min(p.z0,p.z1)+slopeRise(p)*(1+at[i]!.d/p.tread!)>plan.cutZ) return [];
            const a=sidePoint(at[i]!,side),b=sidePoint(s,side);
            return [{x1:a.x,y1:a.y,x2:b.x,y2:b.y}];
          });
          if(lines.length) plan.entities.push({of:"run",ref:run.path,role:"rail",class:"cut",lines});
        }
      }
    }
    for(const a of spec.attachments) {
      const fail=(msg:string):never=>{throw new SourceError(a.line,msg+" at "+run.path+"#"+a.label,room.file);};
      const def=m.details?.get(a.detail)??fail("Unknown stair joint "+a.detail);
      if(!def.joint || def.bindings.decisions) fail("Stair attachments require a joint without bind");
      if(a.side && build?.side && build.side!=="both" && a.side!==build.side) fail("Missing stair side");
      if((a.at==="rail" || a.at==="post") && !build?.rail) fail("Missing stair rail");
      if(a.at==="side" && !build?.wall && !build?.curb) fail("Missing stair wall or curb");
      let count=0;
      function place(part:RunPart,flight:RunPart,edge:Station,step:number,z:number) {
        const width=flight.widths?distance(edge.left,edge.right):flight.s1-flight.s0;
        const values:DetailHost["values"]={tread:flight.tread!,riser:slopeRise(flight),width,step,
          rise:run.rise,floor:z,slab:m.levels[run.level]!.slab,rail:build?.rail,waist:build?.waist,
          curb:build?.curb,wall:build?.wall};
        const d=resolveDetail(def,{scope:"both",thickness:width,values});
        const scope = jointScope(d, a.scope, fail);
        if(d.windows?.some(w=>w.target!=="stair" || w.view!=="section")) fail("Expected section replace stair");
        if(d.shapes.some(s=>s.view==="elevation")) fail("Use a stair plan or section");
        const origin=a.side?sidePoint(edge,a.side,a.at==="side"?20:60):centre(edge);
        const w=distance(edge.left,edge.right);
        const tangent={x:(edge.right.x-edge.left.x)/w,y:(edge.right.y-edge.left.y)/w};
        const inward={x:-tangent.y,y:tangent.x};
        const ref=run.path+"#"+a.label+"."+stairId(run,part)+"."+step;
        const joint={...d,ref,label:a.label,boundaryRef:run.path,room:run.path,level:run.level,
          origin,tangent,inward,station:edge.d,span:a.side?30:w,datum:z,values,
          scope,
          hosts:{stair:{of:"run" as const,kind:"stair",ref:run.path}}};
        (f.joints??=[]).push(Object.defineProperties(joint,{source:{value:srcRef(a.line,room.file)},sources:{value:{}}}) as import("./joints.js").JointInstance);
        count++;
      }
      for(const [j,p] of run.parts.entries()){
        if(a.on && stairId(run,p)!==a.on) continue;
        if(p.kind==="landing"){
          const prev=run.parts[j-1]!;
          if(a.at==="landing") place(p,prev,stations(run,prev).at(-1)!,prev.risers!,p.z0);
          continue;
        }
        const row=noses(run,p), z=Math.min(p.z0,p.z1), rise=slopeRise(p);
        if(a.at==="start") place(p,p,row[0]!,1,z);
        if(a.at==="end") place(p,p,row.at(-1)!,p.risers!,Math.max(p.z0,p.z1));
        if(a.at==="step") row.slice(0,-1).forEach((s,i)=>place(p,p,s,i+1,z+rise*(i+1)));
        if(a.at==="side") place(p,p,row[0]!,1,z+rise);
        if(a.at==="post" || a.at==="rail") for(const {s,i} of postStations(run,p))
          place(p,p,s,i+1,z+rise*(i+1)+(a.at==="rail"?rise/2+build!.rail!:0));
      }
      if(!count) fail("No matching stair part");
    }
  }
}
