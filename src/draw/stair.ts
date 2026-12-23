import type { Form, FormRun } from "../core/derive.js";
import { contours } from "../core/contours.js";
import type { Pt } from "../core/model.js";
import { bounds, overlaps, rectToPoly, splitByConvex } from "../core/poly.js";
import { jointMarks } from "../core/placed-details.js";
import { sectionForm } from "../core/section.js";
import { centre, distance, landingRail, mix, noses, sidePoint, slopeRise, stairId, stations, treadMiddle } from "../core/stairs.js";
import type { Measurements } from "./drafting.js";
import { type Language, wording } from "./language.js";
import { plot } from "./plot.js";
import { esc, r2 } from "./sheet.js";

type Plot=ReturnType<typeof plot>;
const ink="#173843";
const axes=(p:Pt,q:Pt)=>{
  const length=distance(p,q),u=(q.x-p.x)/length,v=(q.y-p.y)/length;
  return (x:number,y:number)=>({x:p.x+u*x-v*y,y:p.y+v*x+u*y});
};

// Keep the dimension endpoints in model coordinates. The offset and
// tick marks remain on paper when the print scale changes.
function dim(g:Plot,a:Pt,b:Pt,offset:number,scale:number,text=String(r2(distance(a,b)))) {
  const at=axes(a,b),d=distance(a,b);
  if(d*scale<8) return;
  const p=(x:number,y:number)=>at(x,y/scale);
  const start=offset-Math.sign(offset)*7, stop=offset+Math.sign(offset)*5;
  g.shape("stair-dimension",text,[[p(0,offset),p(d,offset)],...[0,d].flatMap(x=>[
    [p(x,start),p(x,stop)],[p(x-3/scale,offset-3),p(x+3/scale,offset+3)]
  ])],"none",'stroke-width=".7"',false);
  const c=g.pos(p(d/2,offset));
  let angle=-Math.atan2(b.y-a.y,b.x-a.x)*180/Math.PI;
  if(angle>90) angle-=180;
  if(angle< -90) angle+=180;
  g.out.push(`<text transform="translate(${c.x} ${c.y}) rotate(${r2(angle)})" y="-4" text-anchor="middle" font-size="10" fill="${ink}" stroke="white" paint-order="stroke" stroke-width="3">${esc(text)}</text>`);
}
function arrow(g:Plot,points:Pt[],scale:number,ref:string) {
  const b=points.at(-1)!,a=points.at(-2)!,at=axes(b,a);
  g.shape("stair-up",ref,[points,[at(9/scale,4/scale),b,at(9/scale,-4/scale)]],"none",'stroke-width="1.35"',false);
}
const ring=(p:FormRun["parts"][number])=>p.outline??rectToPoly(p.rect);

function railHeight(run: FormRun, side: "left" | "right") {
  const selected = run.build?.side ?? "both";
  return selected === "both" || selected === side ? run.build?.rail : undefined;
}

function planMarks(joints:Form["joints"]) {
  return (joints??[]).flatMap(d=>jointMarks(d,"plan").map(mark=>({...mark,ref:d.ref})));
}

function drawMarks(g:Plot,marks:ReturnType<typeof planMarks>) {
  for(const mark of marks)
    g.shape("stair-joint",mark.ref,[mark.points],mark.kind==="part"?"white":"none",'stroke-width=".85"',mark.kind==="part");
}

// Lay out a separate plan at each transfer. A single polygon hides
// the lower treads when the walking line comes round a second time.
function layeredPlan(run:FormRun,joints:Form["joints"],scale:number,lang:Language,compact:boolean,measure?:Measurements) {
  const p=run.parts[0]!,ref=stairId(run,p),t=wording(lang);
  const edges=stations(run,p),row=noses(run,p),profile=p.widths;
  const spans=[1];
  let prior:Pt[][]=[];
  for(let i=1;i<row.length;i++) {
    const cells=p.cells!.filter((_,j)=>edges[j]!.d>=row[i-1]!.d-1e-6 && edges[j]!.d<row[i]!.d-1e-6);
    if(i===p.openFrom || overlaps(cells,prior)) {spans.push(i); prior=[];}
    prior.push(...cells);
  }
  spans.push(row.length);
  const layers=spans.slice(0,-1).map((first,j)=>{
    const last=spans[j+1]!,high=last===row.length?last:last-1;
    const marks=planMarks(joints?.filter(d=>{
      const step=d.values.step??(d.datum-run.z0)/run.riser;
      return step>=first-1e-6 && step<=high+1e-6;
    }));
    return {first,last,high,marks};
  });
  const {x1,y1,x2,y2}=bounds([...p.outline!,...layers.flatMap(l=>l.marks.flatMap(m=>m.points))]);
  const pitch=x2-x1+64/scale,right=x2+(layers.length-1)*pitch;
  const x=(right+x1-run.going)/2,base=y1-96/scale-run.rise;
  const title=[t("STAIR PLAN"),run.path,ref,run.risers+" × "+r2(run.riser),
    t("TREAD")+" "+r2(run.tread),t("STAIR_WIDTH").replace("_"," ")+" "+
    (profile?profile.map(k=>k.riser+"R "+k.mm).join("    "):r2(p.s1))].join("     ");
  const g=plot([{x:x1,y:y1},{x:right,y:y2},...compact?[{x,y:base},{x:x+run.going,y:base+run.rise}]:[]],
    scale,lang,title,72,measure);
  for(const [j,{first,last,high,marks}] of layers.entries()) {
    const map=(q:Pt)=>({x:q.x+j*pitch,y:q.y});
    const segment=edges.filter(s=>s.d>=row[first-1]!.d-1e-6 && s.d<=row[last-1]!.d+1e-6);
    const poly=[...segment.map(q=>map(q.left)),...segment.map(q=>map(q.right)).reverse()];
    g.shape("stair-band",ref+"."+first,[poly],"#edf3f3",'stroke-width="1.2"');
    for(let i=first;i<=last;i++) {
      const at=row[i-1]!,mid=map(centre(at));
      g.shape("stair-nose",ref+"."+i,[[map(at.left),map(at.right)]],"none",'stroke-width=".95"');
      if(i<last) {
        const s=treadMiddle(p,at,row[i]!);
        const outer=distance(s.left,row[i]!.left)>distance(s.right,row[i]!.right)?.2:.8;
        g.label(map(mix(s.left,s.right,outer)),[String(i)],10);
      }
      const stop=profile?.find(q=>q.riser===i);
      if(stop && (i<last || i===row.length)) {
        const start=distance(at.left,{x:(x1+x2)/2,y:(y1+y2)/2})>
          distance(at.right,{x:(x1+x2)/2,y:(y1+y2)/2})?map(at.left):map(at.right);
        const atEdge=axes(mid,start),len=distance(mid,start);
        const tip=atEdge(len+22/scale,0);
        g.shape("stair-width",ref+"."+i,[[start,tip]],"none",'stroke-width=".8"',false);
        g.label(atEdge(len+36/scale,0),[String(stop.mm)],10);
      }
    }
    for(const side of ["left","right"] as const) if(railHeight(run,side))
      g.shape("stair-rail",ref,[segment.map(q=>map(sidePoint(q,side)))],"none",'stroke-width="2"',false);
    arrow(g,segment.map(q=>map(centre(q))),scale,ref);
    const edge=map({x:(x1+x2)/2,y:y1});
    const mark=(k:number)=>r2(run.z0+k*run.riser);
    drawMarks(g,marks.map(m=>({...m,points:m.points.map(map)})));
    g.label(edge,[first+" – "+high+" R       Z "+mark(first-1)+" → "+mark(high)],11,0,52);
  }
  if(compact) {
    const points=row.flatMap((q,i)=>[i,i+1].map(j=>({x:x+q.d,y:base+j*run.riser})));
    g.shape("stair-development",ref,[points],"none",'stroke-width="1.4"',false);
    dim(g,{x,y:base},{x:x+run.going,y:base},-24,scale);
    dim(g,{x,y:base},{x,y:base+run.rise},28,scale);
    g.label({x:x+run.going*.25,y:base+run.rise*.8},[t("DEVELOPED PROFILE"),run.risers+" × "+r2(run.riser)],11);
  }
  return g.sheet();
}

export function stairView(form:Form,run:FormRun,scale:number,lang:Language,opts:Map<string,string>,measure?:Measurements,inspect?:import("./prepare.js").InspectProjection) {
  const t=wording(lang),view=opts.get("view"),label=run.path+"   "+run.level+" – "+run.upper;
  const plan=run.parts.flatMap(ring);
  const details=opts.get("details")?.split(",")??["all"];
  const joints=form.joints?.filter(d=>d.room===run.path && (details.includes("all")||details.includes(d.name)));
  if(!view || view==="plan"){
    const compact=!view;
    if(run.parts[0]!.openFrom) return layeredPlan(run,joints,scale,lang,compact,measure);
    const title=t("STAIR PLAN")+"    "+label+"    "+t("RISE")+" "+r2(run.rise)+"    "+run.risers+" R";
    const length=run.going+run.parts.filter(p=>p.kind==="landing").length*800;
    const marks=planMarks(joints);
    const points=[...plan,...marks.flatMap(m=>m.points)],extent=bounds(points);
    const start=extent.x2+80/scale, base=extent.y1;
    const g=plot([...points,...compact?[{x:start+length,y:base+run.rise}]:[]],scale,lang,title,70,measure);
    if(compact) g.label({x:start+length/2,y:base+run.rise},[t("DEVELOPED PROFILE")],10,0,-22);
    const holes=run.parts.flatMap(p=>p.cells??[ring(p)]);
    const opening=contours(holes)??holes;
    g.shape("stair-opening",run.path,opening,"#eff4f4",'stroke-width="1.6"');
    let k=0,x=start;
    for(const p of run.parts) {
      const ref=stairId(run,p);
      if(p.kind==="landing"){
        const poly=ring(p);
        const b=bounds(poly);
        g.shape("stair-landing",ref,[poly],"#e5eeee",'stroke-width="1.15"');
        for(const side of ["left","right"] as const) {
          if(railHeight(run,side))
            g.shape("stair-rail",ref,[landingRail(run,p,side)],"none",'stroke-width="2"',false);
        }
        g.label({x:(b.x1+b.x2)/2,y:(b.y1+b.y2)/2},[ref+"   "+t("LANDING")+"  ·  "+k+" R","FL "+r2(p.z0)],11);
        if(compact) {
          // A break denotes a landing with no declared walking line.
          g.shape("stair-landing-break",ref,[[{x,y:base+p.z0-run.z0},{x:x+800,y:base+p.z0-run.z0}]],"none",'stroke-dasharray="5 4"',false);
          x+=800;
        }
        if(run.form!=="path") dim(g,poly[1]!,poly[2]!,-37,scale);
        continue;
      }
      const row=noses(run,p),first=row[0]!,last=row.at(-1)!, z=Math.min(p.z0,p.z1);
      const pieces=stations(run,p);
      const trace=pieces.map(s=>mix(s.left,s.right,.55));
      for(const [i,s] of row.entries()){
        g.shape("stair-nose",ref+"."+(i+1),[[s.left,s.right]],"none",'stroke-width=".95"',false);
        if(i+1<row.length) {
          const next=row[i+1]!;
          if(p.tread!*scale>=10) g.label(mix(mix(s.left,s.right,.22),mix(next.left,next.right,.22)),[String(k+i+1)],9);
        }
      }
      if(compact){
        const points=row.flatMap((q,i)=>[i,i+1].map(j=>({x:x+q.d,y:base+z+j*slopeRise(p)-run.z0})));
        g.shape("stair-development",ref,[points],"none",'stroke-width="1.4"',false);
        g.label(mix(points[0]!,points.at(-1)!),[ref+"    "+p.risers+" R × "+r2(slopeRise(p))],10,0,-32);
        x+=p.t1-p.t0;
      }
      k+=p.risers!;
      for(const side of ["left","right"] as const) {
        if(railHeight(run,side))
          g.shape("stair-rail",ref,[pieces.map(s=>sidePoint(s,side))],"none",'stroke-width="2"',false);
      }
      arrow(g,trace,scale,ref);
      g.label(mix(first.left,first.right,.75),[ref+"  UP"],10,0,p.reversed?-15:15);
      if(p===run.parts.at(-1)) g.label(mix(last.left,last.right,.55),[k+"  /  "+run.upper+" FL"],9,0,p.reversed?15:-15);
      if(run.form!=="path") {
        const a=p.reversed?last:first;
        dim(g,a.left,a.right,p.reversed?38:-38,scale);
        const side=run.turn==="R"?"left":"right";
        dim(g,first[side],last[side],side==="left"?32:-32,scale,
          (p.risers!-1)+" × "+r2(p.tread!)+" = "+r2(p.t1-p.t0));
      } else if(p.widths) {
        for(const point of p.widths) {
          const q=row[point.riser-1]!;
          dim(g,q.left,q.right,point.riser===1?-26:26,scale,String(point.mm));
        }
      } else g.label(mix(row[Math.floor(row.length/2)]!.left,row[Math.floor(row.length/2)]!.right,.75),
        [r2(p.s1)+" / "+r2(p.tread!)],9);
    }
    drawMarks(g,marks);
    return g.sheet();
  }
  const p=run.parts.find(q=>q.kind==="flight" && (!opts.has("flight") || stairId(run,q)===opts.get("flight")));
  if(!p) throw Error("Unknown flight "+opts.get("flight")+" on "+run.path);
  const ref=stairId(run,p),rows=noses(run,p);
  const side=opts.get("side") as "left"|"right"|undefined;
  const at=(s:typeof rows[number])=>side?sidePoint(s,side):centre(s);
  let a=at(rows[0]!),b=at(rows.at(-1)!);
  const cross=view==="cross",step=Number(opts.get("step")??Math.ceil((rows.length-1)/2));
  if(cross) {
    if(!rows[step] || !rows[step-1]) throw Error("Invalid tread number "+step+" on "+ref);
    const middle=treadMiddle(p,rows[step-1]!,rows[step]!);
    a=middle.left;
    b=middle.right;
  } else if(stations(run,p).some(s=>Math.abs(distance(a,at(s))+distance(at(s),b)-distance(a,b))>.01))
    throw Error("Use a straight section cut or the developed profile for a curved flight");

  const cut={x1:a.x,y1:a.y,x2:b.x,y2:b.y};
  const section=sectionForm({...form,joints,detailInstances:undefined},{cut});
  inspect?.(section,false);
  const u=(q:Pt)=>((q.x-a.x)*(b.x-a.x)+(q.y-a.y)*(b.y-a.y))/distance(a,b);
  const xs=plan.map(u), low=run.z0-500,high=run.z1+1200;
  const l=Math.min(...xs)-(cross?200:1050), h=Math.max(...xs)+(cross?200:1050);
  const crop=rectToPoly({x1:l,x2:h,y1:low,y2:high});
  const title=t(cross?"CROSS SECTION":"LONGITUDINAL SECTION")+"    "+label+"    "+ref+
    (cross?" / "+step:side?" / "+side:"")+"     "+t("TREAD")+" "+r2(p.tread!)+"    "+t("RISER")+" "+r2(slopeRise(p));
  const g=plot(crop,scale,lang,title,66,measure);
  const bodies=new Map<string,Pt[][]>();
  for(const e of section.entities) {
    if(e.class!=="cut" || e.of==="space" || (e.of==="run" && e.ref!==run.path && e.kind!=="rail")) continue;
    const poly=e.polygon.map(({u:x,z:y})=>({x,y}));
    const clipped=splitByConvex([poly],crop).inside;
    const kind=e.kind??e.of;
    if(clipped.length) bodies.set(kind,[...bodies.get(kind)??[],...clipped]);
  }
  if(!bodies.has("stair")) throw Error("Cut misses stair "+run.path);
  for(const [kind,cells] of bodies) {
    const rings=contours(cells);
    for(const group of rings?[rings]:cells.map(c=>[c])) g.shape("stair-cut",kind,group,
      ["post","handrail","rail"].includes(kind)?ink:kind==="stair"?"#c3d2d5":"#e2e8e9",'stroke-width="1.15"');
  }
  for(const d of section.replacements??[]) for(const path of d.projected??[]) {
    if(!path.points.some(q=>q.x>=l && q.x<=h && q.y>=low && q.y<=high)) continue;
    g.shape("stair-joint",d.ref+"."+path.id,[path.points],path.kind==="line"?"none":
      path.material==="rubber"?ink:path.material==="stone"?"#fcf8ee":"#b7c8ca",'stroke-width=".6"',path.kind==="part");
  }
  for(const [level,y] of [[run.level,run.z0],[run.upper!,run.z1]] as const) {
    g.shape("stair-level",level,[[{x:l,y},{x:h,y}]],"none",'stroke-dasharray="8 3 1 3" stroke-width=".6"',false);
    g.label({x:h,y},[level+" FL "+r2(y)],10,-26,-11);
  }
  dim(g,{x:l,y:run.z0},{x:l,y:run.z1},46,scale);
  if(cross) {
    for(const q of run.parts.filter(q=>q.kind==="flight")) {
      const s=stations(run,q)[0]!;
      const left=u(s.left),right=u(s.right);
      if(run.form!=="path") dim(g,{x:Math.min(left,right),y:low},{x:Math.max(left,right),y:low},-23,scale);
    }
    if(run.form==="path") dim(g,{x:0,y:low},{x:distance(a,b),y:low},-23,scale);
    if(run.build?.rail) {
      const y=Math.min(p.z0,p.z1)+(step+.5)*slopeRise(p);
      const x=run.build.side==="right"?distance(a,b)-60:60;
      dim(g,{x,y},{x,y:y+run.build.rail},-34,scale);
    }
  } else {
    const z=Math.min(p.z0,p.z1),top=Math.max(p.z0,p.z1),length=p.t1-p.t0;
    dim(g,{x:0,y:low},{x:length,y:low},-25,scale,(p.risers!-1)+" × "+r2(p.tread!)+" = "+r2(length));
    dim(g,{x:h,y:z},{x:h,y:top},-28,scale,p.risers+" × "+r2(slopeRise(p))+" = "+r2(top-z));
    const pad=run.parts.find(q=>q.kind==="landing" && (q.z0===z || q.z0===top));
    if(pad) g.label({x:pad.z0===top?length+520:-520,y:pad.z0},[t("LANDING")+"  "+r2(pad.z0)],10,0,-13);
    if(run.build?.waist) g.label({x:length*.62,y:z+(top-z)*.62},[t("WAIST")+"  "+run.build.waist],10,0,51);
    const rail=side && railHeight(run,side);
    if(rail) g.label({x:length*.5,y:(z+top)/2+rail},[t("HANDRAIL")+"  H "+rail],10,0,-28);
  }
  return g.sheet();
}
