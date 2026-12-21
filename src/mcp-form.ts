import { deriveBase, type FormSpace } from "./core/derive.js";
import { formBodies, type FormBody } from "./core/bodies.js";
import type { Model, Pt } from "./core/model.js";
import type { DetailDecl } from "./core/detail.js";
import { pointIn } from "./core/poly.js";
import { plane } from "./core/plenum.js";
import { roomCells } from "./core/room-cells.js";

export function designSummary(model: Model) {
  const bs = model.boundaries;
  const openings = bs.flatMap(b => b.openings);
  const assets = new Map<string, number>();
  for (const o of openings) if (o.ref) assets.set(o.ref, (assets.get(o.ref) ?? 0) + 1);
  return {
    version: model.version,
    frames: [...(model.frames?.keys() ?? [])],
    paths: model.paths?.map(p => ({ ref: p.path, segments: p.steps.map(s => s.kind) })) ?? [],
    shapedBoundaries: bs.filter(b => b.route || b.arc || b.stations || b.drawn).length,
    profiledSpaces: [...model.spaces.values()].filter(s => s.profiles).map(s => s.path),
    roofs: model.roofs?.map(r => ({ ref: r.path, level: r.level, surface: !!r.surface })) ?? [],
    details: [...(model.details?.keys() ?? [])],
    attachments: bs.reduce((n,b) => n + (b.attachments?.length ?? 0), 0),
    doors: openings.filter(o => o.kind === "door").length,
    windows: openings.filter(o => o.kind === "window").length,
    placementsByType: Object.fromEntries(assets),
  };
}

type Face = { poly: Pt[]; z: number[] };

function range(values: Iterable<number>) {
  let low = Infinity, high = -Infinity;
  for (const n of values) { low = Math.min(low, n); high = Math.max(high, n); }
  return low <= high ? [low, high] : undefined;
}

function elevations(faces: Face[], point?: Pt) {
  if (!point) return range(faces.flatMap(f => f.z));
  const found = faces.filter(f => pointIn(point, f.poly)).map(f =>
    f.z.every(z => z === f.z[0]) ? f.z[0]! : plane(f.poly, f.z).at(point));
  return [...new Set(found.map(n => +n.toFixed(6)))].sort((a,b) => a-b);
}

// Intermediate wall stations subdivide one room volume. Matching cap
// and base rings within that volume do not create floors or ceilings.
function floorFaces(s: FormSpace, bodies: FormBody[]): Face[] {
  if (s.heightRegions?.length) return s.heightRegions.map(({poly,floor}) =>
    ({poly, z: Array.isArray(floor) ? floor : poly.map(() => floor)}));
  return roomCells(bodies).map(({base}) => ({poly:base.poly,z:base.bottom}));
}

export const geometryKinds = ["space","wall","opening","roof"] as const;
type Selector = { kind:string; level?:string; ref?:string; includeBodies?:boolean; point?:Pt };

export function geometry(model: Model, {kind, level, ref, includeBodies, point}: Selector) {
  if (!geometryKinds.some(k => k === kind)) throw Error("Unknown geometry kind " + kind);
  if (level && !Object.hasOwn(model.levels, level)) throw Error("Unknown level " + level);
  if (includeBodies && !ref) throw Error("Select a ref for includeBodies");
  if (point && (kind !== "space" || !ref)) throw Error("A point needs one space ref");
  const form = deriveBase(model);
  const byRef = new Map<string, FormBody[]>();
  const ceilings = new Map<string, Face[]>();
  const subject = kind === "wall" ? "boundary" : kind;
  const matches = (id: string, lv?: string) => (!ref || ref === id) && (!level || lv === level);
  for (const b of formBodies(form)) {
    if (ref && b.ref !== ref) continue;
    // A space volume can extend into the ceiling board, or end at
    // the next datum under a void. Read the actual finish from the slab.
    if (kind === "space" && b.of === "slab" && b.kind === "ceiling") {
      let panels = ceilings.get(b.ref);
      if (!panels) ceilings.set(b.ref, panels = []);
      panels.push({poly:b.poly,z:b.bottom});
    }
    if (b.of !== subject && !(kind === "roof" && b.of === "slab" && b.kind === "roof")) continue;
    let list = byRef.get(b.ref);
    if (!list) byRef.set(b.ref, list = []);
    list.push(b);
  }
  function pieces(id: string) {
    const bodies = byRef.get(id) ?? [];
    return { pieces: bodies.length, ...(includeBodies && {bodies}),
      z: range(bodies.flatMap(b => [...b.bottom,...b.top])) };
  }
  const items: unknown[] = [];
  if (kind === "space") {
    for (const s of form.spaces) {
      if (!matches(s.path,s.level)) continue;
      const bodies = byRef.get(s.path) ?? [];
      const floor = s.void ? undefined : elevations(floorFaces(s,bodies),point);
      const high = ceilings.get(s.path);
      const ceiling = high && elevations(high,point);
      items.push({ref:s.path, level:s.level, areaM2:s.areaM2, void:s.void, outside:s.outside,
        semiOutdoor:s.semiOutdoor, floor, ceiling, ...pieces(s.path)});
    }
  } else if (kind === "wall") {
    const traces = new Map(form.storeys?.traces.map(t => [t.ref,t]));
    for (const b of form.boundaries) if (b.material && matches(b.ref,b.level)) {
      const t = traces.get(b.ref);
      items.push({ref:b.ref, level:b.level, a:b.a, b:b.b, t:b.material.t, segment:b.segment,
        curve:t?.curve, length:t?.len, ...pieces(b.ref)});
    }
  } else if (kind === "opening") {
    for (const o of form.openings) if (matches(o.ref,o.level)) items.push({...o,...pieces(o.ref)});
  } else {
    const declared = new Map(form.roofs?.map(r => [r.ref,r]));
    for (const id of new Set([...declared.keys(), ...byRef.keys()])) {
      const r = declared.get(id);
      const lv = r?.level ?? byRef.get(id)?.[0]?.level;
      if (!matches(id,lv)) continue;
      items.push({ref:id,level:lv,inferred:!r,projectedAreaM2:r?.projectedAreaM2,
        surfaceAreaM2:r?.surfaceAreaM2, folded:r?.folded, ...pieces(id)});
    }
  }
  if (ref && !items.length) throw Error("No matching " + kind + " " + ref);
  return {kind, unit:"mm", ...(point && {point}), items};
}

export function details(model: Model, name?: string, ref?: string) {
  const form = deriveBase(model);
  const matches = (n:string,id:string) => (!name || name===n) && (!ref || ref===id);
  const openings = (form.detailInstances ?? []).filter(d => matches(d.name,d.ref));
  const joints = (form.joints ?? []).filter(d => matches(d.name,d.ref));
  const ceilings = form.spaces.filter(s => s.detail && matches(s.detail,s.path))
    .map(s => ({ref:s.path,name:s.detail,level:s.level}));
  const names = new Set([...openings,...joints,...ceilings].map(d => d.name));
  const definitions: (Omit<DetailDecl, "uses"> & {uses?: string[]})[] = [...(model.details?.values() ?? [])]
    .filter(d => (!name || name === d.path) && (!ref || names.has(d.path)))
    .map(({uses,...d}) => ({...d, ...(uses && {uses:[...uses.keys()]})}));
  if ((name || ref) && !definitions.length) throw Error("No matching detail for the supplied name or ref");
  return {definitions, openings, joints, ceilings};
}
