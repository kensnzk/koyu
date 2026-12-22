import type { Form, FormOpening } from "../core/derive.js";
import type { Model, Pt } from "../core/model.js";
import { openingPoint, openingRun } from "../core/placements.js";
import { crosses, inside, overlaps, textWidth, type Box } from "./paper.js";
import { openingGroups } from "./schedule.js";
import { esc, r2, subjectAttrs, type SheetPalette } from "./sheet.js";

function stationAtCut(form:Form,o:FormOpening) {
  const run=openingRun(form,o),hole=run.openings.find(v=>v.ref===o.ref)!;
  const cut=form.plans.find(p=>p.level===o.level)!.cutZ;
  const z=Math.max(o.z0,Math.min(o.z1,cut));
  return (fraction:number,offset=0)=>openingPoint(run,hole.from+fraction*(hole.to-hole.from),z,offset);
}

function includesCentre(point:Pt,crop:string) {
  const [l,b,r,t]=crop.split(",").map(Number) as [number,number,number,number];
  return point.x>=l-1e-7 && point.x<=r+1e-7 && point.y>=b-1e-7 && point.y<=t+1e-7;
}

export function tagInCrop(form:Form,o:FormOpening,crop?:string) {
  return !crop || includesCentre(stationAtCut(form,o)(.5),crop);
}

// Compute anchors from the unfiltered form. A sheet can hide a local
// replacement without renaming that opening in the schedule.
export function tagAnchors(model:Model, form:Form, level:string, mode:"typed"|"all",
  sx:(v:number)=>number, sy:(v:number)=>number, crop?:string) {
  return openingGroups(model,form).flatMap(g => g.members.flatMap(o => {
    if (o.level!==level || (mode==="typed" && !o.asset)) return [];
    const point=stationAtCut(form,o);
    if(crop && !includesCentre(point(.5),crop)) return [];
    const positions=[.5,.25,.75,.08,.92].map(f=>{
      const centre = point(f);
      const step = point(f,1);
      const angle = Math.atan2(sy(step.y)-sy(centre.y),sx(step.x)-sx(centre.x));
      return {x:sx(centre.x),y:sy(centre.y),angle};
    });
    return [{code:g.code,ref:o.ref,positions}];
  }));
}

export function planTags(anchors:ReturnType<typeof tagAnchors>, form:Form, level:string,
  sx:(v:number)=>number, sy:(v:number)=>number, w:number, h:number, occupied:Box[], palette:SheetPalette, clip?:Box) {
  const inView=(b:Box)=>inside(b,w,h) && (!clip || inside({...b,x:b.x-clip.x,y:b.y-clip.y},clip.width,clip.height));
  const swings = form.plans.find(p=>p.level===level)!.entities.flatMap(({arc}) => {
    if (!arc) return [];
    const xx=[arc.cx,arc.from.x,arc.to.x].map(sx), yy=[arc.cy,arc.from.y,arc.to.y].map(sy);
    return [{x:Math.min(...xx),y:Math.min(...yy),width:Math.max(...xx)-Math.min(...xx),
      height:Math.max(...yy)-Math.min(...yy)}];
  });
  const leaders: [Pt,Pt][] = [];
  const svg:string[]=[];
  for (const {code,ref,positions} of anchors) {
    const width=Math.max(23,textWidth(code,10)+11), height=16;
    let pos:Pt|undefined, origin:Pt|undefined;
    search: for (const a of positions) for (const gap of [15,26,40,55,70]) for (const shift of [0,18,-18,35,-35,52,-52]) for (const sign of [1,-1]) {
      const nx=Math.cos(a.angle),ny=Math.sin(a.angle);
      const d = sign*(gap+Math.abs(nx)*width/2+Math.abs(ny)*height/2);
      const x = r2(a.x+nx*d-ny*shift), y = r2(a.y+ny*d+nx*shift);
      const b={x:x-width/2-2,y:y-height/2-2,width:width+4,height:height+4};
      if (!inView(b) || !inView({x:r2(a.x)-2,y:r2(a.y)-2,width:4,height:4})) continue;
      if (swings.some(r=>overlaps(b,r)) || anchors.some(o=>o.positions.some(p=>overlaps(b,{x:p.x-4,y:p.y-4,width:8,height:8})))) continue;
      if (occupied.some(r=>overlaps(b,r)||crosses(a,{x,y},r)) || leaders.some(([p,q])=>crosses(p,q,b))) continue;
      occupied.push(b);
      origin=a;
      pos={x,y};
      leaders.push([a,pos]);
      break search;
    }
    if (!pos || !origin) throw new Error(`No clear space for opening tag ${code} (${ref}) on ${level}`);
    const {x,y}=pos;
    svg.push(`<g ${subjectAttrs("opening",ref)} data-tag="${esc(code).replace(/"/g,"&quot;")}">`
      + `<path d="M${r2(origin.x)} ${r2(origin.y)} L${x} ${y}" fill="none" stroke="${palette.ink}" stroke-width=".8"/>`
      + `<circle cx="${r2(origin.x)}" cy="${r2(origin.y)}" r="1.8" fill="${palette.ink}"/>`
      + `<rect x="${x-width/2}" y="${y-height/2}" width="${width}" height="${height}" rx="8" fill="${palette.paper}" stroke="${palette.ink}" stroke-width=".9"/>`
      + `<text x="${x}" y="${y+3.5}" text-anchor="middle" font-size="10" font-weight="600" fill="${palette.ink}">${esc(code)}</text></g>`);
  }
  return svg;
}
