import { sectionContacts } from "./core/section.js";
import { openingProjection } from "./core/detail.js";
import { projectionKind } from "./draw/view-fields.js";
import { bounds, clipHalf, hull, signedArea } from "./core/poly.js";
import { canonicalBoundaryOrder, canonicalOpeningOrder, type Model, type Pt } from "./core/model.js";
import type { FormBody } from "./core/bodies.js";
import { fittedCrossing } from "./core/joints.js";
import { EPS } from "./core/tolerance.js";
import { openingInterval, type Form } from "./core/derive.js";
import { partConflicts, strokeExtent } from "./core/detail.js";
import type { InspectProjection } from "./draw/prepare.js";
import { auditGeometry, checked, type Audit } from "./geometry-audit.js";
import { detailSelection, type Drawing, type Frame, type View, units } from "./draw/print.js";
import { checkPrintedGeometry, groupAt, measuredStrokes, openingOutline, printedDimensions, printedScale } from "./printed-geometry.js";
import { tablePageCount } from "./draw/tables.js";
import type { Language } from "./draw/language.js";
import type { Measurements } from "./draw/drafting.js";
import { cutLine, links, detailHosts } from "./draw/references.js";
import { openingGroups, prepareSchedule } from "./draw/schedule.js";
import { esc, subjectAttrs, r2 } from "./draw/sheet.js";
import { tagInCrop } from "./draw/opening-tags.js";

const attr=(s:string)=>esc(s).replace(/"/g,"&quot;");

// Only inspect our own printed groups. The same string can also
// appear elsewhere on the sheet, including the imported title block.
function labels(svg:string, marker:string, count:number) {
  const start=svg.indexOf(marker);
  if(start<0)return [];
  const text:string[]=[];
  const tokens=/<g\b|<\/g>|<text\b[^>]*>([^<]*)<\/text>/g;
  tokens.lastIndex=start;
  let depth=1;
  for(let m; (m=tokens.exec(svg));) {
    if(m[1]!==undefined) {
      text.push(m[1]);
      if(text.length===count) break;
    } else if(m[0]==="<g") depth++;
    else if(!--depth)break;
  }
  return text;
}
export function auditDrawings(model:Model,form:Form,drawings:Drawing[],pages:Map<string,string>,a:Audit,
    paper?:{frames:Map<string,Frame>;language:Language;measurements:Map<View,Measurements>}) {
  // A straight run is reconstructed from the placement. It cannot
  // independently certify the placement's width or detect a lost row.
  const hosts=canonicalBoundaryOrder(model);
  const source=hosts.map(canonicalOpeningOrder);
  const remaining=source.map(rows=>new Set(rows.keys()));
  const details=new Map(form.detailInstances?.map(d=>[d.ref,d]));
  if(details.size!==(form.detailInstances?.length??0))a.errors.push("Duplicate opening detail");
  for(const o of form.openings){
    const declared=source[o.boundary]?.[o.index];
    if(!declared || !remaining[o.boundary]!.delete(o.index)){
      a.errors.push("Unknown or duplicate opening "+o.ref);
      return;
    }
    const host=hosts[o.boundary]!;
    const level=o.level ? model.levels[o.level]?.z : undefined;
    const [bottom,head]=level==null ? [0,0] : openingInterval(model,declared,level);
    if(o.detail!==declared.detail || (o.detail && level!=null && host.kind==="wall" && !host.air &&
        details.get(o.ref)?.name!==o.detail))a.errors.push("Missing or wrong opening detail "+o.ref);
    if(o.a!==host.a || o.b!==host.b || o.kind!==declared.kind || o.w!==declared.w || o.z0!==bottom || o.z1!==head)
      a.errors.push("Schedule mismatch with source "+o.ref);
  }
  for(const [i,missing] of remaining.entries())for(const j of missing)
    a.errors.push("Missing opening at "+(hosts[i]!.file??"input")+" line "+source[i]![j]!.line);
  const holes=form.storeys && new Map(form.storeys.traces.flatMap(t=>t.openings.map(h=>[h.ref,h] as const)));
  const groups=openingGroups(model,form,source);

  for(const g of groups) {
    for(const o of g.members) {
      const h=g.sample;
      const hole=holes?.get(o.ref);
      if((holes && (!hole || Math.abs(hole.to-hole.from-o.w)>.01)) || o.w!==h.w || o.style!==h.style || o.panels!==h.panels ||
        o.detail!==h.detail || o.z1-o.z0!==h.z1-h.z0) a.errors.push("Schedule mismatch "+g.code+" "+o.ref);
      checked(a,"scheduledOpenings");
    }
    if(g.front.length) {
      const extent=(axis:"x"|"y")=>g.front.flatMap(s=>strokeExtent(s,axis));
      for(const [axis,start,length] of [["x",g.origin,g.sample.w],["y",g.sill,g.sample.z1-g.sample.z0]] as const){
        const range=extent(axis);
        if(Math.min(...range)>start+.01 || Math.max(...range)<start+length-.01) a.errors.push("Incomplete front "+g.code);
      }
      checked(a,"fronts");
    }
  }
  for(const d of [...form.detailInstances??[],...form.joints??[]]) {
    const o=form.openings.find(q=>q.ref===d.ref);
    if("host" in d){
      const datum=o?.level && model.levels[o.level]?.z;
      if(!o || !d.opening || typeof datum!=="number" || o.w!==d.opening.width ||
          !(Math.abs(o.z0-datum-d.opening.sill)<.001 && Math.abs(o.z1-datum-d.opening.head)<.001))
        a.errors.push("Detail opening mismatch "+d.ref);
    }
    if("host" in d && d.insert) {
      try{ for(const conflict of partConflicts(d)) a.warnings.push(d.ref+" "+conflict+" (check projected depths)"); }
      catch(err){a.warnings.push(d.ref+" "+(err as Error).message);}
    }
    for(const shape of d.shapes) if(shape.kind==="dim") {
      if(!Number.isFinite(Math.hypot(shape.a.x-shape.b.x,shape.a.y-shape.b.y))) a.errors.push("Unresolved dimension "+d.ref);
      checked(a,"detailDimensions");
    }
    checked(a,"details");
  }
  for(const d of drawings) {
    const problem=(msg:string)=>a.errors.push(d.id+" "+msg);
    const first=d.views[0]!;
    const frame=paper?.frames.get(d.frame);
    let count=1;
    if(d.views.length===1){
      if(first.kind==="schedule")count=prepareSchedule(groups,first.target,first.opts).batches.length;
      else if(["index","finishes","parts"].includes(first.kind)){
        if(frame)count=tablePageCount(model,form,drawings,first,frame.viewport!,paper!.language);
        else if(!pages.has(d.id))while(pages.has(d.id+"-"+(count+1)))count++;
      }
    }
    const ids=count>1 ? Array.from({length:count},(_,i)=>d.id+"-"+(i+1)) : [d.id];
    const parts=ids.map(id=>{
      const page=pages.get(id);
      if(!page || !page.startsWith("<svg ") || !page.slice(0,page.indexOf(">")).includes(subjectAttrs("drawing",id)))
        problem("missing or wrong page "+id);
      if(frame && page){
        const [w,h]=frame.size;
        if(!page.slice(0,page.indexOf(">")).includes(`width="${w}mm" height="${h}mm" viewBox="0 0 ${w} ${h}"`))
          problem("paper size or viewBox differs on "+id);
      }
      const cells=(page??"").split(/<g transform="translate\([^"]+\)" data-scale="/).slice(1);
      if(cells.length!==d.views.length)problem("wrong number of views on "+id);
      for(const [index,v] of d.views.entries()){
        const cell=cells[index]??"";
        if(!cell.startsWith(v.scale+'" '+subjectAttrs(v.kind,v.target)+">"))
          problem("wrong view or scale on "+id+" "+v.kind+" "+v.target);
        if(!["index","finishes","parts","schedule"].includes(v.kind)){
          if(!printedScale(cell,units) || !cell.includes("<svg xmlns="))problem("printed scale or content on "+id+" "+v.kind);
          checked(a,"printedScales");
        }
      }
      return cells;
    });
    // Keep repeated targets and equally named dimensions on shared pages independent.
    for(const [index,v] of d.views.entries()){
      const svg=parts[0]![index]??"";
      const measure=paper?.measurements.get(v);
      if(v.kind==="stair") {
        const run=form.runs.find(r=>r.device==="stair" && r.path===v.target);
        if(!run || !measure?.stairText?.length || !measure.contours.length ||
            measure.stairText.some(t=>!svg.includes(t))) problem("Missing stair ink or dimensions "+v.target);
        if(run && !v.opts.has("view") && run.form!=="path"){
          const count=run.parts.reduce((n,p)=>n+(p.kind==="flight"?Math.max(1,p.risers!-1):1),0);
          for(const role of ["tread-plan","tread-profile"]) if(svg.split('data-of="'+role+'"').length-1!==count)
            problem("Incorrect "+role+" count "+v.target);
          if(!svg.includes(run.risers+" × "+r2(run.riser))) problem("Incorrect stair rise "+v.target);
        }
        checked(a,"printedStairs");
      }
      const dimensions=printedDimensions(svg);
      if(measure?.origin){
        checkPrintedGeometry(svg,v,measure,units/v.scale,problem,dimensions);
        checked(a,"printedContours",measure.contours.length);
      }else if(paper && svg && ["plan","section","elevation"].includes(projectionKind(v.kind))){
        problem("missing model coordinates for "+v.kind+" "+v.target);
      }
      // A row starts with a baseline and has a witness line at every tick.
      // Measure the printed paths so a stale label and data-mm cannot agree by accident.
      if(v.opts.has("dims")) for(const {ticks,labels} of dimensions){
        if(ticks.length<2 || labels.length!==ticks.length-1)problem("missing grid dimension or witness");
        for(const [i,[,mm,value]] of labels.entries()){
          const measured=Math.abs(ticks[i+1]!-ticks[i]!)*v.scale/units;
          if(mm!==value || !Number.isFinite(measured+Number(mm)) || Math.abs(measured-Number(mm))>.005001)
            problem("printed grid dimension "+mm);
          checked(a,"gridLabels");
        }
      }
      const related=links(v,drawings);
      for(const {id} of related) {
        if(!pages.has(id) && !pages.has(id+"-1")) problem("missing linked page "+id);
        if(v.kind!=="schedule" && labels(svg,subjectAttrs("reference",id),1)[0]!==esc(id))
          problem("missing reference to "+id);
        checked(a,"references");
      }
      if(projectionKind(v.kind)==="plan"){
        const z=form.plans.find(p=>p.level===v.target)?.cutZ;
        const show=detailSelection(model,v.opts.get("details"));
        for(const d of form.detailInstances??[]){
          if(!d.insert || !d.planSeams)continue;
          const o=form.openings.find(p=>p.ref===d.ref);
          if(!o || o.level!==v.target || z===undefined || z<o.z0 || z>=o.z1)continue;
          const marker=subjectAttrs("opening",o.ref)+' data-detail="'+attr(d.name)+'"';
          const drawing=groupAt(svg,marker);
          if(show(o)!==!!drawing || (drawing && d.shapes.some(s=>s.view==="plan" && "segments" in s &&
              !drawing.includes("<path "+subjectAttrs(s.kind,s.id)+" ")))) problem("printed plan replacement "+d.ref);
        }
      }
      if((projectionKind(v.kind)==="plan") && ["all","typed"].includes(v.opts.get("tags")??"")){
        const targets=related.filter(r=>r.view.kind==="schedule");
        const listed=new Set(targets.flatMap(t=>prepareSchedule(groups,t.view.target,t.view.opts).batches.flat().map(g=>g.code)));
        for(const g of groups) for(const o of g.members) {
          if(o.level!==v.target || (v.opts.get("tags")==="typed" && !o.asset)) continue;
          if(!tagInCrop(form,o,v.opts.get("crop")))continue;
          const marker=subjectAttrs("opening",o.ref)+' data-tag="'+attr(g.code)+'"';
          if(labels(svg,marker,1)[0]!==esc(g.code)) problem("missing tag "+g.code+" "+o.ref);
          if(targets.length && !listed.has(g.code)) problem("code "+g.code+" absent from linked schedules");
          checked(a,"planTags");
        }
      }
      if(v.kind==="schedule"){
        const {batches}=prepareSchedule(groups,v.target,v.opts);
        for(const [i,batch] of batches.entries()){
          const output=parts[i]?.[index];
          if(!output) {problem("missing schedule page "+(i+1)); continue;}
          if(related.length &&
             !output.includes(">"+esc(related.map(r=>r.view.target+" / "+r.id).join("     "))+"</text>"))
            problem("missing schedule references on "+ids[i]);
          if(output.split('<g data-code="').length-1!==batch.length)problem("wrong number of schedule groups on "+ids[i]);
          for(const group of batch) {
            const marker='data-code="'+attr(group.code)+'" data-count="'+group.members.length+'"';
            const card=groupAt(output,marker);
            if(!card)
              problem("printed count for "+group.code);
            const o=group.sample,qty=group.members.length;
            const fields=v.opts.get("fields")?.split(",").filter(k=>k!=="front");
            const values=new Map<string,string>([["code",group.code],["qty",String(qty)],
              ["width",String(o.w)],["height",String(o.z1-o.z0)],["sill",String(group.sill)],
              ["head",String(group.sill+o.z1-o.z0)]]);
            const expected=fields ? fields.map(k=>values.get(k)) :
              [group.code+(qty===1 && o.name?" / "+o.name:""),"× "+qty,String(o.w),String(o.z1-o.z0)];
            const words=labels(output,marker,fields ? expected.length : 10);
            if(expected.some((value,j)=>value!=null && words[j]!==esc(value)))
              problem("printed schedule text for "+group.code);
            if(!fields){
              if(words[9]!==group.sill+" / "+(group.sill+o.z1-o.z0))problem("printed sill or head for "+group.code);
              const ticks=Array.from(card.matchAll(/<path d="M0 0v-7 M([^ ]+) 0v-7/g),m=>Number(m[1]));
              if(ticks.length!==2 || ![o.w,o.z1-o.z0].every((mm,j)=>Math.abs(ticks[j]!*v.scale-mm)<.01))
                problem("printed schedule dimensions for "+group.code);
            }
            if(!fields || v.opts.get("fields")!.split(",").includes("front")){
              if(group.front.length && detailSelection(model,v.opts.get("details"))(o)){
                if(measuredStrokes(card,group.front,1/v.scale)!==undefined)problem("printed front for "+group.code);
              }else if(!openingOutline(card,v.scale,o.w,o.z1-o.z0)){
                problem("printed opening outline for "+group.code);
              }
            }
            for(const m of group.members) if(!card.includes(subjectAttrs("opening",m.ref))) problem("missing "+m.ref);
            checked(a,"printedGroups");
          }
        }
      }
      if(v.kind==="detail"){
        const instance=v.opts.has("for") ? detailHosts(form,v)[0] :
          form.details?.find(detail=>detail.name===v.target.normalize("NFC"));
        const panels=svg.split('<g data-view="').slice(1);
        const selected=v.opts.get("view");
        for(const view of ["plan","section","elevation"]){
          if(selected && selected!==view)continue;
          const strokes=instance?.shapes.filter(s=>s.view===view).filter(s=>"segments" in s)??[];
          const missing=measuredStrokes(panels.find(p=>p.startsWith(view+'"'))??"",strokes,units/v.scale);
          if(missing!==undefined)problem("printed detail path "+v.target+" "+view+" "+missing);
        }
        for(const shape of instance?.shapes??[]) {
          if(shape.kind!=="dim" || (selected && selected!==shape.view))continue;
          const panel=panels.find(s=>s.startsWith(shape.view+'"'))??"";
          const mm=Math.hypot(shape.b.x-shape.a.x,shape.b.y-shape.a.y);
          const mark=subjectAttrs("dim",shape.id);
          const distance=groupAt(panel,mark).match(/<path d="M0 0 V[^ ]+ M([^ ]+) 0 V/);
          if(!distance || !(Math.abs(Number(distance[1])-mm*units/v.scale)<=.005001) ||
              labels(panel,mark,1)[0]!==String(Number(mm.toFixed(3))))
            problem("printed dimension "+v.target+" "+shape.view+" "+shape.id);
          checked(a,"printedDimensions");
        }
      }
    }
  }
}

type Span={left:number;right:number;lo:number;hi:number};
function extend(span:Span,u:number,z:number) {
  span.left=Math.min(span.left,u); span.right=Math.max(span.right,u);
  span.lo=Math.min(span.lo,z); span.hi=Math.max(span.hi,z);
}
const empty=():Span=>({left:Infinity,right:-Infinity,lo:Infinity,hi:-Infinity});

// A floor and a ceiling may have the same room reference. Preserve both
// the kind and the multiplicity of the individual panels. Compare corners
// before any removal of hidden lines or merging of adjacent contours.
function panel(body:FormBody,u:(p:Pt)=>number,depth:(p:Pt)=>number,elevation:boolean) {
  const base=body.poly, cap=body.cap??base;
  const eps=body.cap?1e-7:EPS;
  const points:Pt[]=[];
  if(!elevation){
    const distances=(body.cap?[...base,...cap]:base).map(depth);
    const lo=Math.min(...distances),hi=Math.max(...distances);
    if(body.cap ? hi<=eps || lo>eps : lo>=-eps && hi>eps || hi<=eps && lo< -eps)return;
  }
  function edge(p:Pt,q:Pt,z:number,h:number){
    if(elevation){points.push({x:u(p),y:z});return;}
    const a=depth(p),b=depth(q);
    if(Math.abs(a)<=eps)points.push({x:u(p),y:z});
    if((a< -eps && b>eps)||(a>eps && b< -eps)){
      const f=a/(a-b);
      points.push({x:u(p)+f*(u(q)-u(p)),y:z+f*(h-z)});
    }
  }
  for(let i=0;i<base.length;i++){
    const j=(i+1)%base.length;
    edge(base[i]!,base[j]!,body.bottom[i]!,body.bottom[j]!);
    edge(cap[i]!,cap[j]!,body.top[i]!,body.top[j]!);
    if(body.cap && !elevation)edge(base[i]!,cap[i]!,body.bottom[i]!,body.top[i]!);
  }
  if(!points.length)return;
  const ring=hull(points);
  if(body.cap) return Math.abs(signedArea(ring))>=1e-6 ? ring : undefined;
  const {x1,x2,y1,y2}=bounds(points);
  if(x2-x1<=EPS)return;
  if(!ring.length && body.of==="roof")return [points.find(p=>p.x===x1)!,points.find(p=>p.x===x2)!];
  if(ring.length && (!elevation || y2-y1>EPS))return ring;
}

type Projection=Parameters<InspectProjection>[0];
function comparePanels(form:Form,section:Projection,elevation:boolean,bodies:Map<string,FormBody[]>,
    u:(p:Pt)=>number,depth:(p:Pt)=>number,a:Audit){
  const masks=new Map<string,[number,number][]>();
  const key=(p:{of:string;ref:string;kind?:string})=>[p.of,p.kind,p.ref].join(" ");
  function omit(k:string,x:number,y:number){
    const rows=masks.get(k)??[];
    rows.push([x,y]); masks.set(k,rows);
  }
  const tracked=(of:string)=>of==="opening"||of==="slab"||of==="roof";
  const inserts=new Set<string>();
  for(const r of section.replacements??[]){
    if(!r.joint)inserts.add(r.ref);
    for(const j of r.joins??[])omit(key({...j,of:"slab"}),Math.min(j.from,r.clip.left),Math.max(j.to,r.clip.right));
    if(r.joint){
      const joint=form.joints?.find(d=>d.ref===r.ref);
      if(!joint)throw Error("Unknown joint "+r.ref);
      const trace=form.storeys?.traces.find(t=>t.ref===joint.boundaryRef);
      const cross=trace ? fittedCrossing(trace,{u,behind:depth},joint) :
        (_z:number,x:number)=>r.centre+r.across*x;
      // The combined clip can include another host's replacement. Project
      // each window separately, including every bend in a fitted wall.
      for(const w of joint.windows??[]){
        const host=joint.hosts[w.target];
        if(w.view!=="section" || !host || !tracked(host.of))continue;
        const lo=joint.datum+Math.min(w.a.y,w.b.y),hi=joint.datum+Math.max(w.a.y,w.b.y);
        const heights=[lo,hi,...(trace?.rows??[]).map(q=>q.z).filter(z=>z>lo && z<hi)];
        const xs=heights.flatMap(z=>[w.a.x,w.b.x].map(x=>{
          const at=cross?.(z,x);
          if(at==null)throw Error("Missing joint crossing "+r.ref);
          return at;
        }));
        // A roof host names the entire roof. Its fitted bodies can carry
        // a kind even though the host reference has none.
        const keys=new Set((bodies.get(host.of+" "+host.ref)??[])
          .filter(b=>!host.kind || host.kind===b.kind || host.kind==="floor" && b.kind==="platform").map(key));
        for(const k of keys)omit(k,Math.min(...xs),Math.max(...xs));
      }
    }
  }
  // With a local insert, the remaining pieces can be subdivided differently.
  // Measure only the area outside its stations, separately for each host.
  function outside(k:string,ring:Pt[]){
    const windows=masks.get(k);
    if(!windows)return;
    let rest=[ring];
    for(const [left,right] of windows)rest=rest.flatMap(p=>[
      clipHalf(p,{x:left,y:0},{x:left,y:1},true,1e-6),
      clipHalf(p,{x:right,y:0},{x:right,y:1},false,1e-6)
    ]).filter(p=>p.length);
    return rest.reduce((sum,p)=>sum+Math.abs(signedArea(p)),0);
  }
  const areas=new Map<string,number>();
  const actual=new Map<string,Map<number,Pt[][]>>();
  const bucket=(poly:Pt[])=>Math.floor(Math.min(...poly.map(p=>p.x)));
  for(const e of section.entities){
    if(!tracked(e.of)||(!elevation && e.class!=="cut"))continue;
    const k=key(e),p=e.polygon.map(v=>({x:v.u,y:v.z}));
    if(p.length<2) throw Error("Empty projection of "+k);
    const rest=outside(k,p);
    if(rest!==undefined){areas.set(k,(areas.get(k)??0)+rest);continue;}
    const rows=actual.get(k)??new Map<number,Pt[][]>();
    const x=bucket(p),bin=rows.get(x)??[];
    bin.push(p); rows.set(x,bin); actual.set(k,rows);
  }
  for(const pieces of bodies.values())for(const b of pieces){
    if(!tracked(b.of) || b.of==="opening" && inserts.has(b.ref))continue;
    const expected=panel(b,u,depth,elevation);
    if(!expected)continue;
    const k=key(b),rest=outside(k,expected);
    if(rest!==undefined){areas.set(k,(areas.get(k)??0)-rest);continue;}
    const rows=actual.get(k),x=bucket(expected);
    let matched=false;
    for(const i of [x,x-1,x+1]){
      const bin=rows?.get(i);
      if(!bin)continue;
      const index=bin.findIndex(points=>points.length===expected.length &&
        expected.every(p=>points.some(q=>Math.abs(p.x-q.x)<.01 && Math.abs(p.y-q.y)<.01)));
      if(index<0)continue;
      bin.splice(index,1);
      if(!bin.length)rows!.delete(i);
      matched=true;
      break;
    }
    if(!matched)throw Error("Incomplete projection of "+k+" at "+expected[0]!.x);
    checked(a,elevation?"elevationPanels":b.of==="opening"?"sectionOpeningCuts":"sectionSurfaces");
  }
  for(const [k,rows] of actual)if(rows.size)throw Error("Unexpected projection of "+k);
  for(const [k,delta] of areas)if(Math.abs(delta)>1)throw Error("Projection outside detail differs for "+k);
}

/** Compare projected vertices with the full XYZ envelope of the referenced
 * scene bodies in the exact frame of each requested view. */
export function reviewProjections(model:Model,form:Form,a:Audit):InspectProjection {
  const bodies=auditGeometry(model,form,a);
  return (section,elevation)=>{
    if(!elevation && !section.entities.some(e=>e.class==="cut")) throw Error("Section crosses no bodies");
    const q=cutLine(section);
    const dx=q.x2-q.x1,dy=q.y2-q.y1,len=Math.hypot(dx,dy);
    const u=(p:Pt)=>((p.x-q.x1)*dx+(p.y-q.y1)*dy)/len;
    const depth=(p:Pt)=>((p.y-q.y1)*dx-(p.x-q.x1)*dy)/len;
    const spans=new Map<string,Span>(), observed=new Map<string,Span>();
    function envelope(k:string,set:FormBody[]) {
      const span=empty();
      for(const b of set)for(let i=0;i<b.poly.length;i++){
        extend(span,u(b.poly[i]!),b.bottom[i]!);
        extend(span,u((b.cap??b.poly)[i]!),b.top[i]!);
      }
      spans.set(k,span);
      return span;
    }
    for(const e of section.entities){
      const k=e.of+" "+e.ref;
      const set=bodies.get(k);
      if(!set?.length) throw Error("Missing scene subject "+k);
      const {lo,hi,left,right}=spans.get(k)??envelope(k,set);
      if(e.polygon.some(p=>!Number.isFinite(p.u+p.z) || p.z<lo-.01 || p.z>hi+.01 || p.u<left-.01 || p.u>right+.01))
        throw Error("Projection mismatch "+k);
      if(elevation || e.class==="cut"){
        const seen=observed.get(k)??empty();
        for(const p of e.polygon)extend(seen,p.u,p.z);
        observed.set(k,seen);
      }
      checked(a,elevation?"elevationFaces":"sectionFaces");
    }
    if(!elevation && model.version===openingProjection.version) {
      for(const [message,continuation] of sectionContacts(form,section)) {
        const issues=continuation?a.warnings:a.errors;
        const located=message+" along ("+[q.x1,q.y1]+") to ("+[q.x2,q.y2]+")";
        if(!issues.includes(located)) issues.push(located);
      }
    }
    comparePanels(form,section,elevation,bodies,u,depth,a);
    if(!elevation)return;
    function requireSpan(k:string,expected:Span) {
      const actual=observed.get(k);
      if(!actual || actual.lo>expected.lo+.01 || actual.hi<expected.hi-.01 ||
          actual.left>expected.left+.01 || actual.right<expected.right-.01)
        throw Error("Incomplete projection of "+k);
      checked(a,"elevationSubjects");
    }
    for(const [k,set] of bodies){
      const b=set[0]!;
      if(b.of==="space")continue;
      const want=spans.get(k)??envelope(k,set);
      if(want.right-want.left>EPS && want.hi-want.lo>EPS)requireSpan(k,want);
    }
  };
}
