import { changingProfile, sectionPaths } from "./detail-projection.js";
import { applyJointSections, claim, type Claim } from "./joints.js";
import { facePoint, partCells, openingMaterial, openingRun, openingPoint, projectStroke, replacementHost, requireMaterial } from "./placements.js";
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
import type { Form, FormOpening } from "./derive.js";
import type { DetailInstance, DetailShape } from "./detail.js";
import type { Edge, GridFrame, Pt } from "./model.js";
import { overlaps, clipHalf, crossing, type Crossing, hull, signedArea, splitByRegion, subtract } from "./poly.js";
import { AREA_EPS, EPS, PARALLEL_EPS } from "./tolerance.js";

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

interface SectionFeedback {
  /** A selected detail could not replace a full opening cut. Coordinates are section mm. */
  onWarning?: (message: string, clip: SectionReplacement["clip"]) => void;
}

/** The plane, and the direction it is looked at from. */
export interface SectionSpec extends SectionFeedback {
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
export interface LineSectionSpec extends SectionFeedback {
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

/** The cut material removed at one host and the local paths taking its place.
 * u = centre + across * x, z = floor + y. Clip in section millimetres. */
export interface SectionReplacement {
  joint?:true;
  ref: string;
  boundaryRef: string;
  detail: string;
  centre: number;
  across: number;
  floor: number;
  clip: { left: number; right: number; bottom: number; top: number };
  fullPaths?: true;
  joins?: { kind: "floor" | "ceiling"; ref: string; from: number; to: number; z: number }[];
  outline?: Pt[];
  projected?:ReturnType<typeof projectStroke>[];
  paths: Extract<DetailShape, { segments: unknown }>[];
}

// A local part has no inferred length. Compare only the material present
// on this exact cut, after the explicit connections have trimmed the slabs.
export function sectionContacts(form:Form, section:FormSection|LineFormSection) {
  const contacts=new Map<string,boolean>();
  for(const r of section.replacements??[]) {
    if(!r.fullPaths) continue;
    const grid=r.joint && r.ref.startsWith("#");
    const opening=!r.joint && form.openings.find(o=>o.ref===r.ref);
    if(!grid && !opening) continue;
    const solids=section.entities.filter(e=>e.class==="cut" && e.polygon.length>=3 &&
      (grid ? e.of!=="space" && e.of!=="opening" : opening && e.of==="slab" &&
       (e.ref===opening.a || e.ref===opening.b) && ["floor","platform","ceiling"].includes(e.kind??"")));
    const paths=r.projected??r.paths.map(s=>projectStroke(s,p=>({x:r.centre+r.across*p.x,y:r.floor+p.y})));
    for(const p of paths) {
      if(p.kind!=="part") continue;
      const low=Math.min(...p.points.map(q=>q.y)), high=Math.max(...p.points.map(q=>q.y));
      let cells:Pt[][]|undefined;
      for(const e of solids) {
        if(e.polygon.every(q=>q.z<=low+EPS) || e.polygon.every(q=>q.z>=high-EPS)) continue;
        cells??=partCells(p.id,p.points,msg=>{throw Error(msg);});
        if(!overlaps(cells,[e.polygon.map(q=>({x:q.u,y:q.z}))])) continue;
        if(grid) {
          // A section does not establish the full extent of a fitting.
          // Report residual material for review without guessing a 3D clash.
          contacts.set(r.ref+" "+r.detail+"."+p.id+" overlaps "+(e.kind??e.of)+" of "+e.ref+" in section",true);
          continue;
        }
        const ceiling=e.kind==="ceiling";
        const face=ceiling?"ceiling":"floor";
        const message=r.ref+" "+r.detail+"."+p.id+" overlaps "+face+" of "+e.ref+" in section";
        // A layer continuing through the wall splice can terminate in
        // the slab. Report the overlap separately from a buried fitting.
        const continuation=ceiling ? Math.abs(high-r.clip.top)<=EPS : Math.abs(low-r.clip.bottom)<=EPS;
        contacts.set(message,continuation);
      }
    }
  }
  return contacts;
}

export interface FormSection {
  axis: SectionAxis;
  at: number;
  atRef?: string;
  look: Edge;
  entities: SectionEntity[];
  replacements?: SectionReplacement[];
}

/** A section made by a directed line. Its entities have the same meaning as an axis section. */
export interface LineFormSection {
  cut: SectionLine;
  atRef?: string;
  entities: SectionEntity[];
  replacements?: SectionReplacement[];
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

/** Interpolate both heights at the same two crossings, in sheet order. */
function cutOf(body: FormBody, met: [Crossing, Crossing] | undefined, direction = 1): SectionPt[] | undefined {
  if (!met) return undefined;
  const [a, b] = direction > 0 ? met : [met[1], met[0]];
  function point({ at, edge, t }: Crossing, heights: number[]): SectionPt {
    const start = heights[edge]!;
    const end = heights[(edge + 1) % body.poly.length]!;
    return { u: direction * at, z: start + t * (end - start) };
  }
  return [point(a, body.bottom), point(b, body.bottom), point(b, body.top), point(a, body.top)];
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
  const direction = spec.axis === "X" ? r.y : r.x;
  return { u, behind, cut: (body) => cutOf(body, crossing(body.poly, spec.axis, spec.at), direction) };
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
  function cut(body: FormBody) {
    const local = body.poly.map((p) => ({ x: behind(p), y: u(p) }));
    return cutOf(body, crossing(local, "X", 0));
  }
  return { u, behind, cut };
}

export function projectedStation(section: FormSection | LineFormSection) {
  return ("axis" in section ? axisFrame(section) : lineFrame(section)).u;
}

/** Project a local front along the same stations and vertical drift as its host.
 * The sheet clips these marks to the visible portion of the opening. */
export function openingFront(form: Form, section: FormSection | LineFormSection,
  opening: FormOpening, detail: DetailInstance) {
  const { u } = "axis" in section ? axisFrame(section) : lineFrame(section);
  const run = openingRun(form, opening);
  const hole = run.openings.find(h => h.ref === opening.ref)!;
  const floor = opening.z0 - detail.opening!.sill;
  const origin = hole.from - detail.elevationOrigin!;
  return detail.shapes.flatMap(shape => {
    if (shape.view !== "elevation" || !("segments" in shape)) return [];
    return [projectStroke(shape, p => {
      const y = floor + p.y;
      return { x:u(openingPoint(run,origin+p.x,y,0)), y };
    },run.rows?.map(r=>r.z-floor))];
  });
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

/** The lower and upper rings can have different XY positions. A convex
 * panel has three edge families: base, cap, and one edge per matched pair.
 * On a coincident ring choose the forward closed side of the cutting plane. */
function profiledEntity(b:FormBody, frame:SectionFrame, elevation:boolean, levels:Projection["levels"]):SectionEntity|undefined {
  const points=(xy:Pt[],z:number[])=>xy.map((p,i)=>({x:frame.u(p),y:z[i]!,d:frame.behind(p)}));
  const bot=points(b.poly,b.bottom),top=points(b.cap!,b.top);
  const all=[...bot,...top],lo=Math.min(...all.map(p=>p.d)),hi=Math.max(...all.map(p=>p.d));
  const eps=1e-7;
  if(hi<=eps)return;
  const cut=!elevation && lo<=eps;
  if(!cut && b.of==="space")return;
  const intersections:Pt[]=[];
  const lower=b.of==="slab" && b.kind==="ceiling";
  const surface=b.of==="slab" || b.of==="roof" ? [] as number[] : undefined;
  const hit=(p:typeof bot[number],q:typeof bot[number],height?:number[])=>{
    if(Math.abs(p.d)<=eps){intersections.push(p);height?.push(p.y);}
    if((p.d < -eps && q.d > eps)||(q.d < -eps&&p.d > eps)){
      const k=p.d/(p.d-q.d);
      const y=p.y+(q.y-p.y)*k;
      intersections.push({x:p.x+(q.x-p.x)*k,y});
      height?.push(y);
    }
  };
  if(cut)for(let i=0;i<bot.length;i++){
    const j=(i+1)%bot.length;
    hit(bot[i]!,bot[j]!,lower?surface:undefined);
    hit(top[i]!,top[j]!,lower?undefined:surface);
    hit(bot[i]!,top[i]!);
  }
  const ring=hull(cut?intersections:all);
  if(ring.length<3||Math.abs(signedArea(ring))<1e-6)return;
  const entity:SectionEntity={of:b.of,ref:b.ref,kind:b.kind,depth:Math.max(0,lo),class:cut?"cut":"beyond",
     polygon:ring.map(p=>({u:p.x,z:p.y}))};
  // The silhouette loses which face an endpoint came from when the
  // two rings move in plan. Keep the finish elevations for this view.
  if(surface) levels.set(entity,cut?surface:lower?b.bottom:b.top);
  return entity;
}
type Projection = { bodies: FormBody[]; facets: WeakMap<SectionEntity, number>; levels: WeakMap<SectionEntity, number[]> };

function entitiesOf({bodies, facets, levels}: Projection, frame: SectionFrame, elevation=false): SectionEntity[] {
  const { u, behind } = frame;

  const out: SectionEntity[] = [];
  function addBackground(body: FormBody, polygon: SectionPt[]) {
    if (body.of !== "roof" && body.of !== "beam") return;
    // Fitted roof panels, like ordinary roofs and beams, have vertical sides.
    const background = shadowBehind(body, frame);
    if (!background || sectionArea(background) <= sectionArea(polygon) + AREA_EPS) return;
    if (body.of === "roof") {
      const entity: SectionEntity = { class:"beyond", of:"roof", ref:body.ref, polygon:background, depth:0 };
      if (body.facet != null) facets.set(entity, body.facet);
      out.push(entity);
    } else {
      const sheet = (p: SectionPt): Pt => ({ x: p.u, y: p.z });
      for (const span of subtract(background.map(sheet), [polygon.map(sheet)])) {
        out.push({ class: "beyond", of: "beam", ref: body.ref,
          polygon: span.map(p => ({ u: p.x, z: p.y })), depth: 0 });
      }
    }
  }
  // A tread can have an internal subdivision exactly on the cut. Match
  // both endpoints and both heights: a free edge or a riser is not a seam.
  const seams = new Map<string,{front?:FormBody;back?:FormBody}>();
  if (!elevation) for (const body of bodies) {
    if (body.of!=="run" || body.kind!=="stair" || body.cap) continue;
    const depths=body.poly.map(behind);
    const side=Math.min(...depths)>=-EPS && Math.max(...depths)>EPS ? "back" :
      Math.max(...depths)<=EPS && Math.min(...depths)<-EPS ? "front" : undefined;
    if (!side) continue;
    const key=(i:number)=>[body.poly[i]!.x,body.poly[i]!.y,body.bottom[i],body.top[i]].join(",");
    for(let i=0;i<depths.length;i++) {
      const j=(i+1)%depths.length;
      if(Math.abs(depths[i]!)>EPS || Math.abs(depths[j]!)>EPS) continue;
      const id=body.ref+"|"+[key(i),key(j)].sort().join("|");
      const pair=seams.get(id)??{};
      pair[side]=body;
      seams.set(id,pair);
    }
  }
  const internal=new Set<FormBody>();
  for(const {front,back} of seams.values()) if(front && back) internal.add(back);
  for (const body of bodies) {
    if(body.cap) {
      const hit=profiledEntity(body,frame,elevation,levels);
      if (hit) {
        out.push(hit);
        if (body.facet != null) facets.set(hit,body.facet);
        if (hit.class === "cut") addBackground(body, hit.polygon);
      }
      continue;
    }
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
    if ((!wholly.behind && !wholly.front) || internal.has(body)) {
      // It reaches both sides: the plane crossed it.
      const cut = frame.cut(body);
      const polygon = cut && body.of === "roof" && body.bottom.every((z, i) => z === body.top[i])
        ? cut.slice(0, 2)
        : cut;
      if (polygon) {
        out.push({ class: "cut", of: body.of, ref: body.ref, ...(body.kind ? { kind: body.kind } : {}), polygon, depth: 0 });
        addBackground(body, polygon);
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
        if(body.of==="slab" || body.of==="roof")
          levels.set(out.at(-1)!,body.of==="slab" && body.kind==="ceiling"?body.bottom:body.top);
      }
    }
    // Otherwise it stands in front of the plane, behind the viewer, and is not produced.
  }
  return out;
}

/** Share the bodies across projections of one Form. Plans alone need none. */
export function verticalViews(form: Form) {
  let bodies: FormBody[] | undefined;
  const facets = new WeakMap<SectionEntity, number>();
  const levels = new WeakMap<SectionEntity, number[]>();
  const projection = () => ({ bodies: bodies ??= cuttableBodies(form), facets, levels });
  return {
    form, facets, levels,
    section: (spec: SectionSpec | LineSectionSpec, detailInstances = form.detailInstances, joints = form.joints) =>
      sectionOf({ ...form, detailInstances, joints }, projection, spec),
    elevation: (face: Edge, grid?: GridFrame) => elevationOf(projection(), face, grid),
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

/** Project the profile only when both wall faces are cut inside the opening.
 * The same section plane clips only the host cut. Back projections, touching
 * boundaries, slabs and the solids themselves keep their original coordinates. */
function sectionCuts(form: Form, projection: Projection, frame: SectionFrame, spec: SectionSpec | LineSectionSpec) {
  const original = entitiesOf(projection, frame);
  let entities = original;
  const used: Claim[] = [];
  const sheetPolygon = (e: SectionEntity) => e.polygon.map(({u:x, z:y}) => ({x,y}));
  const piece = (e: SectionEntity, polygon: Pt[]) => ({ ...e, polygon: polygon.map(({x:u,y:z}) => ({u,z})) });
  const replacements: SectionReplacement[] = [];
  for (const d of form.detailInstances ?? []) {
    if (!d.insert || !d.replace) continue;
    const leaf = original.find((e) => e.class === "cut" && e.of === "opening" && e.ref === d.ref);
    if (!leaf) continue;
    const {opening, trace, owner} = replacementHost(form, d);
    const {segment:s, t, z0, w, cx, cy} = opening;
    const floor = z0 - d.opening!.sill;
    const bottom = floor + d.replace[0].y, top = floor + d.replace[2].y;
    const station = (d.planOrigin ?? d.elevationOrigin ?? 0) + w/2;
    let paths:SectionReplacement["paths"];
    const apply = (wall: Pt[][], project: (p: Pt) => Pt, projected: ReturnType<typeof projectStroke>[])
        : Pick<SectionReplacement, "fullPaths" | "joins"> => {
      claim(used, {ref:d.ref, source:d.source ?? d.name, target:{of:"boundary", ref:d.boundaryRef}, clip:wall});
      const material = openingMaterial(owner, projected);
      requireMaterial(owner, "section", "opening", wall, material);
      let hit = false;
      entities = entities.flatMap(e => {
        const opening = e.of === "opening" && e.ref === d.ref;
        if (e.class !== "cut" || !(opening || (e.of === "boundary" && e.ref === d.boundaryRef))) return [e];
        const {inside, outside} = splitByRegion(sheetPolygon(e), wall);
        if (!inside.length) return [e];
        if (opening) hit = true;
        return outside.map(r => piece(e, r));
      });
      if (!hit) throw Error(owner + " misses the opening in section");
      if (!d.targets?.section) return {};
      const joins: NonNullable<SectionReplacement["joins"]> = [];
      for (const kind of ["ceiling", "floor"] as const) {
        const pair = d.joins?.[kind];
        if (!pair) continue;
        const a = project(pair[0]),
          b = project(pair[1]);
        const from = Math.min(a.x, b.x),
          to = Math.max(a.x, b.x);
        const spans: [number, number][] = [];
        const selected: Pt[][] = [], stubs: Pt[][] = [];
        const matches = (e: SectionEntity) => e.class === "cut" && e.of === "slab" && e.kind === kind && e.ref === d.room;
        // Compute claims on the unmodified cuts so an earlier connection
        // cannot turn a second claim on the same slab into a missing face.
        for (const e of original.filter(matches)) {
          const poly = sheetPolygon(e);
          const at = (x: number, left: boolean, points = poly) =>
            clipHalf(points, { x, y: 0 }, { x, y: 1 }, left, 1e-6);
          const inside = at(to, true, at(from, false));
          // The room slab extends to the wall axis. Include its stub in
          // the claim, but check for material inside the named span itself.
          for (const r of [at(from, true), at(to, false)])
            if (r.length) stubs.push(...splitByRegion(r, wall).inside);
          if (!inside.length) continue;
          selected.push(inside);
          const z = kind === "floor" ? Math.max(...inside.map(p => p.y)) : Math.min(...inside.map(p => p.y));
          const edge = inside.filter(p => Math.abs(p.y - z) <= EPS);
          if (Math.abs(z - a.y) > EPS || edge.length < 2)
            throw Error("Detail " + owner + " misses " + kind + " finish on " + d.room);
          spans.push([Math.min(...edge.map(p => p.x)), Math.max(...edge.map(p => p.x))]);
        }
        let last = from;
        for (const [l, r] of spans.sort((a, b) => a[0] - b[0])) {
          if (l > last + EPS) break;
          last = Math.max(last, r);
        }
        if (last < to - EPS || to - from <= EPS) throw Error("Incomplete " + kind + " connection at " + owner);
        const clip = [...selected, ...stubs];
        claim(used, {ref:d.ref, source:d.source ?? d.name, target:{of:"slab", ref:d.room, kind}, clip});
        requireMaterial(owner, "section", kind, selected, material);
        entities = entities.flatMap(e => {
          if (!matches(e)) return [e];
          const {inside, outside} = splitByRegion(sheetPolygon(e), clip);
          return inside.length ? outside.map(r => piece(e, r)) : [e];
        });
        joins.push({ kind, ref: d.room, from, to, z: a.y });
      }
      return { fullPaths: true, ...(joins.length ? { joins } : {}) };
    };
    if (trace && (trace.rows || trace.curve || trace.drift.x || trace.drift.y)) {
      const hole = trace.openings.find((h) => h.ref === d.ref)!;
      // A cut must cross both faces at every change of wall direction.
      // A grazing or ambiguous crossing keeps the ordinary cut intact.
      function crossingAt(z: number, y: number, takeStation=false) {
        let found: number | undefined;
        for (let i = 1; i < trace!.line.length; i++) {
          if (trace!.distances[i - 1]! < hole.from - 1e-5 || trace!.distances[i]! > hole.to + 1e-5) continue;
          const a = facePoint(trace!, i - 1, z, y),
            b = facePoint(trace!, i, z, y);
          const x = frame.behind(a),
            v = frame.behind(b);
          if (Math.abs(x - v) < 1e-8) {
            if (Math.abs(x) < 1e-8) return;
            continue;
          }
          const u = x / (x - v);
          if (u < -1e-8 || u > 1 + 1e-8) continue;
          const at = takeStation
            ? trace!.distances[i-1]! + u*(trace!.distances[i]!-trace!.distances[i-1]!)
            : frame.u(a) + u * (frame.u(b) - frame.u(a));
          if (found !== undefined && Math.abs(at - found) > 1e-5) return;
          found = at;
        }
        return found;
      }
      const heights = (trace.rows ?? []).map(r => r.z);
      const rows: [Pt, Pt][] = [];
      const levels=[bottom, ...heights.filter(y => y > bottom && y < top), top];
      for (const y of levels) {
        const a = crossingAt(y, -t / 2), b = crossingAt(y, t / 2);
        if (a == null || b == null || a === b || (rows.length && (b-a)*(rows[0]![1].x-rows[0]![0].x) <= 0)) {
          rows.length = 0;
          break;
        }
        rows.push([{x:a,y}, {x:b,y}]);
      }
      if (!rows.length) continue;
      const [a,b] = rows[0]!, [c,e] = rows.at(-1)!;
      const outline = [a, ...rows.map(r => r[1]), ...rows.slice(1).reverse().map(r => r[0])];
      const xs = outline.map(p => p.x);
      const clip = {left:Math.min(...xs), right:Math.max(...xs), bottom, top};
      // Only a full crossing is eligible. A miss or partial jamb is an ordinary cut by design.
      const fallback = (reason: string) => {
        const at = spec.atRef ?? ("cut" in spec
          ? `(${spec.cut.x1},${spec.cut.y1}) to (${spec.cut.x2},${spec.cut.y2})`
          : spec.axis + "=" + spec.at);
        const name = d.label ? d.label + " (" + d.ref + ")" : d.ref;
        spec.onWarning?.(`Section ${at}: kept the ordinary opening at ${name}. Could not insert ${d.name} because ${reason}.`, clip);
      };
      if (d.sweeps) {
        // On one chord between height rows the crossing parameter is
        // a ratio of affine functions of z. Extrema occur on a row or
        // where the cutting plane passes through a chord endpoint.
        const stations=levels.map(z=>crossingAt(z,0,true)).filter(s=>s!==undefined);
        if (stations.length!==levels.length) {
          fallback("the wall centre line lacks a unique crossing at one or more heights");
          continue;
        }
        let lo=Math.min(...stations),hi=Math.max(...stations);
        for (const [i,s] of trace.distances.entries()) {
          if (s<hole.from || s>hole.to) continue;
          const sides=levels.map(z=>frame.behind(facePoint(trace,i,z,0)));
          if (Math.min(...sides)<=0 && Math.max(...sides)>=0) {
            lo=Math.min(lo,s);
            hi=Math.max(hi,s);
          }
        }
        const origin=(d.planOrigin ?? d.elevationOrigin ?? 0)-hole.from;
        const changing = changingProfile(d.sweeps,origin+lo,origin+hi);
        if (changing !== undefined) {
          fallback("the cut crosses an end or a depth change of " + changing + " as height varies");
          continue;
        }
        paths=sectionPaths(d,origin+(lo+hi)/2);
      } else paths=sectionPaths(d,station);
      const centre = (a.x + b.x) / 2,
        across = ((d.insert === "left" ? 1 : -1) * (b.x - a.x)) / t;
      const wall = rows.slice(1).map(([l,r],i) => [...rows[i]!,r,l]);
      let ambiguous = false;
      const project = (p: Pt) => {
          const z = floor + p.y,
            dx = (d.insert === "left" ? 1 : -1) * p.x;
          const affine = centre + across * p.x + (((c.x + e.x) / 2 - centre) * (z - bottom)) / (top - bottom);
          if (!trace.curve && !trace.rows) return { x: affine, y: z };
          const x = crossingAt(z, dx);
          // Paths may extend beyond the clip. Only a point inside the
          // replacement absolutely needs a unique intersection.
          if (x == null && (d.targets?.section || (Math.abs(dx) <= t / 2 && z >= bottom && z <= top))) ambiguous = true;
          return { x: x ?? affine, y: z };
        };
      const stops = heights.map(y => y-floor);
      const projected = paths.map(s => projectStroke(s, project, stops));
      if (ambiguous) {
        fallback("the section cannot locate a unique crossing for the detail");
        continue;
      }
      replacements.push({
        ref: d.ref,
        boundaryRef: d.boundaryRef,
        detail: d.name,
        centre,
        across,
        floor,
        clip,
        outline,
        paths,
        projected,
        ...apply(wall, project, projected),
      });
      continue;
    }
    const length = Math.hypot(s.x2 - s.x1, s.y2 - s.y1);
    // Signed normal component of the sheet axis, including a reversed view.
    const cosine = (frame.behind({ x: s.x1, y: s.y1 }) - frame.behind({ x: s.x2, y: s.y2 })) / length;
    if (Math.abs(cosine) <= PARALLEL_EPS) continue;
    let left = leaf.polygon[0]!.u,
      right = leaf.polygon[1]!.u;
    if (form.storeys) {
      // The frame and glass have different depths. Cut the actual aperture across both host faces.
      const tx = (s.x2 - s.x1) / length,
        ty = (s.y2 - s.y1) / length;
      const edge = (side: number) => {
        const a = { x: cx - ty * side, y: cy + tx * side };
        const delta = frame.behind(a) / cosine;
        if (Math.abs(delta) > w / 2 + EPS) return;
        return frame.u({ x: a.x + delta * tx, y: a.y + delta * ty });
      };
      const u0 = edge(-t / 2),
        u1 = edge(t / 2);
      if (u0 === undefined || u1 === undefined) continue;
      left = Math.min(u0, u1);
      right = Math.max(u0, u1);
    }
    if (Math.abs((right - left) * Math.abs(cosine) - t) > EPS) continue;
    paths = sectionPaths(d,station + frame.behind({x:cx,y:cy}) / cosine);
    const across = (d.insert === "left" ? 1 : -1) / cosine;
    const clip = { left, right, bottom, top };
    const cover = [
      { x: left, y: bottom },
      { x: right, y: bottom },
      { x: right, y: top },
      { x: left, y: top },
    ];
    const project = (p: Pt) => ({x:(left+right)/2 + across*p.x, y:floor+p.y});
    replacements.push({
      ref: d.ref,
      boundaryRef: d.boundaryRef,
      detail: d.name,
      ...apply([cover], project, paths.map(s => projectStroke(s, project))),
      centre: (left + right) / 2,
      across,
      floor,
      clip,
      paths,
    });
  }
  entities=applyJointSections(form,frame,entities,replacements,used);
  return replacements.length ? { entities, replacements } : { entities };
}

function sectionOf(form: Form, projection: () => Projection, spec: SectionSpec | LineSectionSpec): FormSection | LineFormSection {
  if ("cut" in spec) {
    const frame = lineFrame(spec);
    return {
      cut: spec.cut,
      ...(spec.atRef !== undefined ? { atRef: spec.atRef } : {}),
      ...sectionCuts(form, projection(), frame, spec),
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
    ...sectionCuts(form, projection(), axisFrame(spec), spec),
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

function elevationOf(projection: Projection, face: Edge, grid?: GridFrame): FormSection | LineFormSection {
  const from: Edge = face === "N" ? "S" : face === "S" ? "N" : face === "E" ? "W" : "E";
  const local = look(from);
  const d = grid ? {
    x: local.x * grid.basis[0].x + local.y * grid.basis[1].x,
    y: local.x * grid.basis[0].y + local.y * grid.basis[1].y,
  } : local;
  const origin = grid?.origin ?? { x: 0, y: 0 };
  let nearest = Infinity;
  for (const body of projection.bodies) {
    for (const p of body.cap ? [...body.cap,...body.poly] : body.poly) {
      nearest = Math.min(nearest, (p.x - origin.x) * d.x + (p.y - origin.y) * d.y);
    }
  }
  if (nearest === Infinity) nearest = 0;
  if (grid) {
    const right = rightOf(d);
    const x1 = origin.x + nearest * d.x, y1 = origin.y + nearest * d.y;
    const cut = { x1, y1, x2: x1 + 1000 * right.x, y2: y1 + 1000 * right.y };
    return { cut, entities: entitiesOf(projection, lineFrame({ cut }), true) };
  }
  const axis = axisOf(from);
  const at = nearest === 0 ? 0 : nearest * (axis === "X" ? d.x : d.y);
  const spec = { axis, at, look: from };
  return { ...spec, entities: entitiesOf(projection, axisFrame(spec), true) };
}

/** The area of a section polygon, mm². Used by the tests that hold the cut against the Form. */
export function sectionArea(polygon: SectionPt[]): number {
  return Math.abs(signedArea(polygon.map((p) => ({ x: p.u, y: p.z }))));
}
