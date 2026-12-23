import type { Form, FormBoundary, FormOpening, FormPanel, PlanEntity } from "./derive.js";
import type { DetailInstance, DetailShape } from "./detail.js";
import { polygonSelfIntersection, type Pt } from "./model.js";
import { areaOf, convexPieces, overlaps, splitByRegion } from "./poly.js";
import { AREA_EPS, SPAN_EPS } from "./tolerance.js";
import { interpolateAt } from "./wall-path.js";
import type { Storeys } from "./storeys.js";

type Trace = Storeys["traces"][number];
type Stroke = Extract<DetailShape, { segments: unknown }>;
type Projected = { id: string; material: string; kind: "line" | "part"; points: Pt[] };
export interface PlanReplacement {
  joint?:true;
  ref: string;
  boundaryRef: string;
  detail: string;
  clip: Pt[][];
  fullPaths?: true;
  paths: Projected[];
}

export const spans = (z0: number, z1: number, z: number): boolean => z >= z0 - SPAN_EPS && z <= z1 + SPAN_EPS;

// Only one side of an internal seam owns the horizontal cut. Opening
// heads and sills retain the tolerance used for the leaf and swing.
export function wallPanelClass(b: FormBoundary, i: number, cut: number, byHeight: boolean) {
  const panels = b.material!.panels, p = panels[i]!;
  if (byHeight) {
    const sameAxis = (q: FormPanel) => p.x1 === q.x1 && p.y1 === q.y1 && p.x2 === q.x2 && p.y2 === q.y2;
    const prev = panels[i-1], next = panels[i+1];
    if (cut < p.z0 && prev && prev.z1 === p.z0 && sameAxis(prev)) return "above";
    if (cut >= p.z1 && (b.air || (next && next.z0 === p.z1 && sameAxis(next)))) return "below";
  }
  return spans(p.z0, p.z1, cut) ? "cut" : p.z1 < cut ? "below" : "above";
}

export function operation(o: FormOpening, width = o.w): PlanEntity {
  const sw = o.swing!;
  return {
    class: "swing",
    of: "opening",
    ref: o.ref,
    lines: [{ x1: sw.hinge.x, y1: sw.hinge.y, x2: sw.leaf.x, y2: sw.leaf.y }],
    ...(o.sliding
      ? {}
      : {
          arc: {
            cx: sw.hinge.x,
            cy: sw.hinge.y,
            r: width,
            from: sw.leaf,
            to: sw.jamb,
            ccw: sw.ccw,
          },
        }),
  };
}

export function openingRun(f: Form, o: FormOpening) {
  const trace = f.storeys?.traces.find((t) => t.openings.some((h) => h.ref === o.ref));
  if (trace) return trace;
  const { x1, y1, x2, y2 } = o.segment;
  const len = Math.hypot(x2 - x1, y2 - y1);
  const normal = { x: (y1 - y2) / len, y: (x2 - x1) / len };
  const at = Math.hypot(o.cx - x1, o.cy - y1);
  return {
    line: [
      { x: x1, y: y1 },
      { x: x2, y: y2 },
    ],
    len,
    distances: [0, len],
    normals: [normal, normal],
    drift: { x: 0, y: 0 },
    datum: 0,
    openings: [{ ref: o.ref, from: at - o.w / 2, to: at + o.w / 2, points: [] }],
    level: o.level!,
    ref: "",
    k: 0,
  } satisfies Trace;
}

export function facePoint(t: Trace, i: number, h: number, y: number): Pt {
  if(t.rows) return interpolateAt(t.rows,h,row=>({
    x:row.line[i]!.x+row.normals[i]!.x*y,y:row.line[i]!.y+row.normals[i]!.y*y,
  }));
  const p = t.line[i]!,
    n = t.normals[i]!;
  return { x: p.x + n.x * y + t.drift.x * (h - t.datum), y: p.y + n.y * y + t.drift.y * (h - t.datum) };
}

export function openingPoint(t: Trace, s: number, h: number, y: number) {
  if (s < -1e-5 || s > t.len + 1e-5) throw Error("Detail extends past the host run");
  const j = Math.max(
    1,
    t.distances.findIndex((x) => x >= Math.min(s, t.len)),
  );
  const a = facePoint(t, j - 1, h, y),
    b = facePoint(t, j, h, y);
  const u = (s - t.distances[j - 1]!) / (t.distances[j]! - t.distances[j - 1]!);
  return { x: a.x + u * (b.x - a.x), y: a.y + u * (b.y - a.y) };
}

// Sample local paths before a non-affine placement. Straight segments also
// need interior points when they follow a curved wall.
export function projectStroke(s: Stroke, map: (p: Pt) => Pt, heights: number[] = []): Projected {
  let p = s.start;
  const points = [map(p)];
  // Split each chord in local coordinates before projection. A chord
  // across two different wall slopes would cut the corner at their join.
  let previous=p;
  const sample=(q:Pt)=>{
    if(heights.length && previous.y!==q.y){
      const lo=Math.min(previous.y,q.y),hi=Math.max(previous.y,q.y);
      const stops=heights.filter(y=>y>lo+1e-8 && y<hi-1e-8);
      if(q.y<previous.y)stops.reverse();
      for(const y of stops){
        const x=previous.x+(q.x-previous.x)*(y-previous.y)/(q.y-previous.y);
        points.push(map({x,y}));
      }
    }
    points.push(map(q));
    previous=q;
  };
  const line = (q: Pt) => {
    const n = Math.max(1, Math.ceil(Math.hypot(q.x - p.x, q.y - p.y) / 30));
    for (let j = 1; j <= n; j++) sample({ x: p.x + ((q.x - p.x) * j) / n, y: p.y + ((q.y - p.y) * j) / n });
  };
  for (const seg of s.segments) {
    const q = seg.end;
    if (seg.kind === "line") line(q);
    else if (seg.kind === "cubic") {
      const { c1: a, c2: b } = seg;
      const n = Math.max(
        24,
        Math.ceil(
          (Math.hypot(a.x - p.x, a.y - p.y) + Math.hypot(b.x - a.x, b.y - a.y) + Math.hypot(q.x - b.x, q.y - b.y)) / 10,
        ),
      );
      for (let j = 1; j <= n; j++) {
        const t = j / n,
          u = 1 - t;
        const v = (k: "x" | "y") => p[k] * u ** 3 + 3 * a[k] * t * u * u + 3 * b[k] * t * t * u + q[k] * t ** 3;
        sample({ x: v("x"), y: v("y") });
      }
    } else {
      const { center: c, radius: r } = seg,
        a = Math.atan2(p.y - c.y, p.x - c.x);
      const tau = 2 * Math.PI,
        turn = ((Math.atan2(q.y - c.y, q.x - c.x) - a + tau) % tau) - (seg.ccw ? 0 : tau);
      const n = Math.max(8, Math.ceil(Math.abs(turn) / Math.min(0.12, 2 * Math.acos(Math.max(-1, 1 - 0.05 / r)))));
      for (let j = 1; j <= n; j++)
        sample({ x: c.x + r * Math.cos(a + (turn * j) / n), y: c.y + r * Math.sin(a + (turn * j) / n) });
    }
    p = q;
  }
  if (s.kind === "part") line(s.start);
  return { id: s.id, kind: s.kind, material: s.material, points };
}

/** A sampled closed stroke may end at the start point, including a small
 * roundoff from the last arc. Never shorten the stroke used for drawing. */
export function partCells(id:string, points:Pt[], fail:(msg:string)=>never) {
  let n=points.length;
  const a=points[0]!;
  while(n>1 && Math.hypot(a.x-points[n-1]!.x,a.y-points[n-1]!.y)<1e-6) n--;
  const ring=points.slice(0,n);
  if(polygonSelfIntersection(ring,1e-7)) fail("Self-intersection in "+id);
  return convexPieces(ring,msg=>fail(id+" "+msg));
}

// A visible part can leave an intentional void. A line, contact at an
// edge or a part entirely outside the selected cut cannot replace it.
export function requireMaterial(owner: string, view: "plan" | "section", target: string, removed: Pt[][], material: Pt[][]) {
  if (!overlaps(removed, material))
    throw Error(owner + " has no replacement material inside the selected " + target + " in " + view);
}

export function openingMaterial(owner: string, paths: Projected[]) {
  return paths.flatMap(p => p.kind === "part"
    ? partCells(owner + "." + p.id, p.points, msg => { throw Error(msg); })
    : []);
}

// A fitted opening has no straight fallback when its interval is lost.
// Validate the source owner before subtracting from any cut with that ref.
export function replacementHost(f: Form, d: DetailInstance) {
  const owner = d.ref + " at " + (d.source ?? d.name);
  const openings = f.openings.filter(o => o.ref === d.ref);
  const opening = openings[0];
  if (openings.length !== 1 || !opening || opening.ref !== d.boundaryRef + "/" + opening.index ||
      opening.detail !== d.name || (opening.a !== d.room && opening.b !== d.room) ||
      !f.boundaries.some(b => b.ref === d.boundaryRef && b.boundary === opening.boundary && b.material))
    throw Error(owner + " needs a unique opening on " + d.boundaryRef);
  const traces = f.storeys?.traces.filter(t => t.openings.some(h => h.ref === d.ref));
  const trace = traces?.[0];
  if (traces && (traces.length !== 1 || trace?.ref !== d.boundaryRef ||
      trace.openings.filter(h => h.ref === d.ref).length !== 1))
    throw Error(owner + " needs a unique fitted opening interval");
  return {opening, trace, owner};
}

export function applyPlanDetails(f: Form) {
  const used = new Map<string, [number, number, string][]>();
  for (const d of f.detailInstances ?? []) {
    if (!d.planSeams || !d.insert) continue;
    const {opening:o, trace, owner} = replacementHost(f, d);
    const plan = f.plans.find((p) => p.level === o.level)!;
    if (plan.cutZ < o.z0 || plan.cutZ >= o.z1) continue;
    const t = trace ?? openingRun(f, o);
    const h = t.openings.find((a) => a.ref === o.ref)!;
    const origin = h.from - d.planOrigin!,
      side = d.insert === "left" ? 1 : -1;
    const l = origin + d.planSeams[0].x,
      r = origin + d.planSeams[2].x;
    if (l < 0 || r > t.len || t.openings.some((a) => a.ref !== o.ref && a.from < r && a.to > l))
      throw Error("Plan seams exceed available wall at " + o.ref);
    const key = JSON.stringify([d.boundaryRef, o.segment]);
    const intervals = used.get(key) ?? [];
    if (
      !f.storeys &&
      f.openings.some(
        (a) =>
          a !== o &&
          a.boundary === o.boundary &&
          a.segment.x1 === o.segment.x1 &&
          a.segment.y1 === o.segment.y1 &&
          a.segment.x2 === o.segment.x2 &&
          a.segment.y2 === o.segment.y2 &&
          Math.abs(Math.hypot(a.cx - o.segment.x1, a.cy - o.segment.y1) - (l + r) / 2) < (r - l + a.w) / 2,
      )
    )
      throw Error("A plan seam crosses another opening at " + o.ref);
    const previous=intervals.find(([a,b])=>a<r && b>l);
    if(previous) throw Error("Overlapping plan details on "+owner+" and "+previous[2]);
    intervals.push([l,r,owner]);
    used.set(key, intervals);
    const xy = (x: number, y: number) => openingPoint(t, x, plan.cutZ, y);
    const steps = [l, ...t.distances.filter((s) => s > l && s < r), r],
      half = o.t / 2;
    const clip = steps.slice(1).map((q, i) => {
      const p = steps[i]!;
      return [xy(p, -half), xy(q, -half), xy(q, half), xy(p, half)];
    });
    const outside = new Set(d.sweeps?.filter(s=>s.profile.view==="plan" &&
      (plan.cut < s.from || plan.cut >= s.to)).map(s=>s.profile.id));
    const paths = d.shapes
      .filter((s): s is Stroke => s.view === "plan" && "segments" in s && !outside.has(s.id))
      .map((s) => projectStroke(s, (p) => xy(origin + p.x, side * p.y)));
    requireMaterial(owner, "plan", "opening", clip, openingMaterial(owner, paths));
    const cut = plan.entities.filter(e => e.of === "opening" && e.ref === d.ref && e.class === "cut");
    if (!cut.length || cut.some(e => {
      if (!e.polygon) return true;
      const {inside, outside} = splitByRegion(e.polygon, clip);
      return !inside.length || areaOf(outside) > AREA_EPS;
    })) throw Error(owner + " does not enclose the opening cut in plan");
    plan.entities = plan.entities.flatMap((e) => {
      if (e.of === "opening" && e.ref === d.ref) return e.class === "swing" && o.kind === "door" ? [e] : [];
      if (e.of !== "boundary" || e.ref !== d.boundaryRef || e.class !== "cut" || !e.polygon) return [e];
      const {inside, outside} = splitByRegion(e.polygon, clip);
      return inside.length ? outside.map(polygon => ({ ...e, lines: undefined, polygon })) : [e];
    });
    (plan.replacements ??= []).push({
      ref: d.ref,
      boundaryRef: d.boundaryRef,
      detail: d.name,
      clip,
      paths,
      ...(d.targets?.plan ? { fullPaths: true } : {}),
    });
  }
}
