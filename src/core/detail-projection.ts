import type { DetailShape, FormDetail } from "./detail.js";
import { EPS } from "./tolerance.js";
import { projectStroke } from "./placements.js";

type Path = Extract<DetailShape, {segments: unknown}>;
export type Sweep = { profile: Path; from: number; to: number };

function rectangle(p: Path, view: Path["view"], a: number, b: number, c: number, d: number): Path {
  const ends = [{x:c,y:b},{x:c,y:d},{x:a,y:d}];
  return {kind:"part", view, id:p.id, material:p.material, start:{x:a,y:b},
    segments:ends.map(end=>({kind:"line", end}))};
}

// Intersect the same chords used by the wall insertion. Each pair is a
// separate piece of material. A bounding box would fill slots and channels.
function slice(path: Path, axis: "x" | "y", cut: number) {
  const other = axis === "x" ? "y" : "x";
  const ring = projectStroke(path, p=>p).points;
  const hits: number[] = [];
  let a = ring.at(-1)!;
  for (const b of ring) {
    if ((a[axis] <= cut) !== (b[axis] <= cut)) {
      const t = (cut - a[axis]) / (b[axis] - a[axis]);
      hits.push(a[other] + t * (b[other] - a[other]));
    }
    a = b;
  }
  hits.sort((a,b)=>a-b);
  const spans: [number,number][] = [];
  for (let i=1; i<hits.length; i+=2) {
    const lo = hits[i-1]!, hi = hits[i]!;
    if (hi-lo > 1e-8) spans.push([lo,hi]);
  }
  return spans;
}

function cross({profile:p,from,to}: Sweep, cut: number) {
  return p.view === "section"
    ? slice(p,"y",cut).map(([lo,hi])=>rectangle(p,"plan",from,lo,to,hi))
    : slice(p,"x",cut).map(([lo,hi])=>rectangle(p,"section",lo,from,hi,to));
}

export function projectParts(detail: FormDetail, origin: number, cut: number,
  ranges: Map<string, [number, number] | "local">, extent: (path: Path, axis:"x"|"y")=>[number,number],
  fail:(msg:string)=>never) {
  const opening = detail.opening!;
  const centre = origin + opening.width/2;
  const parts = new Map<string,Path[]>();
  for (const shape of detail.shapes) if (shape.kind==="part") {
    const list = parts.get(shape.id) ?? [];
    list.push(shape);
    parts.set(shape.id,list);
  }
  const fronts = new Map<string,string>();
  const result: DetailShape[] = [];
  const projected = new Set<string>();
  for (const shape of detail.shapes) {
    if (shape.kind!=="part" || shape.view==="elevation") { result.push(shape); continue; }
    const group = parts.get(shape.id)!;
    const range = ranges.get(shape.id);
    const horizontal = shape.view==="section";
    if (range==="local" || group.some(q=>q.view===(horizontal?"plan":"section"))) {
      if (Array.isArray(range)) fail("An explicit extent requires one profile: "+shape.id);
      result.push(shape);
      continue;
    }
    const face = group.find(q=>q.view==="elevation");
    const explicit = face && extent(face,horizontal?"x":"y");
    if (explicit && range && explicit.some((x,i)=>Math.abs(x-range[i]!) > EPS))
      fail("The extent disagrees with the elevation of "+shape.id);
    const [from,to] = range ?? explicit ?? (horizontal ? [origin,origin+opening.width] : [opening.sill,opening.head]);
    if (!Number.isFinite(from) || !Number.isFinite(to) || from>=to) fail("Invalid extent for "+shape.id);
    const sweep = {profile:shape,from,to};
    (detail.sweeps??=[]).push(sweep);
    const pieces = cross(sweep,horizontal?cut:centre);
    if (horizontal) result.push(...pieces);
    result.push(shape);
    if (!horizontal) result.push(...pieces);
    if (face) continue;
    const [lo,hi] = extent(shape,horizontal?"y":"x");
    const box: [number,number,number,number] = horizontal ? [from,lo,to,hi] : [lo,from,hi,to];
    const front = rectangle(shape,"elevation",...box);
    fronts.set(JSON.stringify([front.material,front.start,front.segments]),shape.id);
    result.push(front);
    projected.add(shape.id);
  }
  // Keep both IDs until dimensions have resolved. Only merge identical
  // generated outlines of the same material on the printed face.
  detail.shapes=result;
  if (detail.sweeps) detail.elevationOrigin=origin;
  return () => {
    detail.shapes=detail.shapes.filter(s=>{
      if(s.view!=="elevation" || s.kind!=="part" || !projected.has(s.id)) return true;
      const key=JSON.stringify([s.material,s.start,s.segments]);
      return fronts.get(key) === s.id;
    });
  };
}

// A moving wall can carry the cut across several stations. One profile
// is valid only if its material intervals stay constant throughout.
export function changingProfile(sweeps:Sweep[], lo:number, hi:number):string|undefined {
  if (hi-lo<1e-7) return;
  for (const {profile,from,to} of sweeps) {
    if (profile.view==="section") {
      if ((lo<from && from<=hi) || (lo<to && to<=hi)) return profile.id;
    } else {
      // An edge that changes depth within the range changes a cut interval.
      const ring=projectStroke(profile,p=>p).points;
      let a=ring.at(-1)!;
      for(const b of ring) {
        if(a.y!==b.y && Math.max(a.x,b.x)>lo && Math.min(a.x,b.x)<=hi) return profile.id;
        a=b;
      }
    }
  }
}

export function sectionPaths(d:FormDetail, station:number) {
  const paths = d.shapes.filter((s):s is Path=>s.view==="section" && "segments" in s);
  if (!d.sweeps) return paths;
  const spans = new Map(d.sweeps.map(s=>[s.profile.id,s]));
  return [
    ...paths.filter(p=>{
      const sweep=spans.get(p.id);
      return !sweep || (sweep.profile.view==="section" && station>=sweep.from && station<sweep.to);
    }),
    ...d.sweeps.flatMap(s=>s.profile.view==="plan"?cross(s,station):[]),
  ];
}
