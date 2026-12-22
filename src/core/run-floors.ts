import { heightRegions, type HeightRegion } from "./height-regions.js";
import { measuredPieces, SourceError, type Model, type Pt, type Space } from "./model.js";
import { plane } from "./plenum.js";
import { crossing, overlaps } from "./poly.js";

export type RunEdge = {left: Pt; right: Pt};

export function receivingRooms(m: Model, s: Space, level: string) {
  const rooms: Space[] = [];
  for (const b of m.boundaries) {
    if (b.kind !== "stair") continue;
    const other = b.a === s.path ? b.b : b.b === s.path ? b.a : undefined;
    const room = other && m.spaces.get(other);
    if (room && room.level === level) rooms.push(room);
  }
  return rooms;
}

export function hasFloorChanges(s: Space): boolean {
  return !!s.jointFloor || !!s.profiles?.floor || s.areas.some(a => a.attrs["floor-z"] != null);
}

// The contact edge is independent of the ceiling. Split only where the floor
// changes, using the same vertices and interpolation as the room envelope.
export function floorCells(m: Model, s: Space): HeightRegion[] {
  const z = m.levels[s.level!]!.z;
  if (!hasFloorChanges(s)) return measuredPieces(s).map(poly => ({ poly, floor: z }));
  const areas = s.areas.filter(a => a.attrs["floor-z"] != null)
    .map(a => { const attrs={...a.attrs}; delete attrs["ceiling-z"]; return {...a,attrs}; });
  const profiles = s.profiles?.floor ? { floor: s.profiles.floor } : undefined;
  return heightRegions(m, {...s, profiles, areas}, z, undefined, false);
}

// The left-to-right edge has uphill on its left. Only take cells on the
// floor side of the edge, so a patch removed by the opening has no effect.
export function runFloor(m: Model, rooms: Space[], edge: RunEdge, datum: number, arrival: boolean) {
  if (!rooms.some(hasFloorChanges)) return datum;
  const {left:a, right:b} = edge;
  const w = Math.hypot(b.x-a.x,b.y-a.y);
  const dx = (b.x-a.x)/w, dy = (b.y-a.y)/w;
  let result: number | undefined;
  for (const s of rooms) for (const cell of floorCells(m,s)) {
    const local = cell.poly.map(p=>({
      x:(p.x-a.x)*dx+(p.y-a.y)*dy,
      y:((p.y-a.y)*dx-(p.x-a.x)*dy)*(arrival ? 1 : -1),
    }));
    if (!local.some(p=>p.y>1e-6)) continue;
    const span = crossing(local,"Y",0);
    if (!span) continue;
    const lo = Math.max(0,span[0].at), hi = Math.min(w,span[1].at);
    if (hi-lo<=1e-6) continue;
    const z = typeof cell.floor === "number" ? cell.floor : plane(cell.poly,cell.floor);
    for (const t of [lo,hi]) {
      const h = typeof z === "number" ? z : z.at({x:a.x+dx*t,y:a.y+dy*t});
      if (result != null && Math.abs(h-result)>.001)
        throw new SourceError(s.line, "The finish must be level across the "+
          (arrival ? "arrival" : "departure")+" edge at "+s.path, s.file);
      result = h;
    }
  }
  return result ?? datum;
}

// A raised finish leaves the slab underside in place. A depressed floor
// lowers it over its own footprint only.
export function arrivalUnderside(m: Model, s: Space, level: string, slab: number) {
  const z = m.levels[level]!.z;
  const drops = receivingRooms(m,s,level).filter(hasFloorChanges).flatMap(room=>floorCells(m,room))
    .flatMap(c=>typeof c.floor==="number" && c.floor<z ? [{ring:c.poly,z:c.floor}] : []);
  return (cell: Pt[]) => drops.reduce((h,r)=>r.z<h && overlaps([cell],[r.ring]) ? r.z : h,z)-slab;
}
