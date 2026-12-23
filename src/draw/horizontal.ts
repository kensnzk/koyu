import { type Form } from "../core/derive.js";
import { type Model,type Pt,displayName,roundAreaM2 } from "../core/model.js";
import { formBodies,type FormBody } from "../core/bodies.js";
import { roomCells } from "../core/room-cells.js";
import { area,areaOf,gradient,pointIn,onEdge,bounds,splitByConvex } from "../core/poly.js";
import { jointMarks } from "../core/placed-details.js";
import { areaSchedule } from "../core/area-schedule.js";
import { plane } from "../core/plenum.js";
import type { SectionEntity } from "../core/section.js";
import { visibleFaces } from "./visible.js";
import { esc,r2 } from "./sheet.js";
import { northRotation } from "./drafting.js";
import { contours } from "./contours.js";
import { plot,largestCentre } from "./plot.js";
import { wording,type Language } from "./language.js";

function middle(poly:Pt[][]) {
  let x=0,y=0,a=0;
  for(const ring of poly) for(const [i,p] of ring.entries()){
    const q=ring[(i+1)%ring.length]!,k=p.x*q.y-p.y*q.x;
    x+=(p.x+q.x)*k;y+=(p.y+q.y)*k;a+=k;
  }
  const centre={x:x/(3*a),y:y/(3*a)};
  if(poly.reduce((n,p)=>n+Number(pointIn(centre,p)),0)%2) return centre;
  let bottom=Infinity,top=-Infinity,best=0,result=largestCentre(poly);
  for(const ring of poly) for(const p of ring){bottom=Math.min(bottom,p.y);top=Math.max(top,p.y);}
  for(const f of [.5,.25,.75,.15,.85,.05,.95]){
    const h=bottom+(top-bottom)*f,xs:number[]=[];
    for(const ring of poly) for(const [i,p] of ring.entries()){
      const q=ring[(i+1)%ring.length]!;
      if((p.y>h)!==(q.y>h)) xs.push(p.x+(h-p.y)*(q.x-p.x)/(q.y-p.y));
    }
    xs.sort((a,b)=>a-b);
    for(let i=1;i<xs.length;i+=2) if(xs[i]!-xs[i-1]!>best) {
      best=xs[i]!-xs[i-1]!;
      result={x:(xs[i]!+xs[i-1]!)/2,y:h};
    }
  }
  return result;
}

function outline(p:Pt[][]) {
  return contours(p)??p;
}

export function horizontal(model:Model,form:Form,kind:string,target:string,scale:number,lang:Language,
  show:(d:{name:string})=>boolean=()=>true) {
  const t=wording(lang),site=kind==="site",areas=kind==="areas",ceiling=kind==="ceiling";
  const level=site ? form.levels.find(l=>form.spaces.some(r=>r.indoor&&r.level===l.name))?.name : target;
  const rooms=form.spaces.filter(s=>s.level===level && s.outline.length);
  const bodies=formBodies(form);
  const plates=areas?[]:bodies.filter(b=>{
    if(!site && target!=="all" && b.level!==target) return false;
    return ceiling ? b.of==="slab" && b.kind==="ceiling" : b.of==="roof" || b.of==="slab" && b.kind==="roof";
  });
  if(site && !form.site.length) throw Error("The site view needs a site polygon");
  if(!site&&!areas&&!plates.length) throw Error("No "+kind+" surfaces for "+target);
  const title=site?t("SITE")+"   "+form.site.map(s=>s.path+"   "+roundAreaM2(s.areaM2)+" m²").join("   ") :
    t(kind.toUpperCase()+" PLAN")+(target==="all"?"":"    "+target);
  // Reuse the projection sweep in x,y. Merge coplanar strips. A sampled
  // curved surface keeps its perimeter instead of a line per triangle.
  const folded=new Set(form.roofs?.filter(r=>r.folded).map(r=>r.ref));
  const curved=new Set(model.roofs?.filter(r=>r.surface).map(r=>r.path));
  const volumes=new Map<string,typeof bodies>();
  if(ceiling) for(const b of bodies) if(b.of==="space"){
    const cells=volumes.get(b.ref)??[];
    cells.push(b);volumes.set(b.ref,cells);
  }
  const floors=new Map([...volumes].map(([ref,cells])=>[ref,
    roomCells(cells).map(({base})=>({base,box:bounds(base.poly)}))]));
  // CH is a vertical distance. A translating wall can move one ceiling
  // panel over several floor finishes or beyond the floor perimeter.
  function panelsFor(b:FormBody) {
    if(!ceiling) return [{b,ring:b.cap??b.poly,zs:b.top,room:undefined}];
    const cells:{b:FormBody,ring:Pt[],zs:number[],room?:FormBody}[]=[];
    const cover=plane(b.poly,b.bottom),box=bounds(b.poly);
    let pending=[b.poly];
    for(const {base,box:r} of floors.get(b.ref)??[]){
      if(!pending.length) break;
      if(r.x2<=box.x1 || r.x1>=box.x2 || r.y2<=box.y1 || r.y1>=box.y2) continue;
      const {inside,outside}=splitByConvex(pending,base.poly);
      for(const ring of inside) cells.push({b,ring,zs:ring.map(cover.at),room:base});
      pending=outside;
    }
    for(const ring of pending) cells.push({b,ring,zs:ring.map(cover.at)});
    return cells;
  }
  const panels=plates.flatMap(panelsFor).map(({b,ring,zs,room})=>{
    const slope=gradient(ring,zs);
    if(!slope) throw Error("Invalid panel on "+b.ref);
    const mean=zs.reduce((a,b)=>a+b,0)/zs.length;
    const z=zs[0]!-slope.x*ring[0]!.x-slope.y*ring[0]!.y;
    const base=room && plane(room.poly,room.bottom);
    const clear=base ? ring.map((p,i)=>zs[i]!-base.at(p)) : [];
    const planeId=(q:Pt,z:number)=>[r2(q.x*1e5),r2(q.y*1e5),r2(z)].join("/");
    const group=curved.has(b.ref) ? "surface" : planeId(slope,z)+
      (base ? "/"+planeId(gradient(room!.poly,room!.bottom)!,base.at({x:0,y:0})) : "");
    const face:SectionEntity={class:"beyond",of:b.of,ref:b.ref,kind:group,depth:mean,polygon:ring.map(p=>({u:p.x,z:p.y}))};
    return {face,zs,ring,slope,clear,box:bounds(ring),at:(p:Pt)=>slope.x*p.x+slope.y*p.y+z};
  }).sort((a,b)=>(ceiling?-1:1)*(a.face.depth-b.face.depth));
  const data=new Map<SectionEntity,typeof panels[number]>(),ranges=new Map<string,[number,number,number,number]>();
  for(const p of panels){
    data.set(p.face,p);
    const key=p.face.ref+" "+p.face.kind;
    const [lo,hi,b,t]=ranges.get(key)??[Infinity,-Infinity,Infinity,-Infinity];
    ranges.set(key,[Math.min(lo,...p.zs),Math.max(hi,...p.zs),Math.min(b,...p.clear),Math.max(t,...p.clear)]);
  }
  // A high ridge can lift the mean of an entire panel above a canopy
  // over its low eave. Compare heights only on the shared footprint.
  const active:typeof panels=[], masks=new Map<typeof panels[number],Pt[][]>();
  if(!ceiling) for(const a of panels.slice().sort((a,b)=>a.box.x1-b.box.x1)){
    for(let i=active.length-1;i>=0;i--){
      const b=active[i]!;
      if(b.box.x2<=a.box.x1){active.splice(i,1);continue;}
      if((a.face.ref===b.face.ref && !folded.has(a.face.ref)) || b.box.y2<=a.box.y1 || b.box.y1>=a.box.y2) continue;
      const overlap=splitByConvex([a.ring],b.ring).inside[0];
      if(!overlap) continue;
      const below=overlap.every(q=>a.at(q)<=b.at(q)+1e-6);
      if(!below && !overlap.every(q=>b.at(q)<=a.at(q)+1e-6)) throw Error("Intersecting roof faces "+a.face.ref+" and "+b.face.ref);
      const lower=below?a:b,upper=below?b:a;
      if(lower.face.depth<upper.face.depth) continue;
      masks.set(lower,splitByConvex(masks.get(lower)??[lower.ring],upper.ring).outside);
    }
    active.push(a);
  }
  const visible=visibleFaces(panels.flatMap(p=>masks.get(p)?.map(ring=>{
    const face={...p.face,polygon:ring.map(q=>({u:q.x,z:q.y}))};
    data.set(face,p);
    return face;
  })??[p.face]),new Set());
  const marks=site||areas?[]:(form.joints??[]).flatMap(d=>{
    if(!show(d) || (target!=="all" && d.level!==target)) return [];
    const host=ceiling?d.hosts.ceiling:d.hosts.roof;
    if(!host || !visible.some(([f,rings])=>f.ref===host.ref &&
      (rings.some(r=>onEdge(d.origin,r)) || rings.filter(r=>pointIn(d.origin,r)).length%2===1))) return [];
    return jointMarks(d,"plan").map(mark=>({...mark,ref:d.ref}));
  });
  const points=function*(){
    if(site) for(const p of form.site) yield* p.points;
    for(const r of rooms) for(const p of r.outline) yield* p;
    for(const b of plates) yield* (ceiling?b.poly:b.cap??b.poly);
    for(const mark of marks) yield* mark.points;
  };
  const g=plot(points(),scale,lang,title,areas?74:56);
  if(site) {
    for(const p of form.site){
      g.shape("site",p.path,[p.points],"#fafbf8",'stroke-width="1.5"');
      for(const [i,a] of p.points.entries()){
        const b=p.points[(i+1)%p.points.length]!;
        g.label({x:(a.x+b.x)/2,y:(a.y+b.y)/2},[String(r2(Math.hypot(b.x-a.x,b.y-a.y)))]);
      }
    }
    if(model.azimuth) g.out.push(`<g transform="translate(38 74) rotate(${northRotation(model.azimuth.deg)})"><path d="M0 -20L5 10L0 4L-5 10Z" fill="#142934"/><text y="-24" text-anchor="middle" font-size="11">N</text></g>`);
  }
  for(const s of rooms){
    const rings=outline(s.outline),centre=middle(rings);
    if(site||areas||ceiling)
      g.shape("space",s.path,rings,s.void?"white":s.outside?"#e2efdf":s.semiOutdoor?"#f6ebd5":"#edf2f4",'stroke-width="1.3"');
    if(!areas) continue;
    const name=displayName(model.spaces.get(s.path)!);
    if(s.void) {g.label(centre,[name,t("EXCLUDED")]);continue;}
    const measured=areaOf(s.outline)/1e6;
    const precise=form.storeys?.rooms.find(r=>r.ref===s.path)?.area ?? model.spaces.get(s.path)?.curvedRegion?.areaM2 ?? measured;
    const value=roundAreaM2(s.areaM2??0);
    if(roundAreaM2(precise)!==value) throw Error("Area mismatch "+s.path);
    const delta=precise-measured;
    const p=rings[0]!;
    const rect=p.length===4&&rings.length===1&&Math.abs((p[1]!.x-p[0]!.x)*(p[3]!.x-p[0]!.x)+(p[1]!.y-p[0]!.y)*(p[3]!.y-p[0]!.y))<.001;
    const side=(i:number)=>Math.hypot(p[i]!.x-p[0]!.x,p[i]!.y-p[0]!.y)/1000;
    const equation=Math.abs(delta)>.00001 ?
      measured.toFixed(4)+(delta>0?" + ":" - ")+Math.abs(delta).toFixed(4) :
      rect && Math.abs(side(1)*side(3)-measured)<.00001 ? r2(side(1))+" × "+r2(side(3))+" m" : "";
    g.out.push(`<g data-area="${value}" data-outline="${measured}" data-curve="${delta}"><title>${esc(name)} / ${s.outline.map(a=>area(a)/1e6).join(" + ")} m²</title></g>`);
    g.label(centre,[name,...(equation?[equation]:[]),value.toFixed(2)+" m²"]);
  }
  if(areas){
    const sum=areaSchedule(form).levels.find(l=>l.level===target);
    if(!sum||!rooms.length) throw Error("No spaces for "+target);
    const page=g.sheet();
    const note=[["INDOOR",sum.indoorM2],["semi-outdoor",sum.semiOutdoorM2],["OUTDOOR",sum.outdoorM2]] as const;
    g.out.push(`<text x="18" y="${page.height-20}" font-size="11">${note.map(([l,v])=>t(l)+" "+v.toFixed(2)+" m²").join("   /   ")}</text>`);
    return g.sheet();
  }

  for(const [f,rings] of visible){
    const {slope}=data.get(f)!;
    const [low,high,c0,c1]=ranges.get(f.ref+" "+f.kind)!;
    const fall=Math.hypot(slope.x,slope.y);
    g.shape(kind,f.ref,rings,site?"#c4d3d6":ceiling?(fall>1e-7?"#e5ecef":"#f8fafb"):slope.x+slope.y>0?"#c8d9db":"#e5eaed",
      `data-low="${r2(low)}" data-high="${r2(high)}" stroke-width="1.2"`);
    if(site || (ceiling && areaOf(rings)*scale*scale<320)) continue;
    const c=middle(rings),v=g.pos(c);
    const values:string[]=[];
    if(ceiling){
      const room=model.spaces.get(f.ref);
      if(room) values.push(displayName(room));
      if(Number.isFinite(c0)) values.push("CH "+r2(c0)+(c1-c0>.01?" – "+r2(c1):""));
    }else values.push(f.ref);
    values.push((ceiling?"CL ":"Z ")+r2(low)+(Math.abs(high-low)>.01?" – "+r2(high):""));
    if(fall>.000001 && f.kind!=="surface"){
      values.push(t("slope")+" "+r2(fall*100)+"%");
      g.out.push(`<path data-fall="${fall}" d="M-18 0H18 M11 -4L18 0L11 4" transform="translate(${v.x} ${v.y}) rotate(${Math.atan2(slope.y,-slope.x)*180/Math.PI})" stroke="#203c4a" stroke-width="1.5" fill="none"/>`);
    }
    g.label(c,values,10,0,values.length>2?36:0);
  }
  for(const mark of marks)
    g.shape("joint",mark.ref,[mark.points],mark.kind==="part"?"white":"none",'stroke-width=".9"',mark.kind==="part");
  return g.sheet();
}
