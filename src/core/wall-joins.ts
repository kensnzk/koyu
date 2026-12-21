import type { FormBoundary, FormPanel } from "./derive.js";
import { segmentLength } from "./graph.js";
import type { Pt } from "./model.js";
import { clipHalf, thicken } from "./poly.js";
import { EPS, PARALLEL_EPS, POINT_EPS, SPAN_EPS } from "./tolerance.js";

// ---- Wall joins ----------------------------------------------------------
//
// A boundary segment is a centre line, so thickening it about that line leaves the corner of a
// junction empty. Two walls meeting at a right angle each stop at the point they share, and the
// square of t/2 by t/2 outside it belongs to neither: `examples/two-rooms.muro` had one such hole
// at each of the four corners of the building, and `examples/complex` had 206.
//
// **Nothing is merged.** A wall stays one body per interval, keeping its own identity, thickness
// and z range. What the join decides is which of the walls meeting at a point runs through and
// where the others stop: **the winner runs through, and every wall that ends at the node is cut
// back to the winner's face.** Two bodies that meet along that face close the corner between them
// without becoming one body, and the cut is what keeps them from occupying the same matter twice.
//
// **The cut is against the winner, and against nothing else.** Two losing ends leaning to the same
// side of the winner are each cut to that one face and not to each other, so their bodies overlap
// between the face and the point where their centre lines part. It takes a wall that is neither
// parallel nor perpendicular to reach that state — with axis-parallel walls a node has at most one
// end per side — and an overlap is not a hole.
//
// The election is a total order, so one model always gives one shape (promise 1 of the shape):
//
//   1. a wall that does not end at the node beats one that does — it is already running through
//   2. the thicker wall wins
//   3. the centre line that comes first in ascending coordinate order wins
//
// Nothing in it reads declaration order, and nothing reads which boundary a segment came from.

/** A half plane — the points `x` with `(x − q)·m ≥ 0`. The face a losing end is cut back to */
interface Trim {
  q: Pt;
  m: Pt;
  /** the z range of the wall that won — a cut reaches only as high as the matter that makes it */
  z0: number;
  z1: number;
}

/** A wall taking part in the joins of one level */
interface JoinBody {
  boundary: FormBoundary;
  panels: FormPanel[];
  fit?: WallRun;
  /** half the thickness */
  a: number;
  /** the z range of the whole wall */
  z0: number;
  z1: number;
  /** unit direction of the centre line, and the normal to its left */
  u: Pt;
  n: Pt;
  /** the two ends of the centre line, in its own direction */
  ends: [Pt, Pt];
  /** how far the body runs past each end. Only the winner of a node extends */
  ext: [number, number];
  trim: [Trim | undefined, Trim | undefined];
}

/** An end of a wall at a node, or — with no `end` — a wall running through it */
interface Incident {
  body: JoinBody;
  end?: 0 | 1;
}

const dot = (a: Pt, b: Pt): number => a.x * b.x + a.y * b.y;
const cross = (a: Pt, b: Pt): number => a.x * b.y - a.y * b.x;
const along = (p: Pt, d: Pt, k: number): Pt => ({ x: p.x + d.x * k, y: p.y + d.y * k });
const same = (p: Pt, q: Pt): boolean => Math.abs(p.x - q.x) <= POINT_EPS && Math.abs(p.y - q.y) <= POINT_EPS;

/** Where the line through `p` along `d` meets the line through `q` along `e` (parallel: none) */
function meet(p: Pt, d: Pt, q: Pt, e: Pt): Pt | undefined {
  const den = cross(d, e);
  if (Math.abs(den) < PARALLEL_EPS) return undefined;
  return along(p, d, cross({ x: q.x - p.x, y: q.y - p.y }, e) / den);
}

/** The direction out of a wall at one of its ends (an end runs against it) */
const outward = (b: JoinBody, end: 0 | 1): Pt =>
  end === 0 ? { x: -b.u.x, y: -b.u.y } : b.u;

/** The direction into a wall from one of its ends */
const inward = (b: JoinBody, end: 0 | 1): Pt => outward(b, end === 0 ? 1 : 0);

/** The centre line in ascending coordinate order — the spelling the election breaks ties by */
function lineKey(b: JoinBody): [number, number, number, number] {
  const [p, q] = b.ends;
  const first = p.x < q.x || (p.x === q.x && p.y <= q.y);
  return first ? [p.x, p.y, q.x, q.y] : [q.x, q.y, p.x, p.y];
}

/** The election. Negative when `x` beats `y` */
function beats(x: Incident, y: Incident): number {
  if ((x.end === undefined) !== (y.end === undefined)) return x.end === undefined ? -1 : 1;
  if (x.body.a !== y.body.a) return y.body.a - x.body.a;
  const kx = lineKey(x.body);
  const ky = lineKey(y.body);
  for (let i = 0; i < 4; i++) if (kx[i]! !== ky[i]!) return kx[i]! - ky[i]!;
  return 0;
}

/**
 * How far the winner has to run past the node so that its face carries the whole cut edge of a
 * losing end. The loser is cut back to the winner's face, and that cut edge reaches as far as the
 * loser's own sides do — at a right angle exactly half the loser's thickness, further where the
 * loser leans back over the winner. A loser running along the winner needs no extension: the two
 * simply butt.
 */
function extensionFor(winner: Incident, loser: Incident, p: Pt): number {
  if (winner.end === undefined) return 0;
  const w = outward(winner.body, winner.end);
  const v = inward(loser.body, loser.end!);
  if (Math.abs(cross(winner.body.u, v)) < PARALLEL_EPS) return 0;
  const side = dot(v, winner.body.n) >= 0 ? 1 : -1;
  const face = along(p, winner.body.n, side * winner.body.a);
  let e = 0;
  for (const s of [1, -1]) {
    const q = meet(face, winner.body.u, along(p, loser.body.n, s * loser.body.a), v);
    if (q) e = Math.max(e, dot({ x: q.x - p.x, y: q.y - p.y }, w));
  }
  return e;
}

/** The face a losing end is cut back to — the winner's side, or its end cap when the two run along each other */
function trimFor(winner: Incident, loser: Incident, p: Pt): Trim | undefined {
  const v = inward(loser.body, loser.end!);
  const z = { z0: winner.body.z0, z1: winner.body.z1 };
  if (Math.abs(cross(winner.body.u, v)) < PARALLEL_EPS) {
    if (winner.end === undefined) return undefined;
    const w = outward(winner.body, winner.end);
    return { q: along(p, w, winner.body.ext[winner.end]), m: w, ...z };
  }
  const side = dot(v, winner.body.n) >= 0 ? 1 : -1;
  return {
    q: along(p, winner.body.n, side * winner.body.a),
    m: { x: winner.body.n.x * side, y: winner.body.n.y * side },
    ...z,
  };
}

/**
 * Whether `p` lies on the centre line of `b` without being one of its ends.
 * **Lying on the line is `EPS`**, the same tolerance the rest of the geometry uses for two edges
 * being collinear — not `POINT_EPS`, which is the wider "on the edge of a region" of a column
 */
function runsThrough(b: JoinBody, p: Pt): boolean {
  if (same(p, b.ends[0]) || same(p, b.ends[1])) return false;
  const d = { x: p.x - b.ends[0].x, y: p.y - b.ends[0].y };
  const s = dot(d, b.u);
  const len = dot({ x: b.ends[1].x - b.ends[0].x, y: b.ends[1].y - b.ends[0].y }, b.u);
  return s > 0 && s < len && Math.abs(cross(b.u, d)) <= EPS;
}

/** Rounded to the millimetre — coordinates are millimetres, so a node is one cell */
const cellKey = (p: Pt): string => `${Math.round(p.x)}|${Math.round(p.y)}`;

function* junctions(bodies: JoinBody[]) {
  const nodes = new Map<string, { p: Pt; ends: Incident[] }>();
  for (const body of bodies) {
    for (const end of [0, 1] as const) {
      const p = body.ends[end];
      const k = cellKey(p);
      const node = nodes.get(k) ?? { p, ends: [] };
      node.ends.push({ body, end });
      nodes.set(k, node);
    }
  }

  // Walls that may run through a node without ending there, looked up by the line they lie on
  const byX = new Map<number, JoinBody[]>();
  const byY = new Map<number, JoinBody[]>();
  const oblique: JoinBody[] = [];
  for (const b of bodies) {
    if (b.fit?.curved) continue;
    const [p, q] = b.ends;
    const index = Math.abs(p.y - q.y) <= EPS ? byY : Math.abs(p.x - q.x) <= EPS ? byX : undefined;
    if (index === undefined) {
      oblique.push(b);
      continue;
    }
    const at = Math.round(index === byY ? p.y : p.x);
    const g = index.get(at) ?? [];
    g.push(b);
    index.set(at, g);
  }
  const through = (p: Pt): JoinBody[] => {
    const out: JoinBody[] = [];
    for (const d of [-1, 0, 1]) {
      for (const b of byY.get(Math.round(p.y) + d) ?? []) if (runsThrough(b, p)) out.push(b);
      for (const b of byX.get(Math.round(p.x) + d) ?? []) if (runsThrough(b, p)) out.push(b);
    }
    for (const b of oblique) if (runsThrough(b, p)) out.push(b);
    return out;
  };

  for (const { p, ends } of nodes.values()) {
    const incident: Incident[] = [...through(p).map((body) => ({ body })), ...ends];
    if (incident.length > 1) yield { p, incident };
  }
}

function elect(p: Pt, incident: Incident[]) {
  // At a bent or sliding T the cross wall spans both returning edges.
  // Trimming one return to the other's tangent can run past a jamb.
  const straight = incident.filter(i => !i.body.fit?.curved && !i.body.fit?.moving);
  const continuous = straight.length === 2 && Math.abs(cross(straight[0]!.body.u,straight[1]!.body.u)) < PARALLEL_EPS;
  const turned = incident.length === 3 && incident.every(i => i.end !== undefined) &&
    incident.some(i => i.body.fit?.curved || i.body.fit?.moving);
  const separation = (i: Incident) => continuous ? Number(straight.includes(i)) : Math.min(...incident
    .filter(j => i !== j).map(j => Math.abs(cross(i.body.u, j.body.u))));
  const winner = incident.reduce((best, i) => {
    const angle = turned ? separation(i) - separation(best) : 0;
    return Math.abs(angle) > PARALLEL_EPS ? (angle > 0 ? i : best) : (beats(i, best) < 0 ? i : best);
  });
  const losers = incident.filter(i => i !== winner && i.end !== undefined);
  if (winner.end !== undefined)
    winner.body.ext[winner.end] = Math.max(0, ...losers.map(i => extensionFor(winner, i, p)));
  for (const i of losers) i.body.trim[i.end!] = trimFor(winner, i, p);
  return winner;
}

// An end that wins below a neighbouring wall top may lose or be free
// above it. Keep the election local to this node and height interval.
function* elections(p: Pt, ends: Incident[]) {
  const height = (b: JoinBody) => b.fit?.toRoof ? Infinity : b.z1;
  const breaks = [...new Set(ends.flatMap(i => [i.body.z0, ...(i.body.fit?.knots ?? []), height(i.body)]))].sort((a,b) => a-b);
  for (let k = 1; k < breaks.length; k++) {
    const low = breaks[k-1]!, high = breaks[k]!;
    const active = ends.filter(i => i.body.z0 <= low && height(i.body) >= high)
      .map(({body, end}): Incident => ({body: {...body, ext: [0,0], trim: [undefined,undefined]}, end}));
    if (active.length >= 2) yield { low, high, active, winner: elect(p, active) };
  }
}

function joinLevel(bodies: JoinBody[], byHeight: boolean): void {
  type Change = { end: 0|1; low: number; high: number; ext:number; trim?:Trim };
  const changes = new Map<FormBoundary, Change[]>();
  for (const { p, incident } of junctions(bodies)) {
    const first = incident[0]!.body;
    if (!byHeight || incident.every(i=>i.body.z0===first.z0 && i.body.z1===first.z1)) {
      elect(p, incident);
      continue;
    }
    for (const {low, high, active} of elections(p,incident)) for (const {body, end} of active) {
      if (end === undefined || (!body.ext[end] && !body.trim[end])) continue;
      const list = changes.get(body.boundary) ?? [];
      list.push({end, low, high, ext:body.ext[end], trim:body.trim[end]});
      changes.set(body.boundary,list);
    }
  }

  for (const body of bodies) {
    const ends = changes.get(body.boundary);
    if (!ends && body.ext[0] === 0 && body.ext[1] === 0 && !body.trim[0] && !body.trim[1]) continue;
    const joined: FormPanel[] = [];
    for (const original of body.panels) {
      const at: [boolean, boolean] = [
        same({ x: original.x1, y: original.y1 }, body.ends[0]),
        same({ x: original.x2, y: original.y2 }, body.ends[1]),
      ];
      const local = ends?.filter(c=>at[c.end]) ?? [];
      const breaks = [...new Set(local.flatMap(c=>[c.low,c.high]))]
        .filter(z=>z>original.z0 && z<original.z1).sort((a,b)=>a-b);
      let z0 = original.z0, previous: FormPanel | undefined;
      for (const z1 of [...breaks,original.z1]) {
        const panel = breaks.length ? {...original,z0,z1} : original;
        const change = (end:0|1) => local.find(c=>c.end===end && c.low<=z0 && c.high>=z1);
        const s = at[0] ? along({ x: panel.x1, y: panel.y1 }, body.u, -(change(0)?.ext ?? body.ext[0])) : { x: panel.x1, y: panel.y1 };
        const t = at[1] ? along({ x: panel.x2, y: panel.y2 }, body.u, change(1)?.ext ?? body.ext[1]) : { x: panel.x2, y: panel.y2 };
        let foot = thicken(s.x, s.y, t.x, t.y, body.a * 2);
        for (const end of [0, 1] as const) {
          const cut = at[end] ? change(end)?.trim ?? body.trim[end] : undefined;
          if (!cut) continue;
          // **A cut reaches only as high as the wall that made it.** A rail wins a junction against
          // a wall thinner than itself, and cutting the wall back over its whole height would take
          // a slice out of it above the rail's own top and leave a notch there. Where the winner
          // does not span the interval, the interval keeps its body and the two overlap instead
          if (panel.z0 < cut.z0 - SPAN_EPS || panel.z1 > cut.z1 + SPAN_EPS) continue;
          // The directed line whose left side is `m`. **A cut that would leave nothing does not
          // happen** — a wall swallowed whole by the one it runs into keeps the body it had
          const kept = clipHalf(foot, cut.q, { x: cut.q.x + cut.m.y, y: cut.q.y - cut.m.x }, true);
          if (kept.length >= 3) foot = kept;
        }
        if (previous && foot.length===previous.footprint.length && foot.every((p,i)=>
          p.x===previous!.footprint[i]!.x && p.y===previous!.footprint[i]!.y)) previous.z1=z1;
        else {
          panel.footprint = foot;
          joined.push(panel);
          previous = panel;
        }
        z0=z1;
      }
    }
    if (ends) body.boundary.material!.panels = joined;
  }
}

/** Close the junctions of every wall of the model. Levels are joined independently */
function levels(boundaries: FormBoundary[], fits?: Map<FormBoundary, WallRun>) {
  const byLevel = new Map<string, JoinBody[]>();
  for (const b of boundaries) {
    if (!b.material || (!fits && b.material.panels.length === 0)) continue;
    const seg = b.segment;
    const len = segmentLength(seg);
    if (len <= EPS) continue;
    const u = { x: (seg.x2 - seg.x1) / len, y: (seg.y2 - seg.y1) / len };
    const k = b.level ?? "";
    const g = byLevel.get(k) ?? [];
    g.push({
      boundary: b, fit: fits?.get(b),
      panels: b.material.panels,
      a: b.material.t / 2,
      z0: b.material.z0,
      z1: b.material.z1,
      u,
      n: { x: -u.y, y: u.x },
      ends: [{ x: seg.x1, y: seg.y1 }, { x: seg.x2, y: seg.y2 }],
      ext: [0, 0],
      trim: [undefined, undefined],
    });
    byLevel.set(k, g);
  }
  return byLevel.values();
}

export function joinWalls(boundaries: FormBoundary[], byHeight = false): void {
  for (const bodies of levels(boundaries)) joinLevel(bodies, byHeight);
}

interface WallRun {
  b: FormBoundary;
  len: number;
  curved: boolean;
  moving: boolean;
  toRoof: boolean;
  maxZ: number;
  knots: number[];
  z: number;
  point: (d: number, h: number, offset?: number) => Pt;
  distances: number[];
  holes: { from: number; to: number }[];
}

interface Splice {
  tangent?: { until:number; direction:Pt };
  end: 0 | 1;
  low: number;
  high: number;
  at: (h: number, side: number) => Pt;
}

function atEnd(i: Incident): Incident {
  const { body, end } = i;
  if (end === undefined || !body.fit?.curved) return i;
  const { len, point, z } = body.fit;
  const d = end * len, q = point(d, z), p = point(d, z, 1);
  const n = { x: p.x - q.x, y: p.y - q.y };
  return { body: { ...body, u: { x: n.y, y: -n.x }, n }, end };
}

// Use both offset rails for a curved corner. An extension along the chord
// would miss the actual face and can grow without bound near a tangent.
function splice(p: Pt, active: Incident[], i: Incident, winner: Incident) {
  const end = i.end!, b = i.body;
  const other = active.find(v => v !== i && Math.abs(cross(v.body.u, b.u)) > PARALLEL_EPS);
  const mate = i === winner ? other : winner;
  const station = (v: Incident, h: number) => {
    const r = v.body.fit!;
    if (v.end !== undefined) return r.point(v.end * r.len, h);
    return r.point(dot({ x: p.x - v.body.ends[0].x, y: p.y - v.body.ends[0].y }, v.body.u), h);
  };
  const miter = active.length === 2 && mate?.end !== undefined &&
    !!(b.fit?.curved || mate.body.fit?.curved);
  return (h: number, side: number) => {
    const a = station(i, h);
    const own = b.fit!.point(end*b.fit!.len,h,b.a*side);
    if (!mate) return own;
    const q = station(mate, h), c = mate.body;
    if (miter) {
      const face = c.fit!.point(mate.end!*c.fit!.len,h,c.a*(end===mate.end ? -side : side));
      const perpendicular=(p:Pt,r:Pt)=>({x:r.y-p.y,y:p.x-r.x});
      return meet(own,perpendicular(a,own),face,perpendicular(q,face)) ?? own;
    }
    if (i === winner) {
      // A sliding return can cross the seam between two continuous
      // rails. Their common face already covers it on both sides.
      const through = active.some(v=>v!==i && v.end!==undefined &&
        !v.body.fit?.curved && !b.fit?.curved && !b.fit?.moving && !v.body.fit?.moving &&
        Math.abs(v.body.a-b.a)<=POINT_EPS &&
        Math.abs(cross(v.body.u,b.u))<PARALLEL_EPS &&
        dot(inward(v.body,v.end),inward(b,end))<0);
      if (through) return along(own, outward(b,end), b.ext[end]);
      const dir = outward(b, end);
      const reach = Math.max(...active.filter(v => v !== i).map(v => {
        const node = meet(a, b.u, station(v, h), v.body.u) ?? a;
        return extensionFor(i, v, p) + dot(dir, { x: node.x - a.x, y: node.y - a.y });
      }));
      return along(own, dir, reach);
    }
    const cut = b.trim[end];
    if (!cut) return own;
    const face = { x: cut.q.x + q.x - p.x, y: cut.q.y + q.y - p.y };
    return meet(own, b.u, face, { x: -cut.m.y, y: cut.m.x }) ?? own;
  };
}

export function fittedJoins(runs: WallRun[]) {
  const fits = new Map(runs.map(run => [run.b, run]));
  const cuts = new Map<FormBoundary, Splice[]>();
  for (const bodies of levels([...fits.keys()], fits)) for (const { p, incident } of junctions(bodies)) {
    const ends = incident.map(atEnd);
    for (const {low, high, active, winner} of elections(p,ends)) {
      for (const i of active) {
        if (i.end === undefined) continue;
        const b = i.body.boundary;
        const list = cuts.get(b) ?? [];
        const seam:Splice={end:i.end,low,high,at:splice(p,active,i,winner)};
        // At a T two return ends stop on the tangent face of the
        // through wall. Keep both its rails on that face across the
        // entire junction, including a short first curve sample.
        if(i===winner && active.length>2 && i.body.fit!.curved){
          const r=i.body.fit!, end=i.end;
          const dir=inward(i.body,end);
          const reach=Math.max(0,...active.filter(v=>v!==i).flatMap(v=>{
            if(v.end===undefined) return [];
            const face=splice(p,active,v,winner);
            return [-1,1].map(sign=>{
              const q=face(low,sign);
              return (q.x-p.x)*dir.x+(q.y-p.y)*dir.y;
            });
          }));
          const until=(end?r.distances.slice().reverse():r.distances)
            .find(d=>Math.abs(d-r.len*end)>=reach-1e-6);
          if(until!=null && reach>1e-6 && until>0 && until<r.len) {
            const start=r.len*end;
            const jamb=end ? r.holes.at(-1)?.to : r.holes[0]?.from;
            if(jamb==null || Math.abs(until-start)<Math.abs(jamb-start)-1e-6) {
              seam.tangent={until,direction:dir};
            } else if(Math.abs(jamb-start)>1e-5) {
              // The next sample is at or beyond a jamb. End the
              // tangent at the last contact. Both faces must clear
              // that station or the inner rail can fold back.
              for(const offset of [-i.body.a,i.body.a]) {
                const a=r.point(start,low,offset), q=r.point(jamb,low,offset);
                if(Math.abs(jamb-start)<=reach+1e-5 || (q.x-a.x)*dir.x+(q.y-a.y)*dir.y<=reach+1e-5)
                  throw Error("Wall join passes an opening or the opposite end on " + b.ref);
              }
              seam.tangent={until:end ? r.len-reach : reach,direction:dir};
            }
          }
        }
        list.push(seam);
        cuts.set(b, list);
      }
    }
  }
  return (b: FormBoundary) => {
    const run = fits.get(b)!;
    const seams = (cuts.get(b) ?? []).map(cut => {
      // A seam can cross several very short curve samples. Redistribute
      // only those samples before the first intact cross section. Keep
      // opening stations fixed at both heights.
      const { end, at, low, high } = cut;
      const from = end * run.len, u = end ? -1 : 1;
      const stops = end ? run.distances.slice().reverse() : run.distances;
      const far = run.holes.length ? (end ? run.len - run.holes.at(-1)!.to : run.holes[0]!.from) : run.len;
      const depth = Math.max(0, ...[low, Math.min(high, run.maxZ)].flatMap(h => {
        const a = run.point(from, h);
        const p = run.point(from, h, 1);
        return [-1, 1].map(side => {
          const q = at(h, side);
          return u * ((q.x - a.x) * (p.y - a.y) - (q.y - a.y) * (p.x - a.x));
        });
      }));
      if (depth > run.len || (far > 1e-5 && depth > far + 1e-5))
        throw Error("Wall join passes an opening or the opposite end on " + b.ref);
      // Even at exact contact the jamb must be the last possible stop.
      // Interpolating as far as the next frame sample moves the jamb.
      const limit = far > 1e-5 ? Math.min(depth + b.material!.t / 2, far - 1e-6) : depth;
      const until = stops.find(d => u * (d - from) > limit) ?? from;
      return { ...cut, from, until };
    });
    let distances=run.distances;
    for(const c of seams) if(c.tangent && !distances.includes(c.tangent.until))
      distances=[...distances,c.tangent.until].sort((a,b)=>a-b);
    return {
      distances,
      levels: [...new Set(seams.flatMap(c => [c.low, c.high]))].sort((x,y) => x-y),
      vertex(d: number, h: number, side: number, z0: number): Pt {
        for (const c of seams) {
          if (z0 < c.low || z0 >= c.high) continue;
          // Distances round to 1e-6 mm. Keep the end extension when
          // that rounding puts the last sample on the tangent.
          if (d===c.from || (c.tangent && Math.abs(d-c.from)<1e-6)) return c.at(h, side);
          if(c.tangent && (c.end ? d>=c.tangent.until : d<=c.tangent.until))
            return along(run.point(c.from,h,side*b.material!.t/2),c.tangent.direction,Math.abs(d-c.from));
          if (c.end ? d > c.until : d < c.until) {
            const p = c.at(h, side), q = run.point(c.until, h, side * b.material!.t / 2);
            const t = (d - c.from) / (c.until - c.from);
            return {x: p.x + t * (q.x-p.x), y: p.y + t * (q.y-p.y)};
          }
        }
        return run.point(d, h, side * b.material!.t / 2);
      },
    };
  };
}
