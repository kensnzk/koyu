import { plane } from "./plenum.js";
import type { FormBody } from "./bodies.js";
import { SourceError, type Pt, type RoofDecl } from "./model.js";
import { areaOf, bounds, clipHalf, signedArea, splitByRegion } from "./poly.js";
import { facePlane, type FormRoof } from "./roof.js";

const eps = 1e-6;
const cross = (a: Pt, b: Pt, p: Pt) => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
function overlap(a: Pt[], b: Pt[]) {
  return b.reduce((r, v, i) => clipHalf(r, v, b[(i + 1) % b.length]!, true, 1e-6), a);
}
// Use the same triangular coordinates in the two rings. A bounding-box
// interpolation would move the short and long sides of a trapezoid by
// different amounts, separating a tilted curved wall from the lining.
export function mapRing(p: Pt, from: Pt[], to: Pt[]): Pt {
  const a = from[0]!;
  for (let i = 2; i < from.length; i++) {
    const b = from[i - 1]!,
      c = from[i]!,
      det = cross(a, b, c);
    if (det < -eps) throw Error("Reversed moving room cell");
    if (det < eps) continue;
    const u = cross(a, p, c) / det,
      v = cross(a, b, p) / det;
    if (Math.min(u, v, 1 - u - v) < -eps) continue;
    const at = (k: "x" | "y") => to[0]![k] * (1 - u - v) + to[i - 1]![k] * u + to[i]![k] * v;
    return { x: at("x"), y: at("y") };
  }
  throw Error("Point outside moving room cell");
}

export function roofFit(roof: FormRoof, decl: RoofDecl, level: string) {
  function fail(text: string): never {
    throw new SourceError(decl.line, roof.ref + " " + text, decl.file);
  }
  const sh = roof.thickness;
  if (!roof.faces.length || sh <= 0 || roof.level !== level || roof.assumptions.length)
    fail("requires complete, explicit panels, a positive thickness and the room level");
  const panels = roof.faces.map(({ vertices, facet }) => {
    const { x: a, y: b, k } = facePlane(vertices, decl);
    const c = k - sh;
    const z = (p: Pt) => a * p.x + b * p.y + c;
    const poly = vertices.map(({ x, y }) => ({ x, y }));
    const body: FormBody = {
      of: "roof",
      kind: "roof",
      ...(facet != null ? {facet} : {}),
      ref: roof.ref,
      level,
      poly,
      cap: poly,
      top: vertices.map((p) => p.z),
      bottom: vertices.map((p) => p.z - sh),
    };
    return { a, b, c, z, poly, body, hidden: [] as Pt[][], box: bounds(poly) };
  });
  const total = areaOf(panels.map((f) => f.poly));
  if (!roof.folded && Math.abs(roof.projectedAreaM2 * 1e6 - total) > 1)
    fail("requires complete panels within the perimeter");
  // At a joint, continuity at all endpoints also implies continuity along the edge.
  if (!decl.surface)
    for (const panel of panels)
      for (const q of panels)
        for (const v of q.poly) {
          if (
            panel.poly.every((p, i) => cross(p, panel.poly[(i + 1) % panel.poly.length]!, v) >= -eps) &&
            Math.abs(panel.z(v) - q.z(v)) > eps
          )
            fail("has a discontinuity at a panel joint");
        }
  const low = panels.reduce((z, p) => Math.min(z, ...p.body.bottom), Infinity);
  const high = panels.reduce((z, p) => Math.max(z, ...p.body.bottom), -Infinity);
  // Share the spatial index across all wall, column and room intersections.
  // Keep panel order stable for consumers of the body array.
  const side = Math.max(1, Math.floor(Math.sqrt(panels.length / 8)));
  const extent = bounds(panels.flatMap((p) => p.poly));
  const bins = new Map<number, number[]>();
  function binsFor(b: ReturnType<typeof bounds>, visit: (index: number) => void) {
    const bin = (x: number, l: number, r: number) =>
      Math.max(0, Math.min(side - 1, Math.floor((side * (x - l)) / (r - l))));
    const X = (x: number) => bin(x, extent.x1, extent.x2),
      Y = (y: number) => bin(y, extent.y1, extent.y2);
    for (let j = Y(b.y1 - eps); j <= Y(b.y2 + eps); j++)
      for (let i = X(b.x1 - eps); i <= X(b.x2 + eps); i++) visit(j * side + i);
  }
  panels.forEach((p, i) =>
    binsFor(p.box, (k) => {
      if (!bins.has(k)) bins.set(k, []);
      bins.get(k)!.push(i);
    }),
  );
  function candidates(poly: Pt[]) {
    const box = bounds(poly);
    const selected = new Set<number>();
    binsFor(box, (k) => bins.get(k)?.forEach((i) => selected.add(i)));
    return [...selected]
      .sort((a, b) => a - b)
      .map((i) => panels[i]!)
      .filter(({ box: b }) => b.x1 < box.x2 + eps && b.x2 > box.x1 - eps && b.y1 < box.y2 + eps && b.y2 > box.y1 - eps);
  }
  // At a return in the control net both branches share the vertical
  // build-up near the bend. Keep that material once on the lower branch.
  // The higher branch stops at its neighbour wherever their skins meet.
  function foldedBodies() {
    const done=new Set<typeof panels[number]>();
    const cuts=new Map<typeof panels[number],typeof panels>();
    for(const a of panels){
      for(const b of candidates(a.poly)){
        if(!done.has(b)) continue;
        const cell=overlap(a.poly,b.poly);
        if(!cell.length) continue;
        const delta=cell.map(p=>a.z(p)-b.z(p));
        const low=Math.min(...delta), high=Math.max(...delta);
        if((low < -eps && high > eps) || (low>=-eps && high<=eps))
          fail("has crossing or coincident surface branches");
        const upper=high>eps?a:b,lower=high>eps?b:a;
        upper.hidden.push(cell);
        if(cell.every(p=>upper.z(p)>=lower.z(p)+sh-eps)) continue;
        const list=cuts.get(upper)??[];
        list.push(lower); cuts.set(upper,list);
      }
      done.add(a);
    }
    return panels.flatMap(panel=>{
      let parts=[{poly:panel.poly,z:panel.z}];
      for(const lower of cuts.get(panel)??[]) {
        const top=(p:Pt)=>lower.z(p)+sh;
        parts=parts.flatMap(({poly,z})=>{
          const {inside,outside}=splitByRegion(poly,[lower.poly]);
          return [...outside.map(poly=>({poly,z})), ...inside.flatMap(r=>{
            const diff=(p:Pt)=>top(p)-z(p);
            return plane(r,r.map(diff)).split(r).map(poly=>({poly,
              z:poly.some(p=>diff(p)>eps)?top:z}));
          })];
        });
      }
      return parts.map(({poly,z})=>({...panel.body,poly,cap:poly,
        bottom:poly.map(p=>Math.min(z(p),panel.z(p)+sh)),top:poly.map(p=>panel.z(p)+sh)}));
    });
  }
  // Intersect a line parallel to the wall generators with each panel.
  // The inverse shear maps the clipped upper vertices back to the same
  // generator on the base. No extrapolation past the eaves is allowed.
  function piecesFor(
    ref: string,
    lo: number,
    base: Pt[],
    drift: Pt = { x: 0, y: 0 },
    moving?: { at: (p: Pt, h: number) => Pt; offset: number },
  ) {
    const vectors = base
      .map((p) => (moving ? moving.at(p, lo + 1) : { x: p.x + drift.x, y: p.y + drift.y }))
      .map((p, i) => ({ x: p.x - base[i]!.x, y: p.y - base[i]!.y }));
    const shift = (p: Pt, h: number, v = drift) => ({ x: p.x + h * v.x, y: p.y + h * v.y });
    const offset = moving?.offset ?? 0;
    const inverse = (p: Pt, h: number) =>
      moving
        ? mapRing(
            p,
            base.map((q, i) => shift(q, h, vectors[i])),
            base,
          )
        : shift(p, -h);
    const pieces: FormBody[] = [];
    for (const panel of candidates(
      base.flatMap((p, i) => [shift(p, low - lo - offset, vectors[i]), shift(p, high - lo - offset, vectors[i])]),
    )) {
      const projected = base.map((p, i) => {
        const v = vectors[i]!;
        const den = 1 - panel.a * v.x - panel.b * v.y;
        if (den <= eps) fail("has no unique upper intersection with " + ref);
        return shift(p, (panel.z(p) - lo - offset) / den, v);
      });
      const projectedCell = overlap(projected,panel.poly);
      if (projectedCell.length < 3) continue;
      for (const cap of splitByRegion(projectedCell,panel.hidden).outside) {
        const top = cap.map(panel.z);
        if (top.some((z) => z <= lo + eps)) fail("cuts below a wall base or opening head on " + ref);
        const poly = cap.map((p, i) => {
          // A cut along a ruled side with different end velocities follows
          // the projected chord. Its base lies on the same side, even when
          // the chord departs slightly from the true curve at this height.
          if (moving) for (const [j, a] of projected.entries()) {
            const k = (j + 1) % base.length, b = projected[k]!;
            const len = Math.hypot(b.x-a.x, b.y-a.y);
            if (len < eps || Math.abs(cross(a,b,p)) > eps * len) continue;
            const h = top[i]! - lo - offset;
            const l = shift(base[j]!, h, vectors[j]), r = shift(base[k]!, h, vectors[k]);
            const dx = r.x - l.x, dy = r.y - l.y;
            const u = ((p.x-l.x)*dx+(p.y-l.y)*dy)/(dx*dx+dy*dy);
            if (u < -eps || u > 1+eps) continue;
            return { x: base[j]!.x*(1-u)+base[k]!.x*u, y: base[j]!.y*(1-u)+base[k]!.y*u };
          }
          return inverse(p, top[i]! - lo - offset);
        });
        if (signedArea(poly) <= 0) fail("reverses wall " + ref);
        pieces.push({ of: "boundary", kind: "wall", ref, level, poly, cap, top, bottom: cap.map(() => lo) });
      }
    }
    return pieces;
  }
  function wall(ref: string, lo: number, hi: number, base: Pt[], upper: Pt[]) {
    const drift = { x: (upper[0]!.x - base[0]!.x) / (hi - lo), y: (upper[0]!.y - base[0]!.y) / (hi - lo) };
    if (base.every((p, i) => Math.hypot(upper[i]!.x - p.x - drift.x * (hi - lo),
      upper[i]!.y - p.y - drift.y * (hi - lo)) < eps)) return piecesFor(ref, lo, base, drift);
    return piecesFor(ref, lo, base, drift, { offset: 0, at(p, h) {
      const q = upper[base.indexOf(p)]!, t = (h - lo) / (hi - lo);
      return { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t };
    }});
  }
  return { ref: roof.ref, panels, candidates, thickness: sh, wall, piecesFor, bodies: roof.folded?foldedBodies():panels.map((p) => p.body) };
}

// Leave both authored skins in the scene and quantity takeoff.
// Only the lowest exposed underside terminates a wall from this level.
export function orderCovers(a: ReturnType<typeof roofFit>, b: ReturnType<typeof roofFit>) {
  for (const x of a.panels) for (const y of b.candidates(x.poly)) {
    const cell = overlap(x.poly,y.poly);
    if (!cell.length) continue;
    if (cell.every(p => x.z(p) + a.thickness <= y.z(p) + eps)) y.hidden.push(cell);
    else if (cell.every(p => y.z(p) + b.thickness <= x.z(p) + eps)) x.hidden.push(cell);
    else throw Error("Overlapping roofs " + a.ref + " and " + b.ref + " intersect in height");
  }
}
