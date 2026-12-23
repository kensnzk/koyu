import { bodyRingAt, formBodies, type FormBody } from "./core/bodies.js";
import { boundaryRoom, levelPitch, openingInterval, type Form, type FormBoundary } from "./core/derive.js";
import { AREA_EPS } from "./core/tolerance.js";
import { rectToPoly, bounds, area, areaOf, onEdge, pointIn, signedArea, splitByConvex, subtract } from "./core/poly.js";
import { CEILING_T, hasCeiling, ROOF_T } from "./core/fabric.js";
import { bandStation, boundarySegments, gapIndex, placeBand } from "./core/graph.js";
import { regionAtCut } from "./core/height-regions.js";
import { jointModel } from "./core/joints.js";
import { areaSurfaces, height, stations } from "./core/profiles.js";
import { roofForms, trimRoof } from "./core/roof.js";
import { roofFit } from "./core/roof-fit.js";
import { spanOn, spline } from "./core/spline.js";
import { wallPath } from "./core/wall-path.js";
import { spans, wallPanelClass } from "./core/placements.js";
import { plane } from "./core/plenum.js";
import { stations as stairStations } from "./core/stairs.js";
import { arrivalUnderside, hasFloorChanges, receivingRooms } from "./core/run-floors.js";
import { areaSchedule } from "./core/area-schedule.js";
import { allocatedPieces, areaM2, canonicalBoundaryOrder, canonicalOpeningOrder, hasRegion, heff,
  usesMuro2, levelsSorted, regionOf, roundAreaM2, type Model, type Pt } from "./core/model.js";
import { sceneOf } from "./draw/scene.js";

export interface Audit { errors:string[]; warnings:string[]; checks:Record<string,number> }
export function checked(a:Audit,key:string,n=1) { a.checks[key]=(a.checks[key]??0)+n; }
const subject=(b:FormBody)=>[b.of,b.ref,b.kind].filter(Boolean).join(" ");
const key=(b:{of:string;ref:string})=>b.of+" "+b.ref;
const heights=(b:FormBody)=>[...b.bottom,...b.top];
const oriented=(p:Pt[])=>signedArea(p)<0 ? [...p].reverse():p;
const same=(p:Pt,q:Pt)=>Math.abs(p.x-q.x)+Math.abs(p.y-q.y)<1e-5;
const close=(x:number,y:number)=>Math.abs(x-y)<1e-5;
type Panel = { wall: FormBoundary; index: number };
function atCut(b:FormBody,z:number, fitted:boolean, panel?:Panel) {
  if (panel) return wallPanelClass(panel.wall,panel.index,z,true) === "cut" ? b.poly : [];
  if(!fitted && b.top.every(v=>v===b.top[0]) && b.bottom.every(v=>v===b.bottom[0]))
    return spans(b.bottom[0]!,b.top[0]!,z) ? b.poly : [];
  if(Math.max(...b.top)<=z || Math.min(...b.bottom)>z) return [];
  return bodyRingAt(b,z);
}

// Both directions matter. A set of perfectly valid printed polygons can
// still omit a wall, or draw one fragment twice instead of another.
function checkPlanCuts(model:Model, form:Form, bodies:FormBody[], a:Audit) {
  const byHeight=usesMuro2(model);
  const levels=new Map(form.openings.map(o=>[o.ref,o.level]));
  // Several segments can share one reference. formBodies retains each
  // ordinary panel's polygon, so identify its two neighbours by that ring.
  const panels = new Map<Pt[], Panel>();
  if (!form.storeys && byHeight) for (const wall of form.boundaries)
    wall.material?.panels.forEach((p,index)=>panels.set(p.footprint,{wall,index}));
  const rooms=new Map(form.spaces.map(s=>[s.path,s]));
  const voids=new Map(form.storeys?.rooms.filter(r=>r.void && !r.rings).map(r=>[r.ref,[r.outline]]));
  const matter=bodies.filter(b=>b.of==="opening" || b.of==="boundary" ||
    (form.storeys && b.of==="space" && !rooms.get(b.ref)?.void && !rooms.get(b.ref)?.outside));
  const plans=new Set<string>();
  for(const plan of form.plans){
    if(plans.has(plan.level))a.errors.push("Duplicate plan on "+plan.level);
    plans.add(plan.level);
    const level=model.levels[plan.level];
    if(!level || !close(plan.cut,form.input.cut) || !close(plan.cutZ,level.z+form.input.cut))
      a.errors.push("Plan cut height mismatch on "+plan.level);
    checked(a,"planLevels");
    const expected=new Map<string,Pt[][]>(), actual=new Map<string,Pt[][]>();
    function add(map:Map<string,Pt[][]>,k:string,poly:Pt[]){
      if(poly.some(p=>!Number.isFinite(p.x+p.y))){
        a.errors.push("Invalid plan cut on "+plan.level+" "+k);
        return;
      }
      if(poly.length<3 || area(poly)<=1e-7)return;
      const list=map.get(k)??[];
      list.push(oriented(poly));
      map.set(k,list);
    }
    for(const s of form.spaces){
      if(s.level!==plan.level)continue;
      // A void has a plan symbol even without an air volume. Outdoor
      // finishes and rooms with no height can also lack a solid.
      if(form.storeys && !s.void && !s.outside && !s.heightRegions)continue;
      const rings=s.heightRegions?.map(r=>regionAtCut(r,plan.cutZ)) ??
        (form.storeys && s.void ? voids.get(s.path)??s.outline : regionOf(model.spaces.get(s.path)!));
      for(const ring of rings)add(expected,"space "+s.path,ring);
    }
    for(const b of matter){
      if((b.level??levels.get(b.ref))!==plan.level)continue;
      add(expected,key(b),atCut(b,plan.cutZ,!!form.storeys,panels.get(b.poly)));
    }
    for(const e of plan.entities){
      if(e.class!=="cut" || (e.of!=="boundary" && e.of!=="opening" && e.of!=="space") || !e.polygon) continue;
      add(actual,key(e),e.polygon);
      checked(a,"planCuts");
    }
    for(const k of new Set([...expected.keys(),...actual.keys()])){
      const want=expected.get(k)??[],got=actual.get(k)??[];
      // Most fitted cells are identical and in the same order.
      if(want.length===got.length && want.every((p,i)=>p.length===got[i]!.length &&
          p.every((v,j)=>same(v,got[i]![j]!))))continue;
      const missing=(left:Pt[][],right:Pt[][])=>left.some(p=>areaOf(subtract(p,right))>.1);
      if(missing(want,got))a.errors.push("Missing plan cut on "+plan.level+" "+k);
      if(missing(got,want))a.errors.push(plan.level+" cut disagrees with scene "+k);
      if(areaOf(got)-areaOf(want)>.1)a.errors.push("Duplicate plan cut on "+plan.level+" "+k);
    }
  }
  for(const level of Object.keys(model.levels))if(!plans.has(level))a.errors.push("Missing plan on "+level);
}

type IndexedBodies=Map<string,FormBody[]>;

// A common shift in the plan and its source body is invisible to
// checkPlanCuts. Resolve the placement on the authored host, including
// the wall displacement at the opening's own mid-height.
function checkOpeningPositions(model:Model, form:Form, indexed:IndexedBodies, a:Audit) {
  if(!form.openings.length)return;
  const hosts=canonicalBoundaryOrder(model), index=gapIndex(model);
  const holes=new Map(form.storeys?.traces.flatMap(t=>t.openings.map(h=>[h.ref,{h,t}] as const)));
  for(const o of form.openings){
    const host=hosts[o.boundary], def=host && canonicalOpeningOrder(host)[o.index];
    const at=host && def && placeBand(model,host,def,def.kind,boundarySegments(model,host,index));
    if(!host || !def || !at || "error" in at){
      a.errors.push("Unknown opening host "+o.ref);
      continue;
    }
    const level=boundaryRoom(model,host)?.level;
    const z=level && model.levels[level]?.z;
    // On an ordinary wall formBodies uses the opening's own heights.
    // Both the record and the solid must agree with the authored interval.
    const [bottom,head]=openingInterval(model,def,typeof z==="number"?z:NaN);
    const parts=indexed.get("opening "+o.ref)??[];
    const bounds=parts.flatMap(heights);
    if(![z,o.z0,o.z1,bottom,head,...bounds].every(Number.isFinite) ||
        Math.abs(Math.min(...bounds)-o.z0)>.01 || Math.abs(Math.max(...bounds)-o.z1)>.01 ||
        Math.abs(bottom-o.z0)>.01 || Math.abs(head-o.z1)>.01 ||
        Math.abs(Math.min(...bounds)-bottom)>.01 || Math.abs(Math.max(...bounds)-head)>.01)
      a.errors.push("Opening height mismatch "+o.ref);
    checked(a,"openingHeights");
    const seg=at.segment;
    const placed={x:o.cx,y:o.cy};
    const matches=level===o.level && (["x1","y1","x2","y2"] as const).every(k=>close(seg[k],o.segment[k]));
    checked(a,"openingPositions");
    if(!form.storeys){
      if(!matches || !same(placed,{x:at.cx,y:at.cy}))a.errors.push("Opening position mismatch "+o.ref);
      continue;
    }
    const hole=holes.get(o.ref);
    if(!hole || typeof z!=="number"){
      a.errors.push("Missing opening trace "+o.ref);
      continue;
    }
    const {h,t}=hole;
    const u={x:seg.x1,y:seg.y1},v={x:seg.x2,y:seg.y2};
    const curve=typeof host.route==="string" ? model.paths?.find(q=>q.path===host.route) : host.route;
    const span=curve && spanOn(spline(model,curve),u,v);
    const {len,point}=wallPath(model,host,t.ref,u,v,z,span);
    const centre=bandStation(def,len), start=centre-def.w/2, end=centre+def.w/2;
    if(!matches || !same(placed,point(centre,(bottom+head)/2)) || !close(t.len,len) ||
        !close(h.from,start) || !close(h.to,end))a.errors.push("Opening position mismatch "+o.ref);

    // Each strip has a frame or a sequence of frame and leaf solids.
    // The two sides of each end of a strip straddle its wall station,
    // even where the strip changes direction or depth.
    const stops=t.distances.filter(d=>d>=start-1e-4 && d<=end+1e-4);
    let j=0;
    const strip=(l:number,r:number)=>{
      const heights:[number,number][]=[];
      const centred=(ring:Pt[],zs:number[])=>ring.length===4 && zs.every(h=>close(h,zs[0]!)) &&
        [l,r].every((d,k)=>{
          const x=ring[k]!,y=ring[3-k]!;
          return same({x:(x.x+y.x)/2,y:(x.y+y.y)/2},point(d,zs[0]!));
        });
      while(j<parts.length){
        const p=parts[j]!;
        if(!centred(p.poly,p.bottom) || !centred(p.cap??p.poly,p.top))break;
        heights.push([p.bottom[0]!,p.top[0]!]);
        j++;
      }
      heights.sort((a,b)=>a[0]-b[0]);
      return heights.length && heights.every(([lo],i)=>close(lo,i ? heights[i-1]![1] : bottom)) &&
        close(heights.at(-1)![1],head);
    };
    if(stops.length<2 || Math.abs(stops[0]!-start)>1e-4 || Math.abs(stops.at(-1)!-end)>1e-4 ||
       !stops.slice(1).every((r,i)=>strip(stops[i]!,r)) || j!==parts.length)
      a.errors.push("Opening body mismatch "+o.ref);
  }
}

function checkLevelsAndRoofs(model:Model,form:Form,indexed:IndexedBodies,a:Audit) {
  const levels=levelsSorted(model);
  const pitches=new Map(levels.map(l=>[l.name,levelPitch(model,l.name,levels)]));
  const found=new Map(form.levels.map(l=>[l.name,l]));
  if(form.levels.length!==levels.length)a.errors.push("Level count mismatch");
  for(const l of levels){
    const actual=found.get(l.name);
    if(!actual || l.z!==actual.z || l.h!==actual.h || l.slab!==actual.slab || pitches.get(l.name)!==actual.pitch)
      a.errors.push("Level mismatch "+l.name);
  }

  // Read the declaration again because the scene and the Form can
  // otherwise lose the same roof or move the same vertex together.
  const lining:Lining[]=[];
  const roofs=roofForms(model,form.input.roofSketches??model.mode!=="spatial",pitches);
  const actual=new Map(form.roofs?.map(r=>[r.ref,r]));
  if((form.roofs?.length??0)!==roofs.length)a.errors.push("Roof count mismatch");
  for(const r of roofs){
    const roof=actual.get(r.ref);
    if(!roof){
      a.errors.push("Missing roof "+r.ref);
      continue;
    }
    const decl=model.roofs!.find(q=>q.path===r.ref)!;
    if(decl.trim){
      const path=model.paths!.find(p=>p.path===decl.trim!.curve)!;
      trimRoof(r,decl,spline(model,path).samples);
    }
    if(r.level!==roof.level || r.thickness!==roof.thickness || r.faces.length!==roof.faces.length ||
        r.faces.some(({vertices},i)=>{
          const face=roof.faces[i]!.vertices;
          return vertices.length!==face.length || vertices.some((v,j)=>!same(v,face[j]!) || !close(v.z,face[j]!.z));
        }))a.errors.push("Roof face mismatch "+r.ref);
    const parts=indexed.get("roof "+r.ref)??[];
    // A folded return can cut away part of the underside of another
    // face. Only that case needs the intersection calculation.
    const fit=(r.folded || decl.lining) && form.storeys ? roofFit(r,decl,r.level) : undefined;
    if(fit && decl.lining)lining.push({level:r.level,fit,...decl.lining});
    const folded=r.folded ? fit?.bodies : undefined;
    if(parts.length!==(folded??r.faces).length || parts.some((body,i)=>{
      const fitted=folded?.[i], face=r.faces[i]?.vertices;
      const ring=fitted?.poly??face!;
      return body.level!==r.level || body.poly.length!==ring.length || ring.some((p,j)=>{
        const z=fitted?.top[j]??face![j]!.z;
        return !same(p,body.poly[j]!) || !same(p,(body.cap??body.poly)[j]!) ||
          !close(z,body.top[j]!) || !close(fitted?.bottom[j]??z-r.thickness,body.bottom[j]!);
      });
    }))a.errors.push("Roof body mismatch "+r.ref);
    checked(a,"roofFaces",r.faces.length);
  }
  return {levels,lining};
}

type Lining={level:string;gap:number;t:number;fit:ReturnType<typeof roofFit>};
const centreOf=(p:Pt[])=>({
  x:p.reduce((s,v)=>s+v.x,0)/p.length,
  y:p.reduce((s,v)=>s+v.y,0)/p.length,
});

// A wall station moves the ring in plan. Evaluate a finish at its
// original room coordinates, following the occupied cells up through
// any intermediate changes of wall inclination.
function checkRoomFaces(model:Model, form:Form, s:Form["spaces"][number], bodies:FormBody[], air:FormBody[],
    next:Form["levels"][number]|undefined, lining:Lining[], a:Audit) {
  const room=model.spaces.get(s.path)!;
  if(!room.level)return;
  const {z,slab}=model.levels[room.level]!, h=heff(model,room);
  const fitted=!!form.storeys && !s.outside;
  const allocation=allocatedPieces(room);
  const floor=room.profiles?.floor && stations(model,room.profiles.floor,allocation,z);
  const ceiling=room.profiles?.ceiling && stations(model,room.profiles.ceiling,allocation,z);
  const edits=room.areas.filter(q=>q.attrs["floor-z"]!=null || q.attrs["ceiling-z"]!=null)
    .map(q=>areaSurfaces(model,room,q,z));
  function finishes(ring:Pt[]){
    const p=centreOf(ring);
    const patches=edits.filter(q=>pointIn(p,q.ring,1e-7));
    const rise=patches.find(q=>q.profile || q.floor!=null);
    const drop=patches.find(q=>q.ceilingProfile || q.ceiling!=null);
    const fixed=rise?.floor??room.jointFloor?.z;
    const slope=rise?.profile??(fixed==null ? floor : undefined);
    return {drop,fixed,slope,local:!!rise?.profile,floorAt:(pt:Pt)=>slope ? height(slope,pt) : fixed??z};
  }
  const voidAbove=!s.void && model.boundaries.some(b=>b.kind==="void" && (b.a===s.path || b.b===s.path));
  const following=fitted && !voidAbove && !ceiling && room.attrs["ceiling-z"]==null && !room.attrs.detail
    ? lining.filter(q=>q.level===s.level) : [];
  const faces=new Map<string,{datum:Pt[];cap:Pt[]}>();
  const address=(ring:Pt[],zs:number[])=>JSON.stringify([ring,zs]);
  let badFloor=false;
  for(const b of air){
    const base=address(b.poly,b.bottom), cap=b.cap??b.poly;
    const below=faces.get(base);
    const datum=b.datumRing??below?.datum??b.poly;
    if(!below && !s.void){
      const {floorAt}=finishes(datum);
      if(datum.some((p,i)=>!close(b.bottom[i]!,floorAt(p)))) {
        // A clipped sliver coincident with the edit boundary can belong
        // to the unedited side. Verify that side at every vertex too.
        const baseFloor=room.jointFloor?.z;
        const seam=fitted && area(datum)<=AREA_EPS && edits.some(q=>
          (q.profile || q.floor!=null) && datum.every(p=>onEdge(p,q.ring,1e-6)));
        if(!seam || datum.some((p,i)=>!close(b.bottom[i]!,baseFloor??(floor?height(floor,p):z)))) badFloor=true;
      }
    }
    faces.delete(base);
    faces.set(address(cap,b.top),{datum,cap});
  }
  if(badFloor)a.errors.push("Room floor mismatch "+s.path);
  // Vertical returns can start above a room and reach the next slab.
  // They do not close any part of the occupied volume.
  const closure=(b:FormBody)=>fitted && h!=null && next?.slab!=null &&
    b.bottom.every(low=>close(low,z+h)) && b.top.every(high=>close(high,next.z-next.slab!)) &&
    model.boundaries.some(q=>q.kind==="open" && (q.a===s.path || q.b===s.path));
  const holes=form.roofs?.some(r=>r.level===s.level && r.holes?.length);
  if(!voidAbove && !holes && (fitted || h!=null) && hasCeiling(room,s.semiOutdoor)){
    const panels=bodies.filter(b=>b.kind==="ceiling" && !closure(b));
    const expected=areaOf(fitted ? Array.from(faces.values(),f=>f.cap) : regionOf(room));
    if(!panels.length && expected>1)a.errors.push("Missing ceiling "+s.path);
    else if(Math.abs(areaOf(panels.map(b=>b.poly))-expected)>1)a.errors.push("Ceiling coverage mismatch "+s.path);
    // A lowered floor on the next level may split a local drop. In
    // that case there need not be one ceiling panel per air cell.
    if((fitted || s.heightRegions) && !edits.some(q=>q.ceiling!=null || q.ceilingProfile) &&
        panels.some(b=>!faces.has(address(b.poly,b.bottom))))
      a.errors.push("Room ceiling mismatch "+s.path);
  }
  if(!fitted && !s.heightRegions && h!=null && (s.z0!==z || s.z1!==z+h))
    a.errors.push("Room height mismatch "+s.path);
  const failed=new Set<string>();
  for(const b of bodies){
    const kind=b.kind!;
    if(failed.has(kind))continue;
    const matched=kind==="ceiling" ? faces.get(address(b.poly,b.bottom)) : undefined;
    const ring=matched?.datum??b.poly;
    const {fixed,drop,slope,local,floorAt}=finishes(ring);
    const centre=centreOf(b.poly);
    const covers=kind==="ceiling" ? following.flatMap(q=>q.fit.candidates(b.poly)
      .filter(face=>pointIn(centre,face.poly,1e-6) && !face.hidden.some(poly=>pointIn(centre,poly)))
      .map(face=>({face,lining:q}))) : [];
    const isClosure=kind==="ceiling" && closure(b);
    const agrees=ring.every((pt,i)=>{
      const low=b.bottom[i]!,high=b.top[i]!;
      if(kind==="roof"){
        const top=next?.z??z+(h??0)+ROOF_T;
        return close(high,top) && close(low,top-(next?.slab??ROOF_T));
      }
      if(kind==="floor" || kind==="platform"){
        if(s.void || slab==null)return false;
        const finish=floorAt(pt);
        const platform=fitted && fixed!=null && fixed>z;
        if(kind==="platform")return platform && close(low,z) && close(high,finish);
        // A local ramp on a semi-outdoor deck has constant thickness.
        // A room-wide fitted profile keeps the level slab underside.
        const parallel=s.outside || (s.semiOutdoor && (!fitted || local));
        const base=slope ? (parallel ? finish : z) : s.outside ? finish : Math.min(z,finish);
        return close(low,base-slab) && close(high,platform ? z : finish);
      }
      // A lining can also close the top of a void.
      if(kind!=="ceiling" || (!hasCeiling(room,s.semiOutdoor) && !covers.length))return false;
      if(isClosure)return true;
      const patch=drop?.ceilingProfile ? height(drop.ceilingProfile,pt) : drop?.ceiling;
      if(covers.length)return covers.some(({face,lining:q})=>{
        const up=face.z(b.poly[i]!)-q.gap;
        return close(low,patch??up-q.t) && close(high,up);
      });
      const soffit=ceiling ? height(ceiling,pt) : z+(h??form.levels.find(l=>l.name===s.level)!.pitch!)-CEILING_T;
      return close(low,patch??soffit) && (drop
        ? high>=low+CEILING_T-1e-5 && high<=soffit+CEILING_T+1e-5
        : close(high,soffit+CEILING_T));
    });
    if(b.level!==room.level || !agrees){
      failed.add(kind);
      a.errors.push("Slab elevation mismatch "+s.path+" "+kind);
    }
    checked(a,"slabFaces");
  }
}

// Between consecutive vertex heights, every horizontal cut vertex
// moves linearly. A vertex can enter or leave the opposite polygon
// only when it lies on one of its edge lines. Each signed cross product
// is quadratic in height. Check between successive roots as well as
// the middle of the interval. This catches short crossings without
// imposing a fixed vertical sample pitch.
function movingCollision(a:FormBody,b:FormBody,low:number,high:number){
  const z=(t:number)=>low+t*(high-low);
  const hit=(p:Pt[],q:Pt[])=>p.length>=3 && q.length>=3 && area(p)>.01 && area(q)>.01 &&
    areaOf(splitByConvex([p],oriented(q)).inside)>.01;
  const rings=(body:FormBody)=>[.25,.5,.75].map(t=>atCut(body,z(t),true));
  const left=rings(a),right=rings(b);
  if(hit(left[1]!,right[1]!))return z(.5);
  if(!left[1]!.length || !right[1]!.length)return;
  const events=[0,1];
  function add(root:number){
    const t=.5+root*.25;
    if(t>0 && t<1)events.push(t);
  }
  for(const [p,q] of [[left,right],[right,left]] as const){
    const n=q[1]!.length;
    for(let i=0;i<p[1]!.length;i++) for(let j=0;j<n;j++){
      const side=(k:number)=>{
        const u=q[k]![j]!,v=q[k]![(j+1)%n]!,w=p[k]![i]!;
        return (v.x-u.x)*(w.y-u.y)-(v.y-u.y)*(w.x-u.x);
      };
      const minus=side(0), c=side(1), plus=side(2);
      const linear=(plus-minus)/2, quad=(plus+minus)/2-c;
      if(Math.abs(quad)<1e-10){
        if(Math.abs(linear)>1e-10)add(-c/linear);
      }else{
        const d=linear*linear-4*quad*c;
        if(d<0)continue;
        const h=-.5*(linear+(linear<0?-1:1)*Math.sqrt(d));
        add(h/quad);
        if(h!==0)add(c/h);
      }
    }
  }
  events.sort((x,y)=>x-y);
  for(let i=1;i<events.length;i++){
    const start=events[i-1]!,end=events[i]!;
    if(end-start<1e-10 || end-start===1)continue;
    const h=z((start+end)/2);
    if(hit(atCut(a,h,true),atCut(b,h,true)))return h;
  }
}

function collision(a:FormBody,b:FormBody,z0:number,z1:number) {
  const moving=(r:FormBody)=>r.cap?.some((p,i)=>!same(p,r.poly[i]!));
  if(moving(a)||moving(b)){
    const z=[...new Set([z0,...heights(a),...heights(b),z1])].filter(n=>n>=z0&&n<=z1).sort((p,q)=>p-q);
    for(const [i,v] of z.slice(1).entries()){
      if(v-z[i]!<.001) continue;
      const hit=movingCollision(a,b,z[i]!,v);
      if(hit!=null)return hit;
    }
    return;
  }
  let cells=splitByConvex([a.poly],oriented(b.poly)).inside;
  if(areaOf(cells)<=.01) return;
  const height=(r:FormBody,face:"top"|"bottom")=>plane(r.poly,r[face]).at;
  for(const [x,y] of [[a,b],[b,a]] as const){
    const top=height(x,"top"),bottom=height(y,"bottom");
    cells=cells.flatMap(p=>{
      const diff=(u:Pt)=>top(u)-bottom(u);
      return plane(p,p.map(diff)).split(p,.001).filter(r=>r.some(v=>diff(v)>.0011));
    });
    if(areaOf(cells)<=.01) return;
  }
  const p=cells[0]!;
  const q={x:p.reduce((s,v)=>s+v.x,0)/p.length,y:p.reduce((s,v)=>s+v.y,0)/p.length};
  return (Math.max(height(a,"bottom")(q),height(b,"bottom")(q))+
    Math.min(height(a,"top")(q),height(b,"top")(q)))/2;
}

// Reconcile the issued 3D bodies with the flight schedule, independently
// of the scene mesh and the sheet renderer. Compare area at each rise so
// one missing strip on a curved tread cannot pass as a complete step.
function auditStairs(model:Model,form:Form,bodies:FormBody[],a:Audit) {
  for(const r of form.runs) {
    if(r.device==="lift") continue;
    const fail=(s:string)=>a.errors.push(s+" "+r.path);
    const departure=model.spaces.get(r.path)!;
    const arrivals=receivingRooms(model,departure,r.upper!);
    const checkOpening=(footprints:Pt[][])=>{
      if(!usesMuro2(model)) return;
      for(const room of arrivals) {
        const floor=bodies.filter(b=>b.of==="slab" && ["floor","platform"].includes(b.kind!) && b.ref===room.path);
        if(floor.some(b=>footprints.some(q=>splitByConvex([b.cap??b.poly],q).inside.length)))
          fail("Floor blocks "+r.device+" opening");
      }
    };
    if(r.device!=="stair"){
      checkOpening(r.parts.map(p=>p.outline??rectToPoly(p.rect)));
      continue;
    }
    // Independently compare the schedule against the actual slab or
    // platform just outside the end riser, interpolated back to its edge.
    const finish=(exit:boolean)=>{
      const datum=model.levels[exit ? r.upper! : r.level]!.z;
      const rooms=exit ? arrivals : [departure];
      if(!rooms.some(hasFloorChanges)) return datum;
      const end=exit?-1:0;
      const {left:u,right:v}=stairStations(r,r.parts.at(end)!).at(end)!;
      const dx=v.x-u.x,dy=v.y-u.y,d=(exit ? 1 : -1)*.001/Math.hypot(dx,dy);
      const p={x:(u.x+v.x)/2,y:(u.y+v.y)/2};
      const probe={x:p.x-dy*d,y:p.y+dx*d};
      const top=bodies.filter(b=>b.of==="slab" && rooms.some(s=>s.path===b.ref) &&
        (b.kind==="floor" || b.kind==="platform") && pointIn(probe,b.cap??b.poly,1e-7))
        .map(b=>plane(b.cap??b.poly,b.top).at(p));
      return top.length ? Math.max(...top) : datum;
    };
    const walk=bodies.filter(b=>b.of==="run" && b.ref===r.path && b.kind==="stair");
    const actual=new Map<number,number>(), expected=new Map<number,number>();
    function add(map:Map<number,number>,z:number,size:number) {
      const key=Math.round(z*10000);
      map.set(key,(map.get(key)??0)+size);
    }
    for(const b of walk) {
      if(b.top.some(h=>Math.abs(h-b.top[0]!)>.001)) fail("Uneven stair tread");
      add(actual,b.top[0]!,area(b.cap??b.poly));
    }
    let z=finish(false),count=0;
    if(Math.abs(z-r.z0)>.001) fail("Unexpected stair departure");
    const footprints:Pt[][]=[];
    for(const p of r.parts) {
      const cells=p.cells??[p.outline??rectToPoly(p.rect)];
      if(p.openFrom) {
        const underside=arrivalUnderside(model,departure,r.upper!,model.levels[r.upper!]!.slab!);
        cells.forEach((cell,i)=>{
          const height=p.z0+(1+Math.floor(p.stations![i]!.d/p.tread!+1e-7))*(p.z1-p.z0)/p.risers!;
          if(underside(cell)-height<r.build!.clearance!-.001) footprints.push(cell);
        });
      } else footprints.push(...cells);
      if(Math.abs(z-Math.min(p.z0,p.z1))>.001) fail("Disconnected stair flight");
      if(p.kind==="landing") {
        add(expected,z,areaOf(cells));
        continue;
      }
      const n=p.risers!,rise=Math.abs(p.z1-p.z0)/n;
      count+=n;
      if(p.stations) {
        for(const [i,cell] of cells.entries()){
          const d=(p.stations[i]!.d+p.stations[i+1]!.d)/2;
          const index=1+Math.floor(d/(p.t1-p.t0)*(n-1));
          add(expected,z+index*rise,area(cell));
        }
      } else {
        for(let i=1;i<=Math.max(1,n-1);i++)
          add(expected,z+rise*i,p.tread!*(p.s1-p.s0));
      }
      z=Math.max(p.z0,p.z1);
    }
    if(count!==r.risers || Math.abs(z-finish(true))>.001 || Math.abs(z-r.z1)>.001 ||
        Math.abs(r.rise-(r.z1-r.z0))>.001) fail("Stair does not close at upper floor");
    if(actual.size!==expected.size || [...expected].some(([h,size])=>Math.abs((actual.get(h)??0)-size)>1))
      fail("Stair tread elevation or area mismatch");
    checkOpening(footprints);
    checked(a,"stairRisers",count);
  }
}

export function auditGeometry(model:Model,form:Form,a:Audit,scene=sceneOf(form)) {
  model=jointModel(model);
  const bodies=formBodies(form);
  auditStairs(model,form,bodies,a);
  const indexed=new Map<string,FormBody[]>();
  // Arrival guards belong to the arrival level in both representations.
  // A site or floor plate is a zero-thickness surface. An opening
  // labelled as a plate would otherwise escape the body inventory.
  const nodes=scene.nodes.filter(n=>n.role==="body" || n.role==="volume" ||
    (n.solid && !(n.role==="plate" && (n.of==="space" || n.of==="site") &&
      n.solid.bottom.every((z,i)=>z===n.solid!.top[i]))));
  if(nodes.length!==bodies.length)a.errors.push("Scene body count mismatch");
  for(const [i,b] of bodies.entries()) {
    const list=indexed.get(key(b))??[];
    list.push(b);indexed.set(key(b),list);
    const n=nodes[i], s=n?.solid;
    const level=b.level;
    const extrudable=b.bottom.every(z=>z===b.bottom[0]) && b.top.every(z=>z===b.top[0]) &&
      (!b.cap || b.cap.every((p,j)=>p.x===b.poly[j]?.x && p.y===b.poly[j]?.y));
    if(!n || !s || key(n)!==key(b) || n.role!==(b.of==="space"?"volume":"body") ||
       s.level!==extrudable ||
       (b.of!=="column" && n.kind!==b.kind) || (level!=null && n.level!==level) || s.ring.length!==b.poly.length ||
       (s.cap??s.ring).length!==b.poly.length || (b.cap??b.poly).length!==b.poly.length ||
       s.bottom.length!==b.poly.length || s.top.length!==b.poly.length ||
       b.poly.some((p,j)=>!same(p,s.ring[j]!) || !same((b.cap??b.poly)[j]!,(s.cap??s.ring)[j]!) ||
         b.bottom[j]!==s.bottom[j] || b.top[j]!==s.top[j])) a.errors.push("Scene mismatch at "+subject(b));
    if(b.poly.length<3 || area(b.poly)<1e-8 || b.poly.length!==(b.cap??b.poly).length ||
        b.poly.length!==b.top.length || b.poly.length!==b.bottom.length ||
        heights(b).some(z=>!Number.isFinite(z)) ||
        [...b.poly,...b.cap??[]].some(p=>!Number.isFinite(p.x+p.y)) ||
        b.top.some((z,j)=>z<b.bottom[j]!-1e-5) || b.cap && signedArea(b.cap)*signedArea(b.poly)<0)
      a.errors.push("Invalid or inverted body "+subject(b));
    checked(a,"sceneBodies");
  }
  const {levels,lining}=checkLevelsAndRoofs(model,form,indexed,a);
  const replacesFloor = new Map<string,Pt[][]>();
  if(!form.storeys) for(const l of form.levels){
    const faces=(form.roofs??[]).filter(r=>r.thickness===model.levels[l.name]?.slab)
      .flatMap(r=>r.faces.filter(f=>f.vertices.every(p=>Math.abs(p.z-l.z)<1e-6)).map(f=>f.vertices));
    if(faces.length) replacesFloor.set(l.name,faces);
  }
  const present=new Set(form.spaces.map(s=>s.path));
  for(const room of model.spaces.values())if(hasRegion(room) && !present.has(room.path))
    a.errors.push("Missing space "+room.path);
  for(const s of form.spaces){
    const written=model.spaces.get(s.path)!;
    const value=areaM2(written);
    if(!s.void && value!==(s.areaM2==null?undefined:roundAreaM2(s.areaM2))) a.errors.push("Area disagrees with plan "+s.path);
    const slabs=indexed.get("slab "+s.path)??[];
    const next=written.level ? levels.find(l=>l.z>model.levels[written.level!]!.z) : undefined;
    checkRoomFaces(model,form,s,slabs,indexed.get("space "+s.path)??[],next,lining,a);
    const floor=slabs.filter(b=>b.kind==="floor");
    if(s.void && floor.length) a.errors.push("Floor in void "+s.path);
    const arrival=form.runs.some(r=>r.upper===s.level && model.boundaries.some(d=>
      (d.kind==="shaft" || d.kind==="stair") && ((d.a===r.path && d.b===s.path)||(d.b===r.path && d.a===s.path))));
    if(!arrival && !s.void && s.indoor && s.level && s.outline.length) {
      const level=model.levels[s.level]!;
      // A roof can occupy the very same layer in the ordinary slab model.
      // Retain the rest of this room and every other room on that level.
      if(level.slab) {
        const covers=replacesFloor.get(s.level);
        const expected=areaOf(covers ? s.outline.flatMap(p=>subtract(p,covers)) : s.outline);
        const base=level.z-level.slab;
        if(!floor.length && expected>1)a.errors.push("Missing floor "+s.path);
        else if(floor.every(b=>b.bottom.every(z=>Math.abs(z-base)<.01)) &&
            Math.abs(areaOf(floor.map(b=>b.poly))-expected)>1)
          a.errors.push("Floor coverage mismatch "+s.path);
      }
    }
    const voidAbove=model.boundaries.some(b=>b.kind==="void" && (b.a===s.path || b.b===s.path));
    if(s.indoor && s.z1!=null && hasCeiling(written,s.semiOutdoor) &&
        !voidAbove && !slabs.some(b=>b.kind==="ceiling")) {
      const holes=form.roofs?.flatMap(r=>r.level===s.level ? r.holes??[] : [])??[];
      if(holes.length && s.outline.some(poly=>areaOf(subtract(poly,holes))>.1))a.errors.push("Missing ceiling "+s.path);
    }
    checked(a,"roomAreas");
  }
  for(const l of areaSchedule(form).levels) {
    const areas=[0,0,0];
    for(const s of form.spaces) if(s.level===l.level && !s.void && (s.indoor || s.outside || s.semiOutdoor)){
      const i=s.indoor?0:s.outside?1:2;
      areas[i]=areas[i]!+Math.round((areaM2(model.spaces.get(s.path)!)??0)*100);
    }
    if([l.indoorM2,l.outdoorM2,l.semiOutdoorM2].some((n,i)=>areas[i]!==Math.round(n*100)))
      a.errors.push("Area schedule mismatch "+l.level);
    checked(a,"levelAreas");
  }
  for(const r of form.roofs??[]) if(r.faces.length && !indexed.has("roof "+r.ref)) a.errors.push("Missing roof "+r.ref);
  for(const b of form.boundaries){
    if(!b.material || indexed.has("boundary "+b.ref)) continue;
    // Fitted walls have traces instead of flat panels. A full-width
    // opening may leave no material, but a narrower one still needs jambs.
    const retained=form.storeys?.traces.some(t=>t.ref===b.ref &&
      t.len-t.openings.reduce((sum,o)=>sum+o.to-o.from,0)>.01);
    if(b.material.panels.length || retained)a.errors.push("Missing wall "+b.ref);
  }
  checkOpeningPositions(model,form,indexed,a);
  checkPlanCuts(model,form,bodies,a);

  // Sweep in plan to keep sparse models linear in the number of near neighbours.
  const rows=bodies.filter(b=>["boundary","opening","roof","slab","beam","column"].includes(b.of))
    .map(b=>({b,...bounds([...b.poly,...b.cap??[]]),z0:Math.min(...b.bottom),z1:Math.max(...b.top)}))
    .sort((x,y)=>x.x1-y.x1);
  const flagged=new Set<string>();
  let active:typeof rows=[];
  for(const r of rows){
    active=active.filter(s=>s.x2>r.x1+.0001);
    for(const s of active){
      if(r.y2<=s.y1+.0001 || s.y2<=r.y1+.0001) continue;
      const z0=Math.max(s.z0,r.z0),z1=Math.min(s.z1,r.z1);
      if(z1<=z0+.001) continue;
      const b=r.b,c=s.b;
      // A structural member can be deliberately embedded in a wall or slab.
      // Its intersection with the opening itself needs a separate review.
      if([b,c].some(x=>x.of==="beam" || x.of==="column") && b.of!=="opening" && c.of!=="opening")continue;
      const surface=(x:FormBody)=>x.of==="slab" || x.of==="roof";
      const face=(x:FormBody)=>x.of==="slab"?x.kind:x.of;
      const pair=[subject(b),subject(c)].sort().join(" and ");
      if(flagged.has(pair)) continue;
      // A wall is based on the centreline of the floor and ceiling outlines.
      // Its overlap with the finish in its own storey is intentional.
      if(surface(b)!==surface(c) && (b.of==="slab" || c.of==="slab") &&
         (b.of==="boundary" || c.of==="boundary")) continue;
      checked(a,"materialPairs");
      const z=collision(b,c,z0,z1);
      if(z==null) continue;
      flagged.add(pair);
      const sameLayer=face(b)===face(c);
      (sameLayer || surface(b)&&surface(c) ? a.errors : a.warnings)
        .push("Material intersection at z="+Number(z.toFixed(3))+" mm between "+pair);
    }
    active.push(r);
  }
  return indexed;
}
