import { ContourEdges } from "../core/contours.js";
import { signedArea } from "../core/poly.js";
import type { SectionEntity, SectionPt } from "../core/section.js";
import type { Pt } from "../core/model.js";

// A projected solid covers a vertical interval between two linear edges.
// Split the sheet only at vertices and visible crossings of those edges.
type Edge = { u: number; z: number; slope: number };
type Span = { left: number; right: number; low: Edge; high: Edge; owner: number; rank: number };
type Band = Pick<Span,"low"|"high"|"owner">;
type Side = { z: number; above: number };
const at = (e: Edge, u: number) => e.z + e.slope * (u - e.u);
const round = (n: number) => Math.round(n * 1e6) / 1e6;
const tol = 1e-7;

function spans(poly: SectionPt[], owner: number, rank: number, out: Span[]) {
  const xs = [...new Set(poly.map(p => p.u))].sort((a,b) => a-b);
  for (let i=1; i<xs.length; i++) {
    const left=xs[i-1]!, right=xs[i]!, u=(left+right)/2;
    if (right-left<tol) continue;
    const edges: Edge[] = [];
    for (let j=0; j<poly.length; j++) {
      const a=poly[j]!, b=poly[(j+1)%poly.length]!;
      if ((a.u<u) === (b.u<u)) continue;
      edges.push({u:a.u,z:a.z,slope:(b.z-a.z)/(b.u-a.u)});
    }
    edges.sort((a,b) => at(a,u)-at(b,u));
    for (let j=1; j<edges.length; j+=2)
      out.push({left,right,low:edges[j-1]!,high:edges[j]!,owner,rank});
  }
}

// Simplify only after tracing, so a contact point cannot disappear
// before it has separated two rings.
export function simplifyProjection(loop: Pt[]): Pt[] {
  const points: Pt[] = [];
  for (const p of loop) {
    const a = points.at(-2), b = points.at(-1)!;
    if (b && b.x === p.x && b.y === p.y) continue;
    if (a && (b.x-a.x)*(p.x-b.x)+(b.y-a.y)*(p.y-b.y) >= 0 &&
        Math.abs((b.x-a.x)*(p.y-a.y)-(b.y-a.y)*(p.x-a.x)) <= 0.000002*Math.hypot(p.x-a.x,p.y-a.y))
      points.pop();
    points.push(p);
  }
  return points;
}

/** Resolve occlusion before joining the visible perimeter of each subject.
 * A sampled face may span several depths, but stair treads and separate
 * roof planes retain their own edges. */
export function visibleFaces(
  items: SectionEntity[], fronts: ReadonlySet<string>,
  facet?: (e: SectionEntity, i: number) => number | undefined,
) {
  const ids = new Map<string,number>(), outlines: ContourEdges[] = [], subjects: SectionEntity[] = [];
  const parts: Span[] = [];
  let layer = 0;
  for (let i=items.length-1; i>=0; i--) {
    const e = items[i]!;
    if (e.polygon.length === 2) {
      // A stroke has no area. Keep faces on either side in different
      // groups so nearer fills can still cover the stroke.
      subjects.push(e);
      outlines.push(new ContourEdges());
      layer++;
      continue;
    }
    const kind = e.of==="opening" && fronts.has(e.ref) ? "" : e.kind;
    const key = JSON.stringify([layer,e.class,e.of,e.ref,kind,e.of==="run" ? i : facet?.(e,i)]);
    if (!ids.has(key)) {
      ids.set(key,subjects.length);
      subjects.push(e);
      outlines.push(new ContourEdges());
    }
    spans(e.polygon,ids.get(key)!,items.length-i,parts);
  }
  const starts=parts.sort((a,b)=>a.left-b.left);
  const ends=parts.slice().sort((a,b)=>a.right-b.right);
  const active: Span[]=[];
  const bottom = {u:0,z:-Infinity,slope:0}, top = {u:0,z:Infinity,slope:0};
  let previous: Side[]=[];
  function vertical(x:number, next:Side[]) {
    let i=0,j=0,a=-1,b=-1;
    while (i<previous.length || j<next.length) {
      const z=Math.min(previous[i]?.z??Infinity,next[j]?.z??Infinity);
      while (previous[i]?.z===z) a=previous[i++]!.above;
      while (next[j]?.z===z) b=next[j++]!.above;
      const hi=Math.min(previous[i]?.z??Infinity,next[j]?.z??Infinity);
      if (a===b || hi===Infinity) continue;
      const p={x,y:z}, q={x,y:hi};
      if (a>=0) outlines[a]!.add(p,q);
      if (b>=0) outlines[b]!.add(q,p);
    }
  }
  function paint(l:number,r:number): number | undefined {
    if (round(l) === round(r)) return;
    const mid=(l+r)/2;
    const gaps: Band[]=[{low:bottom,high:top,owner:-1}], seen: Band[]=[];
    let crossing: number | undefined;
    function below(a:Edge,b:Edge) {
      const dl=at(a,l)-at(b,l), dr=at(a,r)-at(b,r);
      if ((dl < -tol && dr > tol) || (dr < -tol && dl > tol)) {
        const u=l+(r-l)*dl/(dl-dr);
        if (u>l+tol && u<r-tol) crossing=u;
      }
      return dl+dr<=0;
    }
    for (const s of active) {
      if (!gaps.length) break;
      for (let i=gaps.length-1; i>=0; i--) {
        const g=gaps[i]!;
        if (below(s.high,g.low) || below(g.high,s.low)) continue;
        const low=below(s.low,g.low)?g.low:s.low;
        const high=below(g.high,s.high)?g.high:s.high;
        seen.push({low,high,owner:s.owner});
        gaps.splice(i,1);
        if (low!==g.low) gaps.push({low:g.low,high:low,owner:-1});
        if (high!==g.high) gaps.push({low:high,high:g.high,owner:-1});
      }
      if (crossing!==undefined) return crossing;
    }
    // A wall meeting the roof can leave a zero-height interval after
    // clipping. A tie on its lower edge must not displace the roof.
    const bands = seen.concat(gaps).filter(b =>
      round(at(b.high,l)) > round(at(b.low,l)) || round(at(b.high,r)) > round(at(b.low,r)));
    bands.sort((a,b) => at(a.low,mid)-at(b.low,mid));
    const left: Side[]=[], right:Side[]=[];
    for (let i=1; i<bands.length; i++) {
      const a=bands[i-1]!.owner, {owner:b,low}=bands[i]!;
      if (a===b) continue;
      const p={x:round(l),y:round(at(low,l))}, q={x:round(r),y:round(at(low,r))};
      if (a>=0) outlines[a]!.add(q,p);
      if (b>=0) outlines[b]!.add(p,q);
      left.push({z:p.y,above:b});
      right.push({z:q.y,above:b});
    }
    vertical(round(l),left);
    previous=right;
  }
  let i=0,j=0,x=starts[0]?.left ?? 0;
  while (i<parts.length || j<parts.length) {
    while (ends[j]?.right===x) active.splice(active.indexOf(ends[j++]!),1);
    while (starts[i]?.left===x) {
      const s=starts[i++]!;
      let lo=0,hi=active.length;
      while (lo<hi) {
        const mid=(lo+hi)>>1;
        if (active[mid]!.rank<s.rank) lo=mid+1;
        else hi=mid;
      }
      active.splice(lo,0,s);
    }
    const next=Math.min(starts[i]?.left??Infinity,ends[j]?.right??Infinity);
    if (next===Infinity) break;
    const stack=[next];
    while (stack.length) {
      const to=stack.at(-1)!;
      const cut=paint(x,to);
      if (cut!==undefined) stack.push(cut);
      else { x=to; stack.pop(); }
    }
  }
  vertical(round(x),[]);
  const lines = layer ? exposedLines(subjects,starts) : undefined;
  const faces = outlines.flatMap((o,i): [SectionEntity,Pt[][]][] => {
    const e = subjects[i]!;
    if (e.polygon.length === 2) return lines?.has(i) ? [[e,lines.get(i)!]] : [];
    const loops = o.loops().map(simplifyProjection).filter(loop => loop.length >= 3 && signedArea(loop) !== 0);
    return loops.length ? [[e,loops]] : [];
  });
  return layer ? faces.reverse() : faces;
}

// Clip edge-on strokes against the same projected trapezoids as the fill
// sweep. A reversed, shorter copy of a nearer stroke must also disappear.
function exposedLines(subjects:SectionEntity[], parts:Span[]) {
  const lines=new Map<number,Pt[][]>(), covered=new Map<string,[number,number][]>();
  for(const [i,e] of subjects.entries()) {
    if(e.polygon.length!==2) continue;
    const [p,q]=e.polygon as [SectionPt,SectionPt];
    const u=q.u-p.u,z=q.z-p.z,len=Math.hypot(u,z);
    if(len<tol) continue;
    const reverse=u<0 || (!u && z<0);
    const x=u/(reverse?-len:len), y=z/(reverse?-len:len);
    const start=p.u*x+p.z*y,delta=u*x+z*y;
    const key=[round(x*1e3),round(y*1e3),round(p.z*x-p.u*y)].join();
    const prior=covered.get(key)??[];
    const hidden:[number,number][]=[];
    for(const [a,b] of prior) hidden.push(reverse ? [(b-start)/delta,(a-start)/delta] : [(a-start)/delta,(b-start)/delta]);
    prior.push([Math.min(start,start+delta),Math.max(start,start+delta)]);
    covered.set(key,prior);
    for(const s of parts){
      if(s.left>Math.max(p.u,q.u)+tol) break;
      if(s.owner>=i || s.right<Math.min(p.u,q.u)-tol) continue;
      let lo=0,hi=1;
      function clip(a:number,d:number) {
        if(Math.abs(d)<tol) { if(a < -tol) hi=-1; }
        else if(d>0) lo=Math.max(lo,-a/d);
        else hi=Math.min(hi,-a/d);
      }
      clip(p.u-s.left,u);clip(s.right-p.u,-u);
      clip(p.z-at(s.low,p.u),z-u*s.low.slope);
      clip(at(s.high,p.u)-p.z,u*s.high.slope-z);
      if(hi>lo) hidden.push([lo,hi]);
    }
    const runs:Pt[][]=[];
    const point=(t:number)=>({x:p.u+u*t,y:p.z+z*t});
    let cursor=0;
    for(const [a,b] of hidden.sort((a,b)=>a[0]-b[0])){
      if(b<=cursor || a>=1) continue;
      if((a-cursor)*len>tol) runs.push([point(cursor),point(a)]);
      cursor=Math.max(cursor,b);
    }
    if((1-cursor)*len>tol) runs.push([point(cursor),point(1)]);
    if(runs.length) lines.set(i,runs);
  }
  return lines;
}
