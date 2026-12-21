import { allocatedPieces, CEILING_BOARD, measuredPieces, requireProjectedArea, SourceError, type Model, type Pt, type Space } from "./model.js";
import { gradient, area, areaOf, clipHalf, splitByRegion } from "./poly.js";
import { AREA_EPS } from "./tolerance.js";
import { areaSurfaces, height, splitAtStations, stations } from "./profiles.js";
import { hasCeiling, type Slab } from "./fabric.js";

import { limitPlenum } from "./plenum.js";

interface Region<Z> {
  poly: Pt[];
  floor: Z;
  /** Absent on a floor in an exterior or semi-outdoor space. */
  ceiling?: Z;
  floorArea?: string;
  ceilingArea?: string;
  openAbove?: boolean;
}

type Cell = Region<number>;
type Profile = ReturnType<typeof stations>;
type Elevation = number | number[];
/** A sloping face has one elevation per vertex of poly. */
export type HeightRegion = Region<Elevation> & { ceilingTop?: Elevation };

const compact = (v: number[]) => v.every((h) => h === v[0]) ? v[0]! : v;

// Clip the room at the plan cut, including a cut through a ramp or a sloping soffit.
export function regionAtCut(cell: HeightRegion, cut: number): Pt[] {
  let poly = cell.poly;
  for (const face of ["floor", "ceiling"] as const) {
    const h = cell[face];
    if (h == null) continue;
    const below = face === "floor";
    const inside = (z: number) => below ? z <= cut : z > cut;
    if (typeof h === "number") {
      if (!inside(h)) return [];
      continue;
    }
    if (h.every(inside)) continue;
    if (!h.some(inside)) return [];
    const slope = gradient(cell.poly, h);
    if (!slope) throw new Error("Degenerate profile cell");
    const len = Math.hypot(slope.x, slope.y);
    const nx = slope.x / len, ny = slope.y / len;
    const delta = (cut - h[0]!) / len;
    const a = { x: cell.poly[0]!.x + nx * delta, y: cell.poly[0]!.y + ny * delta };
    poly = clipHalf(poly, a, { x: a.x + ny, y: a.y - nx }, !below, 1e-7);
  }
  return poly;
}

function profileCells(s: Space, cell: Cell, ambient: number | undefined, floor?: Profile, ceiling?: Profile, drop?: Profile): HeightRegion[] {
  if (!floor && !ceiling && !drop) return [cell];
  // No face spans a change of gradient. Cross the two sets of knots when
  // the floor and the ceiling vary on different axes.
  const pieces = splitAtStations([cell.poly], [floor, ceiling, drop].flatMap(profile => profile?.slice(1, -1) ?? []));
  return pieces.map((poly) => {
    const low = poly.map((p) => floor ? height(floor, p) : cell.floor);
    // Keep a profile's flat spans identifiable in envelopes so their
    // underside stays parallel to the finish, including on a landing.
    if (ambient == null) return { ...cell, poly, floor: low };
    const under = poly.map((p) => ceiling ? height(ceiling, p) : ambient);
    const high = drop ? poly.map(p => height(drop,p)) : cell.ceilingArea ? poly.map(() => cell.ceiling!) : under;
    if (high.some((v, i) => v > under[i]! + 1e-6)) throw new SourceError(s.line, "Drop crosses ceiling profile", s.file);
    if (high.some((v, i) => v <= low[i]!)) throw new SourceError(s.line, "Ceiling must be above floor", s.file);
    return { ...cell, poly, floor: floor ? low : cell.floor, ceiling: compact(high),
      ...(ceiling ? { ceilingTop: compact(under.map((z) => z + CEILING_BOARD)) } : {}) };
  });
}

export function heightRegions(m: Model, s: Space, floor: number, ceiling: number | undefined, shaped: boolean): HeightRegion[] {
  const decision = s.jointFloor;
  if (decision && ceiling != null && ceiling <= decision.z)
    throw new SourceError(decision.line, "Ceiling must be above floor", decision.file);
  let cells: Cell[] = measuredPieces(s).map((poly) => ({
    poly, floor: decision?.z ?? floor, ...(decision && { floorArea: decision.name }), ...(ceiling != null ? { ceiling } : {}),
  }));
  const edits = s.areas
    .filter((a) => a.attrs["floor-z"] != null || a.attrs["ceiling-z"] != null)
    .sort((a, b) => String(a.attrs.name).localeCompare(String(b.attrs.name), "en"));
  const base = m.levels[s.level!]!;
  if (!base.slab) throw new SourceError(s.line, "A height region needs a positive level slab", s.file);
  const local = new Map<string, Profile>(), drops = new Map<string, Profile>();
  const profiles = shaped ? undefined : s.profiles;
  const roomFloor = profiles?.floor ? stations(m, profiles.floor, allocatedPieces(s), floor) : undefined;
  const roomCeiling = profiles?.ceiling ? stations(m, profiles.ceiling, allocatedPieces(s), ceiling!) : undefined;
  for (const a of edits) {
    const name = a.attrs.name;
    if (typeof name !== "string" || !name) throw new SourceError(a.line, "Name the height area", s.file);
    const { ring, pieces, floor: fixed, ceiling: c, profile, ceilingProfile } = areaSurfaces(m, s, a, floor);
    if (profile) local.set(name, profile);
    if (ceilingProfile) drops.set(name, ceilingProfile);
    const changesCeiling = c != null || !!ceilingProfile;
    const f = profile ? floor : fixed;
    if (changesCeiling && ceiling == null)
      throw new SourceError(a.line, "A local ceiling needs an indoor ceiling", s.file);
    if (c != null && ceiling != null && c > ceiling)
      throw new SourceError(a.line, "The local ceiling cannot exceed the room ceiling", s.file);
    const next: Cell[] = [];
    let covered = 0;
    for (const cell of cells) {
      const { inside, outside } = splitByRegion(cell.poly, pieces);
      if (!inside.length) {
        next.push(cell);
        continue;
      }
      covered += areaOf(inside);
      if ((f != null && cell.floorArea) || (changesCeiling && cell.ceilingArea))
        throw new SourceError(a.line, "Two assignments to the same face overlap", s.file);
      const part: Cell = { ...cell };
      if (f != null) {
        part.floor = f;
        part.floorArea = name;
      }
      if (changesCeiling) {
        part.ceiling = c ?? ceiling;
        part.ceilingArea = name;
      }
      if (part.ceiling != null && part.ceiling <= part.floor) throw new SourceError(a.line, "Ceiling must be above floor", s.file);
      next.push(...inside.map(poly => ({ ...part, poly })), ...outside.map(poly => ({ ...cell, poly })));
    }
    if (Math.abs(area(ring) - covered) > AREA_EPS) throw new SourceError(a.line, "Height area outside the space", s.file);
    cells = next;
  }
  if (ceiling != null) for (const profile of [roomFloor, ...local.values()])
    if (profile?.some((p) => p.z <= floor - base.slab!))
      throw new SourceError(s.line, "Floor profile crosses the slab underside", s.file);
  const result = cells.flatMap((cell) =>
    profileCells(s, cell, ceiling, cell.floorArea ? local.get(cell.floorArea) : roomFloor, roomCeiling,
      cell.ceilingArea ? drops.get(cell.ceilingArea) : undefined));
  requireProjectedArea(s, areaOf(measuredPieces(s)), areaOf(result.map(c => c.poly)),
    "Height regions must cover exactly the space");
  return result;
}

// On an ordinary storey only the linked room needs a vertical split.
// Interpolate any pre-existing ramps on the new vertices.
export function voidRegions(s: Space, cells: HeightRegion[] | undefined, floor: number,
  ceiling: number, upper: number, openings: Space[]): HeightRegion[] {
  const rim = openings.flatMap(measuredPieces);
  const source: HeightRegion[] = cells ?? measuredPieces(s).map(poly => ({poly, floor, ceiling}));
  return source.flatMap(cell => {
    const {inside,outside} = splitByRegion(cell.poly,rim);
    if (!inside.length) return [cell];
    if (cell.ceilingArea) throw new SourceError(s.line,"A ceiling drop crosses the void over " + s.path,s.file);
    const sample = (poly: Pt[], z: Elevation) => {
      if (typeof z === "number") return z;
      const slope = gradient(cell.poly,z)!;
      const a = cell.poly[0]!;
      return compact(poly.map(p => z[0]! + slope.x * (p.x-a.x) + slope.y * (p.y-a.y)));
    };
    return [...outside.map(poly => ({...cell, poly, floor:sample(poly,cell.floor),
      ceiling:sample(poly,cell.ceiling!), ...(cell.ceilingTop != null ? {ceilingTop:sample(poly,cell.ceilingTop)} : {})})),
      ...inside.map(poly => ({poly, floor:sample(poly,cell.floor), ceiling:upper, openAbove:true,
        ...(cell.floorArea ? {floorArea:cell.floorArea} : {})}))];
  });
}

// Model gross envelopes. The room-facing finish surfaces are the authored values.
// A rise adds build-up. A depression moves the whole slab down.
export function envelopes(m: Model, input: Slab[], spaces: { path: string; heightRegions?: HeightRegion[]; outside: boolean }[]): Slab[] {
  const hosts = new Map(spaces.filter((s) => s.heightRegions).map((s) => [s.path, s]));
  const done = new Set<string>();
  const out: Slab[] = [];
  for (const row of input) {
    const host = hosts.get(row.space);
    const cells = host?.heightRegions;
    if (!cells || row.kind === "roof") {
      out.push(row);
      continue;
    }
    const key = row.kind + "/" + row.space;
    if (done.has(key)) continue;
    done.add(key);
    for (const cell of cells) {
      if (host.outside && !cell.floorArea || cell.openAbove && row.kind === "ceiling") continue;
      if (row.kind === "floor") {
        const top = cell.floor;
        const z1 = typeof top === "number" ? top : Math.max(...top);
        const datum = host.outside ? z1 : typeof top === "number" ? Math.min(row.z1, z1) : row.z1;
        const thickness = row.z1 - row.z0;
        const bottom = cell.ceiling == null && Array.isArray(top) ? top.map(h => h - thickness) : undefined;
        out.push({ ...row, outline: cell.poly, z0: bottom ? Math.min(...bottom) : datum - thickness, z1,
          ...(bottom ? { bottom } : {}), ...(Array.isArray(top) ? { top } : {}) });
      } else {
        const bottom = cell.ceiling!, top = cell.ceilingTop ?? row.z1;
        out.push({ ...row, outline: cell.poly,
          z0: typeof bottom === "number" ? bottom : Math.min(...bottom),
          z1: typeof top === "number" ? top : Math.max(...top),
          ...(Array.isArray(bottom) ? { bottom } : {}), ...(Array.isArray(top) ? { top } : {}) });
      }
    }
  }
  for (const [path, host] of hosts) {
    if (!done.has("floor/" + path)) throw new Error("Missing floor in " + path);
    if (host.heightRegions![0]?.ceiling != null && !done.has("ceiling/" + path) && hasCeiling(m.spaces.get(path)!,false))
      throw new Error("Missing ceiling in " + path);
  }
  const lowered = out.filter((r) => r.kind === "floor" &&
    r.z0 < m.levels[r.level]!.z - m.levels[r.level]!.slab!);
  if (!lowered.length) return out;
  const floors = lowered.map(row => ({ ring: row.outline, datum: m.levels[row.level]!.z, underside: row.bottom ?? row.z0 }));
  return out.flatMap(row => {
    if (row.kind !== "ceiling" || row.z1 <= row.z0 + CEILING_BOARD) return row;
    const face = { poly: row.outline, bottom: row.bottom ?? row.outline.map(() => row.z0),
      top: row.top ?? row.outline.map(() => row.z1) };
    return limitPlenum(face, m.levels[row.level]!.z, CEILING_BOARD, floors).map(piece => {
      if (piece === face) return row;
      const { top, bottom, poly } = piece;
      return { kind: row.kind, space: row.space, level: row.level, outline: poly,
        z0: Math.min(...bottom), z1: Math.max(...top),
        ...(Array.isArray(compact(bottom)) ? { bottom } : {}),
        ...(Array.isArray(compact(top)) ? { top } : {}) };
    });
  });
}
