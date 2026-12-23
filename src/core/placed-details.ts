import { attachmentBasis } from "./row-fields.js";
import { contours } from "./contours.js";
import { sharedEdges, mergeCollinear } from "./graph.js";
import { EPS, PARALLEL_EPS } from "./tolerance.js";
import { spline } from "./spline.js";
import { areaOutline, areaPieces, compareCanonical, frameGridRef, gridPoint, gridRangeOutline, memberFrame, levelPoint, SourceError, srcRef, type Area, type Model, type Placement, type Pt } from "./model.js";
import { formBodies, type FormBody } from "./bodies.js";
import type { Form } from "./derive.js";
import { jointScope, resolveDetail, type DetailHost } from "./detail.js";
import type { JointInstance } from "./joints.js";
import { bounds, pointIn, signedArea } from "./poly.js";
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

type HostFrame={ origin:Pt; axis:Pt; level:string; anchor?:"centre"|"axis" };
// A shared edge supplies its own axis. Resolve the room axes only for
// local coordinates or a point contact oriented by the first room.
type Host = HostFrame | {level:string; anchor:"room"; local:()=>HostFrame};
const localFrame=(host:Host)=>host.anchor==="room" ? host.local() : host;
type Fail=(message:string)=>never;
const east={x:1,y:0};

// Use the declared axes. Reordering the fitted triangles or cutting a hole
// must not change the origin, direction or handedness of the placement.
function hostFrame(m:Model,f:Form,a:Placement,area:Area|undefined,fail:(message:string)=>never):Host {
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
  if(column) return {anchor:"centre",level:column.level,origin:{x:column.x,y:column.y},axis:column.basis?.[0]??east};
  if(member) {
    if("from" in member) return {anchor:"axis",...edge(member.level,[point(member.from),point(member.to)])};
    if("at" in member) return {anchor:"centre",level:member.level,origin:point(member.at),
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
  const level=space.level;
  return {level,anchor:"room",local:()=>{
    const frames=new Set(space.grids.map(g=>frameGridRef(m,g.xa)?.frame));
    if(frames.size>1) return fail("needs one grid frame for local room coordinates on "+on);
    const range=bounds(space.rects.flatMap(r=>[{x:r.x1,y:r.y1},{x:r.x2,y:r.y2}]));
    return edge(level,gridRangeOutline(m,range,frames.values().next().value));
  }};
}

function displacement(a:Placement):[number,number] {
  return a.offset ? a.offset.split(",").map(Number) as [number,number] : [0,0];
}

function offset(p:Pt,u:Pt,x:number,y:number):Pt {
  return {x:p.x+u.x*x-u.y*y,y:p.y+u.y*x+u.x*y};
}

function surface(b:FormBody,p:Pt) {
  return [plane(b.poly,b.bottom).at(p),plane(b.cap??b.poly,b.top).at(p)] as const;
}

function outline(parts:FormBody[]) {
  const rings=parts.map(b=>signedArea(b.poly)<0?[...b.poly].reverse():b.poly);
  return contours(rings)??rings;
}

// A plan crossing alone is insufficient. Check both heights at the
// selected station on the seam before moving the profile off it.
function contactFrame(a:Placement,host:Host,peer:Host,parts:FormBody[],others:FormBody[],fail:Fail):HostFrame {
  let axis:Pt,origin:Pt;
  let [shift,left]=displacement(a);
  if(!parts.length || !others.length) return fail("missing contact surface for "+a.at);
  if(host.anchor==="centre" || peer.anchor==="centre") {
    const first=localFrame(host);
    axis=first.axis;
    origin=peer.anchor==="centre"?peer.origin:first.origin;
    for(const frame of [first,peer]) {
      if(frame.anchor==="room") continue;
      const dx=origin.x-frame.origin.x,dy=origin.y-frame.origin.y;
      if(frame.anchor==="axis" && Math.abs(dx*frame.axis.y-dy*frame.axis.x)>EPS)
        fail("centre misses the axis at "+a.at);
      if(frame.anchor==="centre" && Math.hypot(dx,dy)>EPS) fail("centres differ at "+a.at);
    }
  } else if(host.anchor==="axis" && peer.anchor==="axis") {
    const p=host.origin,q=peer.origin,u=host.axis,v=peer.axis;
    axis=u;
    const det=u.x*v.y-u.y*v.x;
    if(Math.abs(det)<PARALLEL_EPS) return fail("no unique axis crossing at "+a.at);
    const t=((q.x-p.x)*v.y-(q.y-p.y)*v.x)/det;
    origin={x:p.x+t*u.x,y:p.y+t*u.y};
  } else {
    const edges=mergeCollinear(sharedEdges(outline(others),outline(parts)))
      .filter(s=>!a.edge || s.edgeOfA===a.edge);
    if(edges.length!==1) return fail("expected one shared edge with "+a.at+", found "+edges.length);
    const e=edges[0]!,dx=e.x2-e.x1,dy=e.y2-e.y1;
    const forward=Math.abs(dx)>=Math.abs(dy)?(dx>0?"S":"N"):(dy>0?"E":"W");
    const len=Math.hypot(dx,dy)*(forward===e.edgeOfA?1:-1);
    axis={x:dx/len,y:dy/len};
    if(Math.abs(shift)>Math.abs(len)/2+EPS) fail("offset exceeds the shared edge");
    origin={x:(e.x1+e.x2)/2+shift*axis.x,y:(e.y1+e.y2)/2+shift*axis.y};
    shift=0;
  }
  if(a.edge && (host.anchor==="centre"||peer.anchor==="centre"||host.anchor==="axis"&&peer.anchor==="axis"))
    fail("edge requires a shared edge");
  const at=(b:FormBody)=>pointIn(origin,b.poly,1e-5);
  const adjacent=others.filter(at);
  if(!parts.filter(at).some(b=>{
    const [low,high]=surface(b,origin);
    return adjacent.some(other=>{
      const [lo,hi]=surface(other,origin);
      return Math.max(lo,low)<=Math.min(hi,high)+EPS;
    });
  })) fail("no contact with "+a.at+" at the selected position and height");
  return {level:host.level,origin:offset(origin,axis,shift,left),axis};
}

// A path supplies a tangent at each station. A closed perimeter has
// one copy of its seam. Each instance keeps a local, rigid frame.
function stations(m:Model,a:Placement,area:Area|undefined,frame:HostFrame|undefined,fail:(message:string)=>never) {
  const basis=attachmentBasis(a.at);
  const ref=basis==="grid"?a.at:a.at.slice(0,a.at.lastIndexOf(","));
  const count=a.count??1;
  const angle=Number(a.angle??0)*Math.PI/180;
  const c=Math.cos(angle),s=Math.sin(angle);
  if(basis==="contact" && frame) {
    const u=frame.axis;
    return [{origin:frame.origin,station:0,tangent:{x:u.x*c-u.y*s,y:u.y*c+u.x*s},span:a.span??1}];
  }
  if(basis==="path" || basis==="perimeter") {
    const delta=displacement(a);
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
      return {origin:offset({x,y},{x:ny/norm,y:-nx/norm},...delta),station,tangent:{x:(ny*c+nx*s)/norm,y:(ny*s-nx*c)/norm},span:a.span??1};
    });
  }
  const axis=frame?.axis??east;
  const point=(token:string)=>{
    if(basis!=="host" || !frame) return gridPoint(m,token,a.line);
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
    const basis=attachmentBasis(a.at);
    const host=basis==="host"||basis==="contact"?hostFrame(model,form,a,areas[0],fail):undefined;
    let frame=host && basis==="host"?localFrame(host):undefined;
    if(basis==="grid") {
      const levels=new Set((bodies.get(a.on!)??[]).map(b=>b.level).filter(Boolean));
      const name=room&&room.level || (levels.size===1?[...levels][0]:undefined);
      if(!name) fail("needs one level on "+a.on);
      frame={origin:{x:0,y:0},axis:east,level:name!};
    }
    const level=host?.level??frame?.level??height.split(/[+-]/)[0]!;
    const levelZ=model.levels[level]!.z;
    const base=host||frame?levelZ:levelPoint(model,height,a.line);
    const dz=basis==="host"?Number(height):0;
    const component=a.area && form.components?.find(c=>c.space===a.on && c.area===a.area);
    const candidates=(bodies.get(a.on??"")??[]).filter(b=>b.of!=="space" &&
      (b.level===level || (!b.level && room && room.level===level)) &&
      (a.face? b.kind===a.face || b.of===a.face : !room || (b.of==="slab" && (b.kind==="floor"||b.kind==="platform"))));
    if(basis==="contact" && host) {
      if(component&&!a.face) fail("component footprints have no contact height");
      const peer=hostFrame(model,form,{...a,on:a.at,area:undefined},undefined,fail);
      const otherRoom=model.spaces.has(a.at);
      const others=(bodies.get(a.at)??[]).filter(b=>b.of!=="space" && b.level===peer.level &&
        (!otherRoom || (b.of==="slab" && (a.face==="ceiling"?b.kind==="ceiling":b.kind==="floor"||b.kind==="platform"))));
      frame=contactFrame(a,host,peer,candidates,others,fail);
    }
    for(const [i,{origin,tangent,span,station}] of stations(model,a,areas[0],frame,fail).entries()) {
      let datum=base+dz;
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
        const [bottom,top]=surface(first,origin);
        for(const hit of hits.slice(1)) {
          const [lo,hi]=surface(hit,origin);
          if(hit.of!==first.of || hit.kind!==first.kind || Math.abs(bottom-lo)>.001 || Math.abs(top-hi)>.001)
            fail("has an ambiguous host at "+a.at);
        }
        if(frame) {
          const underside=first.kind==="ceiling" || first.of==="beam" || first.of==="column" || first.of==="foundation";
          datum=(underside?bottom:top)+dz;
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
