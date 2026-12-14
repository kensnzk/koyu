// koyu — the section and the elevation (ADR-0064)
//
// **This reads a `Form` and nothing else.** Every body it cuts was raised by `derive` and
// enumerated by `formBodies` (bodies.ts). It composes no matter; it re-frames what came out of the
// one entry point to shape, which is what `planOf` does for a horizontal plane and this does for a
// vertical one.
//
// **Why it is here and not in `src/draw/`.** Everything a section needs is public on `Form`, so a
// renderer could compute one without tripping a single import gate. What forbids it is not a test
// but docs/why/plan-is-not-a-section.md: "this is a section, this is a projection" is decided by
// comparing a range against a plane, and left to the drawing side the thresholds differ per
// implementation, so one source yields two drawings. The comparison here is the same one, turned
// on its side.
//
// **What a vertical plane needs that a slice does not give.** A slice hands back flat pieces at
// one x and an empty background. A section is mostly what stands *behind* the plane — the far wall
// with its windows, the stair beyond the cut — and none of that falls out of cutting. Nor does the
// decision to throw the near half away, which is a choice of viewpoint and has to be an input.

import { formBodies, type FormBody, type FormSubject } from "./bodies.js";
import type { Form } from "./derive.js";
import type { Edge, GridFrame, Pt } from "./model.js";
import { crossing, hull, signedArea, subtract } from "./poly.js";
import { AREA_EPS, EPS } from "./tolerance.js";

/** Which axis names the plane. `"X"` means the plane `x = at`. */
export type SectionAxis = "X" | "Y";

/**
 * What a vertical plane divides the mass into.
 *
 * A plan is looked at from above, so it carries what is below the cut, what is above it dropped
 * back down, and the symbols of movement. A section is looked at from the side: what the plane
 * crossed, and what stands behind it. What stands in front is not hidden by convention — it is
 * behind the viewer — so it is not produced at all, and saying so here is what stops each
 * consumer deciding it.
 */
export type SectionClass = "cut" | "beyond";

export type SectionSubject = FormSubject;

/** A point on the section. **Not a plan coordinate** — `u` runs across the sheet, `z` is height. */
export interface SectionPt {
  u: number;
  z: number;
}

/** The plane, and the direction it is looked at from. */
export interface SectionSpec {
  axis: SectionAxis;
  /** where the plane sits along `axis`, world mm */
  at: number;
  /** the grid reference it was named by, when it was named by one */
  atRef?: string;
  /** the direction of view. `W`/`E` across an X plane, `N`/`S` across a Y plane */
  look: Edge;
}

/** A directed cutting line in plan. `u` starts at `(x1,y1)` and increases toward `(x2,y2)`. */
export interface SectionLine {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/**
 * A vertical plane named by a directed line rather than a grid-parallel coordinate.
 *
 * The viewer looks toward the line's left side, so the line direction is left-to-right on the
 * sheet. The two endpoints name the frame; the cutting plane itself is infinite.
 */
export interface LineSectionSpec {
  cut: SectionLine;
  /** a caller-owned name for the cut, when there is one */
  atRef?: string;
}

export interface SectionEntity {
  class: SectionClass;
  of: SectionSubject;
  /** identity of the subject, in the spelling the rest of `Form` uses */
  ref: string;
  /** what the subject already says it is — a slab's face, an opening's leaf, a run's device */
  kind?: string;
  /** Counter-clockwise in (u, z); an edge-on surface has two endpoints. */
  polygon: SectionPt[];
  /**
   * How far behind the plane the nearest point of the body stands, mm. `0` for anything the plane
   * crossed. **It is a distance, not a draw order** — `Form` holds no draw order, and whether to
   * sort by this, fade by it or ignore it is the drawing's business.
   */
  depth: number;
}

export interface FormSection {
  axis: SectionAxis;
  at: number;
  atRef?: string;
  look: Edge;
  entities: SectionEntity[];
}

/** A section made by a directed line. Its entities have the same meaning as an axis section. */
export interface LineFormSection {
  cut: SectionLine;
  atRef?: string;
  entities: SectionEntity[];
}

/** The direction of view as a unit vector in plan. */
function look(edge: Edge): Pt {
  return edge === "N"
    ? { x: 0, y: 1 }
    : edge === "S"
      ? { x: 0, y: -1 }
      : edge === "E"
        ? { x: 1, y: 0 }
        : { x: -1, y: 0 };
}

/**
 * The axis a direction of view crosses. Looking east or west crosses an X plane.
 *
 * A `look` that runs along the plane rather than across it draws nothing, so it is refused rather
 * than answered — the same treatment `svgPlan` gives a level that was never declared.
 */
export function axisOf(edge: Edge): SectionAxis {
  return edge === "E" || edge === "W" ? "X" : "Y";
}

/**
 * The direction a section is looked at from when nobody said.
 *
 * The rule is statable rather than conventional: **on the default, `u` is the world coordinate
 * along the cut line**, so a dimension taken off the plan carries into the section without being
 * reversed. Looking the other way mirrors the sheet, which is why it has to be asked for.
 */
export function defaultLook(axis: SectionAxis): Edge {
  return axis === "X" ? "W" : "N";
}

/**
 * Where the sheet's `u` axis points, in plan. **It is the viewer's right hand**: `u = d × ẑ`.
 *
 * Facing north, east is on your right; facing east, south is. Fixing it here is what makes one
 * spec give one drawing — a renderer that guessed would mirror the building and no test would
 * catch it.
 */
function rightOf(d: Pt): Pt {
  return { x: d.y, y: -d.x };
}

/**
 * The bodies a vertical plane may cut. **Outside and semi-outdoor spaces are dropped.** A storey's
 * ceiling height reaches them, so they carry a z range, but no ceiling is derived over them
 * (fabric.ts excludes both) and there is nothing above them to bound the air. Cutting one paints a
 * garden as a room. A 3D scene keeps them, which is why the enumeration itself does not judge.
 */
function cuttableBodies(form: Form): FormBody[] {
  const airless = new Set(form.spaces.filter((s) => s.outside || s.semiOutdoor).map((s) => s.path));
  return formBodies(form).filter((b) => !(b.of === "space" && airless.has(b.ref)));
}

/** The polygon a body leaves on the plane, or `undefined` where the plane only grazes a corner. */
function cutOf(body: FormBody, axis: SectionAxis, at: number, u: (p: Pt) => number): SectionPt[] | undefined {
  const met = crossing(body.poly, axis, at);
  if (!met) return undefined;
  const n = body.poly.length;
  // The height at a crossing, read off the edge it sits on. **This is exact, not sampled** — a
  // per-vertex height means the height is linear along each edge, which is all the reading assumes.
  const at01 = (v: number[], c: { edge: number; t: number }): number =>
    v[c.edge]! + c.t * (v[(c.edge + 1) % n]! - v[c.edge]!);
  const ends = met.map((c) => ({
    u: u(body.poly[c.edge]!) + c.t * (u(body.poly[(c.edge + 1) % n]!) - u(body.poly[c.edge]!)),
    z0: at01(body.bottom, c),
    z1: at01(body.top, c),
  }));
  const [a, b] = ends[0]!.u <= ends[1]!.u ? [ends[0]!, ends[1]!] : [ends[1]!, ends[0]!];
  if (b.u - a.u <= EPS) return undefined;
  // Bottom-left, bottom-right, top-right, top-left — counter-clockwise with z up.
  return [
    { u: a.u, z: a.z0 },
    { u: b.u, z: b.z0 },
    { u: b.u, z: b.z1 },
    { u: a.u, z: a.z1 },
  ];
}

/** The polygon a body leaves on a directed line, in that line's `(u,z)` frame. */
function lineCutOf(
  body: FormBody,
  u: (p: Pt) => number,
  behind: (p: Pt) => number,
): SectionPt[] | undefined {
  // `crossing` already owns the tolerance and the rules for a convex ring grazing a plane. Put
  // the body into the line's orthonormal frame and ask the same axis question there, so an
  // oblique cut cannot acquire a second intersection rule.
  const local = body.poly.map((p) => ({ x: behind(p), y: u(p) }));
  const met = crossing(local, "X", 0);
  if (!met) return undefined;
  const n = body.poly.length;
  const at01 = (v: number[], c: { edge: number; t: number }): number =>
    v[c.edge]! + c.t * (v[(c.edge + 1) % n]! - v[c.edge]!);
  const ends = met.map((c) => ({
    u: local[c.edge]!.y + c.t * (local[(c.edge + 1) % n]!.y - local[c.edge]!.y),
    z0: at01(body.bottom, c),
    z1: at01(body.top, c),
  }));
  const [a, b] = ends[0]!.u <= ends[1]!.u ? [ends[0]!, ends[1]!] : [ends[1]!, ends[0]!];
  if (b.u - a.u <= EPS) return undefined;
  return [
    { u: a.u, z: a.z0 },
    { u: b.u, z: b.z0 },
    { u: b.u, z: b.z1 },
    { u: a.u, z: a.z1 },
  ];
}

/**
 * The shape a body throws onto the plane, seen head-on.
 *
 * A body of the `Form` is a prism over a convex ring whose top and bottom vary linearly, so it is
 * a convex solid and **its shadow is the hull of its projected vertices** — exact, not an outline
 * fitted to it. Where the top and bottom do not vary (everything but a ramp or an escalator) that
 * hull is a rectangle, and it is taken directly.
 */
function shadowOf(body: FormBody, u: (p: Pt) => number): SectionPt[] | undefined {
  let uLo = Infinity;
  let uHi = -Infinity;
  let zLo = Infinity;
  let zHi = -Infinity;
  let level = true;
  for (let i = 0; i < body.poly.length; i++) {
    const v = u(body.poly[i]!);
    if (v < uLo) uLo = v;
    if (v > uHi) uHi = v;
    const b = body.bottom[i]!;
    const t = body.top[i]!;
    if (b < zLo) zLo = b;
    if (t > zHi) zHi = t;
    if (b !== body.bottom[0] || t !== body.top[0]) level = false;
  }
  if (uHi - uLo <= EPS) return undefined;
  if (body.of === "roof" && zHi === zLo) return [{ u: uLo, z: zLo }, { u: uHi, z: zHi }];
  if (zHi - zLo <= EPS) return undefined;
  if (level) {
    return [
      { u: uLo, z: zLo },
      { u: uHi, z: zLo },
      { u: uHi, z: zHi },
      { u: uLo, z: zHi },
    ];
  }
  const pts: Pt[] = [];
  for (let i = 0; i < body.poly.length; i++) {
    const v = u(body.poly[i]!);
    pts.push({ x: v, y: body.bottom[i]! }, { x: v, y: body.top[i]! });
  }
  const ring = hull(pts);
  if (ring.length >= 3) return ring.map((p) => ({ u: p.x, z: p.y }));
  if (body.of !== "roof") return undefined;
  // A pitched surface can project edge-on to a line, just as a horizontal surface can.
  return [uLo, uHi].map((value) => ({ u: value, z: pts.find((p) => p.x === value)!.y }));
}

interface SectionFrame {
  u: (p: Pt) => number;
  /** How far behind the plane a point stands. Positive is away from the viewer. */
  behind: (p: Pt) => number;
  cut: (body: FormBody) => SectionPt[] | undefined;
}

function axisFrame(spec: SectionSpec): SectionFrame {
  const d = look(spec.look);
  const r = rightOf(d);
  const u = (p: Pt): number => p.x * r.x + p.y * r.y;
  const behind = (p: Pt): number => (spec.axis === "X" ? (p.x - spec.at) * d.x : (p.y - spec.at) * d.y);
  return { u, behind, cut: (body) => cutOf(body, spec.axis, spec.at, u) };
}

function lineFrame(spec: LineSectionSpec): SectionFrame {
  const { x1, y1, x2, y2 } = spec.cut;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const length = Math.hypot(dx, dy);
  if (length <= EPS) throw new Error("A section line needs two distinct points");
  // q is right on the sheet. d points away from the viewer, toward the line's left side.
  const q = { x: dx / length, y: dy / length };
  const d = { x: -q.y, y: q.x };
  const relative = (p: Pt): Pt => ({ x: p.x - x1, y: p.y - y1 });
  const u = (p: Pt): number => {
    const v = relative(p);
    return v.x * q.x + v.y * q.y;
  };
  const behind = (p: Pt): number => {
    const v = relative(p);
    return v.x * d.x + v.y * d.y;
  };
  return { u, behind, cut: (body) => lineCutOf(body, u, behind) };
}

/** Clip the solid to the far half-space before projecting it onto the section. */
function shadowBehind(body: FormBody, frame: SectionFrame): SectionPt[] | undefined {
  const poly: Pt[] = [], bottom: number[] = [], top: number[] = [];
  for (let i = 0; i < body.poly.length; i++) {
    const j = (i + 1) % body.poly.length;
    const a = body.poly[i]!, b = body.poly[j]!;
    const da = frame.behind(a), db = frame.behind(b);
    if (da >= 0) {
      poly.push(a);
      bottom.push(body.bottom[i]!);
      top.push(body.top[i]!);
    }
    if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
      const t = da / (da - db);
      poly.push({ x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) });
      bottom.push(body.bottom[i]! + t * (body.bottom[j]! - body.bottom[i]!));
      top.push(body.top[i]! + t * (body.top[j]! - body.top[i]!));
    }
  }
  return poly.length < 3 ? undefined : shadowOf({ ...body, poly, bottom, top }, frame.u);
}

function entitiesOf(bodies: FormBody[], frame: SectionFrame): SectionEntity[] {
  const { u, behind } = frame;

  const out: SectionEntity[] = [];
  for (const body of bodies) {
    let lo = Infinity;
    let hi = -Infinity;
    for (const p of body.poly) {
      const f = behind(p);
      if (f < lo) lo = f;
      if (f > hi) hi = f;
    }
    // **The body is asked which side it is wholly on, not how far it reaches past the plane.**
    // Asking the second question needs the body to extend more than the tolerance on both sides,
    // which a body no wider than the tolerance itself can never do — a `t:1` wall standing on the
    // plane reaches −0.5 and +0.5, and would be reported as standing behind a plane that goes
    // straight through it.
    const wholly = { behind: lo >= -EPS && hi > EPS, front: hi <= EPS && lo < -EPS };
    if (!wholly.behind && !wholly.front) {
      // It reaches both sides: the plane crossed it.
      const cut = frame.cut(body);
      const polygon = cut && body.of === "roof" && body.bottom.every((z, i) => z === body.top[i])
        ? cut.slice(0, 2)
        : cut;
      if (polygon) {
        out.push({ class: "cut", of: body.of, ref: body.ref, ...(body.kind ? { kind: body.kind } : {}), polygon, depth: 0 });
        if (body.of === "roof" || body.of === "beam") {
          const background = shadowBehind(body, frame);
          // The cut is contained in the shadow. A larger shadow exposes matter behind the cut.
          if (background && sectionArea(background) > sectionArea(polygon) + AREA_EPS) {
            if (body.of === "roof") {
              out.push({ class: "beyond", of: body.of, ref: body.ref, polygon: background, depth: 0 });
            } else {
              const sheet = (p: SectionPt): Pt => ({ x: p.u, y: p.z });
              for (const span of subtract(background.map(sheet), [polygon.map(sheet)])) {
                out.push({ class: "beyond", of: "beam", ref: body.ref,
                  polygon: span.map(p => ({ u: p.x, z: p.y })), depth: 0 });
              }
            }
          }
        }
      }
      continue;
    }
    // Wholly at or behind the plane. A space is a void — from outside there is nothing to see.
    if (wholly.behind && body.of !== "space") {
      const polygon = shadowOf(body, u);
      if (polygon) {
        out.push({
          class: "beyond",
          of: body.of,
          ref: body.ref,
          ...(body.kind ? { kind: body.kind } : {}),
          polygon,
          // A face within the tolerance of the plane counts as on it, so the nearest point can
          // measure a hair negative. `depth` is a distance behind the plane and never less than 0.
          depth: Math.max(0, lo),
        });
      }
    }
    // Otherwise it stands in front of the plane, behind the viewer, and is not produced.
  }
  return out;
}

/** Share the bodies across projections of one Form. Plans alone need none. */
export function verticalViews(form: Form) {
  let bodies: FormBody[] | undefined;
  const getBodies = () => bodies ??= cuttableBodies(form);
  return {
    form,
    section: (spec: SectionSpec | LineSectionSpec) => sectionOf(getBodies, spec),
    elevation: (face: Edge, grid?: GridFrame) => elevationOf(getBodies(), face, grid),
  };
}

/**
 * The section a vertical plane makes of a `Form`.
 *
 * An axis spec names a coordinate and a facing. A line spec names the same frame by two directed
 * plan points, with positive `u` running from the first to the second.
 */
export function sectionForm(form: Form, spec: SectionSpec): FormSection;
export function sectionForm(form: Form, spec: LineSectionSpec): LineFormSection;
export function sectionForm(form: Form, spec: SectionSpec | LineSectionSpec): FormSection | LineFormSection {
  return verticalViews(form).section(spec);
}

function sectionOf(getBodies: () => FormBody[], spec: SectionSpec | LineSectionSpec): FormSection | LineFormSection {
  if ("cut" in spec) {
    const frame = lineFrame(spec);
    return {
      cut: spec.cut,
      ...(spec.atRef !== undefined ? { atRef: spec.atRef } : {}),
      entities: entitiesOf(getBodies(), frame),
    };
  }
  if (axisOf(spec.look) !== spec.axis) {
    throw new Error(
      `Looking ${spec.look} runs along the ${spec.axis} plane rather than across it (an X plane is looked at from E or W, a Y plane from N or S)`,
    );
  }
  return {
    axis: spec.axis,
    at: spec.at,
    ...(spec.atRef !== undefined ? { atRef: spec.atRef } : {}),
    look: spec.look,
    entities: entitiesOf(getBodies(), axisFrame(spec)),
  };
}

/**
 * The elevation of one face — **a section whose plane misses the mass.**
 *
 * `face` names the side the viewer stands on: `S` is the south elevation, seen from the south.
 * The plane is put at the extreme of the mass along the line of sight, so **nothing can straddle
 * it and `cut` comes back empty by construction** rather than by a branch in the code. Where
 * exactly it goes is free: the projection is orthographic, so moving the plane further back
 * changes no `u` and no `z`, only the datum that `depth` is counted from.
 */
export function elevationForm(form: Form, face: Edge): FormSection;
export function elevationForm(form: Form, face: Edge, grid: GridFrame): LineFormSection;
export function elevationForm(form: Form, face: Edge, grid?: GridFrame): FormSection | LineFormSection {
  return verticalViews(form).elevation(face, grid);
}

function elevationOf(bodies: FormBody[], face: Edge, grid?: GridFrame): FormSection | LineFormSection {
  const from: Edge = face === "N" ? "S" : face === "S" ? "N" : face === "E" ? "W" : "E";
  const local = look(from);
  const d = grid ? {
    x: local.x * grid.basis[0].x + local.y * grid.basis[1].x,
    y: local.x * grid.basis[0].y + local.y * grid.basis[1].y,
  } : local;
  const origin = grid?.origin ?? { x: 0, y: 0 };
  let nearest = Infinity;
  for (const body of bodies) {
    for (const p of body.poly) {
      nearest = Math.min(nearest, (p.x - origin.x) * d.x + (p.y - origin.y) * d.y);
    }
  }
  if (nearest === Infinity) nearest = 0;
  if (grid) {
    const right = rightOf(d);
    const x1 = origin.x + nearest * d.x, y1 = origin.y + nearest * d.y;
    const cut = { x1, y1, x2: x1 + 1000 * right.x, y2: y1 + 1000 * right.y };
    return { cut, entities: entitiesOf(bodies, lineFrame({ cut })) };
  }
  const axis = axisOf(from);
  const at = nearest === 0 ? 0 : nearest * (axis === "X" ? d.x : d.y);
  const spec = { axis, at, look: from };
  return { ...spec, entities: entitiesOf(bodies, axisFrame(spec)) };
}

/** The area of a section polygon, mm². Used by the tests that hold the cut against the Form. */
export function sectionArea(polygon: SectionPt[]): number {
  return Math.abs(signedArea(polygon.map((p) => ({ x: p.u, y: p.z }))));
}
