import {
  canonicalSpaceOrder,
  compareCanonical,
  frameCoordinates,
  frameGridRef,
  gridPoint,
  levelPoint,
  familyFrame,
  isOutside,
  usesMuro2,
  isSemiOutdoor,
  regionOf,
  requireProjectedArea,
  SourceError,
  type GridFrame,
  type Model,
  type Pt,
  type RoofDecl,
} from "./model.js";
import {
  area,
  areaOf,
  bounds,
  clipHalf,
  convexPieces,
  hull,
  subtract,
  splitByRegion,
  unionArea,
} from "./poly.js";
import { AREA_EPS, CROSS_EPS, EPS } from "./tolerance.js";
import type { Slab } from "./fabric.js";

export interface RoofVertex extends Pt {
  z: number;
}
export interface FormRoof {
  /** Several sampled sheets of one net overlap in plan. */
  folded?: true;
  sampling?: { divisions: number; tolerance: number; bound: number };
  ref: string;
  level: string;
  /** Disjoint convex pieces of the roof projection, excluding holes. */
  outline: Pt[][];
  /** Openings through the inferred roof beneath this roof, if written. */
  holes?: Pt[][];
  /** Top surfaces. Each ring is convex, planar and counter-clockwise in XY. */
  faces: { vertices: RoofVertex[]; facet?: number }[];
  /** Modelled vertical thickness in mm. Zero denotes a surface only. */
  thickness: number;
  assumptions: string[];
  projectedAreaM2: number;
  modeledProjectionM2: number;
  /** Area of the available faces, including when only part of an outline is surveyed. */
  surfaceAreaM2?: number;
}

const cross = (a: Pt, b: Pt, c: Pt) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
const fail = (roof: RoofDecl, message: string): never => {
  throw new SourceError(roof.line, `${roof.path}: ${message}`, roof.file);
};

export function roofOffset(model:Model,level:string,z:number|string,line:number):number {
  if(typeof z==="number")return z;
  return levelPoint(model,z,line)-model.levels[level]!.z;
}
function point(model: Model, token: string, line: number,level?:string): RoofVertex {
  const [x, y, z] = token.split(",");
  return { ...gridPoint(model, `${x},${y}`, line), z:level&&z!=null&&!Number.isFinite(Number(z))?roofOffset(model,level,z,line):Number(z??0) };
}

function pieces<T extends Pt>(raw: T[], roof: RoofDecl): T[][] {
  return convexPieces(raw, (message) => fail(roof, message));
}

function exposedFootprint(model: Model, roof: RoofDecl): { outline: Pt[][]; refs: string[] } {
  const z = model.levels[roof.level]!.z;
  const all = canonicalSpaceOrder(model);
  const upper = all.filter((s) => s.level && model.levels[s.level]!.z > z && !isOutside(s)).flatMap(regionOf);
  const outline: Pt[][] = [], refs: string[] = [];
  for (const s of all) {
    if (s.level !== roof.level || isOutside(s) || isSemiOutdoor(model, s)) continue;
    const before = outline.length;
    for (const poly of regionOf(s)) outline.push(...subtract(poly, [...upper, ...outline]));
    if (outline.length > before) refs.push(...(s.cell?.refs ?? s.grids.map(g => g.xa)));
  }
  return { outline, refs };
}

function directionFrame(model: Model, roof: RoofDecl, refs: string[]): GridFrame | undefined {
  if (!model.frames?.size || (roof.type !== "gable" && roof.type !== "shed")) return undefined;
  const direction = roof.ridgeAxis ?? roof.rise?.slice(1);
  if (direction) {
    return familyFrame(model, direction);
  }
  const axes = refs.flatMap(p => p.split(","));
  const first = axes.length ? frameGridRef(model, axes[0]!)?.frame : undefined;
  return first && axes.every(axis => frameGridRef(model, axis)?.frame === first) ? model.frames.get(first) : undefined;
}

interface Plane {
  x: number;
  y: number;
  k: number;
}
const value = (plane: Plane, p: Pt) => plane.x * p.x + plane.y * p.y + plane.k;

/** Keep the points where this rise plane is below the other one. */
function lower(poly: Pt[], p: Plane, q: Plane): Pt[] {
  const x = q.x - p.x,
    y = q.y - p.y,
    k = q.k - p.k;
  if (Math.hypot(x, y) < 1e-12) return k >= 0 ? poly : [];
  const a = Math.abs(x) > Math.abs(y) ? { x: -k / x, y: 0 } : { x: 0, y: -k / y };
  return clipHalf(poly, a, { x: a.x + y, y: a.y - x }, true);
}

/** A surveyed face has a single plane; retaining nonplanar vertices would give each consumer a different roof. */
export function facePlane(vertices: RoofVertex[], roof: RoofDecl): Plane {
  const a = vertices[0]!,
    b = vertices[1]!;
  const c = vertices.find((p) => Math.abs(cross(a, b, p)) > CROSS_EPS);
  if (!c) return fail(roof, "A roof face needs a positive projected area");
  const det = cross(a, b, c);
  const x = ((b.z - a.z) * (c.y - a.y) - (b.y - a.y) * (c.z - a.z)) / det;
  const y = ((b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x)) / det;
  const plane = { x, y, k: a.z - x * a.x - y * a.y };
  if (vertices.some((p) => Math.abs(value(plane, p) - p.z) > 1e-5))
    return fail(roof, "Roof face vertices must share a plane");
  return plane;
}

function surfaceArea(vertices: RoofVertex[]): number {
  let total = 0;
  const a = vertices[0]!;
  for (let i = 1; i + 1 < vertices.length; i++) {
    const b = vertices[i]!,
      c = vertices[i + 1]!;
    const ux = b.x - a.x,
      uy = b.y - a.y,
      uz = b.z - a.z,
      vx = c.x - a.x,
      vy = c.y - a.y,
      vz = c.z - a.z;
    total += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
  }
  return total;
}

function generatedFaces(
  model:Model,
  roof: RoofDecl,
  frame: GridFrame | undefined,
  outline: Pt[][],
  datum: number,
  pitch: number | undefined,
  sketch: boolean,
  assumptions: string[],
): RoofVertex[][] {
  if (!roof.type || !outline.length) return [];
  const base = roof.eaveZ !== undefined ? datum + roofOffset(model,roof.level,roof.eaveZ,roof.line) : undefined;
  const high = roof.highZ !== undefined ? datum + roofOffset(model,roof.level,roof.highZ,roof.line) : undefined;
  const lifted = (ring: Pt[], z: (p: Pt) => number) => ring.map((p) => ({ x: p.x, y: p.y, z: z(p) }));
  const sketchEave = () => {
    if (!sketch || pitch === undefined) return undefined;
    assumptions.push("eave:storey-top");
    return datum + pitch;
  };
  if (roof.type === "flat") {
    const z = base ?? sketchEave();
    return z === undefined ? [] : outline.map((p) => lifted(p, () => z));
  }
  let planes: Plane[];
  if (roof.type === "shed" || roof.type === "gable") {
    const points = outline.flat();
    const names = frame?.name ?? "XY";
    const basis = frame?.basis ?? [{ x: 1, y: 0 }, { x: 0, y: 1 }];
    const fromEave = (axis: string, sign: number): Plane => {
      const unit = basis[names.indexOf(axis)]!;
      const x = sign * unit.x, y = sign * unit.y;
      return { x, y, k: -Math.min(...points.map(p => x * p.x + y * p.y)) };
    };
    if (roof.type === "shed") {
      const rise = roof.rise ?? (sketch ? "+" + names[1] : undefined);
      if (!rise) return [];
      if (!roof.rise) assumptions.push("rise:" + rise);
      planes = [fromEave(rise.slice(1), rise[0] === "-" ? -1 : 1)];
    } else {
      const box = bounds(frame ? points.map(p => frameCoordinates(frame, p)) : points);
      const width = box.x2 - box.x1, depth = box.y2 - box.y1;
      if (Math.abs(areaOf(outline) - width * depth) > AREA_EPS) return [];
      const longer = width >= depth - (frame ? EPS : 0) ? 0 : 1;
      const axis = roof.ridgeAxis ?? (sketch ? names[longer] : undefined);
      if (!axis) return [];
      if (!roof.ridgeAxis) assumptions.push("ridge-axis:" + axis);
      const across = names[axis === names[0] ? 1 : 0]!;
      planes = [fromEave(across, 1), fromEave(across, -1)];
    }
  } else {
    const boundary = hull(outline.flat());
    if (Math.abs(area(boundary) - areaOf(outline)) > AREA_EPS) return [];
    planes = boundary.map((a, i) => {
      const b = boundary[(i + 1) % boundary.length]!,
        len = Math.hypot(b.x - a.x, b.y - a.y);
      const x = (a.y - b.y) / len,
        y = (b.x - a.x) / len;
      return { x, y, k: -x * a.x - y * a.y };
    });
  }
  const panels: { ring: Pt[]; plane: Plane }[] = [];
  for (const plane of planes) {
    for (const piece of outline) {
      let ring = piece;
      for (const other of planes) {
        if (other !== plane && ring.length) ring = lower(ring, plane, other);
      }
      if (ring.length) panels.push({ ring, plane });
    }
  }
  const run = Math.max(0, ...panels.flatMap(({ ring, plane }) => ring.map((p) => value(plane, p))));
  if (run <= 0) return [];
  let slope = roof.slope;
  if (base !== undefined && high !== undefined) slope = (high - base) / run;
  if (slope === undefined && sketch) {
    slope = 0.25;
    assumptions.push("slope:1/4");
  }
  if (slope === undefined) return [];
  const eave = base ?? (high !== undefined ? high - slope * run : sketchEave());
  if (eave === undefined) return [];
  return panels.map(({ ring, plane }) => lifted(ring, (p) => eave + slope! * value(plane, p)));
}

/** Resolve the authored geometry also at parse time, when only an outline or a few panels may exist. */
// Each group of four consecutive rows and columns is a bicubic Bezier patch.
// Neighbouring patches share their rim. Sample both directions on the same
// stations, so every edge of the piecewise planar mesh has a matching edge.
// For a triangle plane P the residual z-P(x,y) is also bicubic.
// Interpolation in u and v costs at most max|f''| h^2/8 per axis.
// Its bilinear interpolant vanishes at three corners. The fourth basis
// weight on this half-cell is at most 1/4. This bounds the plane residual
// between samples, including control nets with nonuniform XY spacing.
function residualBound(net: RoofVertex[][], n: number, decl: RoofDecl) {
  const diff = (p: RoofVertex, q: RoofVertex, r: RoofVertex) => ({
    x: 6 * (p.x - 2 * q.x + r.x),
    y: 6 * (p.y - 2 * q.y + r.y),
    z: 6 * (p.z - 2 * q.z + r.z),
  });
  const du: RoofVertex[] = [],
    dv: RoofVertex[] = [];
  for (let j = 0; j < 4; j++)
    for (let i = 0; i < 2; i++) {
      du.push(diff(net[j]![i]!, net[j]![i + 1]!, net[j]![i + 2]!));
      dv.push(diff(net[i]![j]!, net[i + 1]![j]!, net[i + 2]![j]!));
    }
  return (face: RoofVertex[], other: RoofVertex) => {
    const { x, y, k } = facePlane(face, decl);
    const f = (p: RoofVertex) => p.z - x * p.x - y * p.y;
    const peak = (values: RoofVertex[]) => values.reduce((m, p) => Math.max(m, Math.abs(f(p))), 0);
    return (peak(du) + peak(dv)) / (8 * n * n) + Math.abs(f(other) - k) / 4;
  };
}

function projectedUnion(faces: RoofVertex[][]) {
  // Use the full image of the net. Its perimeter alone can double back.
  const rows=faces.map(poly=>({poly,box:bounds(poly)})).sort((a,b)=>a.box.x1-b.box.x1);
  let active:typeof rows=[];
  const pieces:Pt[][]=[];
  for(const r of rows){
    active=active.filter(q=>q.box.x2>r.box.x1);
    const cuts=active.filter(q=>q.box.y2>r.box.y1&&q.box.y1<r.box.y2);
    pieces.push(...splitByRegion(r.poly,cuts.map(q=>q.poly)).outside.map(poly=>poly.map(({x,y})=>({x,y}))));
    active.push(r);
  }
  return pieces;
}

function surfaceMesh(
  model: Model,
  roof: RoofDecl,
  n = roof.tolerance ? 6 : 24,
): {
  outline: Pt[][];
  holes: Pt[][];
  faces: RoofVertex[][];
  folded?: true;
  sampling?: FormRoof["sampling"];
} {
  let folded=false;
  const rows = roof.surface!,
    width = rows[0]!.length;
  if (rows.length < 4 || width < 4 || (rows.length - 1) % 3 || (width - 1) % 3 || rows.some((r) => r.length !== width))
    fail(roof, "A surface needs a rectangular grid with 3n+1 controls in each direction");
  if (
    roof.type ||
    roof.faces.length ||
    roof.outline ||
    roof.rise ||
    roof.ridgeAxis ||
    roof.slope != null ||
    roof.highZ != null ||
    roof.eaveZ != null ||
    !roof.thickness
  )
    fail(roof, "A surface supplies its own footprint and elevations and requires t");
  const control = rows.map((row) => row.map((ref) => point(model, ref, roof.line, roof.level)));
  const base = model.levels[roof.level]!.z;
  const blend = (t: number) => [(1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t * t * (1 - t), t ** 3];
  const faces: RoofVertex[][] = [];
  let bound = 0, orientation = 0;
  // Keep the rim for a net without returns. A return needs the union of the cells.
  const south: Pt[] = [],
    east: Pt[] = [],
    north: Pt[] = [],
    west: Pt[] = [];
  for (let r = 0; r < rows.length - 1; r += 3)
    for (let c = 0; c < width - 1; c += 3) {
      const residual = roof.tolerance
        ? residualBound(
            control.slice(r, r + 4).map((row) => row.slice(c, c + 4)),
            n,
            roof,
          )
        : undefined;
      const sample = (u: number, v: number) => {
        const a = blend(u),
          b = blend(v);
        let x = 0,
          y = 0,
          z = base;
        for (let i = 0; i < 4; i++)
          for (let j = 0; j < 4; j++) {
            const p = control[r + i]![c + j]!,
              w = b[i]! * a[j]!;
            x += w * p.x;
            y += w * p.y;
            z += w * p.z;
          }
        return { x, y, z };
      };
      const row = (j: number) => Array.from({ length: n + 1 }, (_, i) => sample(i / n, j / n));
      let prev = row(0);
      const xy = ({ x, y }: Pt) => ({ x, y });
      if (!r) south.push(...prev.slice(0, n).map(xy));
      for (let j = 1; j <= n; j++) {
        const next = row(j);
        if (c + 4 === width) east.push(xy(prev[n]!));
        if (!c) west.push(xy(next[0]!));
        for (let i = 0; i < n; i++) {
          const a = prev[i]!,
            b = prev[i + 1]!,
            c = next[i + 1]!,
            d = next[i]!;
          const s=cross(a,b,c),t=cross(a,c,d);
          if (Math.min(Math.abs(s),Math.abs(t))<=CROSS_EPS) fail(roof,"Surface triangle has zero projected area");
          orientation ||= Math.sign(s);
          folded ||= orientation*s<0 || orientation*t<0;
          if (residual) {
            bound = Math.max(bound, residual([a, b, c], d), residual([a, c, d], b));
            if (bound > roof.tolerance!) {
              if (n >= 384) fail(roof, "Cannot satisfy surface tolerance within 384 divisions per patch");
              return surfaceMesh(model, roof, 2 * n);
            }
          }
          faces.push(s>0?[a,b,c]:[a,c,b], t>0?[a,c,d]:[a,d,c]);
        }
        prev = next;
      }
      if (r + 4 === rows.length) north.push(...prev.slice(1).map(xy));
    }
  const outline = folded ? projectedUnion(faces) : pieces([...south, ...east, ...north.reverse(), ...west.reverse()], roof);
  if (!folded) requireProjectedArea(roof, areaOf(outline), areaOf(faces),
    roof.path + ": Surface cells must cover the projected rim once");
  return {
    outline,
    holes: [],
    faces,
    ...(folded ? {folded:true as const} : {}),
    ...(roof.tolerance ? { sampling: { divisions: n, tolerance: roof.tolerance, bound } } : {}),
  };
}

function removeHoles(roof: RoofDecl, faces: RoofVertex[][], holes: Pt[][]) {
  if (!holes.length) return faces;
  return faces.flatMap(vertices => {
    const plane = facePlane(vertices,roof);
    return splitByRegion(vertices,holes).outside.map(cell => cell.map(p => ({x:p.x,y:p.y,z:value(plane,p)})));
  });
}

export function readRoofGeometry(model: Model, roof: RoofDecl) {
  if (roof.surface) {
    const mesh = surfaceMesh(model, roof);
    if (!roof.holes.length) return mesh;
    const holes = roof.holes.flatMap(refs => pieces(refs.map(ref => gridPoint(model,ref,roof.line)),roof));
    if (holes.some(r => areaOf(subtract(r,mesh.outline)) > AREA_EPS)) fail(roof,"A roof hole extends beyond its outline");
    return {...mesh, holes, outline: mesh.outline.flatMap(r => splitByRegion(r,holes).outside),
      faces:removeHoles(roof,mesh.faces,holes)};
  }
  if (roof.tolerance != null) fail(roof, "A tolerance requires a surface");
  const datum = model.levels[roof.level]!.z;
  const xy = ({ x, y }: Pt): Pt => ({ x, y });
  const ring = (refs: string[]) =>
    pieces(
      refs.map((ref) => xy(point(model, ref, roof.line))),
      roof,
    );
  const faces: RoofVertex[][] = [];
  for (const refs of roof.faces) {
    const vertices = refs.map((ref) => point(model, ref, roof.line, roof.level));
    facePlane(vertices, roof);
    for (const panel of pieces(vertices, roof)) {
      faces.push(panel.map((vertex) => ({ ...vertex, z: vertex.z + datum })));
    }
  }

  const projections = faces.map((panel) => panel.map(xy));
  let outline = roof.outline ? ring(roof.outline) : projections;
  if (roof.holes.length && !roof.outline) fail(roof, "Roof holes need an explicit outer outline");
  const holes = roof.holes.flatMap(ring);
  if (holes.some((hole) => areaOf(subtract(hole, outline)) > AREA_EPS)) {
    fail(roof, "A roof hole extends beyond its outline");
  }
  const outer = outline;
  if (holes.length) outline = outline.flatMap((piece) => subtract(piece, holes));

  if (faces.length) {
    if (projections.some((panel) => areaOf(subtract(panel, usesMuro2(model) ? outer : outline)) > AREA_EPS)) {
      fail(roof, "A roof face extends beyond its outline");
    }
    if (areaOf(projections) - unionArea(projections) > AREA_EPS) {
      fail(roof, "Roof face projections overlap; use a separate roof for a separate surface");
    }
    if (
      roof.eaveZ !== undefined ||
      roof.highZ !== undefined ||
      roof.slope !== undefined ||
      roof.ridgeAxis !== undefined ||
      roof.rise !== undefined
    ) {
      fail(roof, "Surveyed faces supply their own geometry; omit independent type dimensions");
    }
  }
  return { outline, holes, faces: usesMuro2(model) ? removeHoles(roof,faces,holes) : faces };
}

export function roofForms(
  model: Model,
  sketch: boolean,
  pitches: Map<string, number | undefined>,
): FormRoof[] {
  const ordered = [...(model.roofs ?? [])].sort((a, b) => compareCanonical(a.path, b.path));
  return ordered.map((roof) => {
    const authored = readRoofGeometry(model, roof);
    const assumptions: string[] = [];
    let outline = authored.outline;
    let refs = roof.outline ?? [];
    if (!roof.outline && !roof.faces.length && !roof.surface && sketch) {
      ({ outline, refs } = exposedFootprint(model, roof));
      if (outline.length) assumptions.push("outline:exposed-storey");
    }
    // Interiors of the pieces are disjoint. Merge a convex footprint spanning several rooms.
    if (outline.length > 1) {
      const merged = hull(outline.flat());
      if (Math.abs(area(merged) - areaOf(outline)) <= AREA_EPS) outline = [merged];
    }
    const datum = model.levels[roof.level]!.z;
    // A hole does not give a gable a new ridge or a hip new eaves.
    const cut = authored.holes.length && usesMuro2(model) && !roof.surface;
    const outer = cut ? pieces(refs.map(r => gridPoint(model,r,roof.line)),roof) : outline;
    const faces = roof.faces.length || roof.surface ? authored.faces :
      removeHoles(roof,generatedFaces(model,roof, directionFrame(model, roof, refs), outer, datum,
        pitches.get(roof.level), sketch, assumptions),cut ? authored.holes : []);
    return {
      ref: roof.path,
      ...("folded" in authored && authored.folded ? {folded:true as const} : {}),
      ...("sampling" in authored && authored.sampling ? {sampling:authored.sampling} : {}),
      level: roof.level,
      outline,
      ...(authored.holes.length ? { holes: authored.holes } : {}),
      faces: faces.map((vertices) => ({ vertices })),
      thickness: roof.thickness ?? 0,
      assumptions,
      projectedAreaM2: areaOf(outline) / 1e6,
      modeledProjectionM2: areaOf("folded" in authored && authored.folded ? outline : faces) / 1e6,
      ...(faces.length
        ? { surfaceAreaM2: faces.reduce((sum, panel) => sum + surfaceArea(panel), 0) / 1e6 }
        : {}),
    };
  });
}

/** The written roof replaces inferred material only on its own storey and projection.
 * A floor and an explicit roof with exactly the same horizontal layer produce one body. */
export function replaceRoofSlabs(slabs: Slab[], roofs: FormRoof[]): Slab[] {
  if (!roofs.length) return slabs;
  return slabs.flatMap((s) => {
    let covers: Pt[][] = [];
    if (s.kind === "roof")
      covers = roofs.filter((r) => r.level === s.level).flatMap((r) => [...r.outline, ...(r.holes ?? [])]);
    if (s.kind === "floor" && !s.top) {
      for (const roof of roofs) {
        if (roof.thickness !== s.z1 - s.z0) continue;
        for (const f of roof.faces)
          if (f.vertices.every((p) => Math.abs(p.z - s.z1) < 1e-6)) covers.push(f.vertices);
      }
    }
    return covers.length ? subtract(s.outline, covers).map((outline) => ({ ...s, outline })) : [s];
  });
}

/** Clip each roof plane in a frame along the path chord. Changing the
 * direction of a written path does not change the retained side. */
export function trimRoof(roof: FormRoof, decl: RoofDecl, samples: Pt[]) {
  const { side, dy } = decl.trim!;
  const a = samples[0]!, b = samples.at(-1)!;
  const len = Math.hypot(b.x-a.x,b.y-a.y);
  if (len < EPS) fail(decl,"An eave needs two different endpoints");
  const u = { x:(b.x-a.x)/len, y:(b.y-a.y)/len };
  const axis = side === "S" || side === "N" ? u.x : -u.y;
  if (Math.abs(axis) < 1e-8) fail(decl,"Trim side is parallel to the chord");
  const sign = Math.sign(axis) * (side === "S" || side === "W" ? 1 : -1);
  const n = { x:-u.y*sign, y:u.x*sign };
  const offset = dy*(side === "S" || side === "W" ? 1 : -1);
  const point = (x:number,y:number) => ({x:a.x+u.x*x+n.x*y,y:a.y+u.y*x+n.y*y});
  const project = (p:Pt,v:Pt) => (p.x-a.x)*v.x+(p.y-a.y)*v.y;
  const path = samples.map(p=>({x:project(p,u),y:project(p,n)+offset}));
  const ext = bounds([...roof.outline.flat().map(p=>({x:project(p,u),y:project(p,n)})),...path]);
  const l = ext.x1-1, r = ext.x2+1, h = ext.y1-1;
  const mask = pieces([point(l,path[0]!.y),...path.map(p=>point(p.x,p.y)),point(r,path.at(-1)!.y),
    point(r,h),point(l,h)],decl);
  const cut = (polys: Pt[][]) => polys.flatMap(p => splitByRegion(p,mask).outside);
  const outline = cut(roof.outline);
  if (!outline.length || !roof.faces.length) fail(decl,"Trim misses the retained roof");
  const facets = new Map<string,number>();
  const faces = roof.faces.flatMap(({vertices}) => {
    const plane = facePlane(vertices,decl);
    const key = [plane.x,plane.y,plane.k].map(v=>Math.round(v*1e7)).join(",");
    if (!facets.has(key)) facets.set(key,facets.size);
    return cut([vertices]).map(poly => ({
      vertices:poly.map(p=>({x:p.x,y:p.y,z:value(plane,p)})),
      ...(!decl.surface ? { facet:facets.get(key)! } : {}),
    }));
  });
  if (roof.holes) roof.holes = cut(roof.holes);
  roof.outline = outline;
  roof.faces = faces;
  roof.projectedAreaM2 = areaOf(outline)/1e6;
  roof.modeledProjectionM2 = roof.folded ? roof.projectedAreaM2 : areaOf(faces.map(f=>f.vertices))/1e6;
  roof.surfaceAreaM2 = faces.reduce((s,f)=>s+surfaceArea(f.vertices),0)/1e6;
  if (decl.surface || facets.size < 2) return [];
  // Clipping can split the same ridge at different stations on the two
  // panels. Take the common intervals of opposing edges on distinct planes.
  const edges = faces.flatMap(({ vertices, facet }) => vertices.map((a,i) => {
    const b = vertices[(i + 1) % vertices.length]!;
    return { a, b, facet, left: Math.min(a.x,b.x), right: Math.max(a.x,b.x) };
  })).sort((a,b) => a.left - b.left);
  const ridges: Pt[][] = [];
  const eps = 1e-6;
  for (const [i, edge] of edges.entries()) {
    const { a, b } = edge;
    const dx = b.x-a.x, dy = b.y-a.y, length = Math.hypot(dx,dy);
    if (length <= eps) continue;
    const along = (p: Pt) => ((p.x-a.x)*dx + (p.y-a.y)*dy) / length;
    const at = (s: number) => ({ x:a.x + s*dx/length, y:a.y + s*dy/length });
    for (let j = i+1; j < edges.length && edges[j]!.left <= edge.right + eps; j++) {
      const other = edges[j]!;
      if (other.facet === edge.facet || Math.abs(cross(a,b,other.a)) > eps*length ||
          Math.abs(cross(a,b,other.b)) > eps*length) continue;
      const lo = Math.max(0,along(other.b)), hi = Math.min(length,along(other.a));
      if (hi-lo > eps) ridges.push([at(lo), at(hi)]);
    }
  }
  return ridges;
}
