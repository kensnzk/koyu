import { cutInk, dimensionRows, cropBox, gridStroke, rowMargin, levelMarks, surfaceLevels, type Measurements } from "./drafting.js";
import { wording } from "./language.js";
// koyu — the section and the elevation (ADR-0064)
//
// **There is not one rule of shape here.** Which bodies the plane crossed, which stand behind it,
// where each one lands on the sheet and how far back it is — all of that arrives in the
// `FormSection` that `sectionForm` returns. This page decides the ink, the line weights, the
// stacking, the words of the annotation, the scale and the margins, and nothing else. That is the
// same division `plan.ts` keeps, and it makes this the thinnest of the drawings: it performs no
// geometry at all.
//
// **One renderer, two entry points.** An elevation is a section whose plane misses the mass, so
// `cut` comes back empty and everything is `beyond`. Writing it as a second renderer would be
// writing the same painter twice and inviting the two to drift.

import { deriveBase, type DeriveOptions } from "../core/derive.js";
import { displayName, frameLineName, frameGridRef, gridRef, gridPoint, namedAxisGeometry, yGridAt, type Edge, type Model, type Pt } from "../core/model.js";
import {
  defaultLook,
  openingFront,
  verticalViews,
  type FormSection,
  type LineFormSection,
  type SectionLine,
  type SectionAxis,
  type SectionSpec,
  type SectionEntity,
  type SectionPt,
} from "../core/section.js";
import { jointMarks } from "../core/placed-details.js";
import { projectedStation } from "../core/section.js";
import { detailPath, sheetJoints, sheetInstances, type OpeningDetailOptions } from "./detail.js";
import { sectionLabel } from "./section-labels.js";
import { textWidth, type Box } from "./paper.js";
import { simplifyProjection, visibleFaces } from "./visible.js";
import { faces } from "./contours.js";
import { esc, Extent, memberInk, openSheet, r2, sheetPalette, subjectAttrs, type DrawingSheet, type DraftOptions } from "./sheet.js";

export interface SectionOptions extends Pick<DeriveOptions, "roofSketches">, DraftOptions, OpeningDetailOptions, Pick<SectionSpec, "onWarning"> {
  /** which axis the plane is named on. `"X"` means the plane `x = at` */
  axis: SectionAxis;
  /** where the plane sits, world mm */
  at: number;
  /** the grid reference it was named by — it goes on the sheet, so the reader can find the cut */
  atRef?: string;
  /** the direction of view. Defaults to W across an X plane and N across a Y plane */
  look?: Edge;
  /** px per mm (default 0.05, the same as a plan, so the two can be laid side by side) */
  scale?: number;
  /** caller-supplied reference geometry in the section's `(u,z)` frame */
  guides?: SectionGuide[];
}

/** A section whose plane follows a directed line in plan. */
export interface LineSectionOptions extends Pick<DeriveOptions, "roofSketches">, DraftOptions, OpeningDetailOptions, Pick<SectionSpec, "onWarning"> {
  cut: SectionLine;
  /** a caller-owned name for the cut */
  atRef?: string;
  /** px per mm */
  scale?: number;
  /** caller-supplied reference geometry in the section's `(u,z)` frame */
  guides?: SectionGuide[];
}

/** A reference polyline drawn over a section without becoming part of the building Form. */
export interface SectionGuide {
  points: SectionPt[];
  label?: string;
  showVertices?: boolean;
}

export interface ElevationOptions extends Pick<DeriveOptions, "roofSketches">, DraftOptions, OpeningDetailOptions {
  /** the side the viewer stands on. `S` is the south elevation, seen from the south */
  face: Edge;
  /** Read the face in this rotated grid frame. Omit to use world directions. */
  frame?: string;
  /** px per mm */
  scale?: number;
}

/** Directed section line for an oblique primary or supplementary reference. */
export function referenceCut(model: Model, at: string, reverse = false): SectionLine | undefined {
  const named = namedAxisGeometry(model, at);
  let endpoints;
  if (named) {
    endpoints = [named.a, named.b] as const;
  } else {
    const ref = gridRef(model, at);
    if (ref?.axis !== "Y" || !model.grid.Y.slope) return;
    const x = model.grid.X.coords[0] ?? 0;
    const xEnd = x + 1000;
    endpoints = [{ x, y: yGridAt(model, ref.coord, x) }, { x: xEnd, y: yGridAt(model, ref.coord, xEnd) }] as const;
  }
  const [a, b] = reverse ? [endpoints[1], endpoints[0]] : endpoints;
  return { x1: a.x, y1: a.y, x2: b.x, y2: b.y };
}

export function svgSection(model: Model, opts: SectionOptions | LineSectionOptions): string {
  return sectionSheet(model, opts).svg;
}

export function sectionSheet(model: Model, opts: SectionOptions | LineSectionOptions): DrawingSheet {
  return renderSection(model, verticalViews(deriveBase(model, { roofSketches: opts.roofSketches })), opts);
}

export function renderSection(
  model: Model, views: ReturnType<typeof verticalViews>, opts: SectionOptions | LineSectionOptions,
): DrawingSheet {
  const { form } = views;
  const t = wording(opts.language);
  const details = sheetInstances(form, opts);
  if ("cut" in opts) {
    const section = views.section({
      cut: opts.cut, onWarning: opts.onWarning,
      ...(opts.atRef !== undefined ? { atRef: opts.atRef } : {}),
    }, details, sheetJoints(form,opts));
    const where = opts.atRef ?? `(${opts.cut.x1}, ${opts.cut.y1})–(${opts.cut.x2}, ${opts.cut.y2})`;
    return sheet(model, views, section, opts, `${model.name ?? t("Untitled")} — ${opts.language==="ja" ? t("section") : "section along"} ${where}`, opts.guides);
  }
  const look = opts.look ?? defaultLook(opts.axis);
  const section = views.section({
    axis: opts.axis,
    at: opts.at, onWarning: opts.onWarning,
    ...(opts.atRef !== undefined ? { atRef: opts.atRef } : {}),
    look,
  }, details, sheetJoints(form,opts));
  const where = opts.atRef ?? `${opts.axis} ${opts.at}`;
  return sheet(
    model,
    views,
    section,
    opts,
    opts.language==="ja" ? `${model.name ?? t("Untitled")} — ${t("section")} ${where} (${t(look)}${t("looking")})`
      : `${model.name ?? "Untitled"} — section at ${where} looking ${look}`,
    opts.guides,
  );
}

export function svgElevation(model: Model, opts: ElevationOptions): string {
  return elevationSheet(model, opts).svg;
}

export function elevationSheet(model: Model, opts: ElevationOptions): DrawingSheet {
  return renderElevation(model, verticalViews(deriveBase(model, { roofSketches: opts.roofSketches })), opts);
}

export function renderElevation(
  model: Model, views: ReturnType<typeof verticalViews>, opts: ElevationOptions,
): DrawingSheet {
  const t = wording(opts.language);
  if (opts.frame !== undefined) {
    const grid = model.frames?.get(opts.frame);
    if (!grid) throw new Error(`Undefined grid frame: ${opts.frame}`);
    const section = views.elevation(opts.face, grid);
    const family = opts.face === "S" || opts.face === "N" ? 1 : 0;
    return sheet(model, views, section, opts, `${model.name ?? t("Untitled")} — ${opts.frame} ${t(opts.face)}${opts.language==="ja" ? "" : " "}${t("elevation")}`,
      [], frameLineName(grid, family, 0));
  }
  const section = views.elevation(opts.face);
  return sheet(model, views, section, opts, `${model.name ?? t("Untitled")} — ${t(opts.face)}${opts.language==="ja" ? "" : " "}${t("elevation")}`);
}

/**
 * The stacking order, back to front.
 *
 * What is behind the plane is painted **far first**, so a nearer body covers a further one. That is
 * the painter's algorithm ADR-0026 already accepted as enough for a drawing meant to check with,
 * and here it is stronger than it is for an axonometric: there is one depth axis rather than the
 * sum of three, so the order is exact whenever two bodies do not interpenetrate — and
 * interpenetration in section is a contradiction `check` already reports (HGT01 / HGT02).
 */
function sheet(
  model: Model,
  views: ReturnType<typeof verticalViews>,
  section: FormSection | LineFormSection,
  opts: DraftOptions & OpeningDetailOptions & { scale?: number; measure?:Measurements; gridCrop?:string },
  heading: string,
  guides: SectionGuide[] = [],
  parallelGridLine?: string,
): DrawingSheet {
  const { form, facets } = views;
  const palette = sheetPalette(opts.drawingStyle);
  const s = opts.scale ?? 0.05;

  // **Folded, never spread** — a wall is one body per interval, so a large building runs past the
  // limit on how many arguments a call may take.
  const ext = new Extent();
  const rooms: SectionEntity[] = [], matter: SectionEntity[] = [], openings: SectionEntity[] = [], beyond: SectionEntity[] = [];
  for (const e of section.entities) {
    for (const p of e.polygon) ext.see(p.u, p.z);
    if (e.class === "beyond") beyond.push(e);
    else if (e.of === "space") rooms.push(e);
    else if (e.of === "opening") openings.push(e);
    else matter.push(e);
  }
  for (const guide of guides) {
    for (const p of guide.points) if (Number.isFinite(p.u) && Number.isFinite(p.z)) ext.see(p.u, p.z);
  }
  if (ext.empty) throw new Error("There is nothing to draw");
  const minU = ext.min0;
  const maxU = ext.max0;
  // **A level with no matter on it still has a datum**, so the storey ladder widens the height of
  // the sheet on its own — leave it out and a roof level declared without spaces falls off it.
  let minZ = ext.min1;
  let maxZ = ext.max1;
  for (const l of form.levels) {
    if (l.z < minZ) minZ = l.z;
    if (l.z > maxZ) maxZ = l.z;
  }

  const ML = 132; // the left margin carries the level names and their heights
  const MR = 84+rowMargin(opts)+(opts.levels==="all"?80:0);
  const MT = 84;
  const MB = 84+rowMargin(opts);
  const W = (maxU - minU) * s + ML + MR;
  const H = (maxZ - minZ) * s + MT + MB;
  const x = (u: number) => (u - minU) * s + ML;
  const y = (z: number) => (maxZ - z) * s + MT;
  const sx = (u: number) => r2(x(u));
  const sy = (z: number) => r2(y(z));
  const gridStrokeAt = gridStroke(opts, palette, cropBox(opts.gridCrop, x, y));
  const measure=opts.measure;
  if(measure)measure.origin={x:x(0),y:y(0)};
  function record(e:SectionEntity,loops?:Pt[][]){
    if(e.of==="opening" || e.of==="roof" || e.of==="slab")
      measure?.contours.push({subject:e.of+" "+e.ref,rings:loops??[e.polygon.map(p=>({x:p.u,y:p.z}))],closed:true});
  }
  const paths = (items: SectionEntity[]) => faces(items,
    (a, b) => a.of !== "roof" && a.of !== "run" && a.of === b.of && a.ref === b.ref && a.kind === b.kind && a.depth === b.depth &&
      a.polygon.length > 2 && b.polygon.length > 2,
    e => e.polygon.map(p => ({ x: p.u, y: p.z })),
  );
  // Sheet rounding can collapse distinct vertices of a small projected face.
  const point = (i: number, u: number, z: number) => `${i === 0 ? "M" : "L"} ${x(u)} ${y(z)}`;
  const path2d = (e: SectionEntity, loops?: Pt[][]) => loops
    ? loops.map(poly => poly.map((p, i) => point(i, p.x, p.y)).join(" ") + " Z").join(" ")
    : e.polygon.map((p, i) => point(i, p.u, p.z)).join(" ") + " Z";

  const parts: string[] = openSheet(W, H, palette,opts.language);
  const cutStyle=cutInk(opts,palette,parts);

  // ---- the air the plane opened ----
  // Behind everything, because it is not a surface. It is the storey's volume, and it shows only
  // where nothing stands behind the plane to be seen instead.
  for (const [e, loops] of paths(rooms)) {
    parts.push(`<path d="${path2d(e, loops)}" fill="${palette.room}"/>`);
  }

  // ---- what stands behind the plane, far first ----
  // An opening sits inside the wall it pierces, at the same distance, so it is painted after the
  // walls of its own depth rather than being sorted against them by a tie nobody decided.
  beyond.sort((a, b) => b.depth - a.depth || rank(a) - rank(b));
  const openingsByRef = new Map(form.openings.map(o => [o.ref,o]));
  const show = opts.openingDetails;
  const fronts = new Map(form.detailInstances?.filter(d => d.elevationOrigin !== undefined &&
    show !== false && (typeof show !== "function" || show(openingsByRef.get(d.ref)!))).map(d => [d.ref,d]));
  const sampled = new Set(model.roofs?.filter(r => r.surface || r.trim).map(r => r.path));
  function facet(e: SectionEntity, i: number) {
    if (e.of === "roof") return sampled.has(e.ref) ? facets.get(e) : i;
    if (!form.storeys && !form.profile) return e.depth;
  }
  const visible = form.storeys || form.profile || fronts.size
    ? visibleFaces(beyond,new Set(fronts.keys()),facet) : paths(beyond);
  const obstacles:Box[] = [];
  const u=projectedStation(section);
  const elevations=sheetJoints(form,opts)?.filter(d=>d.shapes.some(s=>s.view==="elevation"))??[];
  let frontId = 0;
  for (const [e, loops] of visible) {
    record(e,loops);
    const face = e.of === "opening" ? palette.glass : memberInk(palette, e.of) ?? palette.beyond;
    const outline = path2d(e,loops);
    parts.push(
      `<path ${subjectAttrs(e.of, e.ref)} d="${outline}" fill="${face}" stroke="${e.polygon.length === 2 ? face : palette.ink}" stroke-width="${e.polygon.length === 2 ? 1.2 : 0.35}" stroke-opacity="0.5"/>`,
    );
    if (e.of==="opening" && rooms.length) {
      const b=box(e.polygon);
      const ext=new Extent();
      for (const loop of loops ?? []) for (const p of loop) ext.see(p.x,p.y);
      const x0=ext.empty ? b.u0 : ext.min0, x1=ext.empty ? b.u1 : ext.max0;
      const y0=ext.empty ? b.z0 : ext.min1, y1=ext.empty ? b.z1 : ext.max1;
      obstacles.push({x:x0*s,y:y0*s,width:(x1-x0)*s,height:(y1-y0)*s});
    }
    for(const d of elevations) {
      const target=d.hosts.member??d.hosts.wall;
      if(!target || target.ref!==e.ref || target.of!==e.of || (target.kind && target.kind!==e.kind)) continue;
      const start=u(d.origin),k=u({x:d.origin.x+d.tangent.x,y:d.origin.y+d.tangent.y})-start;
      if(Math.abs(k)<1e-6) continue;
      const marks=jointMarks(d,"elevation",p=>({x:start+p.x*k,y:d.datum+p.y}));
      if(!marks.length) continue;
      const id="joint-front-"+frontId++;
      parts.push(`<defs><clipPath id="${id}"><path d="${outline}"/></clipPath></defs><g ${subjectAttrs("joint",d.ref)} clip-path="url(#${id})" fill="none" stroke="${palette.ink}" stroke-width=".75">`);
      for(const mark of marks)
        parts.push(`<path d="${mark.points.map((p,i)=>point(i,p.x,p.y)).join(" ")}${mark.kind==="part"?" Z":""}"/>`);
      parts.push("</g>");
    }
    const front = e.of === "opening" && fronts.get(e.ref);
    if (!front) continue;
    const id = "opening-front-" + frontId++;
    const shapes = openingFront(form,section,openingsByRef.get(e.ref)!,front);
    parts.push(
      `<defs><clipPath id="${id}"><path d="${outline}"/></clipPath></defs>`,
      `<g ${subjectAttrs("opening", e.ref)} data-front="${esc(front.name)}" clip-path="url(#${id})" fill="none" stroke="${palette.ink}" stroke-linejoin="round">`,
    );
    for (const shape of shapes) {
      const vertices = simplifyProjection(shape.points);
      if (vertices.length < 2) continue;
      const coords = vertices.map((p,i) => point(i,p.x,p.y)).join(" ");
      const fill = shape.kind === "line" ? "none" : shape.material === "glass" ? palette.glass : palette.room;
      parts.push(`<path ${subjectAttrs(shape.kind,shape.id)} d="${coords}" fill="${fill}" stroke-width="${shape.material==="symbol"?.45:.75}"/>`);
    }
    parts.push("</g>");
  }

  // ---- the storey ladder ----
  // A level datum is to a section what a grid line is to a plan, so it is drawn as one.
  if(opts.levels!=="none") for (const l of form.levels) {
    if (l.z < minZ - 1 || l.z > maxZ + 1) continue;
    parts.push(
      gridStrokeAt(ML - 26, sy(l.z), W - MR + 26, sy(l.z)),
      `<text x="${ML - 34}" y="${sy(l.z) - 4}" text-anchor="end" font-size="10" fill="${palette.grid}">${esc(l.name)}</text>`,
      `<text x="${ML - 34}" y="${sy(l.z) + 9}" text-anchor="end" font-size="8.5" fill="${palette.faint}">${l.z >= 0 ? "+" : ""}${l.z}</text>`,
    );
  }

  // ---- the ground ----
  // **koyu holds no ground level.** `origin elevation:` is the height of model z = 0 in a vertical
  // reference system and says so on its own page — it is not GL, not 地盤面, not 平均地盤面. So this
  // line is a convention of the sheet, exactly like the slab `axo` puts under a building, and the
  // reference page says so. It is drawn at z = 0 because that is where the ground storey sits in
  // every model that does not say otherwise, and because nothing in the source can say otherwise.
  if (opts.levels!=="none" && minZ - 1 <= 0 && 0 <= maxZ + 1) {
    parts.push(
      `<line x1="0" y1="${sy(0)}" x2="${W}" y2="${sy(0)}" stroke="${palette.ink}" stroke-width="1.2"/>`,
      `<text x="${W - MR + 26}" y="${sy(0) + 14}" text-anchor="end" font-size="8" fill="${palette.label}">z 0</text>`,
    );
  }

  // ---- the grid, along the sheet ----
  // The axis the plane is named on gets no bubbles — every one of its lines would land on the same
  // point. The other axis is what runs across the sheet, so that is the one that marks it.
  const gridMarks: { name: string; u: number }[] = [];
  if ("axis" in section) {
    const across = section.axis === "X" ? model.grid.Y : model.grid.X;
    const sign = section.look === "W" || section.look === "N" ? 1 : -1;
    across.coords.forEach((c, i) => {
      const position = section.axis === "X" ? yGridAt(model, c, section.at) : c;
      gridMarks.push({ name: across.names[i]!, u: position * sign });
    });
  } else if (section.atRef && model.grid.Y.slope && gridRef(model, section.atRef)?.axis === "Y") {
    const { x1, y1, x2, y2 } = section.cut;
    const dx = x2 - x1;
    if (dx !== 0) {
      const factor = Math.hypot(dx, y2 - y1) / dx;
      model.grid.X.coords.forEach((x, i) => gridMarks.push({ name: model.grid.X.names[i]!, u: (x - x1) * factor }));
    }
  }
  const gridLine = parallelGridLine ?? section.atRef;
  if ("cut" in section && gridLine) {
    const at = frameGridRef(model, gridLine);
    if (at) {
      const frame = model.frames!.get(at.frame)!;
      const other = at.index === 0 ? 1 : 0;
      const { x1, y1, x2, y2 } = section.cut;
      const length = Math.hypot(x2 - x1, y2 - y1);
      for (let i = 0; i < frame.coords[other].length; i++) {
        const name = frameLineName(frame, other, i);
        const p = gridPoint(model, gridLine + "," + name);
        const u = ((p.x - x1) * (x2 - x1) + (p.y - y1) * (y2 - y1)) / length;
        gridMarks.push({ name, u });
      }
    }
  }
  for (const { name, u } of gridMarks) {
    if (u < minU - 1 || u > maxU + 1) continue;
    parts.push(
      gridStrokeAt(sx(u), MT - 26, sx(u), H - MB + 26),
      `<circle cx="${sx(u)}" cy="${MT - 40}" r="11" fill="none" stroke="${palette.grid}" stroke-width="1"/>`,
      `<text x="${sx(u)}" y="${MT - 36}" text-anchor="middle" font-size="10" fill="${palette.grid}">${esc(name)}</text>`,
    );
  }

  // Profiles replace clipped cut entities in core. Never paint out neighbours.
  // The model already supplies the clip rectangle and signed local transform.
  for (const [i, replacement] of (section.replacements ?? []).entries()) {
    const { ref, detail, centre, across, floor, clip } = replacement;
    const xy = (p: Pt) => `${x(centre + across * p.x)} ${y(floor + p.y)}`;
    const id = "profile-" + i;
    parts.push(
      replacement.fullPaths
        ? ""
        : replacement.outline
          ? `<defs><clipPath id="${id}"><polygon points="${replacement.outline.map((p) => x(p.x) + "," + y(p.y)).join(" ")}"/></clipPath></defs>`
          : `<defs><clipPath id="${id}"><rect x="${x(clip.left)}" y="${y(clip.top)}" width="${s * (clip.right - clip.left)}" height="${s * (clip.top - clip.bottom)}"/></clipPath></defs>`,
      `<g ${subjectAttrs(replacement.joint?"joint":"opening", ref)} data-detail="${esc(detail)}"${replacement.fullPaths ? "" : ` clip-path="url(#${id})"`} stroke="${palette.ink}" stroke-linejoin="round">`,
    );
    for (const [index, shape] of replacement.paths.entries()) {
      const projected = replacement.projected?.[index];
      if(measure){
        const points=projected?.points??[shape.start,...shape.segments.map(s=>s.end)].map(p=>({x:centre+across*p.x,y:floor+p.y}));
        measure.contours.push({subject:ref+" "+shape.id,rings:[points],closed:shape.kind==="part"});
      }
      const path = projected
        ? projected.points.map((p, i) => (i ? "L" : "M") + x(p.x) + " " + y(p.y)).join(" ") +
          (shape.kind === "part" ? "Z" : "")
        : detailPath(shape, xy, s, across);
      const part = shape.kind === "part";
      parts.push(
        `<path ${subjectAttrs(shape.kind, shape.id)} data-material="${esc(shape.material).replace(/"/g, "&quot;")}" d="${path}" ` +
          `fill="${part ? palette.room : "none"}" stroke-width="${part ? 0.95 : 0.6}"/>`,
      );
    }
    parts.push("</g>");
  }

  // ---- what the plane cut ----
  // Solid ink, painted last, exactly as a plan paints its black bands last. There is no operation
  // that paints an opening back out in the paper colour: a wall arrives as the run of intervals its
  // openings split it into, so the hole is in it from the start.
  for (const [e, loops] of form.storeys ? visibleFaces(matter,new Set(),facet) : paths(matter)) {
    record(e,loops);
    const colour = memberInk(palette, e.of) ?? palette.ink;
    parts.push(`<g ${subjectAttrs(e.of, e.ref)}><path d="${path2d(e, loops)}" ${cutStyle(colour,e.polygon.length===2)}/></g>`);
  }
  // A leaf the plane cut is not matter in the way a wall is — it reads as the opening it fills.
  for (const [e, loops] of paths(openings)) {
    record(e,loops);
    parts.push(
      `<path d="${path2d(e, loops)}" fill="${e.kind === "window" ? palette.glass : palette.room}" stroke="${palette.ink}" stroke-width="1"/>`,
    );
  }

  // ---- caller-supplied reference geometry ----
  // These lines explain the section but are not part of the building. Their coordinates use the
  // section's own frame, so a caller never has to reproduce the world-to-sheet mapping.
  for (const guide of guides) {
    const points = guide.points.filter((p) => Number.isFinite(p.u) && Number.isFinite(p.z));
    if (points.length >= 2) {
      parts.push(
        `<polyline points="${points.map((p) => `${sx(p.u)},${sy(p.z)}`).join(" ")}" fill="none" stroke="${palette.guide}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>`,
      );
    }
    if (guide.showVertices) {
      for (const p of points) {
        parts.push(`<circle cx="${sx(p.u)}" cy="${sy(p.z)}" r="2.8" fill="${palette.guide}"/>`);
      }
    }
    const last = points[points.length - 1];
    if (last && guide.label) {
      parts.push(`<text x="${sx(last.u) + 7}" y="${sy(last.z) - 7}" font-size="10" fill="${palette.guide}">${esc(guide.label)}</text>`);
    }
  }

  // ---- the rooms, named ----
  const cutCeilings = new Map<string,number>();
  const varying=new Set<string>();
  for(const e of matter) if(e.of==="slab" && e.kind==="ceiling") {
    for(const h of surfaceLevels(e,views.levels)) {
      const z=cutCeilings.get(e.ref)??h;
      if(Math.abs(h-z)>1e-5) varying.add(e.ref);
      cutCeilings.set(e.ref,Math.min(z,h));
    }
  }
  const labelBounds:Box[]=[];
  const groups = new Map<string,SectionEntity[]>();
  for (const e of rooms) {
    const group=groups.get(e.ref) ?? [];
    group.push(e);
    groups.set(e.ref,group);
  }
  for (const [ref,group] of groups) {
    const space = model.spaces.get(ref);
    if (!space) continue;
    const label = sectionLabel(group,displayName(space),s,obstacles);
    if (!label) continue;
    const cx = sx(label.u), cy = sy(label.z)+1;
    const width=label.fit??Math.max(46,textWidth(displayName(space),12));
    labelBounds.push({x:cx-width/2,y:cy-12,width,height:27});
    obstacles.push({x:label.u*s-width/2,y:label.z*s-15,width,height:27});
    const fit = label.fit ? ` textLength="${label.fit}" lengthAdjust="spacingAndGlyphs"` : "";
    const halo = ` paint-order="stroke" stroke="${palette.room}" stroke-width="2"`;
    const soffit=cutCeilings.get(ref);
    const uniform=label.height!==undefined || (form.storeys && !varying.has(ref));
    parts.push(
      `<text x="${cx}" y="${cy}"${fit}${halo} text-anchor="middle" font-size="12" fill="${palette.ink}">${esc(displayName(space))}</text>`,
      soffit===undefined || !uniform || space.profiles || space.areas.some(a=>a.attrs["floor-z"]!=null || a.attrs["ceiling-z"]!=null) ? "" : `<text x="${cx}" y="${cy + 12}"${halo} text-anchor="middle" font-size="9" fill="${palette.label}">${opts.language==="ja" ? "CH=" : "h "}${Math.round(soffit-label.bottom)}</text>`,
    );
  }

  if(opts.levels==="all") parts.push(levelMarks(matter.length?matter:beyond,W-MR+34,sy,H-20,palette,views.levels,measure));
  const stations=gridMarks.map(m=>m.u).filter(u=>u>=minU-1 && u<=maxU+1),levels=form.levels.map(l=>l.z);
  if(rowMargin(opts))measure?.axes.push(stations,levels);
  parts.push(dimensionRows(opts,palette,stations,x,H-MB+34),
    dimensionRows(opts,palette,levels,y,W-MR+(opts.levels==="all"?142:34),true));
  parts.push(`<text x="${ML - 62}" y="${H - 18}" font-size="12" fill="${palette.ink}">${esc(heading)}</text>`, "</svg>");
  return {
    svg: parts.join("\n") + "\n",
    width: W,
    height: H,
    labelBounds,
    modelToSheet: [s, 0, 0, -s, x(0), y(0)],
  };
}

/** Within one distance, walls before the openings that pierce them. */
function rank(e: SectionEntity): number {
  return e.of === "opening" ? 1 : 0;
}

function box(poly: SectionPt[]): { u0: number; u1: number; z0: number; z1: number } {
  const ext = new Extent();
  for (const p of poly) ext.see(p.u, p.z);
  return { u0: ext.min0, u1: ext.max0, z0: ext.min1, z1: ext.max1 };
}
