import {
  areaOutline, profilePlane, frameCoordinates, frameGridRef, framePoint, gridRef, levelPoint, memberFrame,
  profilePoints, SourceError, type Model, type ProfilePoint, type Pt, type Rect, type Space,
} from "./model.js";
import { gradient, area, boundsOf, signedArea, clipHalf, onEdge } from "./poly.js";
import { contours } from "./contours.js";
import { formBodies, type FormBody } from "./bodies.js";
import type { Form, FormOpening } from "./derive.js";
import { EPS } from "./tolerance.js";

// A station is the level set normal · worldPoint + offset = coordinate.
// X and orthogonal Y keep their original representation.
type Projection = { family: string; normal: Pt; offset: number };
type Station = ({ x: number } | { y: number }) & { z: number; projection?: Projection };
export const stationCoordinate = (p: Station) => ("x" in p ? p.x : p.y);
export type ProfileGeometry = {
  level: string;
  floor: Station[];
  ceiling: Station[];
  walls: {
    ref: string;
    length: number;
    dy: number;
    arc?: { cx: number; cy: number; r: number; a: number; turn: number };
  }[];
  areas: (Rect & { ring?: Pt[]; floor?: number; profile?: Station[]; ceiling?: number; ceilingProfile?: Station[] })[];
  bodies: FormBody[];
  tolerance: number;
  centreArea: number;
};

function project(station: Station, p: Pt): number {
  const q = station.projection;
  return q ? p.x * q.normal.x + p.y * q.normal.y + q.offset : "x" in station ? p.x : p.y;
}

export function stations(m: Model, rows: ProfilePoint[] | undefined, allocation: Pt[][], z: number): Station[] {
  if (!rows) {
    const { x1, x2 } = boundsOf(allocation)!;
    return [{ x: x1, z }, { x: x2, z }];
  }
  const plane = profilePlane(m, rows);
  if (plane) {
    const slope = Math.hypot(plane.normal.x, plane.normal.y);
    if (!slope) return stations(m, undefined, allocation, plane.at(plane.p));
    const normal = { x: plane.normal.x / slope, y: plane.normal.y / slope };
    const projection = { family: "plane", normal, offset: -normal.x * plane.p.x - normal.y * plane.p.y };
    const values = allocation.flat().map(p => project({ x: 0, z: 0, projection }, p));
    return [Math.min(...values), Math.max(...values)].map(x => ({ x, z: plane.at(plane.p) + slope*x, projection }));
  }
  // Independent axes have no preassigned positive direction. Use the
  // perpendicular from the first written axis towards the last one.
  const axes = rows.map(r => m.axes?.get(r.grid)).map(a => a?.local ? undefined : a);
  let independent: Projection | undefined;
  if (axes.some(Boolean)) {
    const first = axes[0], last = axes.at(-1);
    if (!first || !last || axes.some(a => !a))
      throw new SourceError(rows[0]!.line, "Use one grid family or parallel named axes");
    const dx = first.b.x - first.a.x, dy = first.b.y - first.a.y;
    const side = dx * (last.a.y - first.a.y) - dy * (last.a.x - first.a.x);
    const k = (side < 0 ? -1 : 1) / Math.hypot(dx, dy);
    const normal = { x: -dy * k, y: dx * k };
    for (const [i, a] of axes.entries()) {
      if (a && Math.abs(normal.x * (a.b.x - a.a.x) + normal.y * (a.b.y - a.a.y)) > 1e-6)
        throw new SourceError(rows[i]!.line, "Profile axes must be parallel");
    }
    independent = { family: first.name, normal, offset: -normal.x * first.a.x - normal.y * first.a.y };
  }
  const points: Station[] = rows.map((p, i) => {
    if (independent) {
      const { normal, offset } = independent, a = axes[i]!.a;
      return { x: normal.x * a.x + normal.y * a.y + offset, projection: independent,
        z: levelPoint(m, p.height, p.line) };
    }
    const grid = gridRef(m, p.grid), local = frameGridRef(m, p.grid);
    let projection: Projection | undefined;
    if (local) {
      const frame = m.frames!.get(local.frame)!;
      const normal = frame.basis[local.index];
      projection = { family: local.family, normal, offset: -normal.x * frame.origin.x - normal.y * frame.origin.y };
    } else if (grid?.axis === "Y" && m.grid.Y.slope) {
      const slope = m.grid.Y.slope;
      projection = { family: "Y", normal: { x: -slope, y: 1 }, offset: slope * m.grid.X.coords[0]! };
    }
    if (!grid && !local) throw new SourceError(p.line, "Unknown station " + p.grid);
    const coord = (grid ?? local)!.coord;
    return { ...(grid?.axis === "X" || local?.index === 0 ? { x: coord } : { y: coord }),
      ...(projection ? { projection } : {}), z: levelPoint(m, p.height, p.line) };
  });
  const first = points[0]!;
  if (points.some(p => ("x" in p) !== ("x" in first) || p.projection?.family !== first.projection?.family))
    throw new SourceError(rows[0]!.line, "Use one grid axis per profile");
  let lo = Infinity, hi = -Infinity;
  for (const piece of allocation) for (const p of piece) {
    const v = project(first, p);
    lo = Math.min(lo, v);
    hi = Math.max(hi, v);
  }
  if (points.length < 2 || Math.abs(stationCoordinate(first) - lo) > 1e-6 ||
      Math.abs(stationCoordinate(points.at(-1)!) - hi) > 1e-6 ||
      points.some((p, i) => i && stationCoordinate(p) <= stationCoordinate(points[i - 1]!)))
    throw new SourceError(rows[0]!.line, "Ordered stations must span the host");
  return points;
}

/** Resolve one height area the same way for ordinary and fitted storeys. */
export function areaSurfaces(m: Model, host: Space, a: Space["areas"][number], datum: number) {
  const ring = areaOutline(m, a);
  const f = a.attrs["floor-z"], c = a.attrs["ceiling-z"];
  const resolve = (v: unknown) => typeof v === "string" && v.includes(",")
    ? stations(m, profilePoints(m, v.trim().split(/\s+/), a.line), [ring], datum)
    : undefined;
  const profile = resolve(f), ceilingProfile = resolve(c);
  const floor = f == null || profile ? undefined : levelPoint(m, f, a.line);
  const ceiling = c == null || ceilingProfile ? undefined : levelPoint(m, c, a.line);
  // Cut a curved patch and its host in the same frame. A fan of
  // triangles would cross every host strip and create very thin cells.
  const pieces = a.path ? [...roomStrips(m, host, [ring])] : a.pieces ?? [ring];
  return { ring, pieces, floor, profile, ceiling, ceilingProfile };
}

/** Keep each planar tile on one side of every change in gradient. */
export function splitAtStations(pieces: Pt[][], knots: Station[]): Pt[][] {
  for (const knot of knots) {
    const value = stationCoordinate(knot);
    const n = knot.projection?.normal ?? ("x" in knot ? { x: 1, y: 0 } : { x: 0, y: 1 });
    const k = (value - (knot.projection?.offset ?? 0)) / (n.x * n.x + n.y * n.y);
    const a = { x: k * n.x, y: k * n.y }, b = { x: a.x + n.y, y: a.y - n.x };
    pieces = pieces.flatMap(poly => {
      if (poly.every(p => project(knot, p) <= value + 1e-6) ||
          poly.every(p => project(knot, p) >= value - 1e-6)) return [poly];
      return [clipHalf(poly, a, b, true, 1e-7), clipHalf(poly, a, b, false, 1e-7)].filter(q => q.length);
    });
  }
  return pieces;
}

export function height(profile: Station[], p: Pt): number {
  const x = project(profile[0]!, p);
  const i = profile.findIndex((s) => stationCoordinate(s) >= x);
  if (i <= 0) return (i === 0 ? profile[0] : profile.at(-1))!.z;
  const a = profile[i - 1]!,
    b = profile[i]!;
  return a.z + ((b.z - a.z) * (x - stationCoordinate(a))) / (stationCoordinate(b) - stationCoordinate(a));
}

const distance = (p: Pt, q: Pt) => Math.hypot(q.x - p.x, q.y - p.y);
export type RunEdge = { line: Pt[]; extra: number };
export function perimeter(region: Pt[][], curves: RunEdge[]) {
  const rings = contours(region) ?? region.map(r => signedArea(r) < 0 ? [...r].reverse() : r);
  const used = new Set<RunEdge>();
  const fitted = rings.map(ring => fitRing(ring, curves, used));
  const measured = fitted.reduce((sum, r) => sum + r.measured, 0);
  const outlines = fitted.map(r => r.points);
  if (used.size !== curves.length) throw Error("A curved run misses its allocation edge");
  const projected = outlines.reduce((sum, ring) => sum + signedArea(ring), 0);
  if (measured <= 0 || Math.abs(measured - projected) >
      1 + curves.reduce((sum, c) => sum + c.line.slice(1).reduce((s, p, i) => s + distance(p, c.line[i]!), 0) * 0.5, 0))
    throw Error("Curve integration disagrees with the perimeter");
  return { outlines, measured, projected };
}

function fitRing(ring: Pt[], curves: RunEdge[], used: Set<RunEdge>) {
  let measured = signedArea(ring);
  if (!curves.length) return { points: ring, measured };
  const ends = curves.flatMap((c) => [c.line[0]!, c.line.at(-1)!]);
  // A wall can occupy only part of a long allocation edge.
  // A range seam or triangulation vertex is not a new wall endpoint.
  const corners = ring.filter((p, i) =>
    !onEdge(p, [ring[(i + ring.length - 1) % ring.length]!, ring[(i + 1) % ring.length]!], 1e-6));
  const vertices = corners
    .flatMap((a, i) => {
      const b = corners[(i + 1) % corners.length]!;
      return [
        a,
        ...ends
          .filter(
            (p) =>
              distance(p, a) > 1e-5 &&
              distance(p, b) > 1e-5 &&
              Math.abs(distance(p, a) + distance(p, b) - distance(a, b)) < 1e-7,
          )
          .sort((p, q) => distance(p, a) - distance(q, a)),
      ];
    })
    .filter((p, i, all) => !i || distance(p, all[i - 1]!) > 1e-5);
  const points: Pt[] = [];
  for (let i = 0; i < vertices.length; i++) {
    const p = vertices[i]!,
      q = vertices[(i + 1) % vertices.length]!;
    const c = curves.find(({ line }) => {
      const a = line[0]!,
        b = line.at(-1)!;
      return (distance(p, a) < 1e-5 && distance(q, b) < 1e-5) || (distance(p, b) < 1e-5 && distance(q, a) < 1e-5);
    });
    points.push(p);
    if (!c) continue;
    used.add(c);
    const forward = distance(p, c.line[0]!) < 1e-5;
    const inner = c.line.slice(1, -1);
    points.push(...(forward ? inner : inner.reverse()));
    measured += forward ? c.extra : -c.extra;
  }
  return { points, measured };
}

// Coincident samples on opposite sides of an arc may differ by an ulp.
export const orderedStations = (xs: number[]) =>
  [...new Set(xs.map(q => Math.round(q * 1e6) / 1e6))]
    .sort((a, b) => a - b)
    .filter((v, i, a) => !i || v - a[i - 1]! > 1e-4);

function allocationFrame(m: Model, s: Space) {
  if (s.cell) {
    const frame = memberFrame(m, s.cell.refs[0]);
    return frame && s.cell.refs.every(p => memberFrame(m, p) === frame) ? frame : undefined;
  }
  const local = s.grids[0] && frameGridRef(m, s.grids[0].xa);
  if (local && s.grids.every(g => frameGridRef(m, g.xa)?.frame === local.frame))
    return m.frames!.get(local.frame);
}

// Measurements and bodies use the same sweep direction. A rotated
// range and its equivalent cell have identical local coordinates.
export function* roomStrips(
  m: Model, s: Space, outlines: Pt[][],
  options: { areas?: Pt[][]; profiles?: Station[] } = {},
) {
  const frame = allocationFrame(m, s);
  const local = frame ? (p: Pt) => frameCoordinates(frame, p) : (p: Pt) => p;
  const loops = outlines.map(r => r.map(local));
  const extent = boundsOf(loops)!;
  const xs = orderedStations([
    ...loops.flat().map(p => p.x),
    ...(options.profiles ?? []).flatMap(p => "x" in p && !p.projection && !frame ? [p.x] : []),
    ...(options.areas ?? []).flatMap(r => r.map(p => local(p).x)),
  ].filter(x => x >= extent.x1 - 1e-6 && x <= extent.x2 + 1e-6));
  for (const strip of strips(loops, xs))
    yield frame ? strip.map(p => framePoint(frame, p.x, p.y)) : strip;
}

// Partition by all vertex and profile stations. A concave band can have
// several disjoint intervals, even when its endpoints have the same X.
function* strips(outlines: Pt[][], xs: number[]) {
  const edges = outlines.flatMap(points => points.map((p, i) => {
    const q = points[(i + 1) % points.length]!;
    return {
      l: Math.min(p.x, q.x),
      r: Math.max(p.x, q.x),
      // Rounding a station by a fraction of a micron can extrapolate
      // past the tip of a nearly vertical edge. Preserve its endpoint.
      at: (x: number) => Math.abs(x - p.x) < 1e-6 ? p.y :
        Math.abs(x - q.x) < 1e-6 ? q.y : p.y + ((q.y - p.y) * (x - p.x)) / (q.x - p.x),
    };
  }));
  for (let i = 1; i < xs.length; i++) {
    const l = xs[i - 1]!,
      r = xs[i]!,
      mid = (l + r) / 2;
    const hits = edges.filter((e) => e.l < mid && e.r > mid).sort((a, b) => a.at(mid) - b.at(mid));
    if (hits.length % 2) throw Error("Open room contour");
    for (let j = 0; j < hits.length; j += 2) {
      const a = hits[j]!,
        b = hits[j + 1]!;
      if (a.at(l) > b.at(l) + 1e-4 || a.at(r) > b.at(r) + 1e-4) throw Error("Room contour crosses itself");
      const ring = [
        { x: l, y: a.at(l) },
        { x: r, y: a.at(r) },
        { x: r, y: b.at(r) },
        { x: l, y: b.at(l) },
      ];
      const poly = ring.filter((p, i) => distance(p, ring[(i + 1) % 4]!) > 1e-6);
      if (poly.length >= 3 && area(poly) > 1e-6) yield poly;
    }
  }
}

// Intersect the complete frame with the affine finish cells. A test at the
// centre misses a high floor or low ceiling that crosses only one jamb.
export function openingFit(form: Form) {
  const frames = new Map<string, FormBody[]>(),
    slabs = new Map<string, FormBody[]>();
  for (const body of formBodies(form)) {
    const index =
      body.of === "opening" && (!form.storeys || body.kind === "frame")
        ? frames
        : body.of === "slab" && body.kind !== "roof"
          ? slabs
          : undefined;
    if (!index) continue;
    const group = index.get(body.ref) ?? [];
    group.push(body);
    index.set(body.ref, group);
  }
  return (o: FormOpening, ref: string) => {
    let floor = -Infinity,
      ceiling = Infinity;
    for (const frame of frames.get(o.ref) ?? []) {
      for (const slab of slabs.get(ref) ?? []) {
        const lower = slab.kind !== "ceiling";
        if (lower ? frame.bottom[0] !== o.z0 : frame.top[0] !== o.z1) continue;
        const zs = lower ? slab.top : slab.bottom;
        if (lower ? !zs.some((v) => v > o.z0 + EPS) : !zs.some((v) => v < o.z1 - EPS)) continue;
        const footprint = lower ? frame.poly : (frame.cap ?? frame.poly);
        const poly = lower ? (slab.cap ?? slab.poly) : slab.poly;
        for (const z of heightsWithin(poly, zs, footprint, 1e-6)) {
          if (lower) floor = Math.max(floor, z);
          else ceiling = Math.min(ceiling, z);
        }
      }
    }

    return { floor, ceiling };
  };
}

// The extrema of an affine face over the common footprint occur at its vertices.
export function heightsWithin(poly: Pt[], zs: number[], footprint: Pt[], minArea?: number): number[] {
  const left = signedArea(footprint) > 0;
  const region = footprint.reduce(
    (r, p, i) => clipHalf(r, p, footprint[(i + 1) % footprint.length]!, left, minArea),
    poly,
  );
  if (!region.length) return [];
  const slope = gradient(poly, zs);
  if (!slope) return [];
  const p = poly[0]!;
  return region.map((q) => zs[0]! + slope.x * (q.x - p.x) + slope.y * (q.y - p.y));
}
