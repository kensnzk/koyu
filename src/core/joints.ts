import { type Attachment, type Boundary, type Model, type Pt, type Space, SourceError, srcRef, areaPieces,
  compareCanonical, isOutside } from "./model.js";
import type { Form, FormBoundary } from "./derive.js";
import { formBodies, type FormBody } from "./bodies.js";
import { jointScope, resolveDetail, type FormDetail, type JointField, type JointTarget } from "./detail.js";
import { bounds, overlaps, pointIn, rectToPoly, splitByRegion } from "./poly.js";
import { plane } from "./plenum.js";
import { facePoint, openingPoint, partCells, projectStroke, requireMaterial, type PlanReplacement } from "./placements.js";
import type { SectionEntity, SectionReplacement } from "./section.js";
import { attachmentBasis } from "./row-fields.js";
import { EPS } from "./tolerance.js";

type Location={line:number;file?:string};
const location=(p:Location)=>srcRef(p.line,p.file);
const add=(p:Pt,n:Pt,d:number)=>({x:p.x+n.x*d,y:p.y+n.y*d});
const offset=(level:string,n:number)=>level+(n===0?"":n<0?String(n):"+"+n);
const distance=(p:Pt,q:Pt)=>Math.hypot(p.x-q.x,p.y-q.y);
type Decisions=Partial<Record<JointField,number>>;
type Target={of:FormBody["of"]; ref:string; kind?:string};
export interface JointInstance extends FormDetail {
  ref:string;
  room:string;
  level:string;
  boundaryRef:string;
  label:string;
  station:number;
  span:number;
  scope:Attachment["scope"];
  origin:Pt;
  inward:Pt;
  tangent:Pt;
  datum:number;
  hosts:Partial<Record<JointTarget,Target>>;
  values:Decisions;
  sources:Partial<Record<JointField,string>>;
  source:string;
}

function namedArea(s:Space,a:Pick<Attachment,"area"|"line">) {
  const areas=s.areas.filter(r=>r.attrs.name===a.area);
  if(areas.length!==1) throw new SourceError(a.line,"Select one named area "+a.area+" in "+s.path,s.file);
  return areas[0]!;
}

/** Resolve decisions on a private view. Serialization and semantic diff
 * continue to read only what the author declared. */
const resolved = new WeakSet<Model>();
export function jointModel(source:Model):Model {
  if(resolved.has(source)) return source;
  const placed=source.placements?.filter(p=>source.details?.get(p.detail)?.bindings.decisions)??[];
  if(!placed.length && !source.boundaries.some(b=>b.attachments)) return source;
  const m:Model={...source,spaces:new Map(source.spaces),
    levels:Object.fromEntries(Object.entries(source.levels).map(([k,v])=>[k,{...v}])),
    roofs:source.roofs?.map(r=>({...r})),
    boundaries:source.boundaries.map(b=>b.attachments ? {...b,limits:{...b.limits}} : b)};
  const owners=new Map<string,string>();
  type Binding=Pick<Attachment,"detail"|"room"|"area"|"roof"|"label"|"line"|"scope">;
  function apply(a:Binding,levelName:string,file?:string,b?:Boundary,i?:number) {
    const def=m.details?.get(a.detail);
    if(!def?.joint) throw new SourceError(a.line,"Unknown joint detail "+a.detail,file);
    if (a.scope === "local" && def.bindings.decisions)
      throw new SourceError(a.line,"A local detail cannot bind a dimension",file);
    const level=m.levels[levelName]!;
    const s=m.spaces.get(a.room);
    const room=s && {...s,attrs:{...s.attrs},areas:s.areas.map(q=>({...q,attrs:{...q.attrs}}))};
    if(room) m.spaces.set(room.path,room);
    const patch=a.area && room ? namedArea(room,a) : undefined;
    const roof=m.roofs?.find(r=>r.path===a.roof && r.level===levelName);
    if(a.roof && !roof) throw new SourceError(a.line,"No roof "+a.roof+" at "+levelName,file);
    for(const [key,n] of Object.entries(def.bindings.decisions??{})) {
      const line=def.rows.find(r=>r.tokens[0]==="bind" && r.tokens[1]===key)!.line;
      const target=key==="slab" ? level.name : key.startsWith("roof") ? a.roof :
        key==="floor" || key==="ceiling" ? [a.room,a.area] : i;
      const id=JSON.stringify([target,key]);
      const origin=srcRef(line,def.file)+" via "+a.label+" at "+srcRef(a.line,file);
      const conflict=(other:string):never=>{
        throw new SourceError(a.line,"Competing "+key+" decisions at "+origin+" and "+other,file);
      };
      if(owners.has(id)) conflict(owners.get(id)!);
      owners.set(id,origin);
      const invalid=(why:string):never=>{throw new SourceError(line,why+" on "+a.label,def.file)};
      if(["slab","ceiling","roofT","t"].includes(key) && !(n>0)) invalid("Expected positive "+key);
      if(key==="slab"){
        if(level.slab!=null) conflict(location(level));
        level.slab=n;
      }else if(key==="roof" || key==="roofT"){
        if(!roof) throw new SourceError(line,"A roof decision requires roof:/path",def.file);
        if(key==="roofT"){
          if(roof.thickness!=null) conflict(location(roof));
          roof.thickness=n;
        }else{
          if (roof.type !== "flat" || roof.surface || roof.faces.length) invalid("Bind the top of a flat roof");
          if(roof.eaveZ!=null) conflict(location(roof));
          roof.eaveZ=n;
        }
      }else if(key==="t"){
        if(!b) throw new SourceError(line,"Bind t on a boundary",def.file);
        if(b.t!=null) conflict(location(b));
        b.t=n;
      }else if(key==="top" || key==="bottom"){
        if(!b) throw new SourceError(line,"Bind wall limits on a boundary",def.file);
        if(b.limits?.[key]) conflict(srcRef(b.limits[key]!.line,file));
        (b.limits??={})[key]={height:offset(level.name,n),line};
      }else if(key==="floor" || key==="ceiling"){
        if(!s || !room) throw new SourceError(line,"Missing room for "+key,def.file);
        const attr=key+"-z";
        if(patch){
          if(key==="floor" && s.jointFloor)
            conflict(owners.get(JSON.stringify([[a.room,undefined],key]))??location(s.jointFloor));
          if(patch.attrs[attr]!=null) conflict(srcRef(patch.line,s.file));
          patch.attrs[attr]=offset(level.name,n);
        }else if(key==="ceiling"){
          if(s.attrs.h!=null || s.attrs.detail!=null || s.attrs[attr]!=null || s.attrs.ceiling===0 || s.profiles?.ceiling)
            conflict(location(s));
          room.attrs[attr]=offset(level.name,n);
        }else{
          if(s.profiles?.floor) conflict(srcRef(s.profiles.floor[0]!.line,s.file));
          const competing=s.areas.find(p=>p.attrs[attr]!=null);
          if(competing) {
            const name=competing.attrs.name;
            const owner=name==null ? undefined : owners.get(JSON.stringify([[a.room,name],key]));
            conflict(owner??srcRef(competing.line,s.file));
          }
          // A complete room includes every fitted strip, even beyond a curved
          // wall's chord. A synthetic area cannot know the later jamb stations.
          room.jointFloor={z:level.z+n,name:a.label,line:a.line,file:file};
        }
      }
    }
  }
  for(const [i,b] of m.boundaries.entries()) for(const a of b.attachments??[]) {
    const raw=source.spaces.get(a.room);
    if(!raw?.level || ![b.a,b.b].includes(a.room) || isOutside(raw))
      throw new SourceError(a.line,"Select an adjacent room on "+a.label,b.file);
    apply(a,raw.level,b.file,b,i);
    if(!b.limits?.bottom && !b.limits?.top) delete b.limits;
  }
  for(const p of placed) {
    const room=p.on && m.spaces.get(p.on);
    const roof=p.on && m.roofs?.find(r=>r.path===p.on);
    const basis=attachmentBasis(p.at);
    const level=basis==="host"||basis==="grid"||basis==="contact"
      ? (room && room.level || roof && roof.level) : p.at.split(",").at(-1);
    if(!level || !m.levels[level] || !(room && room.level===level || roof && roof.level===level))
      throw new SourceError(p.line,"Bind at the level of a room or roof without an offset",p.file);
    apply({detail:p.detail,label:p.path,line:p.line,scope:p.scope??"both",room:room?room.path:"",
      area:p.area,roof:roof?roof.path:undefined},level,p.file);
  }
  resolved.add(m);
  return m;
}

// A moving station can leave its datum footprint entirely. Intersect its
// trajectory with each face, using the face's own ring. The plane residual
// is linear between consecutive changes in wall direction.
function valuesAt(bodies:FormBody[],at:(z:number)=>Pt,datum:number,knots:number[]=[]) {
  let bottom=Infinity,top=-Infinity;
  let finish:FormBody|undefined;
  for (const b of bodies) for (const side of ["bottom","top"] as const) {
    const zs=b[side],ring=side==="top" ? b.cap??b.poly : b.poly;
    const hit=(z:number)=>{
      if(!pointIn(at(z),ring,1e-5)) return;
      if(side==="bottom") bottom=Math.min(bottom,z-datum);
      else if(z-datum>top){
        top=z-datum;
        if(b.of==="slab" && b.kind==="floor") finish=b;
      }
    };
    const lo=Math.min(...zs),hi=Math.max(...zs);
    if(lo===hi) { hit(lo); continue; }
    const face=plane(ring,zs);
    const bounds=[lo,...knots.filter(k=>k>lo && k<hi),hi];
    for(let i=1;i<bounds.length;i++) {
      const a=bounds[i-1]!,c=bounds[i]!;
      const l=face.at(at(a))-a,r=face.at(at(c))-c;
      if(Math.abs(l)<1e-7) hit(a);
      if(Math.abs(r)<1e-7) hit(c);
      if(l*r<0) hit(a+(c-a)*l/(l-r));
    }
  }
  // An inclined wall can end at the floor finish. Its extension below
  // the floor can miss the slab even when the cut has a vertical edge.
  if(finish && !Number.isFinite(bottom)){
    const p=at(top+datum);
    if(pointIn(p,finish.poly,1e-5)) bottom=plane(finish.poly,finish.bottom).at(p)-datum;
  }
  if(Number.isFinite(bottom) && Number.isFinite(top)) return {bottom,top};
}
function segmentAt(f:Form,b:FormBoundary,at:number,z:number) {
  const s=b.segment;
  const trace=f.storeys?.traces.find(q=>q.ref===b.ref);
  const len=trace?.len??Math.hypot(s.x2-s.x1,s.y2-s.y1);
  const station=at*len;
  const xy=(d:number)=>trace ? openingPoint(trace,d,z,0) :
    {x:s.x1+(s.x2-s.x1)*d/len,y:s.y1+(s.y2-s.y1)*d/len};
  const a=xy(Math.max(0,station-0.1)),c=xy(Math.min(len,station+0.1));
  const tangent={x:(c.x-a.x)/distance(a,c),y:(c.y-a.y)/distance(a,c)};
  return {origin:xy(station),tangent,station,trace};
}

export function resolveJoints(m:Model,f:Form,raw:Boundary[]){
  if(!raw.some(b=>b.attachments)) return;
  const bodies=formBodies(f);
  const all:JointInstance[]=[];
  for(const [index,b] of raw.entries()) for(const a of [...b.attachments??[]].sort((x,y)=>compareCanonical(x.label,y.label))){
    const source=srcRef(a.line,b.file);
    const fail=(message:string):never=>{throw new SourceError(a.line,a.label+" "+message,b.file)};
    const hosts=f.boundaries.filter(q=>q.boundary===index && (!a.edge || a.edge===q.segment.edgeOfA));
    if(hosts.length!==1 || !hosts[0]!.material) fail("needs a single wall segment");
    const wall=hosts[0]!, material=wall.material!, level=wall.level!, datum=m.levels[level]!.z;
    const ref=wall.ref+"#"+a.label;
    if(all.some(q=>q.ref===ref)) fail("is duplicated on "+wall.ref);
    const {origin,tangent,station,trace}=segmentAt(f,wall,a.at,datum);
    const room=m.spaces.get(a.room)!;
    const left={x:-tangent.y,y:tangent.x};
    const mid=add(origin,tangent,a.at===0 ? 1 : a.at===1 ? -1 : 0);
    const outline=f.spaces.find(q=>q.path===a.room)!.outline;
    const within=(p:Pt)=>outline.some(poly=>pointIn(p,poly,1e-5));
    const inward=within(add(mid,left,1)) ? left : {x:-left.x,y:-left.y};
    const probe=add(mid,inward,1);
    if(!within(probe)) fail("misses the adjacent room");
    if(a.area && !areaPieces(m,namedArea(room,a)).some(r=>pointIn(probe,r)))
      fail("misses area "+a.area);
    const knots=trace?.rows?.slice(1,-1).map(r=>r.z);
    const follow=(p:Pt)=>(z:number)=>{
      if(!trace || (!trace.rows && !trace.drift.x && !trace.drift.y)) return p;
      const q=openingPoint(trace,station,z,0);
      return {x:q.x+(p.x-origin.x), y:q.y+(p.y-origin.y)};
    };
    const roomParts=bodies.filter(q=>q.of==="slab" && q.ref===a.room);
    const surface=(kind:string)=>valuesAt(roomParts.filter(q=>q.kind===kind),follow(probe),datum,knots);
    const floor=surface("floor"),raised=surface("platform"),ceiling=surface("ceiling");
    const wallPart=valuesAt(bodies.filter(q=>q.of==="boundary" && q.ref===wall.ref),follow(mid),datum,knots);
    const v:Decisions={t:material.t,half:material.t/2,bottom:material.z0-datum,
      top:wallPart?.top??material.z1-datum};
    const targets:JointInstance["hosts"]={wall:{of:"boundary",ref:wall.ref}};
    if(floor){
      v.floor=raised?.top??floor.top;
      v.slab=m.levels[level]!.slab;
      v.floorBase=floor.bottom;
      targets.floor={of:"slab",kind:"floor",ref:a.room};
    }
    if(ceiling){
      v.ceiling=ceiling.bottom; v.ceilingTop=ceiling.top;
      targets.ceiling={of:"slab",kind:"ceiling",ref:a.room};
    }
    if(a.roof){
      const panels=bodies.filter(q=>q.of==="roof" && q.ref===a.roof);
      const roof=valuesAt(panels,()=>origin,datum)??fail("misses roof "+a.roof);
      v.roof=roof.top; v.roofBase=roof.bottom; v.roofT=roof.top-roof.bottom;
      const chord=(p:Pt)=>(p.x-origin.x)*tangent.x+(p.y-origin.y)*tangent.y;
      const hits=panels.flatMap(q=>q.poly.flatMap((p,i)=>{
        const r=q.poly[(i+1)%q.poly.length]!, u=chord(p), w=chord(r);
        if(u*w>0 || u===w) return [];
        const t=u/(u-w);
        return [(p.x+t*(r.x-p.x)-origin.x)*inward.x+(p.y+t*(r.y-p.y)-origin.y)*inward.y];
      }));
      if(hits.length) v.eave=Math.min(...hits);
      targets.roof={of:"roof",ref:a.roof};
    }
    if(a.corner){
      const other=f.boundaries.filter(q=>q!==wall && q.material && [q.a,q.b].includes(a.room) &&
        q.segment.edgeOfA===a.corner && [0,1].some(t=>distance(segmentAt(f,q,t,datum).origin,origin)<EPS));
      if(other.length!==1) fail("needs a unique meeting wall at the endpoint");
      v.returnT=other[0]!.material!.t;
      targets.return={of:"boundary",ref:other[0]!.ref};
    }
    if(a.member){
      const member=bodies.filter(q=>q.ref===a.member && (q.of==="beam" || q.of==="column") && q.level===level);
      if(!member.length || !member.some(q=>pointIn(origin,q.poly))) fail("misses member "+a.member);
      const range=(dir:Pt)=>{
        const coords=member.flatMap(q=>q.poly.map(p=>p.x*dir.x+p.y*dir.y));
        return Math.max(...coords)-Math.min(...coords);
      };
      v.memberWidth=range(tangent); v.memberDepth=range(inward);
      v.memberTop=Math.max(...member.flatMap(q=>q.top))-datum;
      v.memberBase=Math.min(...member.flatMap(q=>q.bottom))-datum;
      targets.member={of:member[0]!.of,ref:a.member};
    }
    const def=m.details!.get(a.detail)!;
    let d:FormDetail;
    try {d=resolveDetail(def,{thickness:material.t,scope:"both",values:v});}
    catch(e){
      if(e instanceof SourceError) throw new SourceError(e.line,e.raw+" at "+source+" on "+ref,e.file);
      throw e;
    }
    for(const w of d.windows??[]){
      if(!targets[w.target]) fail("has no "+w.target+" for replacement");
    }
    const scope = jointScope(d, a.scope, fail);
    const sources=Object.fromEntries(def.rows.filter(r=>r.tokens[0]==="bind").map(r=>[r.tokens[1],srcRef(r.line,def.file)]));
    all.push(Object.defineProperties({...d,ref,level,datum,label:a.label,boundaryRef:wall.ref,room:a.room,values:v,
      origin,inward,tangent,station,span:a.span,scope,hosts:targets}, {sources:{value:sources},source:{value:source}}) as JointInstance);
  }
  f.joints=all;
}

export type Claim={ref:string;clip:Pt[][];target:Target;source:string};
export function claim(used:Claim[],next:Claim) {
  for(const old of used) {
    if(old.target.ref!==next.target.ref || old.target.of!==next.target.of || old.target.kind!==next.target.kind) continue;
    if(overlaps(old.clip,next.clip)) throw Error("Overlapping replacements of "+next.target.ref+" by "+
      old.ref+" at "+old.source+" and "+next.ref+" at "+next.source);
  }
  used.push(next);
}

type Selection={target:JointTarget; removed:Pt[][]};
type CutPart={owner:string; points:Pt[]; box:ReturnType<typeof bounds>; cells?:Pt[][]};

// Windows claim existing geometry. Independently compare the material
// drawn in the same cut, including additive details.
function claimParts(used:CutPart[], d:JointInstance, paths:PlanReplacement["paths"], view:"plan"|"section",
    trace:NonNullable<Form["storeys"]>["traces"][number] | undefined, selections:Selection[]) {
  // A straight, affine placement preserves the local checks. A curved or
  // changing trace can fold even a single simple part over itself.
  const recheck=!!(trace?.curve || trace?.rows);
  const cells=(part:CutPart)=>part.cells??=partCells(part.owner,part.points,msg=>{throw Error(msg)});
  const first=used.length;
  const parts:CutPart[]=[];
  for(const {kind,id,points} of paths) {
    if(kind!=="part") continue;
    const box=bounds(points);
    const next:CutPart={owner:d.ref+"."+id+" at "+d.source,points,box};
    if(recheck) cells(next);
    for(const old of used) {
      const b=old.box;
      if(b.x2<=box.x1 || box.x2<=b.x1 || b.y2<=box.y1 || box.y2<=b.y1) continue;
      if(overlaps(cells(old),cells(next)))
        throw Error("Intersecting parts "+old.owner+" and "+next.owner+" in "+view);
    }
    if(recheck) used.push(next);
    else parts.push(next);
  }
  used.push(...parts);
  if (selections.length) {
    const material = used.slice(first).flatMap(cells);
    for (const c of selections) requireMaterial(d.ref+" at "+d.source, view, c.target, c.removed, material);
  }
}

const matches=(e:{of:string;ref:string;kind?:string},t:Target)=>
  e.ref===t.ref && e.of===t.of && (!t.kind || t.kind===e.kind || (t.kind==="floor"&&e.kind==="platform"));
type Window=NonNullable<FormDetail["windows"]>[number];
const box=(w:Window)=>bounds([w.a,w.b]);

export function applyJointPlans(f:Form) {
  if(!f.joints?.length) return;
  for(const plan of f.plans) {
    const parts:CutPart[]=[];
    const used:Claim[]=(plan.replacements??[]).map(r=>({...r,target:{of:"boundary",ref:r.boundaryRef},source:f.detailInstances?.find(d=>d.ref===r.ref)?.source??r.detail}));
    for(const d of f.joints) {
      if(d.level!==plan.level || d.scope==="section" || d.scope==="local") continue;
      const paths=d.shapes.filter((s):s is SectionReplacement["paths"][number]=>s.view==="plan" && "segments" in s);
      const windows=d.windows?.filter(w=>w.view==="plan")??[];
      if(!paths.length && !windows.length) continue;
      const trace=f.storeys?.traces.find(t=>t.ref===d.boundaryRef);
      const steps=trace?.distances.map(x=>x-d.station)??[];
      const map=(p:Pt)=>{
        if(!trace) return add(add(d.origin,d.tangent,p.x),d.inward,p.y);
        const x=Math.min(trace.len,Math.max(0,d.station+p.x));
        const sign=d.tangent.x*d.inward.y-d.tangent.y*d.inward.x;
        return add(openingPoint(trace,x,plan.cutZ,sign*p.y),d.tangent,d.station+p.x-x);
      };
      const clip:Pt[][]=[];
      const selections:Selection[]=[];
      let entities=plan.entities;
      for(const w of windows) {
        const target=d.hosts[w.target]!;
        const {x1,x2,y1,y2}=box(w);
        const stops=[x1,...steps.filter(x=>x>x1+1e-6&&x<x2-1e-6),x2];
        const cells=stops.slice(1).map((x,i)=>{
          const q=rectToPoly({x1:stops[i]!,x2:x,y1,y2}).map(map);
          return d.inward.y*d.tangent.x-d.inward.x*d.tangent.y<0?q.reverse():q;
        });
        claim(used,{ref:d.ref,clip:cells,target,source:d.source});
        const removed:Pt[][]=[];
        entities=entities.flatMap(e=>{
          if(!e.polygon || e.class!=="cut" || !matches(e,target)) return [e];
          const {inside,outside}=splitByRegion(e.polygon,cells);
          if(!inside.length) return [e];
          removed.push(...inside);
          return outside.map(polygon=>({...e,polygon,lines:undefined}));
        });
        if(!removed.length) throw Error(d.ref+" at "+d.source+" misses "+w.target+" in plan");
        selections.push({target:w.target,removed});
        clip.push(...cells);
      }
      const replacement:PlanReplacement={ref:d.ref,detail:d.name,boundaryRef:d.boundaryRef,
        clip,fullPaths:true,paths:paths.map(q=>projectStroke(q,map)),joint:true};
      claimParts(parts,d,replacement.paths,"plan",trace,selections);
      plan.entities=entities;
      (plan.replacements??=[]).push(replacement);
    }
  }
}

type Frame={u:(p:Pt)=>number;behind:(p:Pt)=>number};
type Trace = NonNullable<Form["storeys"]>["traces"][number];

// The span selects the axis crossing at the datum. A point away from the
// axis can meet the same cut on a neighbouring segment outside that span.
// Follow this crossing through each linear change of height and then offset.
export function fittedCrossing(trace:Trace, frame:Frame, d:JointInstance) {
  const sign = Math.sign(d.tangent.x*d.inward.y - d.tangent.y*d.inward.x);
  const axis = (i:number) => facePoint(trace,i,d.datum,0);
  const ambiguous = ():never => { throw Error("Ambiguous section through "+d.ref+" at "+d.source); };
  let start = 0, direction = 0, station = 0;
  for(let i=1; i<trace.line.length; i++) {
    const lo=trace.distances[i-1]!, hi=trace.distances[i]!;
    if(hi < d.station-d.span/2-1e-5 || lo > d.station+d.span/2+1e-5) continue;
    const a=frame.behind(axis(i-1)), b=frame.behind(axis(i));
    if(Math.abs(a-b)<1e-8) {
      if(Math.abs(a)<1e-8) ambiguous();
      continue;
    }
    const t=a/(a-b), s=lo+t*(hi-lo);
    if(t< -1e-8 || t>1+1e-8 || Math.abs(s-d.station)>d.span/2+1e-5) continue;
    // Adjacent segments can share the same transverse crossing at a vertex.
    if(start && (Math.abs(station-s)>1e-5 || direction!==Math.sign(b-a))) ambiguous();
    start=i;
    station=s;
    direction=Math.sign(b-a);
  }
  if(!start) return;
  return (z:number,offset:number) => {
    let i=start, from=axis;
    // The signed distances of each endpoint change linearly. When one
    // reaches the plane, only the neighbouring segment can continue it.
    function follow(to:(k:number)=>Pt) {
      let time=0;
      while(i>0 && i<trace.line.length) {
        const left=direction*frame.behind(to(i-1)), right=direction*frame.behind(to(i));
        const a=direction*frame.behind(from(i-1)), b=direction*frame.behind(from(i));
        const l=a+(left-a)*time, r=b+(right-b)*time;
        if(l>1e-8 || r< -1e-8) return false;
        if(Math.abs(r-l)<1e-8) ambiguous();
        if(left<=1e-8 && right>=-1e-8) {
          if(Math.abs(right-left)<1e-8) ambiguous();
          from=to;
          return true;
        }
        const before=left>1e-8 ? a/(a-left) : Infinity;
        const after=right< -1e-8 ? b/(b-right) : Infinity;
        if(Math.abs(before-after)<1e-10) ambiguous();
        time=Math.min(before,after);
        i+=before<after ? -1 : 1;
      }
      return false;
    }
    for(const row of trace.rows ?? []) {
      if(row.z>d.datum && row.z<z && !follow(k=>facePoint(trace,k,row.z,0))) return;
    }
    if(z!==d.datum && !follow(k=>facePoint(trace,k,z,0))) return;
    if(offset!==0 && !follow(k=>facePoint(trace,k,z,sign*offset))) return;
    const a=from(i-1), b=from(i), x=frame.behind(a), y=frame.behind(b);
    return frame.u(a)+(frame.u(b)-frame.u(a))*x/(x-y);
  };
}

export function applyJointSections(f:Form,frame:Frame,entities:SectionEntity[],replacements:SectionReplacement[],used:Claim[]){
  const parts:CutPart[]=[];
  for(const d of f.joints??[]){
    if(d.scope==="plan" || d.scope==="local") continue;
    const paths=d.shapes.filter((s):s is SectionReplacement["paths"][number]=>s.view==="section" && "segments" in s);
    const windows=d.windows?.filter(w=>w.view==="section")??[];
    if(!paths.length && !windows.length) continue;
    const delta=frame.behind(d.origin);
    const dot=frame.behind(add(d.origin,d.tangent,1))-delta;
    const trace=f.storeys?.traces.find(q=>q.ref===d.boundaryRef);
    const cross=trace ? fittedCrossing(trace,frame,d) : (z:number,offset:number)=>{
      if(Math.abs(dot)<1e-7 || Math.abs(delta/dot)>d.span/2+1e-5) return;
      const p=add(d.origin,d.tangent,-delta/dot), u=frame.u(p);
      return u+offset/(frame.u(add(p,d.inward,1))-u);
    };
    if(!cross) continue;
    const centre=cross(d.datum,0);
    if(centre==null) continue;
    // At an end of the nosing a taper may only touch the plane. Keep a
    // widening tread if its interior crosses the plane beyond that end.
    if(d.hosts.stair && Math.abs(Math.abs(delta/dot)-d.span/2)<=1e-5) {
      const run=f.runs.find(r=>r.path===d.room);
      const tread=run?.solids.filter(s=>s.component==="stair" && s.step===d.values.step &&
        Math.abs(s.z1-d.datum)<1e-6 && s.part && d.ref.endsWith("."+s.part+"."+s.step));
      if(tread?.length) {
        const depths=tread.flatMap(s=>(s.outline??rectToPoly(s.rect)).map(frame.behind));
        if(!depths.some(v=>v< -1e-7) || !depths.some(v=>v>1e-7)) continue;
      }
    }
    const transform=(q:Pt)=>{
      const y=d.datum+q.y,x=cross(y,q.x);
      if(x==null) throw Error("Missing section crossing for "+d.ref+" at "+d.source);
      return {x,y};
    };
    const across=transform({x:1,y:0}).x-centre;
    const heights=(trace?.rows??[]).map(r=>r.z-d.datum);
    const projected=paths.map(q=>projectStroke(q,transform,heights));
    const points:Pt[]=[];
    const selections:Selection[]=[];
    for(const w of windows) {
      const target=d.hosts[w.target]!;
      const {x1,x2,y1,y2}=box(w);
      const cuts=[y1,...heights.filter(y=>y>y1 && y<y2),y2];
      const rings=cuts.slice(1).map((y,i)=>{
        const ring=rectToPoly({x1,x2,y1:cuts[i]!,y2:y}).map(transform);
        return across<0 ? ring.reverse() : ring;
      });
      claim(used,{ref:d.ref,source:d.source,target,clip:rings});
      points.push(...rings.flat());
      const removed:Pt[][]=[];
      entities=entities.flatMap(e=>{
        if(e.class!=="cut" || !matches(e,target) || e.polygon.length<3) return [e];
        const poly=e.polygon.map(v=>({x:v.u,y:v.z}));
        const {inside,outside}=splitByRegion(poly,rings);
        if(!inside.length) return [e];
        removed.push(...inside);
        return outside.map(piece=>({...e,polygon:piece.map(v=>({u:v.x,z:v.y}))}));
      });
      if(!removed.length) throw Error(d.ref+" at "+d.source+" misses "+w.target+" in section");
      selections.push({target:w.target,removed});
    }
    claimParts(parts,d,projected,"section",trace,selections);
    const {x1,x2,y1,y2}=bounds(points.length?points:projected.flatMap(s=>s.points));
    replacements.push({ref:d.ref,detail:d.name,boundaryRef:d.boundaryRef,centre,across,floor:d.datum,
      clip:{left:x1,right:x2,bottom:y1,top:y2},fullPaths:true,paths,projected:trace || d.hosts.stair ? projected : undefined,joint:true});
  }
  return entities;
}
