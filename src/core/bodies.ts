// koyu — every body of a Form, in the one shape every body reduces to.
//
// **This composes no matter.** Each body was already raised by `derive`, and the constructors
// called to raise the rest (`band` / `bandLine` / `columnRect` / `runPrism`) are the published
// ones. The enumeration lives here rather than inside the section because it is not the section's:
// a vertical plane cuts these bodies, a 3D scene meshes them, and an isometric paints them. Three
// readers, one list. Written twice, the second copy silently loses whatever `derive` adds next —
// which is the failure ADR-0040 already paid for once.
//
// **What it does not decide.** Which bodies a given drawing may use is the drawing's judgement,
// not the enumeration's. A section drops outside and semi-outdoor spaces because cutting one
// paints a garden as a room; a 3D scene keeps them because a garden is a thing you see. So the
// list is complete here and narrowed at each call site.
import { band, bandLine, columnRect, runPrism, type Form } from "./derive.js";
import type { Pt } from "./model.js";
import type { Seg2 } from "./vertical.js";

/** What a body stands for. */
export type FormSubject = "space" | "boundary" | "opening" | "column" | "slab" | "run" | "roof" | "beam" | "foundation";

/** A body of the Form, in the one shape every body reduces to. */
export interface FormBody {
  cap?: Pt[];
  /** Room stations before wall displacement, when the floor moves in plan. */
  datumRing?: Pt[];
  /** Coplanar fragments of one trimmed roof plane share a facet. */
  facet?: number;
  of: FormSubject;
  ref: string;
  kind?: string;
  /** the authored level this body belongs to, where the Form says so */
  level?: string;
  poly: Pt[];
  /** underside z per vertex, mm. `bottom.length === poly.length` */
  bottom: number[];
  /** upper z per vertex, mm. `top.length === poly.length` */
  top: number[];
  /**
   * The axis of a wall body or an opening leaf. **Carried because it cannot be read off `poly`** —
   * a junction takes the body off its own centre line, so the midpoints of opposing sides are not
   * the axis (see `FormPanel` in derive.ts). Recovering it on the drawing side puts a handrail
   * beside itself at every corner.
   */
  centre?: Seg2;
}

/** Every body of the Form, in canonical order. **The order is inherited, never re-established.** */
export function formBodies(form: Form): FormBody[] {
  if(form.storeys)return form.storeys.bodies;
  if(form.profile) return form.profile.bodies;
  const out: FormBody[] = [];
  const prism = (poly: Pt[], z0: number | number[], z1: number | number[]): Pick<FormBody, "poly" | "bottom" | "top"> => ({
    poly,
    bottom: typeof z0 === "number" ? poly.map(() => z0) : z0,
    top: typeof z1 === "number" ? poly.map(() => z1) : z1,
  });

  // Spaces come first because space is the primary element.
  for (const s of form.spaces) {
    if (s.heightRegions) {
      for (const r of s.heightRegions) {
        if (r.ceiling == null) continue;
        out.push({ of: "space", ref: s.path, ...(s.type ? { kind: s.type } : {}), ...prism(r.poly, r.floor, r.ceiling) });
      }
      continue;
    }
    if (s.z0 === undefined || s.z1 === undefined) continue; // no ceiling height, no volume (SUF01)
    for (const piece of s.outline) {
      out.push({ of: "space", ref: s.path, ...(s.type ? { kind: s.type } : {}), ...prism(piece, s.z0, s.z1) });
    }
  }
  for (const b of form.boundaries) {
    if (!b.material) continue; // type:open — a relation with no matter
    for (const p of b.material.panels) {
      out.push({
        of: "boundary",
        ref: b.ref,
        kind: b.kind,
        level: b.level,
        ...prism(p.footprint, p.z0, p.z1),
        centre: { x1: p.x1, y1: p.y1, x2: p.x2, y2: p.y2 },
      });
    }
  }
  for (const o of form.openings) {
    out.push({
      of: "opening",
      ref: o.ref,
      kind: o.kind,
      ...prism(band(o.segment, o.cx, o.cy, o.w, o.t), o.z0, o.z1),
      centre: bandLine(o.segment, o.cx, o.cy, o.w),
    });
  }
  for (const c of form.columns) {
    out.push({ of: "column", ref: c.ref, level: c.level, ...prism(columnRect(c), c.z0, c.z1) });
  }
  for (const sl of form.slabs) {
    // **面は自分の階を持って出る。**持たずに出せば、読む側が空間のパスから引き直すことに
    // なり、二つの消費者が同じ引き直しを別々に書く — 実際にそうなった
    out.push({
      of: "slab",
      ref: sl.space,
      kind: sl.kind,
      level: sl.level,
      ...prism(sl.outline, sl.bottom ?? sl.z0, sl.top ?? sl.z1),
    });
  }
  for (const run of form.runs) {
    if(run.guards) out.push(...run.guards);
    for (const s of run.solids) {
      const pr = runPrism(s);
      out.push({ of: "run", ref: run.path, kind: s.component ?? run.device, level: run.level, poly: pr.poly, bottom: pr.bottom, top: pr.top });
    }
  }
  for (const roof of form.roofs ?? []) {
    for (const face of roof.faces) {
      const top = face.vertices.map((v) => v.z);
      out.push({
        of: "roof", ref: roof.ref, level: roof.level,
        poly: face.vertices.map(({ x, y }) => ({ x, y })),
        top, bottom: top.map((z) => z - roof.thickness),
      });
    }
  }
  for (const beam of form.beams ?? []) {
    out.push({ of: "beam", ref: beam.ref, level: beam.level, ...prism(beam.outline, beam.z0, beam.z1) });
  }
  for (const f of form.foundations ?? []) {
    for (const ring of f.pieces ?? [f.outline]) {
      out.push({ of: "foundation", ref: f.ref, level: f.level, kind: f.type, ...prism(ring, f.z0, f.z1) });
    }
  }
  return out;
}

// Trace the horizontal section of a convex body in edge order.
// A slope can intersect the cut between two vertices of the lower or
// upper ring, including where the two rings have different footprints.
export function bodyRingAt(body: FormBody, z: number): Pt[] {
  const mix=(a:Pt,b:Pt,t:number)=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});
  const { poly, bottom, top, cap = poly } = body;
  const points: Pt[] = [];
  for (let i = 0; i < poly.length; i++) {
    const j = (i + 1) % poly.length;
    if (bottom[i]! <= z && z <= top[i]!)
      points.push(mix(poly[i]!, cap[i]!, top[i]===bottom[i] ? 0 : (z - bottom[i]!) / (top[i]! - bottom[i]!)));
    const hits: { t: number; p: Pt }[] = [];
    for (const [ring, levels] of [[poly, bottom], [cap, top]] as const) {
      if ((levels[i]! - z) * (levels[j]! - z) >= 0) continue;
      const t = (z - levels[i]!) / (levels[j]! - levels[i]!);
      hits.push({ t, p: mix(ring[i]!, ring[j]!, t) });
    }
    for (const hit of hits.sort((a, b) => a.t - b.t)) points.push(hit.p);
  }
  return points;
}
