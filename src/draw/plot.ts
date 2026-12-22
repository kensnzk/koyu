import type { Measurements } from "./drafting.js";
import { type Pt } from "../core/model.js";
import { area,pointIn } from "../core/poly.js";
import { esc,Extent,openSheet,r2,sheetPalette,subjectAttrs,type DrawingSheet } from "./sheet.js";
import { inside,overlaps,textWidth,type Box } from "./paper.js";
import type { Language } from "./language.js";

export function path(points:Pt[],close=true) {
  return points.map((p,i)=>(i?"L":"M")+r2(p.x)+" "+r2(p.y)).join(" ")+(close?"Z":"");
}

export function largestCentre(pieces:Pt[][]) {
  const p=pieces.reduce((a,b)=>area(b)>area(a)?b:a);
  const centre=p.reduce((s,q)=>({x:s.x+q.x/p.length,y:s.y+q.y/p.length}),{x:0,y:0});
  if(pointIn(centre,p)) return centre;
  return p[0]!;
}

/** Labels use paper units. All plotted points use the supplied model axes in mm. */
export function plot(points:Iterable<Pt>,scale:number,language:Language,title:string,margin=56,measure?:Measurements) {
  const ext=new Extent();
  for(const p of points) ext.see(p.x,p.y);
  if(ext.empty) throw Error("No geometry for "+title);
  const w=Math.max((ext.max0-ext.min0)*scale+2*margin,100+textWidth(title,12));
  const h=(ext.max1-ext.min1)*scale+2*margin+20;
  const x0=w/2-(ext.min0+ext.max0)/2*scale,y0=margin+20+ext.max1*scale;
  if(measure) {
    measure.origin={x:x0,y:y0};
    measure.rounded=true;
  }
  const pos=(p:Pt)=>({x:r2(x0+p.x*scale),y:r2(y0-p.y*scale)});
  const out=openSheet(w,h,sheetPalette(),language);
  const notes:string[]=[],reserved:Box[]=[];
  out.push(`<text x="46" y="27" font-size="12" font-weight="600" fill="#182f37">${esc(title)}</text>`);
  function shape(of:string,ref:string,rings:Pt[][],fill:string,options="",close=true) {
    measure?.contours.push({subject:of+" "+ref,rings,closed:close});
    const d=rings.map(r=>path(r.map(pos),close)).join(" ");
    out.push(`<path ${subjectAttrs(of,ref)} d="${d}" fill="${fill}" fill-rule="evenodd" stroke="#30474f" ${options}/>`);
  }
  function label(p:Pt,lines:string[],size=10,dx=0,dy=0) {
    const source=pos(p);
    const width=Math.max(...lines.map(s=>textWidth(s,size)))+6,height=(size+3)*lines.length+2;
    for(const r of [0,16,32,48,72,96,120,154,200,270,350]) for(let i=0;i<(r?16:1);i++){
      const x=source.x+dx+r*Math.cos(i*Math.PI/8),y=source.y+dy+r*Math.sin(i*Math.PI/8);
      const box={x:x-width/2,y:y-height/2,width,height};
      if(box.y<36 || !inside(box,w,h) || reserved.some(b=>overlaps(b,box))) continue;
      reserved.push(box);
      if(r>0) notes.push(`<path d="M${source.x} ${source.y} L${x} ${y}" stroke="#4d6873" stroke-width=".7"/>`);
      for(const [j,s] of lines.entries()) notes.push(`<text x="${r2(x)}" y="${r2(box.y+size+2+j*(size+3))}" text-anchor="middle" font-size="${size}" fill="#122d39" stroke="white" stroke-width="3" paint-order="stroke">${esc(s)}</text>`);
      return;
    }
    throw Error("Overlapping labels on "+title+" for "+lines.join(" "));
  }
  function sheet():DrawingSheet {
    const svg=[...out,...notes,"</svg>"].join("\n");
    if(measure) measure.stairText=Array.from(svg.matchAll(/<text [^>]*>[^<]*<\/text>/g),m=>m[0]);
    return {width:w,height:h,svg,labelBounds:reserved,
      modelToSheet:[scale,0,0,-scale,x0,y0]};
  }
  return {out,pos,shape,label,sheet};
}
