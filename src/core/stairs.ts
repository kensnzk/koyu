import { levelPoint, measuredPieces, type Model, type Pt, type Space, SourceError } from "./model.js";
import { thicken, areaOf, bounds, convexPieces, onEdge, overlaps, pointIn, rectToPoly, signedArea, subtract } from "./poly.js";
import { spline, type Spline } from "./spline.js";
import { arrivalUnderside, hasFloorChanges, receivingRooms, runFloor } from "./run-floors.js";
import { runPoint, SLAB_T, type RunPart, type RunDraw, type RunSolid, type VerticalRun } from "./vertical.js";

export type Station={left:Pt;right:Pt;d:number};
export const mix=(a:Pt,b:Pt,t=.5):Pt=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});
export const centre=(s:Station)=>mix(s.left,s.right);
const strip=(a:Station,b:Station)=>[a.left,a.right,b.right,b.left];
export const distance=(a:Pt,b:Pt)=>Math.hypot(b.x-a.x,b.y-a.y);
export const slopeRise=(p:RunPart)=>Math.abs(p.z1-p.z0)/p.risers!;
export const stairId=(r:VerticalRun,p:RunPart)=>p.name??(p.kind==="flight"?"F":"L")+(1+Math.floor(r.parts.indexOf(p)/2));

/** Stations always increase uphill, even on the returning flight. */
export function stations(r:VerticalRun,p:RunPart):Station[] {
  if(p.stations) return p.stations;
  return Array.from({length:Math.max(2,p.risers!)},(_,i)=>{
    const d=p.tread!*i, t=p.reversed?p.t1-d:p.t0+d;
    return {d,left:runPoint(r,t,p.reversed?p.s1:p.s0),right:runPoint(r,t,p.reversed?p.s0:p.s1)};
  });
}
export function noses(r:VerticalRun,p:RunPart) {
  return stations(r,p).filter(s=>Math.abs(s.d/p.tread!-Math.round(s.d/p.tread!))<1e-7);
}
type Base=Omit<VerticalRun,"parts"|"entry"|"lanes"|"risers"|"riser"|"tread"|"slope"|"going">;

/** A station at the upper floor is the last riser, after the last tread. */
function profileWidth(points:{riser:number;mm:number}[],index:number) {
  let l=0,h=points.length-1;
  while(h-l>1) {
    const k=(l+h)>>1;
    if(points[k]!.riser<=index) l=k;
    else h=k;
  }
  const a=points[l]!,b=points[h]!;
  return a.mm+(index-a.riser)*(b.mm-a.mm)/(b.riser-a.riser);
}

/** A lower turn can run under the receiving floor. Its slab and the turn above
 * are checked independently once the actual bodies have been assembled. */
export function aperture(p:RunPart) {
  const cells=p.cells??[p.outline??rectToPoly(p.rect)];
  if(!p.openFrom) return cells;
  const at=(p.openFrom-1)*p.tread!;
  return cells.filter((_,i)=>p.stations![i]!.d>=at-1e-6);
}

function station(c:Spline,d:number,width:number):Station {
  const k=c.byDistance(d);
  const at=(v:number)=>({x:k.x+k.nx*v,y:k.y+k.ny*v});
  return {d,left:at(width/2),right:at(-width/2)};
}

export function pathStair(m:Model,s:Space,base:Base):VerticalRun {
  const rows=s.stair!.parts;
  const paths=rows.map(row=>{
    const route=m.paths?.find(c=>c.path===row.path);
    if(!route) throw new SourceError(row.line,"Unknown stair path "+row.path+" on "+s.path+"/"+row.name,s.file);
    return spline(m,route);
  });
  const receivers=receivingRooms(m,s,base.upper!);
  if (hasFloorChanges(s) || receivers.some(hasFloorChanges)) {
    function edge(exit:boolean) {
      const i=exit ? rows.length-1 : 0;
      const row=rows[i]!, c=paths[i]!;
      if(row.kind!=="flight") throw new SourceError(row.line,"Expected an end flight",s.file);
      return station(c,exit ? c.length : 0,
        typeof row.width==="number" ? row.width : row.width.at(exit ? -1 : 0)!.mm);
    }
    const z0=runFloor(m,[s],edge(false),base.z0,false),z1=runFloor(m,receivers,edge(true),base.z1,true);
    base={...base,z0,z1,rise:z1-z0};
  }
  const parts:RunPart[]=[], used:Pt[][]=[];
  const riseCount=rows.reduce((n,r)=>n+(r.kind==="flight"?r.risers:0),0);
  let z=base.z0,going=0;
  const room=measuredPieces(s);
  for(const [i,row] of rows.entries()){
    const fail=(why:string):never=>{throw new SourceError(row.line,why+" on "+s.path+"/"+row.name,s.file);};
    const c=paths[i]!;
    const name=row.name;
    let p:RunPart;
    if(row.kind==="landing"){
      const ring:Pt[]=c.samples.map(({x,y})=>({x,y}));
      if(distance(ring[0]!,ring.at(-1)!)>.001) fail("Close the landing path");
      ring.pop();
      const corners=ring.filter((v,j)=>Math.abs(signedArea([ring[(j+ring.length-1)%ring.length]!,v,ring[(j+1)%ring.length]!]))>1e-6);
      ring.splice(0,ring.length,...corners);
      const cells=convexPieces(ring,fail), rect=bounds(ring);
      p={kind:"landing",name,rect,cells,outline:ring,t0:0,t1:rect.y2-rect.y1,s0:0,s1:rect.x2-rect.x1,z0:z,z1:z,reversed:false};
    } else {
      const {risers}=row;
      const widths=typeof row.width==="number"?undefined:row.width;
      const width=typeof row.width==="number"?row.width:Math.min(...row.width.map(k=>k.mm));
      let count=0, goal=base.z1;
      for(const q of rows.slice(i)){
        if(q.kind==="flight") count+=q.risers;
        else if(q.z){ goal=levelPoint(m,q.z,q.line); break; }
      }
      if(goal<=z || goal>base.z1) fail("Landing must rise toward the upper floor");
      const high=z+(goal-z)*risers/count;
      const tread=c.length/(risers-1);
      const distances=Array.from({length:risers},(_,j)=>j*tread);
      const bends=c.samples.filter((k,j)=>j && j<c.samples.length-1 &&
        Math.abs(signedArea([c.samples[j-1]!,k,c.samples[j+1]!]))>1e-6);
      if(bends.length) {
        // A chord midpoint drifts off the rail on a turn. Sample the support
        // and transverse cut planes at the true half-going station as well.
        for(let i=0;i<risers-1;i++) distances.push((i+.5)*tread);
        for(const k of bends) if(Math.abs(k.d/tread*2-Math.round(k.d/tread*2))>2e-7) distances.push(k.d);
      }
      const edges=distances.sort((a,b)=>a-b).map(d=>{
        return station(c,d,widths?profileWidth(widths,1+d/tread):width);
      });
      const cells=edges.slice(1).map((b,j)=>{
        const a=edges[j]!,ring=strip(a,b);
        if(!ring.every((v,k)=>signedArea([v,ring[(k+1)%4]!,ring[(k+2)%4]!])>1e-6))
          fail("Folded or collapsed stair offset");
        return ring;
      });
      const outline=[...edges.map(a=>a.left),...edges.map(a=>a.right).reverse()];
      p={kind:"flight",name,rect:bounds(outline),outline,cells,stations:edges,t0:0,t1:c.length,
        s0:0,s1:width,z0:z,z1:high,reversed:false,risers,tread,...(widths?{widths}:{})};
      going+=c.length; z=high;
    }
    const prev=parts.at(-1);
    if(prev) {
      const pad=p.kind==="landing"?p:prev;
      const edge=p.kind==="flight"?p.stations![0]!:prev.stations!.at(-1)!;
      if(!pad.outline!.some((a,j)=>{
        const b=pad.outline![(j+1)%pad.outline!.length]!;
        return [edge.left,edge.right].every(v=>Math.abs(distance(a,v)+distance(b,v)-distance(a,b))<.001 && onEdge(v,[a,b],.001));
      })) fail("The whole flight edge must meet one landing edge");
    }
    // A whole revolution shares the first and last riser line without
    // overlapping any tread area. It still needs an arrival surface.
    const closed=p.stations && distance(centre(p.stations[0]!),centre(p.stations.at(-1)!))<.001;
    for(const cell of p.cells!){
      if(areaOf(subtract(cell,room))>1) fail("Stair outside its room");
      if(!p.openFrom && (closed || overlaps([cell],used))) {
        if(rows.length!==1 || p.kind!=="flight") fail("Overlapping flights or landings");
        const clear=base.build?.clearance??fail("A flight passing above itself requires clearance");
        const slab=m.levels[base.upper!]!.slab??fail("A flight passing above itself needs an arrival slab");
        const underside=arrivalUnderside(m,s,base.upper!,slab);
        const step=(index:number)=>1+Math.floor(p.stations![index]!.d/p.tread!+1e-7);
        const blocked=p.cells!.findIndex((q,j)=>underside(q)-p.z0-step(j)*slopeRise(p)<clear-.001);
        const first=blocked<0 ? 0 : step(blocked);
        if(first<2 || first>=p.risers!) fail("No landing under the requested clearance");
        p.openFrom=first;
        const open=aperture(p),prior:Pt[][]=[];
        for(const q of open) {
          if(overlaps([q],prior)) fail("The upper opening would overlap the arrival");
          prior.push(q);
        }
        // Check the exiting side of the whole arrival edge, including
        // the seam of a 360-degree opening with coincident end lines.
        const edge=p.stations!.at(-1)!;
        const w=distance(edge.left,edge.right);
        const exit=(v:Pt)=>({x:v.x+(edge.left.y-edge.right.y)/w,y:v.y+(edge.right.x-edge.left.x)/w});
        if(overlaps([[edge.left,edge.right,exit(edge.right),exit(edge.left)]],open))
          fail("Upper opening leaves no floor at the arrival");
      }
      used.push(cell);
    }
    parts.push(p);
  }
  const flights=parts.filter(p=>p.kind==="flight");
  const a=parts[0]!.stations![0]!, b=parts[0]!.stations![1]!;
  const dx=centre(b).x-centre(a).x,dy=centre(b).y-centre(a).y;
  const up=Math.abs(dx)>Math.abs(dy)?dx>0?"E":"W":dy>0?"N":"S";
  return {...base,form:"path",up,parts,going,entry:0,lanes:1,risers:riseCount,
    width:Math.min(...flights.map(p=>p.s1)),length:going,riser:Math.max(...flights.map(slopeRise)),
    tread:Math.min(...flights.map(p=>p.tread!)),slope:Math.max(...flights.map(p=>(p.z1-p.z0)/p.t1))};
}

export function stairPlan(run:VerticalRun,dir:RunDraw["dir"],cut:number,twin?:VerticalRun) {
  const out:RunDraw={path:run.path,device:"stair",dir,treads:[],outline:[],breaks:[],arrows:[]};
  const seg=(a:Pt,b:Pt)=>({x1:a.x,y1:a.y,x2:b.x,y2:b.y});
  const covered:Pt[][]=[];
  for(const p of twin?.parts??[]){
    if(p.stations) p.cells!.forEach((cell,i)=>{
      if(p.z0+(Math.floor(p.stations![i]!.d/p.tread!+1e-7)+1)*slopeRise(p)<=cut) covered.push(cell);
    });
    else if(p.z0<=cut) covered.push(...p.cells!);
  }
  const visible=(x:Pt,z:number)=>dir==="up"?z<=cut:!covered.some(c=>pointIn(x,c,.001));
  for(const p of run.parts){
    if(!p.stations){
      if(visible(p.outline![0]!,p.z0)) p.outline!.forEach((v,i,a)=>out.outline.push(seg(v,a[(i+1)%a.length]!)));
      continue;
    }
    let start:Pt|undefined,end:Pt|undefined;
    let trace:RunDraw["outline"]=[];
    const flush=()=>{
      if(start && end) {
        if(dir==="up") out.arrows.push({...seg(start,end),up:true,trace});
        else out.arrows.push({...seg(end,start),up:false,
          trace:trace.reverse().map(q=>({x1:q.x2,y1:q.y2,x2:q.x1,y2:q.y1}))});
        if(dir==="up") out.anchor??=start;
      }
      start=end=undefined;
      trace=[];
    };
    for(const [i,b] of p.stations.slice(1).entries()){
      const a=p.stations[i]!, k=Math.floor(a.d/p.tread!+1e-7);
      const z=p.z0+(k+1)*slopeRise(p);
      if((dir==="down" && k+1<(p.openFrom??1)) || !visible(mix(centre(a),centre(b)),z)) {
        if(dir==="up" && start) {out.breaks.push(seg(a.left,a.right));break;}
        flush();
        continue;
      }
      start??=centre(a);
      trace.push(seg(centre(a),centre(b)));
      end=centre(b);
      out.outline.push(seg(a.left,b.left),seg(a.right,b.right));
      if(Math.abs(a.d/p.tread!-k)<1e-7) out.treads.push(seg(a.left,a.right));
      if(i===p.stations.length-2) out.treads.push(seg(b.left,b.right));
    }
    flush();
  }
  return out;
}

export function sidePoint(s:Station,side:"left"|"right",inset=60) {
  return mix(s[side],s[side==="left"?"right":"left"],inset/distance(s.left,s.right));
}

/** Follow the free landing perimeter from one flight side to the next.
 * Enter and leave across a mouth, never draw a guard across either. */
export function landingRail(r:VerticalRun,p:RunPart,side:"left"|"right") {
  const i=r.parts.indexOf(p),prev=r.parts[i-1]!,next=r.parts[i+1]!;
  const from=stations(r,prev).at(-1)!,to=stations(r,next)[0]!;
  const start=sidePoint(from,side),end=sidePoint(to,side);
  const poly=[...(p.outline??rectToPoly(p.rect))];
  if((signedArea(poly)>0)===(side==="left")) poly.reverse();
  const n=poly.length;
  const edge=(q:Pt)=>poly.findIndex((v,j)=>onEdge(q,[v,poly[(j+1)%n]!],.001));
  const a=edge(start),b=edge(end);
  if(a<0||b<0) throw Error("Missing landing connection "+r.path);
  const corners=[start];
  const inside=side==="left"?-1:1;
  function normal(j:number) {
    const u=poly[j%n]!,v=poly[(j+1)%n]!,length=distance(u,v);
    return {x:(u.y-v.y)/length*inside,y:(v.x-u.x)/length*inside};
  }
  const inset=(q:Pt,t:Pt)=>({x:q.x+t.x*60,y:q.y+t.y*60});
  corners.push(inset(start,normal(a)));
  const last=b<a || (a===b && distance(start,poly[a]!)>distance(end,poly[b]!)) ? b+n:b;
  for(let j=a;j<last;j++){
    const u=normal(j),v=normal(j+1),k=1+u.x*v.x+u.y*v.y;
    if(k<1e-6) throw Error("Reversing landing edge "+r.path);
    corners.push(inset(poly[(j+1)%n]!,{x:(u.x+v.x)/k,y:(u.y+v.y)/k}));
  }
  corners.push(inset(end,normal(b)),end);
  const path=corners.filter((q,j)=>!j || distance(q,corners[j-1]!)>.001);
  if(path.some(q=>!pointIn(q,poly,.01))) throw Error("Landing rail does not fit "+r.path);
  return path;
}

export function treadMiddle(p:RunPart,a:Station,b:Station):Station {
  const d=(a.d+b.d)/2;
  if(p.stations) {
    let l=0,h=p.stations.length;
    while(l<h) {
      const j=(l+h)>>>1;
      const q=p.stations[j]!;
      if(Math.abs(q.d-d)<1e-6) return q;
      if(q.d<d) l=j+1;
      else h=j;
    }
  }
  return {d,left:mix(a.left,b.left),right:mix(a.right,b.right)};
}

/** Post centres sit on treads. Their station numbers are also attachment anchors. */
export function postStations(r:VerticalRun,p:RunPart) {
  const all=noses(r,p);
  const stride=Math.max(1,Math.floor((r.build?.post??900)/p.tread!));
  return all.slice(0,-1).flatMap((a,i)=>{
    if(i%stride && i!==all.length-2) return [];
    const b=all[i+1]!;
    return [{i,s:treadMiddle(p,a,b)}];
  });
}

export function stairSolids(run:VerticalRun) {
  const out:RunSolid[]=[];
  const b=run.build??{};
  const sides=b.side && b.side!=="both"?[b.side]:["left","right"] as const;
  for(const p of run.parts) {
    const part=stairId(run,p);
    function put(component:RunSolid["component"],ring:Pt[],lo:number|number[],hi:number|number[],step?:number) {
      const bottom=typeof lo==="number"?ring.map(()=>lo):lo;
      const top=typeof hi==="number"?ring.map(()=>hi):hi;
      if(top.some((h,i)=>h<=bottom[i]!)) throw Error("Invalid "+component+" depth on "+run.path+"/"+part);
      // A change of normal can twist an inclined quadrilateral. A plane
      // through its first three points alone would give a false soffit.
      const split=ring.length===4 && (bottom[0]!==bottom[2] || top[0]!==top[2]) &&
        Math.abs((ring[1]!.x-ring[0]!.x)*(ring[2]!.y-ring[3]!.y)-
          (ring[1]!.y-ring[0]!.y)*(ring[2]!.x-ring[3]!.x))>1e-5;
      for(const ids of split?[[0,1,2],[2,3,0]]:[ring.map((_,i)=>i)]) {
        const outline=ids.map(i=>ring[i]!);
        const low=ids.map(i=>bottom[i]!),high=ids.map(i=>top[i]!);
        out.push({kind:"box",component,part,...(step?{step}:{}),outline,rect:bounds(outline),
          z0:Math.min(...low),z1:Math.max(...high),bottom:low,top:high});
      }
    }
    if(p.kind==="landing") {
      for(const cell of p.cells??[p.outline??rectToPoly(p.rect)])
        put("stair",cell,p.z0-(b.waist??SLAB_T),p.z0);
      if(b.rail) for(const side of sides) {
        const path=landingRail(run,p,side);
        const next=run.parts[run.parts.indexOf(p)+1]!;
        const head=p.z0+b.rail;
        for(const [j,v] of path.slice(1).entries()){
          const u=path[j]!,end=j===path.length-2;
          const startZ=head+(j===path.length-2?slopeRise(next):0);
          const endZ=head+(j>=path.length-3?slopeRise(next):0);
          const band=thicken(u.x,u.y,v.x,v.y,40);
          const top=band.map(q=>distance(q,u)<distance(q,v)?startZ:endZ);
          put("handrail",band,top.map(h=>h-40),top);
          if(j===0 || end) continue;
          const n=Math.ceil(distance(u,v)/(b.post??900));
          for(let k=0;k<n;k++){
            const at=mix(u,v,k/n);
            put("post",rectToPoly({x1:at.x-15,x2:at.x+15,y1:at.y-15,y2:at.y+15}),p.z0,
              startZ+(endZ-startZ)*k/n-20);
          }
        }
      }
      continue;
    }
    if((b.rail || b.wall || b.curb) && p.s1-p.s0<=200) throw Error("Insufficient stair width for sides on "+run.path);
    const rows=stations(run,p), low=Math.min(p.z0,p.z1), rise=slopeRise(p);
    const height=(s:Station)=>low+rise*(1+s.d/p.tread!);
    for(const [j,to] of rows.slice(1).entries()) {
      const from=rows[j]!, i=Math.floor(from.d/p.tread!+1e-7)+1;
      const top=low+rise*i, za=height(from),zb=height(to);
      const ramp=(u:number,v:number)=>[u,u,v,v];
      put("stair",strip(from,to),b.waist?ramp(za-rise-b.waist,zb-rise-b.waist):top-rise-SLAB_T,top,i);
      for(const side of sides) {
        function band(a:number,c:number){
          const [u,v]=side==="left"?[a,c]:[c,a];
          return [sidePoint(from,side,u),sidePoint(from,side,v),sidePoint(to,side,v),sidePoint(to,side,u)];
        }
        if(b.curb) put("curb",band(0,40),top,ramp(za+b.curb,zb+b.curb),i);
        if(b.wall) put("sidewall",band(0,40),top,ramp(za+b.wall,zb+b.wall),i);
        if(b.rail) put("handrail",band(40,80),ramp(za+b.rail-40,zb+b.rail-40),ramp(za+b.rail,zb+b.rail),i);
      }
    }
    if(b.rail) for(const {s,i} of postStations(run,p)) for(const side of sides) {
      const a=sidePoint(s,side,45),v=sidePoint(s,side,75);
      const dx=(v.y-a.y)/2,dy=(a.x-v.x)/2;
      const corner=(p:Pt,k:number)=>({x:p.x+dx*k,y:p.y+dy*k});
      put("post",[corner(a,-1),corner(a,1),corner(v,1),corner(v,-1)],
          low+rise*(i+1),height(s)+b.rail-20,i+1);
    }
  }
  return out;
}
