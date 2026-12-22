import { crossing } from "../core/poly.js";
import type { Pt } from "../core/model.js";
import type { SectionEntity } from "../core/section.js";
import { textWidth, overlaps, type Box } from "./paper.js";

// One space can have many narrow cut polygons, or several disconnected
// intervals. Join the intervals under the lettering, never across a gap.
function intervals(cells:Pt[][],y:number) {
  const pieces = cells.flatMap(poly => {
    const cut=crossing(poly,"Y",y);
    return cut ? [{left:cut[0].at,right:cut[1].at}] : [];
  }).sort((a,b)=>a.left-b.left);
  const spans:typeof pieces=[];
  for (const p of pieces) {
    const last=spans.at(-1);
    if (last && last.right+1e-5>=p.left) last.right=Math.max(last.right,p.right);
    else spans.push(p);
  }
  return spans;
}

export function sectionLabel(group:SectionEntity[], name:string, scale:number, obstacles:Box[]) {
  let z0=Infinity, z1=-Infinity;
  const cells=group.map(e=>e.polygon.map(({u,z})=>{
    z0=Math.min(z0,z);
    z1=Math.max(z1,z);
    return {x:u*scale,y:z*scale};
  }));
  const uniform = group.every(e=>e.polygon.every(p=>Math.abs(p.z-z0)<1e-5 || Math.abs(p.z-z1)<1e-5));
  const bottom=z0*scale, top=z1*scale;
  const desired=Math.max(42,textWidth(name,12))+6;
  let fallback;
  for (const proportion of [.5,.7,.3,.82]) {
    const y=bottom+(top-bottom)*proportion;
    const spans=intervals(cells,y).sort((a,b)=>(b.right-b.left)-(a.right-a.left));
    const sides=[intervals(cells,y-10),intervals(cells,y+10)];
    for (const {left,right} of spans) {
      if (right-left<46) continue;
      const width=Math.min(desired,right-left-3);
      for (const factor of [.5,0,1,.25,.75]) {
        const x=left+1.5+factor*(right-left-width-3);
        if (sides.some(row=>!row.some(s=>s.left<=x && s.right>=x+width))) continue;
        const bounds={x,y:y-12,width,height:24};
        const value={u:(x+width/2)/scale,z:y/scale,bottom:z0,height:uniform ? z1-z0 : undefined,fit:width<desired ? width-6 : undefined};
        if (!obstacles.some(b=>overlaps(bounds,b))) return value;
        fallback ??= value;
      }
    }
  }
  return fallback;
}
