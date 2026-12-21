import { floorCells, hasFloorChanges } from "./run-floors.js";
import { aperture, sidePoint } from "./stairs.js";
import { interpolateAt, wallPath, type WallRow } from "./wall-path.js";
import { fittedJoins } from "./wall-joins.js";
import { regionAtCut } from "./height-regions.js";
import { limitPlenum, plane } from "./plenum.js";
import { operation, spans } from "./placements.js";
import { bandStation } from "./graph.js";
import { areaSurfaces, height, stations, splitAtStations, perimeter, roomStrips, orderedStations as seq } from "./profiles.js";
import { spanOn, spline, type Spline, type Cubic } from "./spline.js";
import {
  allocatedPieces,
  framePoint,
  heff,
  levelPoint,
  canonicalOpeningOrder, canonicalSegOrder,
  type Model,
  type Boundary,
  type Pt,
  type Rect,
} from "./model.js";
import type { Form, FormBoundary } from "./derive.js";
import { bodyRingAt, formBodies, type FormBody } from "./bodies.js";
import { area, areaOf, rectToPoly, bounds, boundsOf, overlaps, splitByRegion, thicken, onEdge, pointIn, signedArea, subtract } from "./poly.js";
import { CEILING_T, ROOF_T, hasCeiling } from "./fabric.js";
import { runPoint, toWorld, type VerticalRun } from "./vertical.js";
import { mapRing, roofFit, orderCovers } from "./roof-fit.js";
import { trimRoof } from "./roof.js";
import { contours } from "./contours.js";

type Room = {
  ref: string;
  level: string;
  name: string;
  use: string;
  box: Rect;
  floor: number;
  floorProfile?: ReturnType<typeof stations>;
  ceilingProfile?: ReturnType<typeof stations>;
  area: number;
  void: boolean;
  outline: Pt[];
  rings?: Pt[][];
  features: {
    name: string;
    box: Rect;
    ring: Pt[];
    floorSet: boolean;
    z?: number;
    profile?: ReturnType<typeof stations>;
    ceiling?: number;
    ceilingProfile?: ReturnType<typeof stations>;
  }[];
};
type Trace = {
  ref: string;
  level: string;
  curve?: string;
  len: number;
  line: Pt[];
  cubics?: Cubic[];
  k: number;
  drift: Pt;
  datum: number;
  rows?: WallRow[];
  distances: number[];
  normals: Pt[];
  circle?: Spline["circle"];
  openings: { ref: string; from: number; to: number; points: Pt[] }[];
};
export type Storeys = {
  name?: string;
  bodies: FormBody[];
  rooms: Room[];
  traces: Trace[];
  curves: { name: string; spans: Cubic[]; length: number }[];
  eaves: Pt[];
  ridges: Pt[][];
  tolerance: number;
};
function mix(a: Pt, b: Pt, t: number) {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

const length = (p: Pt, q: Pt) => Math.hypot(p.x - q.x, p.y - q.y);
function ensure(ok: unknown, msg: string): asserts ok {
  if (!ok) throw Error(msg);
}

// Sweep vertices on a side adjoining a moving wall follow the side's
// endpoints. A profile knot inside the room stays on its written grid.
type Motion = {c?:Spline; drift:Pt; line:Pt[]; extra:number; rows?:WallRow[]};
function wallMotion(outlines: Pt[][], runs: Motion[], datum:number, h:number) {
  if (!runs.length) return;
  function at(p: Pt) {
    const delta = { x: 0, y: 0 };
    for (const { line, drift, rows } of runs) {
      const j=line.findIndex((v,i)=>i && onEdge(p,[line[i-1]!,v],1e-5));
      if(j<1) continue;
      if(!rows) {
        delta.x+=drift.x*(h-datum);
        delta.y+=drift.y*(h-datum);
        continue;
      }
      const t=length(p,line[j-1]!)/length(line[j-1]!,line[j]!);
      const q=interpolateAt(rows,h,r=>mix(r.line[j-1]!,r.line[j]!,t));
      delta.x+=q.x-p.x;
      delta.y+=q.y-p.y;
    }
    return delta;
  }
  const edges = outlines.flatMap(outline => {
    const vectors = outline.map(at);
    return outline.map((u, i) => {
      const j = (i + 1) % outline.length;
      return { u, v: outline[j]!, a: vectors[i]!, b: vectors[j]! };
    });
  });
  return (p: Pt, strip: Pt[]) => {
    if (strip.some(q => length(q, p) < 1e-5)) {
      for (const { u, v, a, b } of edges) {
        if (!onEdge(p, [u, v], 1e-5)) continue;
        const t = length(u, p) / length(u, v);
        return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
      }
    }
    return at(p);
  };
}

export function buildStoreys(m: Model, f: Form, raw: Boundary[]) {
  const tol = 0.45;
  const curves = new Map<string, Spline>();
  const names = new Map<Boundary, string>();
  // Equal spans share subdivision stations, even when written inline on separate floors.
  const instances = new Map<string, Spline>();
  const register = (name: string, path: import("./model.js").Curve) => {
    const key = JSON.stringify([path.start, path.steps]);
    const geometry = instances.get(key) ?? spline(m, path, tol);
    instances.set(key, geometry);
    curves.set(name, geometry);
  };
  const used = new Set(raw.map((b) => b.route));
  for (const path of m.paths ?? []) {
    if (used.has(path.path) || m.roofs?.some((r) => r.trim?.curve === path.path)) register(path.path, path);
  }
  for (const [i, b] of raw.entries())
    if (b.route) {
      const name = typeof b.route === "string" ? b.route : "inline:" + i;
      names.set(b, name);
      if (typeof b.route !== "string") register(name, b.route);
    }
  const curve = (name: string) => {
    const c = curves.get(name);
    ensure(c, "Unknown curve " + name);
    return c;
  };
  const ridges: Pt[][] = [], eaves: Pt[] = [];
  const roofs = (f.roofs ?? []).map(roof => {
    const decl = m.roofs?.find(r => r.path === roof.ref);
    ensure(decl, "Missing roof definition for " + roof.ref);
    if (decl.trim) {
      ridges.push(...trimRoof(roof, decl, curve(decl.trim.curve).samples));
      for (const ring of contours(roof.outline) ?? roof.outline) eaves.push(...ring);
    }
    return { decl, roof, fit: roofFit(roof,decl,roof.level) };
  });
  for (const [i, a] of roofs.entries()) for (const b of roofs.slice(0, i)) {
    if (a.roof.level === b.roof.level && overlaps(a.roof.outline,b.roof.outline)) orderCovers(a.fit,b.fit);
  }
  const incomplete = (ref: string) => "Roof does not cover the full projected area on " + ref;
  function uncovered(ref: string, base: Pt[], pieces: {poly: Pt[]}[]) {
    const cells = pieces.map(p => p.poly);
    const delta = area(base) - areaOf(cells);
    ensure(delta >= -1,"A projected roof covers material twice at " + ref);
    if (pieces.length && delta <= 1) return [];
    const rest = splitByRegion(base,cells).outside;
    ensure(Math.abs(areaOf(rest)-delta) <= 1, "Inconsistent roof coverage at " + ref);
    return rest;
  }
  function wallFit(group: typeof roofs, ref: string, lo: number, hi: number, base: Pt[], upper: Pt[],
      limit: number, partial: boolean) {
    const pieces = group.flatMap(r => r.fit.wall(ref, lo, hi, base, upper));
    for (const poly of uncovered(ref,base,pieces)) {
      ensure(partial,incomplete(ref));
      ensure(limit > lo, "Opening above exposed wall " + ref);
      const cap = poly.map(p => {
        const q = mapRing(p,base,upper), t = (limit-lo)/(hi-lo);
        return { x:p.x + (q.x-p.x)*t, y:p.y + (q.y-p.y)*t };
      });
      ensure(signedArea(cap)>0,"Reversed uncovered wall on "+ref);
      pieces.push({ of:"boundary",ref,level:group[0]!.roof.level,kind:"wall",poly,cap,
        bottom:poly.map(()=>lo),top:poly.map(()=>limit) });
    }
    return pieces;
  }
  const original = formBodies(f);
  const guardSources = new Map<FormBody, FormBody>();
  const bodies: FormBody[] = original.filter((b) => b.of === "run").map((b) => ({ ...b, cap: b.poly }));
  // Fixed members retain their own section and plan rules (including concave mats).
  const outside = new Set(f.spaces.filter((s) => s.outside).map((s) => s.path));
  for (const b of original)
    if (b.of === "beam" || b.of === "foundation" || ((b.of === "space" || b.of === "slab") && outside.has(b.ref))) bodies.push(b);
  for (const b of original.filter((v) => v.of === "column")) {
    const covers = roofs.filter(r => r.roof.level === b.level && overlaps([b.poly], r.roof.outline));
    if (covers.length) {
      for (const c of wallFit(covers, b.ref, b.bottom[0]!, b.top[0]!, b.poly, b.poly, b.top[0]!,
        covers.some(r=>r.decl.partial))) {
        bodies.push({ ...c, of: "column", kind: "column" });
      }
    } else bodies.push({ ...b, cap: b.poly, kind: "column" });
  }
  const rooms: Room[] = [],
    traces: Trace[] = [];
  const Z = (level: string) => m.levels[level]!.z;
  const moved = new Map<FormBoundary, Motion>();
  // Jambs add vertices to a curved run. Gather them on every reuse of
  // that directed span before constructing either side of a void.
  const divisions = new Map<string, number[]>();
  const spansToBuild = f.boundaries.map(b => {
    const d = raw[b.boundary]!,
      p = b.segment;
    const name = names.get(d),
      c = name ? curve(name) : undefined;
    const z = Z(b.level!);
    const from = { x: p.x1, y: p.y1 },
      end = { x: p.x2, y: p.y2 };
    const lo = d.limits?.bottom ? levelPoint(m, d.limits.bottom.height, d.limits.bottom.line) : (b.material?.z0 ?? z);
    if (c?.circle) ensure(c.circle.r > (b.material?.t ?? 0) / 2, "Wall exceeds arc diameter");
    const span = c ? spanOn(c, from, end) : undefined;
    const {len,tx,ty,drift,point,stops,knots,table,custom}=wallPath(m,d,b.ref,from,end,z,span);
    const key = span && JSON.stringify([from,end,c!.circle ?? c!.samples.map(p=>[p.x,p.y])]);
    const events = (key && divisions.get(key)) || stops;
    if(events!==stops && custom) events.push(...stops);
    if (key) divisions.set(key, events);
    if (span || d.stations) for (const g of f.segs) {
      if (g.boundary!==b.boundary || g.segment!==p) continue;
      const spec = canonicalSegOrder(d)[g.index]!;
      ensure(!spec.atRef, "Use ratio or end distance for a fitted seg at " + g.ref);
      const at = bandStation(spec,len), l=at-g.w/2, r=at+g.w/2;
      ensure(l>=-1e-6 && r<=len+1e-6, "Segment exceeds " + g.ref);
      const h = f.plans.find(q=>q.level===g.level)!.cutZ;
      const centre = point(at,h);
      g.cx=centre.x;
      g.cy=centre.y;
      g.stations=[l,r];
      const stops=seq([l,...events.filter(v=>l<v && v<r),r]);
      g.footprint=[...stops.map(s=>point(s,h,-g.t/2)),...stops.reverse().map(s=>point(s,h,g.t/2))];
      ensure(signedArea(g.footprint)>0,"Reversed segment at "+g.ref);
    }
    const holes = f.openings
      .filter(
        (o) =>
          o.boundary === b.boundary &&
          o.segment.x1 === p.x1 &&
          o.segment.y1 === p.y1 &&
          o.segment.x2 === p.x2 &&
          o.segment.y2 === p.y2,
      )
      .map((o) => {
        const def = canonicalOpeningOrder(d)[o.index]!;
        ensure(!def.atRef, "Use ratio or end distance for opening placement");
        ensure(o.z0 >= lo, "Opening below wall " + o.ref);
        const at = bandStation(def, len);
        const from = at - o.w / 2,
          to = at + o.w / 2;
        ensure(from >= 0 && to <= len, "Opening exceeds the wall " + o.ref);
        const centre = point(at, (o.z0 + o.z1) / 2);
        o.cx = centre.x;
        o.cy = centre.y;
        // Carry the hinge end and opening side from the allocation to the
        // actual jamb chord at the cut, including lateral drift.
        if (o.swing && (custom || span || drift.x || drift.y)) {
          const sw = o.swing;
          const reversed = (sw.jamb.x - sw.hinge.x) * tx + (sw.jamb.y - sw.hinge.y) * ty < 0;
          const cut = f.plans.find((plan) => plan.level === b.level)!.cutZ;
          const hinge = point(reversed ? to : from, cut),
            jamb = point(reversed ? from : to, cut);
          const sign = sw.ccw ? -1 : 1;
          const leaf = { x: hinge.x - sign * (jamb.y - hinge.y), y: hinge.y + sign * (jamb.x - hinge.x) };
          o.swing = { ...sw, hinge, leaf, jamb };
        }
        const panel = o.panels ?? (o.kind === "door" && o.w >= 1500 ? 2 : 1),
          bars: number[] = [];
        events.push(from, to);
        for (let j = 0; j <= panel; j++) {
          const t = from + (o.w * j) / panel;
          bars.push(t);
          events.push(Math.max(from, t - 30), Math.min(to, t + 30));
        }
        return { o, from, to, bars };
      })
      .sort((a, b) => a.from - b.from);
    ensure(
      holes.every((h, i) => !i || holes[i - 1]!.to <= h.from),
      "Overlapping openings on " + b.ref,
    );
    return { b, name, c, z, drift, point, events, holes, span, len, tx, ty, lo, custom, knots, table };
  });
  for (const {b,c,drift,events,point,z,span,table} of spansToBuild) {
    const line = seq(events).map(d=>point(d,z));
    moved.set(b,{c,drift,line,rows:table(seq(events)),extra:span?.extra ?? 0});
  }
  // Resolve each perimeter once, before the vertical partition replaces
  // the allocation. A void and the room below must use identical samples.
  const drops = new Map<FormBody, number>();
  const perimeters = new Map(f.spaces.filter(s => !s.outside).map(s => {
    const runs = f.boundaries.filter(b => b.a === s.path || b.b === s.path).map(b => moved.get(b)!);
    const edges = runs.filter(q => q.rows || q.c || q.drift.x || q.drift.y)
      .map(q => q.c || q.rows ? q : { line: [q.line[0]!, q.line.at(-1)!], extra: 0 });
    return [s.path, { runs, ...perimeter(s.outline, edges) }] as const;
  }));
  // Evaluate upper footprints before any room is split by finish or
  // roof panels. All lower partners see the same aperture subdivision.
  const footprints = new Map<string,Pt[][]>();
  const coversAbove = new Map<string,Pt[][]>();
  const apertures = new Map<string, { cells: Pt[][]; level: string; allocated: Pt[][] }[]>();
  const footprint = (path: string) => {
    let result = footprints.get(path);
    if (!result) {
      const room = m.spaces.get(path)!, outline = perimeters.get(path);
      ensure(outline, "Missing upper perimeter at " + path);
      result = [...roomStrips(m,room,outline.outlines)];
      footprints.set(path,result);
    }
    return result;
  };
  const byRoom = new Map(f.spaces.map(s => [s.path, roofs.filter(r =>
    r.roof.level === s.level && !s.outside && overlaps(footprint(s.path), r.roof.outline))]));
  const setbacks = new Set(f.spaces.filter(s => byRoom.get(s.path)?.length && f.spaces.some(q =>
    q.level && !q.outside && m.levels[q.level]!.z > m.levels[s.level!]!.z && overlaps(footprint(q.path),footprint(s.path))))
    .map(s => s.path));
  const fitted = spansToBuild.map(r=>{
    const {b,lo,z} = r;
    const upper = raw[b.boundary]!.limits?.top;
    const covers = roofs.filter(r => r.roof.level === b.level && (upper ? upper.height === r.roof.ref :
      byRoom.get(b.a)?.includes(r) || byRoom.get(b.b)?.includes(r)));
    const toRoof = covers.length > 0 && !b.air;
    if (b.material) {
      if (upper && !toRoof) b.material.z1 = levelPoint(m, upper.height, upper.line);
      ensure(
        lo >= z &&
          lo < b.material.z1 &&
          (toRoof || b.material.z1 <= z + (f.levels.find((q) => q.name === b.level)?.pitch ?? Infinity)),
        "Invalid wall limits on " + b.ref,
      );
      b.material.z0 = lo;
    }
    for (const {o} of r.holes) {
        ensure(
          !canonicalOpeningOrder(raw[b.boundary]!)[o.index]!.detail ||
            !toRoof ||
            !covers.some(r => r.decl.lining) ||
            f.detailInstances?.find((i) => i.ref === o.ref)?.host.scope === "opening",
          "A ceiling-bound detail requires a flat ceiling",
        );
    }
    return {...r,toRoof,covers};
  });
  const roofTops = new Map(roofs.map(r => [r, r.fit.bodies.reduce((z, a) => Math.max(z, ...a.bottom), -Infinity)]));
  const eavesZ = new Map(roofs.map(r => [r, r.fit.bodies.reduce((z, a) => Math.min(z, ...a.bottom), Infinity)]));
  const incompleteWall = ({b,covers}: typeof fitted[number]) => !raw[b.boundary]!.limits?.top &&
    (covers.some(r=>r.decl.partial) || setbacks.has(b.a) || setbacks.has(b.b));
  const runs = fitted.map(r => ({ ...r, curved: !!r.span || r.custom, moving: !!(r.custom || r.drift.x || r.drift.y), distances: seq(r.events),
    partial: incompleteWall(r),
    maxZ: r.toRoof ? Math.max(incompleteWall(r) ? (r.b.material?.z1 ?? r.z) : -Infinity, ...r.covers.map(c => roofTops.get(c)!)) : (r.b.material?.z1 ?? r.z),
  }));
  const joins = fittedJoins(runs);
  for (const { b, name, c, z, drift, point, distances: ds, holes, span, len, tx, ty, lo, toRoof, covers, maxZ, partial, knots } of runs) {
    const path = ds.map((v) => point(v, z));

    traces.push({
      ref: b.ref,
      level: b.level!,
      curve: name,
      k: drift.y,
      drift,
      datum: z,
      ...(moved.get(b)!.rows ? {rows:moved.get(b)!.rows} : {}),
      distances: ds,
      circle: c?.circle,
      normals: ds.map((d) => {
        const q = span?.byDistance(d);
        return q ? { x: q.nx, y: q.ny } : { x: -ty, y: tx };
      }),
      len,
      line: path,
      cubics: span?.spans,
      openings: holes.map(({ o, from, to }) => ({
        ref: o.ref,
        from,
        to,
        points: path.filter((_, i) => ds[i]! >= from - 1e-5 && ds[i]! <= to + 1e-5),
      })),
    });
    if (!b.material) continue;
    const join = joins(b);
    const t = b.material.t,
      hi = b.material.z1;
    const lowest = Math.min(partial ? hi : Infinity, ...covers.map(r=>eavesZ.get(r)!));
    // A level top can continue beyond a roof to form an upstand.
    // Give the common volume to the roof, including under a coping.
    const through = !toRoof && raw[b.boundary]!.limits?.top ?
      roofs.filter(r=>r.roof.level===b.level).flatMap(r=>r.fit.bodies)
        .filter(q=>Math.min(...q.bottom)<hi && Math.max(...q.top)>lo) : [];
    let high = -Infinity;
    for (let j = 1; j < join.distances.length; j++) {
      const l = join.distances[j - 1]!,
        r = join.distances[j]!,
        mid = (l + r) / 2,
        hole = holes.find((h) => mid >= h.from && mid <= h.to);
      const band = (z: number, w: number) => [
        point(l, z, -w / 2),
        point(r, z, -w / 2),
        point(r, z, w / 2),
        point(l, z, w / 2),
      ];
      function part(of: FormBody["of"], ref: string, kind: string, z0: number, z1: number, w: number, roofEnd = false) {
        if (!roofEnd && z1 <= z0) return;
        const end = roofEnd ? Infinity : z1;
        const heights = [...new Set([...knots,...(of==="boundary" ? join.levels : [])])]
          .filter(z=>z>z0 && z<end && (!roofEnd || z<maxZ)).sort((a,b)=>a-b);
        const baseZ = z0;
        const crossesSeam = roofEnd && heights.some(h=>h>=lowest);
        for (const to of [...heights, end]) {
          const ring = (h: number) => of !== "boundary" ? band(h, w) : [
            join.vertex(l, h, -1, z0), join.vertex(r, h, -1, z0),
            join.vertex(r, h, 1, z0), join.vertex(l, h, 1, z0),
          ];
          const poly = ring(z0), cap = ring(isFinite(to) ? to : z0 + 1000);
          // When a return meets a jamb flush, the entire interval between
          // the end and the jamb can disappear over this height range.
          if (holes.length && (mid < holes[0]!.from || mid > holes.at(-1)!.to) &&
              [poly, cap].every(q => length(q[0]!,q[1]!) < 1e-6 && length(q[2]!,q[3]!) < 1e-6)) {
            z0 = to;
            continue;
          }
          ensure(signedArea(poly) > 0 && signedArea(cap) > 0, "Wall join reverses on " + ref);
          if (crossesSeam && poly.every((p,i)=>length(p,cap[i]!)<1e-6)) {
            // A neighbour can stop above the local eave. Fit this footprint
            // from the actual wall base, then intersect with the join band.
            for (const v of wallFit(covers, ref, baseZ, baseZ+1000, poly, poly, hi, partial)) {
              const face = plane(v.poly,v.top);
              for (const cell of face.split(v.poly,z0)) {
                if (cell.every(p=>face.at(p)<=z0+1e-6)) continue;
                for (const ring of isFinite(to) ? face.split(cell,to) : [cell]) {
                  const top = ring.map(p=>Math.min(to,Math.max(z0,face.at(p))));
                  high = Math.max(high, ...top);
                  bodies.push({...v,poly:ring,cap:ring,bottom:ring.map(()=>z0),top});
                }
              }
            }
          } else if (!isFinite(to)) {
            for (const v of wallFit(covers, ref, z0, z0 + 1000, poly, cap, hi, partial)) {
              high = Math.max(high, ...v.top);
              bodies.push(v);
            }
          } else {
            let parts:FormBody[]=[{ of, ref, kind, level: b.level, poly, cap,
              bottom: poly.map(() => z0), top: cap.map(() => to) }];
            for(const roof of through) parts=parts.flatMap(part=>{
              if(!overlaps([part.poly],[roof.poly]) || Math.max(...part.top)<=Math.min(...roof.bottom) ||
                  Math.min(...part.bottom)>=Math.max(...roof.top)) return [part];
              ensure(part.poly.every((p,i)=>length(p,part.cap![i]!)<1e-6),
                "Use a roof top for an inclined wall crossing "+roof.ref);
              const {inside,outside}=splitByRegion(part.poly,[roof.poly]);
              const low=plane(part.poly,part.bottom).at, high=plane(part.poly,part.top).at;
              const soffit=plane(roof.poly,roof.bottom).at, surface=plane(roof.poly,roof.top).at;
              // Compare the two intervals over their common footprint. The
              // lowest eave may be far from the opening or the upstand.
              const split = (q:Pt[], a:typeof low, b:typeof low) => plane(q,q.map(p=>a(p)-b(p))).split(q);
              const above = (q:Pt[], a:typeof low, b:typeof low) =>
                split(q,a,b).filter(r=>r.some(p=>a(p)>b(p)+1e-6));
              if (!inside.some(q=>above(q,high,soffit).some(r=>above(r,surface,low).length))) return [part];
              ensure(of==="boundary","Opening intersects roof on "+ref);
              const piece=(poly:Pt[],l=low,h=high):FormBody=>({...part,poly,cap:poly,bottom:poly.map(l),top:poly.map(h)});
              // Each remaining face must be affine. A change between a
              // horizontal wall limit and a roof slope needs its own edge.
              return [...outside.map(q=>piece(q)),...inside.flatMap(q=>[
                ...above(q,soffit,low).flatMap(r=>split(r,high,soffit))
                  .map(r=>piece(r,low,p=>Math.min(high(p),soffit(p)))),
                ...above(q,high,surface).flatMap(r=>split(r,low,surface))
                  .map(r=>piece(r,p=>Math.max(low(p),surface(p)),high)),
              ])];
            });
            bodies.push(...parts);
          }
          z0 = to;
        }
      }
      if (span) {
        const bandPoly = band(lo, t);
        ensure(
          signedArea(bandPoly) > 0 &&
            bandPoly.every((p, i) => {
              const q = bandPoly[(i + 1) % 4]!,
                r = bandPoly[(i + 2) % 4]!;
              return (q.x - p.x) * (r.y - q.y) - (q.y - p.y) * (r.x - q.x) > 0;
            }),
          "Wall offset reverses on " + b.ref,
        );
      }
      const kind = b.air ? "rail" : "wall";
      if (!hole) {
        part("boundary", b.ref, kind, lo, hi, t, toRoof);
        continue;
      }
      const { o, bars } = hole;
      ensure(toRoof || o.z1 <= hi, "Opening above wall " + o.ref);
      part("boundary", b.ref, kind, lo, o.z0, t);
      part("boundary", b.ref, kind, o.z1, hi, t, toRoof);
      const frame = bars.some((x) => Math.abs(x - mid) <= 30.0001);
      if (frame) part("opening", o.ref, "frame", o.z0, o.z1, 100);
      else {
        part("opening", o.ref, o.kind, o.z0 + 50, o.z1 - 50, 32);
        part("opening", o.ref, "frame", o.z0, o.z0 + 50, 100);
        part("opening", o.ref, "frame", o.z1 - 50, o.z1, 100);
      }
    }
    if (toRoof) b.material.z1 = high;
    b.material.panels = [];
  }
  ensure(f.openings.length === traces.reduce((a, b) => a + b.openings.length, 0), "Unresolved opening");
  const below = new Map<string,string[]>();
  for (const d of raw) if (d.kind === "void") {
    const a = m.spaces.get(d.a)!, b = m.spaces.get(d.b)!;
    const [lower, upper] = Z(a.level!) < Z(b.level!) ? [a,b] : [b,a];
    const partners = below.get(upper.path) ?? [];
    if (!partners.includes(lower.path)) partners.push(lower.path);
    below.set(upper.path, partners);
  }
  for (const [path, partners] of below) {
    const upper = m.spaces.get(path)!, cells = footprint(path);
    const lowerCells = partners.flatMap(footprint);
    const remainder = cells.flatMap(cell => splitByRegion(cell,lowerCells).outside);
    // A declared void can project past a setback. Only the part of
    // its deformed rim outside both the allocation and its hosts is new.
    const excess = remainder.flatMap(cell => splitByRegion(cell,allocatedPieces(upper)).outside);
    ensure(areaOf(excess) <= 1, "Void extends outside the lower room group " + partners.join(", ") + " at " + path);
    for (const lower of partners) {
      ensure(overlaps(footprint(lower),cells), "Void misses the linked room " + lower + " at " + path);
      const key = apertures.get(lower) ?? [];
      key.push({ cells, level: upper.level!, allocated: allocatedPieces(upper) });
      apertures.set(lower,key);
    }
  }
  const above = (level: string) => {
    if (!coversAbove.has(level)) coversAbove.set(level, f.spaces.flatMap(s =>
      s.outside || !s.level || Z(s.level) <= Z(level) ? [] : footprint(s.path)));
    return coversAbove.get(level)!;
  };
  for (const s of f.spaces) {
    if (s.outside) continue;
    const a = m.spaces.get(s.path)!;
    ensure(s.level, "Storeys require a level at " + s.path);
    const allocation = allocatedPieces(a);
    const box = boundsOf(allocation)!,
      level = s.level,
      z = Z(level),
      slab = m.levels[level]!.slab!;
    const covers = byRoom.get(s.path)!;
    const roofed = covers.length > 0;
    const floorOnly = s.semiOutdoor && !!s.heightRegions;
    const voidWithoutHeight = s.void && !roofed && heff(m,a) == null;
    ensure(slab > 0 && (floorOnly || roofed || heff(m, a) != null || s.void), "Storeys require a slab and room height at " + s.path);
    const { runs, outlines, measured, projected } = perimeters.get(s.path)!;
    const finish = a.jointFloor?.z ?? z;
    const floor = stations(m, a.profiles?.floor, allocation, finish);
    const ceiling = hasCeiling(a, s.semiOutdoor);
    const soffit = stations(
      m,
      a.profiles?.ceiling,
      allocation,
      voidWithoutHeight ? z : z + (heff(m, a) ?? f.levels.find((q) => q.name === level)!.pitch!) - (ceiling ? CEILING_T : 0),
    );
    const movingRuns=runs.filter(q=>q.rows || q.drift.x || q.drift.y);
    const breaks=seq(movingRuns.flatMap(q=>q.rows?.slice(1,-1).map(r=>r.z) ?? []));
    const sampleHeights=[z,...breaks,(breaks.at(-1)??z)+1000];
    const motions=sampleHeights.map(h=>({z:h,at:wallMotion(outlines,movingRuns,z,h)}));
    const features = a.areas
      .filter((r) => r.attrs["floor-z"] != null || r.attrs["ceiling-z"] != null)
      .map((r) => {
        const { ring, pieces, floor, profile, ceiling, ceilingProfile } = areaSurfaces(m, a, r, z);
        return {
          name: String(r.attrs.name), box: bounds(ring), ring, pieces, ceiling, ceilingProfile,
          z: profile ? undefined : floor ?? finish, floorSet: !!profile || floor != null, profile,
        };
      });
    const links = apertures.get(s.path) ?? [];
    const rim = links.flatMap(q => q.cells);
    const lowerVoid = rim.length > 0;
    const written = links.flatMap(q => q.allocated);
    const fullVoid = lowerVoid && allocation.every(p => !splitByRegion(p,written).outside.length);
    const room: Room = {
      ref: s.path,
      name: String(a.attrs.name ?? s.path),
      level,
      box,
      features: features.map(({ pieces, ...feature }) => feature),
      area: a.curvedRegion?.areaM2 ?? measured / 1e6,
      floor: finish,
      ...(a.profiles?.floor ? { floorProfile: floor } : {}),
      ...(a.profiles?.ceiling ? { ceilingProfile: soffit } : {}),
      void: s.void,
      outline: outlines[0]!,
      ...(outlines.length > 1 ? { rings: outlines } : {}),
      use: s.type ?? "room",
    };
    rooms.push(room);
    const next = f.levels.find(q => q.z > z);
    const partial = covers.some(c=>c.decl.partial);
    const holes = covers.flatMap(c=>c.roof.holes ?? []);
    const flatRoof = (!roofed || partial) && !s.semiOutdoor && m.mode !== "spatial" ?
      { z0: next ? next.z - (next.slab ?? ROOF_T) : z + (heff(m,a) ?? 0),
        z1: next?.z ?? z + (heff(m,a) ?? 0) + ROOF_T } : undefined;
    const over = flatRoof || setbacks.has(s.path) ? above(level) : [];
    const from = f.runs.find((r) => r.path === s.path);
    const arrivals = f.runs.filter(
      (r) =>
        r.upper === level &&
        raw.some(
          (d) =>
            (d.kind === "stair" || d.kind === "shaft") &&
            ((d.a === s.path && d.b === r.path) || (d.b === s.path && d.a === r.path)),
        ),
    );
    const run=arrivals[0];
    const pitch = f.levels.find((q) => q.name === level)!.pitch;
    const follows = covers.some(r => r.decl.lining) && !lowerVoid && !from && !s.semiOutdoor && a.attrs.ceiling !== 0 &&
      !a.profiles?.ceiling && a.attrs["ceiling-z"] == null && !a.attrs.detail;
    const flights = arrivals.flatMap(r=>r.parts.flatMap(aperture));
    const floorAt = (p: Pt) => height(floor, p);
    const ceilingAt = (p: Pt) => {
      if (from?.device === "lift" && flatRoof) return flatRoof.z0;
      return !roofed && (from || fullVoid) ? z + pitch! : height(soffit, p);
    };
    const coverage = features.map(() => 0);
    s.outline = [];
    s.areaM2 = s.void ? 0 : room.area;
    delete s.z0;
    delete s.z1;
    if (floorOnly) s.heightRegions = [];
    else delete s.heightRegions;
    // Preserve the single-room inspection fields as a view of the shared bodies.
    if (f.spaces.length === 1 && (a.profiles || runs.some((r) => r.c?.circle))) {
      f.profile = {
        level,
        floor,
        ceiling: soffit,
        walls: traces.map((t) => ({ ref: t.ref, length: t.len, arc: t.circle, dy: t.drift.y * pitch! })),
        areas: features.map((q) => ({ ...q.box, ring: q.ring, floor: q.z, profile: q.profile, ceiling: q.ceiling, ceilingProfile: q.ceilingProfile, name: q.name })),
        bodies,
        tolerance: tol,
        centreArea: room.area,
      };
    }
    function slabPart(kind: string, poly: Pt[], cap: Pt[], bottom: number[], top: number[]) {
      bodies.push({ of: "slab", kind, ref: s.path, level, poly, cap, bottom, top });
    }
    const profiles = [room.floorProfile, room.ceilingProfile].filter(p => p !== undefined);
    const knots = profiles.flatMap(profile => profile.slice(1, -1));
    const ends = profiles.flatMap(profile => [profile[0]!, profile.at(-1)!]);
    const strips = roomStrips(m, a, outlines, {
      areas: features.map(f => f.ring),
      profiles: profiles.flat(),
    });
    for (const strip of strips) {
      s.outline.push(strip);
      type Tile = { base: Pt[]; rise?: number; ramp?: ReturnType<typeof stations>; floorArea?: string; drop?: number | ReturnType<typeof stations> };
      let tiles: Tile[] = splitAtStations([strip], knots).map(base => ({
        base, ...(a.jointFloor && { rise:a.jointFloor.z, floorArea:a.jointFloor.name }),
      }));
      for (const [i, h] of features.entries()) {
        const box = h.box;
        if (strip.every((p) => p.x <= box.x1) || strip.every((p) => p.x >= box.x2)) continue;
        tiles = tiles.flatMap((tile) => {
          const { inside, outside } = splitByRegion(tile.base, h.pieces);
          coverage[i]! += areaOf(inside);
          return [
            ...outside.map((base) => ({ ...tile, base })),
            ...splitAtStations(inside, [h.profile,h.ceilingProfile].flatMap(p => p?.slice(1,-1) ?? [])).map((base) => ({
              ...tile,
              base,
              ...(h.profile ? { ramp: h.profile, floorArea: h.name } :
                h.floorSet ? { rise: h.z, floorArea: h.name } : {}),
              ...(h.ceilingProfile ? { drop: h.ceilingProfile } : h.ceiling != null ? { drop: h.ceiling } : {}),
            })),
          ];
        });
      }
      // A curve can extend past a profile's end station. Split there
      // for height interpolation but retain the parent cell's motion.
      const pieces = tiles.flatMap(({ base: parent, ...tile }) =>
        splitAtStations([parent], ends).map(base => ({ ...tile, parent, base })));
      for (const { parent, base, rise, ramp, floorArea, drop } of pieces) {
        const vectors = motions.map(({z,at})=>({z,v:at && parent.map(p=>at(p,strip))}));
        const moving = vectors.some(r=>r.v?.some(v=>Math.abs(v.x)+Math.abs(v.y)>1e-8));
        const shift = (p: Pt, h: number) => {
          if (!moving) return p;
          const v=interpolateAt(vectors,h,r=>mapRing(p,parent,r.v!));
          return { x:p.x+v.x, y:p.y+v.y };
        };
        const F = (p: Pt) => ramp ? height(ramp, p) : rise ?? floorAt(p);
        const C = (p: Pt) => Array.isArray(drop) ? height(drop,p) : drop ?? ceilingAt(p);
        const ring = (poly: Pt[], h: number[]) => poly.map((p, i) => shift(p, h[i]!));
        const depressed = rise != null && rise < z;
        // A named finish replaces the room slope within its footprint.
        const underside = (p: Pt) => rise != null && rise > z ? z : F(p);
        const low = base.map(underside),
          bottom = base.map(F);
        ensure(
          low.every((v, i) => (floorOnly || depressed || v > z - slab) && v <= bottom[i]! + 1e-6),
          "Invalid floor in " + s.path,
        );
        // Cut the arrival floor with the same flight and landing footprints
        // as the run solids. This also preserves an asymmetric arrival station.
        const floorTiles = s.void || run?.device === "lift" ? [] : subtract(base, flights);
        for (const tile of floorTiles) {
          const lowTile = tile === base ? low : tile.map(underside);
          const floorRing = ring(tile, lowTile);
          const baseZ = floorOnly && ramp ? lowTile.map(h => h - slab) : tile.map(() => (depressed ? rise : z) - slab);
          slabPart(
            "floor",
            depressed || (floorOnly && ramp) ? ring(tile, baseZ) : tile,
            floorRing,
            baseZ,
            lowTile,
          );
          if (rise != null && rise > z) {
            const top = tile.map(F);
            slabPart("platform", floorRing, ring(tile, top), lowTile, top);
          }
        }
        const infer = (cell: Pt[]) => {
          if (!flatRoof) return;
          for (const poly of splitByRegion(cell, over).outside) {
            const bot = poly.map(() => flatRoof.z0), top = poly.map(() => flatRoof.z1);
            if (!fullVoid && !floorOnly && !voidWithoutHeight) ensure(poly.every(p => C(p) + (ceiling ? CEILING_T : 0) <= flatRoof.z0 + 1e-6),
              "Ceiling intersects flat roof in " + s.path);
            slabPart("roof", ring(poly, bot), ring(poly, top), bot, top);
          }
        };
        if (!roofed) infer(base);
        // A void without a height has a rim and can carry an inferred
        // roof. It supplies no upper room volume or ceiling to check.
        if (voidWithoutHeight) continue;
        if (floorOnly) {
          const floor = bottom.every(h => h === bottom[0]) ? bottom[0]! : bottom;
          s.heightRegions!.push({ poly: ring(base, bottom), floor, ...(floorArea ? { floorArea } : {}) });
          continue;
        }
        const roomPart = (poly: Pt[], high: number[], skin: number, build?: number[]) => {
          const bottom = poly.map(F);
          ensure(
            high.every((v, i) => v > bottom[i]! && Number.isFinite(v)),
            "Inverted room " + s.path,
          );
          const cap = ring(poly, high);
          ensure(signedArea(cap) > 0, "Vanishing ceiling at " + s.path);
          const floorRing=ring(poly,bottom);
          // The wall can change direction below a raised floor. Its datum
          // cannot then be recovered by extending the first occupied edge.
          const datum=floorRing.some((p,i)=>length(p,poly[i]!)>1e-7) ? {datumRing:poly} : {};
          let start=bottom;
          const part=(end:number[],upper:Pt[])=>{
            bodies.push({of:"space",kind:s.type,ref:s.path,level,poly:start===bottom?floorRing:ring(poly,start),
              cap:upper,bottom:start,top:end,...(start===bottom?datum:{})});
            start=end;
          };
          for(const stop of breaks) {
            if(!moving || start.every(v=>stop<=v) || high.every(v=>stop>=v)) continue;
            ensure(start.every(v=>v<stop) && high.every(v=>stop<v),
              "A wall station crosses a finish within a room cell at "+s.path);
            const end=poly.map(()=>stop);
            part(end,ring(poly,end));
          }
          part(high,cap);
          if (skin) {
            const upper = build ?? high.map((h) => h + skin);
            ensure(
              upper.every((h, i) => h > high[i]!),
              "Invalid ceiling thickness in " + s.path,
            );
            slabPart("ceiling", cap, ring(poly, upper), high, upper);
            if (build) drops.set(bodies.at(-1)!, skin);
          }
        };
        const high = base.map(C);
        const skin = ceiling && !fullVoid ? CEILING_T : 0;
        if (roofed) {
          // Both ceiling and walls intersect the same tessellated underside.

          const pieces = covers.flatMap(({fit,decl:{lining}})=>{
            const follow=moving && follows && lining && drop==null;
            const start=follow ? breaks.at(-1) ?? z : z;
            const atStart=start===z ? base : base.map(p=>shift(p,start));
            const local=(p:Pt)=>atStart===base ? p : mapRing(p,atStart,base);
            return fit.piecesFor(s.path,start,atStart,undefined,follow
              ? {at:(p,h)=>shift(local(p),h),offset:lining.gap+lining.t} : undefined)
              .map(q=>({...q,poly:q.poly.map(local),lining}));
          });
          for (const q of pieces) {
            const { poly, lining } = q;
            if (follows && lining) {
              const up = q.top.map((v) => v - lining!.gap);
              const under = up.map((v) => v - lining!.t);
              ensure(drop == null || under.every((h,i) => h >= C(poly[i]!) - 1e-6), "Drop crosses roof lining");
              roomPart(poly, drop == null ? under : poly.map(C), lining!.t, up);
            } else {
              ensure(
                q.top.every((v, i) => v >= C(poly[i]!) + skin - 1e-6),
                "Roof intersects the ceiling in " + s.path,
              );
              if (follows) roomPart(poly, poly.map(C), skin, drop != null ? poly.map(p => ceilingAt(p) + skin) : undefined);
            }
          }
          for (const cell of uncovered(s.path,base,pieces)) {
            const {inside,outside} = splitByRegion(cell,holes);
            for (const poly of outside) {
              ensure(partial || !splitByRegion(poly,over).outside.length,incomplete(s.path));
              infer(poly);
              if (follows) roomPart(poly,poly.map(C),skin,drop != null ? poly.map(p=>ceilingAt(p)+skin) : undefined);
            }
            if (follows) for (const poly of inside) {
              ensure(drop == null,"A ceiling drop cannot bind to a roof hole in " + s.path);
              roomPart(poly,poly.map(()=>z+pitch!),0);
            }
          }
          if (follows) continue;
        }
        if (drop != null)
          ensure(base.every((p) => C(p) <= ceilingAt(p) + 1e-6) && skin > 0, "Invalid ceiling drop in " + s.path);
        if (lowerVoid) {
          const { inside, outside } = splitByRegion(base, rim);
          const upper = m.levels[links[0]!.level]!;
          ensure(drop == null || !inside.length, "A ceiling drop crosses the void over " + s.path);
          for (const poly of inside) roomPart(poly, poly.map(() => upper.z), 0);
          for (const poly of outside) {
            if (fullVoid) roomPart(poly,poly.map(() => upper.z - upper.slab!),0);
            else roomPart(poly,poly.map(C),skin,drop != null ? poly.map(p => ceilingAt(p) + skin) : undefined);
          }
        } else roomPart(base, high, skin, drop != null ? base.map((p) => ceilingAt(p) + skin) : undefined);
      }
    }
    ensure(Math.abs(areaOf(s.outline) - projected) < 1, "Inconsistent partition in " + s.path);
    for (const [i, h] of features.entries())
      ensure(Math.abs(coverage[i]! - area(h.ring)) < 1, "Area crosses " + s.path);
    for(const arrival of arrivals) bodies.push(...fittedGuards(m,arrival,from,s.path,(part,source)=>guardSources.set(part,source)));
    for (const feature of f.components ?? []) {
      if (feature.space !== s.path) continue;
      for (const p of feature.footprint)
        ensure(s.outline.some(piece => pointIn(p, piece)), "Component crosses the deformed edge: " + feature.area);
    }
  }
  if (drops.size) {
    const lowered = bodies.filter(b => b.of === "slab" && b.kind === "floor" &&
      b.bottom.some(h => h < Z(b.level!) - m.levels[b.level!]!.slab!))
      .map(b => ({ ring: b.poly, datum: Z(b.level!), underside: b.bottom }));
    if (lowered.length) {
      const before = bodies.slice();
      bodies.length = 0;
      for (const body of before) {
        const board = drops.get(body);
        if (!board) bodies.push(body);
        else for (const piece of limitPlenum(body, Z(body.level!), board, lowered))
          bodies.push(piece === body ? body : { ...body, ...piece });
      }
    }
  }
  const returnsByRoom=new Map<string,Pt[][]>();
  // Close the vertical return wherever the flat ceiling stops at an open double-height bay or stair.
  for (const b of f.boundaries.filter((q) => q.kind === "open" && !byRoom.get(q.a)?.length && !byRoom.get(q.b)?.length)) {
    const pair = [b.a, b.b],
      tall = pair.filter(
        (id) =>
          f.runs.some((run) => run.path === id) || raw.some((d) => d.kind === "void" && (d.a === id || d.b === id)),
      );
    if (tall.length !== 1) continue;
    const ref = pair.find((id) => id !== tall[0])!,
      source = m.spaces.get(ref)!,
      level = b.level!,
      z = Z(level);
    const room = f.spaces.find((s) => s.path === ref);
    if (!room || !hasCeiling(source, room.semiOutdoor)) continue;
    const over = f.levels.find(q => q.z > z);
    if (over?.slab == null) continue;
    const bottom = z + heff(m, source)!, top = over.z - over.slab;
    if (top <= bottom) continue;
    const { line } = moved.get(b)!;
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1]!, c = line[i]!;
      const poly = thicken(a.x, a.y, c.x, c.y, 36).reverse();
      // Two open sides around the same well share a corner of the return.
      // The preceding strip already occupies this volume.
      const prior=returnsByRoom.get(ref)??[];
      for(const piece of subtract(poly,prior))
        bodies.push({ ref, level, of: "slab", kind: "ceiling", poly:piece, cap:piece,
          bottom: piece.map(() => bottom), top: piece.map(() => top) });
      prior.push(poly);
      returnsByRoom.set(ref,prior);
    }
  }
  f.slabs = [];
  // A sampled roof can exceed the argument count limit of a single push.
  for (const { fit } of roofs) for (const surface of fit.bodies) bodies.push(surface);
  for (const plan of f.plans) {
    const outdoor = f.spaces.filter((s) => s.level === plan.level && s.heightRegions);
    if (outdoor.length) plan.heights = outdoor.flatMap((s) => s.heightRegions!.map((r) => ({ ...r, space: s.path })));
    else delete plan.heights;
    const overheadVoids = new Set(plan.entities.filter((q) => q.of === "space" && q.class === "above").map((q) => q.ref));
    plan.entities = plan.entities.filter((q) => q.of === "run" || q.of === "beam" || q.of === "foundation" ||
      (q.of === "space" && outside.has(q.ref)));
    for (const s of outdoor) {
      if (s.outside) continue;
      for (const r of s.heightRegions!) {
        const polygon = regionAtCut(r,plan.cutZ);
        if (polygon.length) plan.entities.push({ of: "space", ref: s.path, class: "cut", polygon });
      }
    }
    // Use one outline for a void symbol even when many cells meet its curved rim.
    for (const room of rooms) {
      const faces = room.rings ? f.spaces.find(s => s.path === room.ref)!.outline : [room.outline];
      for (const polygon of faces) {
        if (room.void && room.level === plan.level)
          plan.entities.push({ of: "space", ref: room.ref, class: "cut", polygon });
        if (overheadVoids.has(room.ref))
          plan.entities.push({ of: "space", ref: room.ref, class: "above", polygon });
      }
    }
    for (const b of f.boundaries) {
      if (b.level !== plan.level || b.material) continue;
      const run=moved.get(b)!;
      const {drift}=run;
      const line=run.rows ? run.line.map((_,i)=>interpolateAt(run.rows!,plan.cutZ,r=>r.line[i]!)) : run.line;
      const dz = plan.cutZ - Z(plan.level);
      const lines = line.slice(1).map((q, i) => ({
        x1: line[i]!.x + drift.x * dz, y1: line[i]!.y + drift.y * dz,
        x2: q.x + drift.x * dz, y2: q.y + drift.y * dz,
      }));
      plan.entities.push({ of: "boundary", ref: b.ref, class: "cut", lines });
    }
    for (const o of f.openings) {
      if (o.level === plan.level && o.swing && spans(o.z0, o.z1, plan.cutZ))
        plan.entities.push(
          operation(o, Math.hypot(o.swing.jamb.x - o.swing.hinge.x, o.swing.jamb.y - o.swing.hinge.y)),
        );
    }
    // A surface has one projected contour. Internal tessellation edges carry
    // no plan meaning when the entire surface is above the cut.
    const overhead = new Set<string>();
    for (const { roof, decl, fit } of roofs) {
      if (!decl.surface || roof.level !== plan.level || !fit.bodies.every(b => b.bottom.every(h => h >= plan.cutZ))) continue;
      overhead.add(roof.ref);
      for (const polygon of roof.outline) plan.entities.push({ of: "roof", ref: roof.ref, class: "above", polygon });
    }
    for (const b of bodies) {
      if (b.of === "roof" && overhead.has(b.ref)) continue;
      const guard=guardSources.get(b);
      if (guard?.level === plan.level) guardLine(plan,guard,!!f.runs.find(r=>r.path===guard.ref)?.parts[0]?.openFrom);
      if (b.level !== plan.level || b.of === "run" || b.of === "beam" || b.of === "foundation" || b.of === "slab") continue;
      const z = plan.cutZ;
      if (b.of === "space" && (outside.has(b.ref) || f.spaces.find((s) => s.path === b.ref)?.void ||
        Math.min(...b.bottom) > z || Math.max(...b.top) <= z)) continue;
      if (Math.min(...b.bottom)<=z && Math.max(...b.top)>z &&
          (Math.max(...b.bottom) > z || Math.min(...b.top) < z)) {
        const polygon = bodyRingAt(b, z);
        if (area(polygon) > 1e-7) plan.entities.push({ of: b.of, ref: b.ref, class: "cut", polygon });
        continue;
      }
      const polygon = b.poly.map((p, i) => {
        const dz = b.top[i]! - b.bottom[i]!;
        const t = dz === 0 ? 0 : Math.min(1, Math.max(0, (z - b.bottom[i]!) / dz));
        return { x: p.x + (b.cap![i]!.x - p.x) * t, y: p.y + (b.cap![i]!.y - p.y) * t };
      });
      plan.entities.push({
        of: b.of,
        ref: b.ref,
        class: Math.min(...b.bottom) > z ? "above" : Math.max(...b.top) <= z ? "below" : "cut",
        polygon,
        ...(b.of === "boundary" && b.kind === "rail" ? { lines: [{
          x1: (polygon[0]!.x + polygon[3]!.x) / 2, y1: (polygon[0]!.y + polygon[3]!.y) / 2,
          x2: (polygon[1]!.x + polygon[2]!.x) / 2, y2: (polygon[1]!.y + polygon[2]!.y) / 2,
        }] } : {}),
      });
    }
  }
  f.storeys = {
    name: m.name,
    bodies,
    rooms,
    traces,
    curves: [...curves.entries()]
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([name, c]) => ({ name, spans: c.spans, length: c.length })),
    eaves,
    ridges,
    tolerance: tol,
  };
}

// Only the portion facing an open well needs a guard. Compare the actual
// take-off edges in world coordinates, including a rotated grid or a change
// of width between flights.
function guardSpans(run:VerticalRun,next?:VerticalRun): [number,number][] {
  const {s0,s1}=run.parts[0]!;
  const first=next?.parts[0];
  if(!next || !first || first.kind!=="flight") return [[s0,s1]];
  const a=runPoint(run,run.entry,0), b=runPoint(run,run.entry,1);
  const dx=b.x-a.x,dy=b.y-a.y;
  const start=first.stations?.[0];
  const edge=start?[start.left,start.right]:[first.s0,first.s1].map(s=>runPoint(next,first.t0,s));
  if(edge.some(p=>Math.abs((p.x-a.x)*dy-(p.y-a.y)*dx)>.001)) return [[s0,s1]];
  const u=edge.map(p=>(p.x-a.x)*dx+(p.y-a.y)*dy);
  const spans:[number,number][]=[[s0,Math.min(s1,...u)],[Math.max(s0,...u),s1]];
  return spans.filter(([l,r])=>r-l>.001);
}

// The two rims and the low end of a spiral opening share one offset.
// The high end is the landing, so the guard stops on both sides of it.
function rimGuards(run:VerticalRun):Pt[][] {
  const p=run.parts[0]!;
  const edges=p.stations!.filter(s=>s.d>=(p.openFrom!-1)*p.tread!-1e-6);
  const line=[...edges.map(e=>e.left).reverse(),...edges.map(e=>e.right)];
  // Offsets use the same radial lines as the treads, even beside a
  // width change. Carry the two outside corners past the low riser.
  const offset=[...edges.map(e=>sidePoint(e,"left",-70)).reverse(),...edges.map(e=>sidePoint(e,"right",-70))];
  const {left,right}=edges[0]!,w=Math.hypot(left.x-right.x,left.y-right.y);
  for(const j of [edges.length-1,edges.length]){
    offset[j]!.x+=70*(right.y-left.y)/w;
    offset[j]!.y+=70*(left.x-right.x)/w;
  }
  return line.slice(1).map((v,i)=>{
    const q=[line[i]!,offset[i]!,offset[i+1]!,v];
    if(q.some((a,j)=>signedArea([a,q[(j+1)%4]!,q[(j+2)%4]!])<=1e-6))
      throw Error("Folded stair opening guard at "+run.path);
    return q;
  });
}

function arrivalGuards(run:VerticalRun,from:VerticalRun|undefined,level:string,z:number) {
  const bodies:FormBody[]=[];
  if(run.parts[0]?.openFrom && run.build?.rail) {
    for(const poly of rimGuards(run)) bodies.push({
      of:"run",kind:"rail",ref:run.path,level,poly,cap:poly,
      bottom:poly.map(()=>z),top:poly.map(()=>z+1100),
    });
  }
  if (run?.device === "stair" && run.form === "return" && run.entry > 0) {
    for (const [left, right] of guardSpans(run, from)) {
      const local = rectToPoly(toWorld(run.rect, run.up, Math.max(0, run.entry - 70), run.entry, left, right));
      const guard = run.frame ? local.map(p => framePoint(run.frame!, p.x, p.y)) : local;
      bodies.push({
        of: "run",
        kind: "rail",
        ref: run.path,
        level,
        poly: guard,
        cap: guard,
        bottom: guard.map(() => z),
        top: guard.map(() => z + 1100),
      });
    }
  }
  return bodies;
}

function guardLine(plan:Form["plans"][number],b:FormBody,rim:boolean) {
  const [a,b1,c,d] = b.poly as [Pt,Pt,Pt,Pt];
  const long = !rim && Math.hypot(a.x-b1.x,a.y-b1.y) > Math.hypot(a.x-d.x,a.y-d.y);
  const [p,q] = long ? [d,b1] : [b1,d];
  plan.entities.push({of:"run", ref:b.ref, class:"below", role:"rail", lines:[{
    x1:(a.x+p.x)/2, y1:(a.y+p.y)/2, x2:(c.x+q.x)/2, y2:(c.y+q.y)/2
  }]});
}

// The guard faces the well above the first flight. The final riser may
// reach a different height across the arrival floor. Split its solid at
// finish changes while keeping the original centre line in the plan.
function fittedGuards(m:Model,run:VerticalRun,next:VerticalRun|undefined,room:string,
    centreLine:(first:FormBody,source:FormBody)=>void) {
  const level=run.upper!;
  const guards=arrivalGuards(run,next,level,m.levels[level]!.z);
  if(!guards.length) return guards;
  const space=m.spaces.get(room)!;
  const cells=hasFloorChanges(space) ? floorCells(m,space) : undefined;
  return guards.flatMap(g=>{
    const parts=cells ? cells.flatMap(c=>{
      const z=typeof c.floor==="number" ? c.floor : plane(c.poly,c.floor);
      return splitByRegion(g.poly,[c.poly]).inside.map(poly=>{
        const bottom=poly.map(p=>typeof z==="number" ? z : z.at(p));
        return {...g,poly,cap:poly,bottom,top:bottom.map(v=>v+1100)};
      });
    }) : [g];
    if(parts.length) centreLine(parts[0]!,g);
    return parts;
  });
}

// Split the receiving floor around incoming flights and landings.
// A lift uses a shaft, with no flight or landing to subtract.
export function flatStairArrivals(m:Model,f:Form,raw:Boundary[]) {
  for(const r of f.runs) {
    if(r.device==="lift" || !r.upper) continue;
    const cuts=r.parts.flatMap(aperture);
    for(const d of raw) {
      if(d.kind!=="stair" || (d.a!==r.path && d.b!==r.path)) continue;
      const room=d.a===r.path?d.b:d.a;
      if(!f.spaces.some(s=>s.path===room && s.level===r.upper)) continue;
      f.slabs=f.slabs.flatMap(sl=>{
        if(sl.space!==room || sl.kind!=="floor") return [sl];
        const bottom=sl.bottom && plane(sl.outline,sl.bottom);
        const top=sl.top && plane(sl.outline,sl.top);
        return subtract(sl.outline,cuts).map(outline=>({...sl,outline,
          ...(bottom?{bottom:outline.map(bottom.at)}:{}),...(top?{top:outline.map(top.at)}:{})}));
      });
      const next=f.runs.find(q=>q.path===room);
      const guards=fittedGuards(m,r,next,room,(_,g)=>{
        const plan=f.plans.find(q=>q.level===r.upper)!;
        guardLine(plan,g,!!r.parts[0]?.openFrom);
      });
      if(guards.length) r.guards=guards;
    }
  }
}
