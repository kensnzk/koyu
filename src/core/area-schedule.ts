import type { Form } from "./derive.js";
import type { FormBody } from "./bodies.js";
import { area } from "./poly.js";

// A fitted column has vertical sides and a planar top within each convex piece.
// The mean height over a triangle is the mean of its three vertex heights.
function columnVolume({poly, top, bottom}: FormBody) {
  const height = (i: number) => top[i]! - bottom[i]!;
  let volume = 0;
  for (let i = 1; i + 1 < poly.length; i++) {
    const triangle = [poly[0]!, poly[i]!, poly[i+1]!];
    volume += area(triangle) * (height(0) + height(i) + height(i+1)) / 3;
  }
  return volume;
}

/** Physical dimensions use model geometry. Space totals retain Core's per-space rounding. */
export function areaSchedule(form: Form) {
  const levels = form.levels.map(({ name: level }) => {
    let indoor = 0;
    let semiOutdoor = 0;
    let outdoor = 0;
    for (const space of form.spaces) {
      if (space.level !== level || space.void || space.areaM2 === undefined) continue;
      const hundredths = Math.round(space.areaM2 * 100);
      if (space.indoor) indoor += hundredths;
      else if (space.outside) outdoor += hundredths;
      else if (space.semiOutdoor) semiOutdoor += hundredths;
    }
    return { level, indoorM2: indoor / 100, semiOutdoorM2: semiOutdoor / 100, outdoorM2: outdoor / 100 };
  });

  const roofs = (form.roofs ?? []).map((roof) => ({
    ref: roof.ref,
    level: roof.level,
    projectedAreaM2: roof.projectedAreaM2,
    modeledProjectionM2: roof.modeledProjectionM2,
    ...(roof.surfaceAreaM2 === undefined ? {} : { surfaceAreaM2: roof.surfaceAreaM2 }),
    assumptions: roof.assumptions,
  }));
  const implicitRoofSlabs = form.slabs.filter((slab) => slab.kind === "roof").map((slab) => ({
    space: slab.space, level: slab.level, areaM2: area(slab.outline) / 1e6,
  }));
  const columnVolumes = new Map<string, number>();
  if (form.storeys) {
    // A shaped slab has one body per strip and no entry in form.slabs.
    const byRoom = new Map<string, number>();
    for (const body of form.storeys.bodies) {
      if (body.of === "column") {
        columnVolumes.set(body.ref, (columnVolumes.get(body.ref) ?? 0) + columnVolume(body));
        continue;
      }
      if (body.of !== "slab" || body.kind !== "roof") continue;
      byRoom.set(body.ref, (byRoom.get(body.ref) ?? 0) + area(body.cap ?? body.poly));
    }
    for (const room of form.storeys.rooms) {
      const projection = byRoom.get(room.ref);
      if (projection !== undefined)
        implicitRoofSlabs.push({space:room.ref, level:room.level, areaM2:projection / 1e6});
    }
  }
  const columns = form.columns.map((column) => ({
    ref: column.ref, level: column.level, areaM2: column.w * column.d / 1e6,
    volumeM3: (columnVolumes.get(column.ref) ?? column.w * column.d * (column.z1 - column.z0)) / 1e9,
  }));
  const beams = (form.beams ?? []).map(({ ref, level, areaM2, volumeM3 }) =>
    ({ ref, level, areaM2, volumeM3 }));
  const foundations = (form.foundations ?? []).map(({ ref, type, level, areaM2, volumeM3 }) =>
    ({ ref, type, level, areaM2, volumeM3 }));
  return { levels, roofs, implicitRoofSlabs, columns, beams, foundations };
}
