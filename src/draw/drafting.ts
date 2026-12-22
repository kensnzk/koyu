import { r2, type DraftOptions,type SheetPalette } from "./sheet.js";
import { textWidth, type Box } from "./paper.js";
import type { SectionEntity } from "../core/section.js";
import type { Pt } from "../core/model.js";

/** Model coordinates before SVG encoding. Kept only during sheet preflight. */
export interface Measurements {
  origin?:Pt;
  rounded?:boolean;
  stairText?:string[];
  contours:{subject:string; rings:Pt[][]; closed:boolean}[];
  axes:number[][];
  heights?:Map<string,number[]>;
}

/** The bearing runs from north to +Y. The sheet arrow runs from +Y to north. */
export function northRotation(bearing: number) {
  return -bearing;
}

export function cropBox(crop: string | undefined, x: (v:number)=>number, y: (v:number)=>number): Box | undefined {
  if (!crop) return;
  const [l,b,r,t] = crop.split(",").map(Number) as [number,number,number,number];
  return {x:x(l), y:y(t), width:x(r)-x(l), height:y(b)-y(t)};
}

function interval(a: Pt, b: Pt, box: Box, start: number, end: number) {
  for (const [origin, delta, lo, hi] of [
    [a.x, b.x - a.x, box.x, box.x + box.width],
    [a.y, b.y - a.y, box.y, box.y + box.height],
  ] as const) {
    if (delta === 0) {
      if (origin < lo || origin > hi) return;
      continue;
    }
    const first = (lo - origin) / delta;
    const last = (hi - origin) / delta;
    start = Math.max(start, Math.min(first, last));
    end = Math.min(end, Math.max(first, last));
  }
  if (start < end) return [start, end] as const;
}

/** Clip an infinite axis to the sheet, independently of the distance between its defining points. */
export function axisOnSheet(a: Pt, b: Pt, width: number, height: number, inset: number): [Pt, Pt] | undefined {
  const range = interval(a, b, {x:inset, y:inset, width:width-2*inset, height:height-2*inset}, -Infinity, Infinity);
  if (!range) return;
  const point = (t: number): Pt => ({ x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) });
  return [point(range[0]), point(range[1])];
}

function expanded(clip: Box, margin: number): Box {
  return {x:clip.x-margin, y:clip.y-margin, width:clip.width+2*margin, height:clip.height+2*margin};
}

/** Only the perimeter of an unfilled site path can be visible inside a crop. */
export function outlineTouchesCrop(points: Pt[], clip: Box, width: number) {
  const box = expanded(clip, 4*width); // allow for miter joins
  return points.some((p,i) => interval(p, points[(i+1)%points.length]!, box, 0, 1));
}

/** PDF printers can expand each dash into a polygon before applying the SVG viewport. */
export function gridStroke(opts: DraftOptions, palette: SheetPalette, clip?: Box) {
  const pattern = opts.gridLine === "solid" ? [] : opts.gridLine === "dash" ? [4,3] : [7,3,1.5,3];
  const period = pattern.reduce((a,b) => a+b, 0);
  return (x1:number, y1:number, x2:number, y2:number, width=0.8) => {
    if (clip && period) {
      // Keep a stroke-width margin at the edges and whole periods at the start for dash phase.
      const range = interval({x:x1,y:y1}, {x:x2,y:y2}, expanded(clip, width), 0, 1);
      if (!range) return "";
      const dx = x2-x1, dy = y2-y1;
      const length = Math.hypot(dx,dy);
      if (!length) return "";
      const start = Math.floor(range[0]*length/period)*period/length;
      if (range[1] < 1) {
        x2 = x1 + dx*range[1];
        y2 = y1 + dy*range[1];
      }
      x1 += dx*start;
      y1 += dy*start;
    }
    return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${palette.grid}" stroke-width="${width}" stroke-dasharray="${pattern.join(" ") || "none"}"/>`;
  };
}

export function cutInk(opts:DraftOptions,p:SheetPalette,parts:string[]) {
  const patterned=opts.hatch==="diagonal";
  if(patterned) parts.push(`<defs><pattern id="cut-hatch" patternUnits="userSpaceOnUse" width="6" height="6"><rect width="6" height="6" fill="${p.paper}"/><path d="M0 6L6 0" stroke="${p.ink}" stroke-width=".6"/></pattern></defs>`);
  return (ink:string,edge=false)=>{
    const fill=patterned ? "url(#cut-hatch)" : opts.hatch==="none" ? p.paper : ink;
    const stroke=opts.cutWidth || edge || fill!==ink ? ` stroke="${ink}" stroke-width="${opts.cutWidth===undefined ? edge ? 1.4 : .8 : 4*opts.cutWidth}" stroke-linejoin="round"` : "";
    return `fill="${fill}"${stroke}`;
  };
}

export const rowMargin=(opts:DraftOptions)=>opts.dims && opts.dims!=="none" ? 64 : 0;

// Model coordinates remain unrounded until after differencing. Alternate a tight
// interval onto a second baseline. Reject an illegible chain at the requested scale.
export function dimensionRows(opts:DraftOptions,p:SheetPalette,values:number[],map:(a:number)=>number,
    origin:number,vertical=false) {
  if(!rowMargin(opts)) return "";
  const ticks=[...new Set(values)].sort((a,b)=>map(a)-map(b));
  if(ticks.length<2) return "";
  const coord=(v:number)=>vertical ? -map(v) : map(v);
  if(vertical) ticks.reverse();
  const transform=vertical ? `translate(${origin} 0) rotate(-90)` : `translate(0 ${origin})`;
  let svg=`<g transform="${transform}" stroke="${p.label}" fill="${p.ink}" stroke-width=".65">`;
  const rows=opts.dims==="both" ? ["chain","overall"] : [opts.dims!];
  for(const [index,kind] of rows.entries()){
    const y=16+index*32;
    const axis=kind==="chain" ? ticks : [ticks[0]!,ticks.at(-1)!];
    const last=[-Infinity,-Infinity];
    svg+=`<g data-dims="${kind}"><path d="M${coord(axis[0]!)} ${y}H${coord(axis.at(-1)!)}"/>`;
    for(const [i,v] of axis.entries()){
      const a=coord(v);
      svg+=`<path d="M${a} -2V${y+4}m-2 -2l4 -4" fill="none"/>`;
      if(i===0) continue;
      const value=r2(Math.abs(v-axis[i-1]!));
      const centre=(a+coord(axis[i-1]!))/2,width=textWidth(String(value),10)+4;
      const row=last.findIndex(n=>n<=centre-width/2);
      if(row<0) throw Error("Dimension text overlaps at "+value+" mm. Increase scale or use overall dimensions.");
      last[row]=centre+width/2;
      svg+=`<text x="${centre}" y="${y+(row?12:-3)}" font-size="10" text-anchor="middle" data-mm="${value}" stroke="${p.paper}" stroke-width="2" paint-order="stroke">${value}</text>`;
    }
    svg+="</g>";
  }
  return svg+"</g>";
}

export function surfaceLevels(e:SectionEntity,levels?:WeakMap<SectionEntity,number[]>) {
  const heights=levels?.get(e);
  if(heights) return heights;
  const lower=e.of==="slab" && e.kind==="ceiling";
  const values=new Map<number,number>();
  for(const {u,z} of e.polygon) values.set(u,lower ? Math.min(z,values.get(u)??Infinity):Math.max(z,values.get(u)??-Infinity));
  return [...values.values()];
}

export function levelMarks(items:SectionEntity[],x:number,sy:(n:number)=>number,limit:number,p:SheetPalette,
  levels?:WeakMap<SectionEntity,number[]>,measure?:Measurements) {
  const groups=new Map<string,number[]>();
  for(const e of items) {
    const code=e.of==="slab" && (e.kind==="floor"||e.kind==="platform") ? "FL" : e.of==="slab" && e.kind==="ceiling" ? "CL" :
      e.of==="roof" || (e.of==="slab" && e.kind==="roof") ? "RF" : "";
    if(!code) continue;
    const key=code+" "+e.ref;
    const range=groups.get(key)??[Infinity,-Infinity];
    // Record extreme elevations of the occupied side of each panel.
    const values=surfaceLevels(e,levels);
    if(!values.length) continue;
    for(const z of values) {
      range[0]=Math.min(range[0]!,z);
      range[1]=Math.max(range[1]!,z);
    }
    groups.set(key,range);
  }
  if(measure)measure.heights=groups;
  const labels=new Map<string,number>();
  for(const [k,range] of groups) for(const z of range) labels.set(k.slice(0,3)+(z>=0?"+":"")+r2(z),sy(z));
  const rows=[...labels].sort((a,b)=>a[1]-b[1]);
  if(13*rows.length>limit-40) throw Error("Too many level marks. Select storeys or increase scale.");
  let last=20;
  return rows.map(([label,y],i)=>{
    const v=last=Math.min(limit-13*(rows.length-i),Math.max(last+13,y));
    return `<g data-level="${label}" fill="${p.label}"><path d="M${x} ${y}h6L${x+24} ${v}h6" stroke="${p.label}" stroke-width=".7" fill="none"/><text x="${x+33}" y="${v+3}" font-size="9">${label}</text></g>`;
  }).join("");
}
