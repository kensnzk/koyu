import { hostPoint } from "./row-fields.js";
import { spline } from "./spline.js";
import { areaOutline, areaPieces, compareCanonical, gridPoint, gridRangeOutline, memberFrame, levelPoint, SourceError, srcRef, type Area, type Model, type Placement, type Pt } from "./model.js";
import { formBodies, type FormBody } from "./bodies.js";
import type { Form } from "./derive.js";
import { jointScope, resolveDetail, type DetailHost } from "./detail.js";
import type { JointInstance } from "./joints.js";
import { bounds, pointIn } from "./poly.js";
import { projectStroke } from "./placements.js";
import { plane } from "./plenum.js";

export function jointMarks(d:JointInstance, view:"plan"|"elevation", map?:(p:Pt)=>Pt) {
  if(d.scope==="local" || (view==="plan" && d.scope==="section")) return [];
  const project=map??((p:Pt)=>({
    x:d.origin.x+d.tangent.x*p.x+d.inward.x*p.y,
    y:d.origin.y+d.tangent.y*p.x+d.inward.y*p.y,
  }));
  return d.shapes.flatMap(s=>s.view===view && "segments" in s?[projectStroke(s,project)]:[]);
}

function extent(rings:Pt[][], axis:Pt) {
  let lo=Infinity, hi=-Infinity;
  for(const ring of rings) for(const p of ring) {
    const u=p.x*axis.x+p.y*axis.y;
    lo=Math.min(lo,u);
    hi=Math.max(hi,u);
  }
  return hi-lo;
}

type HostFrame={ origin:Pt; axis:Pt; level:string };
const east={x:1,y:0};

// Use the declared axes. Reordering the fitted triangles or cutting a hole
// must not change the origin, direction or handedness of the placement.
function hostFrame(m:Model,f:Form,a:Placement,area:Area|undefined,fail:(message:string)=>never):HostFrame {
  const on=a.on!;
  const space=m.spaces.get(on),column=f.columns.find(c=>c.ref===on);
  const beam=m.beams?.find(b=>b.path===on),foundation=m.foundations?.find(b=>b.path===on);
  const member=beam??foundation;
  const roof=m.roofs?.find(r=>r.path===on);
  if([space,column,beam,foundation,roof].filter(Boolean).length!==1) fail("needs one host frame for "+on);
  function edge(level:string,points:Pt[]) {
    const [p,q]=points;
    if(!p || !q) return fail("needs a host axis");
    const dx=q.x-p.x,dy=q.y-p.y,len=Math.hypot(dx,dy);
    if(!len) return fail("has a zero length host axis");
    return {level,origin:p,axis:{x:dx/len,y:dy/len}};
  }
  const point=(ref:string)=>gridPoint(m,ref.split(",").slice(0,2).join(","),a.line);
  if(column) return {level:column.level,origin:{x:column.x,y:column.y},axis:column.basis?.[0]??east};
  if(member) {
    if("from" in member) return edge(member.level,[point(member.from),point(member.to)]);
    if("at" in member) return {level:member.level,origin:point(member.at),
      axis:memberFrame(m,member.at,member.frame)?.basis[0]??east};
    return edge(member.level,member.outline.slice(0,2).map(point));
  }
  if(roof) {
    const refs=roof.outline??roof.surface?.[0]??roof.faces[0];
    if(!refs) return fail("needs an explicit roof outline or face for local coordinates");
    return edge(roof.level,refs.slice(0,2).map(point));
  }
  if(!space?.level) return fail("needs a level on "+on);
  if(area) {
    const item=!a.face && f.components?.find(c=>c.space===on && c.area===a.area);
    if(item) {
      const r=item.rotation*Math.PI/180;
      return {level:item.level,origin:item.centre,axis:{x:Math.cos(r),y:Math.sin(r)}};
    }
    return edge(space.level,areaOutline(m,area));
  }
  if(space.cell) return edge(space.level,space.cell.outline);
  if(!space.rects.length) return fail("needs a room footprint");
  const range=bounds(space.rects.flatMap(r=>[{x:r.x1,y:r.y1},{x:r.x2,y:r.y2}]));
  return edge(space.level,gridRangeOutline(m,range));
}

// A path supplies a tangent at each station. A closed perimeter has
// one copy of its seam. Each instance keeps a local, rigid frame.
function stations(m:Model,a:Placement,area:Area|undefined,frame:HostFrame|undefined,fail:(message:string)=>never) {
  const ref=a.at.slice(0,a.at.lastIndexOf(","));
  const count=a.count??1;
  const angle=Number(a.angle??0)*Math.PI/180;
  const c=Math.cos(angle),s=Math.sin(angle);
  if(ref.startsWith("/") || !ref.includes(",")) {
    const name=ref.split(",")[0]!;
    const fraction=Number(ref.split(",").at(-1));
    const route=ref.startsWith("/") ? m.paths?.find(p=>p.path===name)??fail("unknown path "+name) : undefined;
    const curve=route && spline(m,route);
    const ring=curve?[]:areaOutline(m,area??fail("missing area outline"));
    const edges=ring.map((p,i)=>{
      const q=ring[(i+1)%ring.length]!,x=q.x-p.x,y=q.y-p.y;
      return {p,x,y,length:Math.hypot(x,y)};
    }).filter(e=>e.length>1e-7);
    const length=curve?.length??edges.reduce((n,e)=>n+e.length,0);
    if(length<1e-6) fail("empty perimeter");
    const closed=!curve || Math.hypot(curve.samples[0]!.x-curve.samples.at(-1)!.x,curve.samples[0]!.y-curve.samples.at(-1)!.y)<1e-6;
    if(!closed && count>1 && fraction===1) fail("repeated stations need a remaining interval");
    const point=(d:number)=>{
      if(curve) return curve.byDistance(d);
      for(const e of edges) {
        if(d<e.length) return {x:e.p.x+e.x*d/e.length,y:e.p.y+e.y*d/e.length,nx:-e.y/e.length,ny:e.x/e.length};
        d-=e.length;
      }
      return { ...edges[0]!.p, nx:-edges[0]!.y/edges[0]!.length,ny:edges[0]!.x/edges[0]!.length };
    };
    return Array.from({length:count},(_,i)=>{
      const t=closed?(fraction+i/count)%1:count===1?fraction:fraction+(1-fraction)*i/(count-1);
      const station=t*length, {x,y,nx,ny}=point(station),norm=Math.hypot(nx,ny);
      return {origin:{x,y},station,tangent:{x:(ny*c+nx*s)/norm,y:(ny*s-nx*c)/norm},span:a.span??1};
    });
  }
  const axis=frame?.axis??east;
  const point=(token:string)=>{
    if(!frame) return gridPoint(m,token,a.line);
    const [u,v]=token.split(",").map(Number) as [number,number];
    return {x:frame.origin.x+axis.x*u-axis.y*v,y:frame.origin.y+axis.y*u+axis.x*v};
  };
  const start=point(ref),end=a.to && point(a.to);
  const length=end?Math.hypot(end.x-start.x,end.y-start.y):0;
  if(end && length<1e-6) fail("needs distinct endpoints");
  const tangent=end?{x:(end.x-start.x)/length,y:(end.y-start.y)/length}:{x:axis.x*c-axis.y*s,y:axis.y*c+axis.x*s};
  const span=a.span??(end&&!a.count?length:1);
  return Array.from({length:count},(_,i)=>{
    const station=length*(count===1 ? .5:i/(count-1));
    return {station,span,tangent,origin:{x:start.x+tangent.x*station,y:start.y+tangent.y*station}};
  });
}

// The model identifies the receiving geometry. Body fragments and sampled
// surface heights belong to Form only, including after a grid or level edit.
export function placeDetails(model:Model,form:Form) {
  if(!model.placements?.length) return;
  const bodies=new Map<string,FormBody[]>();
  for(const b of formBodies(form)) {
    const group=bodies.get(b.ref)??[];
    group.push(b);
    bodies.set(b.ref,group);
  }
  for(const a of [...model.placements].sort((a,b)=>compareCanonical(a.path,b.path))) {
    const fail=(reason:string):never=>{throw new SourceError(a.line,a.path+" "+reason,a.file)};
    const def=model.details?.get(a.detail)??fail("unknown detail "+a.detail);
    if((!def.joint && def.needsHost) || def.bindings.opening || def.bindings.ceiling!==undefined || def.readsOpening)
      fail("requires a standalone part or a joint");
    const last=a.at.lastIndexOf(","), height=a.at.slice(last+1);
    const room=a.on && model.spaces.get(a.on);
    const areas=room && a.area ? room.areas.filter(r=>r.attrs.name===a.area) : [];
    if(a.area && areas.length!==1) fail("needs one named area on "+a.on);
    const frame=hostPoint(a.at)?hostFrame(model,form,a,areas[0],fail):undefined;
    const level=frame?.level??height.split(/[+-]/)[0]!;
    const levelZ=model.levels[level]!.z;
    const base=frame?levelZ:levelPoint(model,height,a.line);
    const component=a.area && form.components?.find(c=>c.space===a.on && c.area===a.area);
    const candidates=(bodies.get(a.on??"")??[]).filter(b=>b.of!=="space" &&
      (b.level===level || (!b.level && room && room.level===level)) &&
      (a.face? b.kind===a.face || b.of===a.face : !room || (b.of==="slab" && (b.kind==="floor"||b.kind==="platform"))));
    for(const [i,{origin,tangent,span,station}] of stations(model,a,areas[0],frame,fail).entries()) {
      let datum=frame?base+Number(height):base;
      const inward={x:-tangent.y,y:tangent.x};
      if(areas.length && !areaPieces(model,areas[0]!).some(p=>pointIn(origin,p))) fail("misses area "+a.area);
      const values:NonNullable<DetailHost["values"]>={};
      const hosts:JointInstance["hosts"]={};
      if(component && !a.face) {
        if(component.level!==level || !pointIn(origin,component.footprint)) fail("misses component "+a.area);
        values.memberWidth=extent([component.footprint],tangent);
        values.memberDepth=extent([component.footprint],inward);
      } else if(a.on) {
        const hits=candidates.filter(b=>pointIn(origin,b.poly,1e-5));
        if(!hits.length) fail("misses "+a.on+" at station "+station);
        const first=hits[0]!;
        const surface=(b:FormBody)=>[plane(b.poly,b.bottom).at(origin),plane(b.cap??b.poly,b.top).at(origin)] as const;
        const [bottom,top]=surface(first);
        for(const hit of hits.slice(1)) {
          const [lo,hi]=surface(hit);
          if(hit.of!==first.of || hit.kind!==first.kind || Math.abs(bottom-lo)>.001 || Math.abs(top-hi)>.001)
            fail("has an ambiguous host at "+a.at);
        }
        if(frame) {
          const underside=first.kind==="ceiling" || first.of==="beam" || first.of==="column" || first.of==="foundation";
          datum=(underside?bottom:top)+Number(height);
        }
        const rings=candidates.filter(b=>b.of===first.of && b.kind===first.kind).map(b=>b.poly);
        const target={of:first.of,ref:first.ref,kind:first.kind};
        hosts.member=target;
        values.memberWidth=extent(rings,tangent);
        values.memberDepth=extent(rings,inward);
        values.memberTop=top-datum;
        values.memberBase=bottom-datum;
        if(first.of==="slab" && (first.kind==="floor"||first.kind==="platform")){
          hosts.floor=target;
          values.floor=top-datum;values.floorBase=bottom-datum;values.slab=model.levels[level]!.slab??top-bottom;
        } else if(first.of==="slab" && first.kind==="ceiling"){
          hosts.ceiling=target;
          values.ceiling=bottom-datum;values.ceilingTop=top-datum;
        } else if(first.of==="roof" || first.kind==="roof"){
          hosts.roof=target;
          values.roof=top-datum;values.roofBase=bottom-datum;values.roofT=top-bottom;
        }
      }
      const ref="#"+a.path+(a.count?"."+(i+1):"");
      const source=srcRef(a.line,a.file);
      let d;
      try {d=resolveDetail(def,{values,datumOffset:datum-levelZ,scope:"both",thickness:0});}
      catch(e) {
        if(e instanceof SourceError) throw new SourceError(e.line,e.raw+" on "+ref+" at "+source,e.file);
        throw e;
      }
      const scope=jointScope(d,a.scope,fail);
      for(const w of d.windows??[]){
        if(!hosts[w.target])fail("has no "+w.target+" for replacement");
        if(scope!=="both" && scope!==w.view)fail("excludes a replacement in "+w.view);
      }
      const joint={...d,ref,label:a.path,level,origin,datum,tangent,inward,station,span,scope,
        room:a.on??"",boundaryRef:ref,hosts,values};
      const sources=Object.fromEntries(def.rows.filter(r=>r.tokens[0]==="bind").map(r=>[r.tokens[1],srcRef(r.line,def.file)]));
      (form.joints??=[]).push(Object.defineProperties(joint,{source:{value:source},sources:{value:sources}}) as JointInstance);
    }
  }
}
