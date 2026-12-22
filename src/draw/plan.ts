import { cutInk, dimensionRows, gridDash, rowMargin, type Measurements } from "./drafting.js";
import { applyJointPlans } from "../core/joints.js";
import { wording } from "./language.js";
// koyu — plan SVG generation
//
// **No rule of building shape lives here.** Wall thickness, opening position, door hinge and stair
// cut are already in the `Form` returned by `derive(model)` (ADR-0040). This page owns colour,
// line type, line weight, typography, symbols, annotation wording, scale and sheet margins — all
// presentation, and all allowed to differ by consumer (docs/reference/scope.md).
//
// Form carries boundary coordinates, wall thickness, opening intervals, door-arc geometry and
// the position where a cut crosses a run. The architectural convention and this renderer decide
// whether a break becomes a diagonal zigzag and whether an arrowhead is open.

import { deriveBase, type DeriveOptions, type Form } from "../core/derive.js";
import { planTags, tagAnchors } from "./opening-tags.js";
import { pointIn, subtract } from "../core/poly.js";
import { textWidth, overlaps, type Box } from "./paper.js";
import { applyPlanDetails } from "../core/placements.js";
import { sheetJoints, sheetInstances, type OpeningDetailOptions } from "./detail.js";
import { roundAreaM2, allocatedPieces, displayName, polyBounds, areaOutline, yGridAt, type Model, type Pt } from "../core/model.js";
import { slopeText } from "../core/vertical.js";
import { planMarks, type Mark } from "./marks.js";
import { ARCHITECTURAL_PLAN_CONVENTION } from "./conventions/architectural.js";
import { contours, faces } from "./contours.js";
import { componentSvg } from "./component-svg.js";
import { esc, Extent, openSheet, sheetPalette, subjectAttrs, type DrawingSheet, type DraftOptions, type SheetPalette } from "./sheet.js";
import { writtenOf } from "./written.js";

export interface PlanOptions extends DeriveOptions, DraftOptions, OpeningDetailOptions {
  level?: string;
  /** Label placements using codes from the whole building schedule. */
  openingTags?: "none" | "typed" | "all";
  /** px per mm */
  scale?: number;
  /** Plan SVG bytes keyed by component asset name, for models made with the pure `parse` entry. */
  componentSvgs?: Readonly<Record<string, string>>;
}

/** Clip an infinite axis to the sheet, independently of the distance between its defining points. */
function axisOnSheet(a: Pt, b: Pt, width: number, height: number, inset: number): [Pt, Pt] | undefined {
  let start = -Infinity;
  let end = Infinity;
  for (const [origin, delta, limit] of [[a.x, b.x - a.x, width], [a.y, b.y - a.y, height]] as const) {
    if (delta === 0) {
      if (origin < inset || origin > limit - inset) return undefined;
      continue;
    }
    const first = (inset - origin) / delta;
    const last = (limit - inset - origin) / delta;
    start = Math.max(start, Math.min(first, last));
    end = Math.min(end, Math.max(first, last));
  }
  if (!(start < end)) return undefined;
  const point = (t: number): Pt => ({ x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) });
  return [point(start), point(end)];
}

export function svgPlan(model: Model, opts: PlanOptions = {}): string {
  return planSheet(model, opts).svg;
}

export function planSheet(model: Model, opts: PlanOptions = {}): DrawingSheet {
  return renderPlan(model, deriveBase(model, opts), opts);
}

export function renderPlan(model: Model, base: Form, opts: Omit<PlanOptions, keyof DeriveOptions> & {measure?:Measurements}, crop?:string): DrawingSheet {
  const t = wording(opts.language);
  const level = opts.level ?? Object.keys(model.levels)[0];
  if (!level) throw new Error("No level is defined");
  const scale = opts.scale ?? 0.05;

  const original = base.plans.find(p => p.level === level);
  if (!original) throw new Error(`There is no plan on level ${level}`);
  // Clipping replaces the entity list. Keep it local to the current sheet.
  const plan = { ...original };
  const form = { ...base, plans: [plan], joints:sheetJoints(base,opts), detailInstances: sheetInstances(base, opts, level) };
  applyPlanDetails(form);
  applyJointPlans(form);
  const rooms = form.spaces.filter((s) => s.level === level);

  // Site geometry (ADR-0011) appears on the lowest plan, which also serves as the site plan.
  const lowest = form.levels[0]?.name;
  const sitePolys = level === lowest ? form.site : [];

  // Sheet extent includes written allocation, even where it reaches outside the cut shape.
  const modelRooms = [...model.spaces.values()].filter((s) => s.rects.length > 0 && s.level === level);
  const polyPts = [...sitePolys.flatMap((p) => p.points), ...rooms.flatMap((s) => s.outline.flat())];
  // Fold through Extent: spreading every point can hit the call-stack limit on a large storey.
  const ext = new Extent();
  for (const room of modelRooms) {
    for (const piece of allocatedPieces(room)) for (const p of piece) ext.see(p.x, p.y);
  }
  for (const p of polyPts) ext.see(p.x, p.y);
  for (const e of plan.entities) {
    if (!form.profile && !form.storeys && e.of !== "roof" && e.of !== "beam" && e.of !== "foundation" && e.of !== "column") continue;
    for (const p of e.polygon ?? []) ext.see(p.x, p.y);
  }
  if (ext.empty) throw new Error(`There is no geometry to draw on level ${level}`);
  const minX = ext.min0;
  const maxX = ext.max0;
  const minY = ext.min1;
  const maxY = ext.max1;

  const M = 84+rowMargin(opts); // sheet margin in px, including grid bubbles
  const W = (maxX - minX) * scale + M * 2;
  const H = (maxY - minY) * scale + M * 2;
  const sx = (x: number) => (x - minX) * scale + M;
  const sy = (y: number) => (maxY - y) * scale + M;
  const measure=opts.measure;
  if(measure)measure.origin={x:sx(0),y:sy(0)};
  const path2d = (poly: Pt[]): string =>
    poly.map((p, i) => `${i === 0 ? "M" : "L"} ${sx(p.x)} ${sy(p.y)}`).join(" ") + " Z";
  const line = (g: { x1: number; y1: number; x2: number; y2: number }, stroke: string, w: number, dash = "") =>
    `<line x1="${sx(g.x1)}" y1="${sy(g.y1)}" x2="${sx(g.x2)}" y2="${sy(g.y2)}" stroke="${stroke}" stroke-width="${w}"${dash ? ` stroke-dasharray="${dash}"` : ""}/>`;
  const fill = (poly: Pt[], c: string) => `<path d="${path2d(poly)}" fill="${c}"/>`;

  const palette = sheetPalette(opts.drawingStyle);
  const parts = openSheet(W, H, palette,opts.language);
  const cutStyle=cutInk(opts,palette,parts);

  // Site boundary: a drafting dash pattern applied to the supplied geometry.
  for (const poly of sitePolys) {
    parts.push(
      `<path d="${path2d(poly.points)}" fill="none" stroke="${palette.label}" stroke-width="1.1" stroke-dasharray="14 3 2.5 3 2.5 3"/>`,
    );
  }

  const marks = planMarks(form, level);
  for (const s of rooms) {
    const colour = s.void ? palette.paper : s.outside ? palette.outdoor : s.semiOutdoor ? palette.semiOutdoor : palette.room;
    const pieces = s.heightRegions
      ? plan.entities.flatMap((e) => e.of === "space" && e.class === "cut" && e.ref === s.path && e.polygon ? [e.polygon] : [])
      : s.outline;
    const loops = contours(pieces) ?? pieces;
    if (loops.length) parts.push(`<path d="${loops.map(path2d).join(" ")}" fill="${colour}"/>`);
  }
  for (const k of marks) if (k.role === "void-hatch")
    for (const g of k.lines ?? []) parts.push(line(g, palette.faint, 0.8, "6 4"));

  if (form.mode === "spatial") {
    parts.push(`<desc>Spatial model: dashed faces are unresolved; circulation, daylight and egress are not evaluated.</desc>`);
    for (const face of form.unresolved ?? []) {
      if (face.level === level) parts.push(`<g data-unresolved="true">${line(face.segment, palette.faint, 1, "6 4")}</g>`);
    }
  }

  // Uncounted area subdivisions, such as a floor-finish change, reproduce the written input.
  for (const s of modelRooms) {
    for (const a of s.areas) {
      const r = a.rect;
      const componentHost = a.attrs["asset"] !== undefined;
      const corners = areaOutline(model, a);
      const labelCorner = a.outline ? corners.reduce((v, p) => p.y > v.y ? p : v) : corners[3]!;
      const visibleSubdivision = a.attrs["floor"] !== undefined || a.attrs["spec"] !== undefined;
      if (!componentHost || visibleSubdivision) {
        const shape = a.outline || a.frame || model.grid.Y.slope
          ? `<path d="${path2d(corners)}"`
          : `<rect x="${sx(r.x1)}" y="${sy(r.y2)}" width="${(r.x2 - r.x1) * scale}" height="${(r.y2 - r.y1) * scale}"`;
        parts.push(`${shape} fill="${palette.subdivision}" fill-opacity="0.55" stroke="${palette.faint}" stroke-width="0.8" stroke-dasharray="4 3"/>`);
      }
      const label = [componentHost ? undefined : a.attrs["name"], a.attrs["floor"]]
        .filter((v): v is string => typeof v === "string")
        .join(" · ");
      if (label) {
        parts.push(
          `<text x="${sx(labelCorner.x) + 6}" y="${sy(labelCorner.y) + 12}" font-size="8.5" fill="${palette.label}">${esc(label)}</text>`,
        );
      }
    }
  }

  // Components are below cut matter and room labels. The source SVG remains isolated as an image,
  // preserving its defs and IDs while the Form supplies all placement geometry.
  for (const component of form.components ?? []) {
    if (component.level !== level) continue;
    const asset = model.assets.get(component.asset);
    if (!asset || asset.kind !== "component") continue;
    const source = opts.componentSvgs?.[asset.name];
    if (!source) {
      throw new Error(
        `Component asset ${asset.name} has no plan SVG bytes; pass PlanOptions.componentSvgs`,
      );
    }
    const artwork = componentSvg(asset, source);
    const cx = sx(component.centre.x);
    const cy = sy(component.centre.y);
    const width = component.w * scale;
    const height = component.d * scale;
    parts.push(
      `<image class="component-asset" data-asset="${esc(asset.name)}" x="${cx - width / 2}" y="${cy - height / 2}" width="${width}" height="${height}" preserveAspectRatio="none" href="${artwork.dataUri}" transform="rotate(${-component.rotation} ${cx} ${cy})"/>`,
    );
  }

  // Written grid axes.
  for (const [i, x] of model.grid.X.coords.entries()) {
    if (x < minX - 1 || x > maxX + 1) continue;
    parts.push(
      `<line x1="${sx(x)}" y1="${M - 26}" x2="${sx(x)}" y2="${H - M + 26}" stroke="${palette.grid}" stroke-width="0.8" stroke-dasharray="${gridDash(opts)}"/>`,
      `<circle cx="${sx(x)}" cy="${M - 40}" r="11" fill="none" stroke="${palette.grid}" stroke-width="1"/>`,
      `<text x="${sx(x)}" y="${M - 36}" text-anchor="middle" font-size="10" fill="${palette.grid}">${model.grid.X.names[i]!}</text>`,
    );
  }
  for (const [i, y] of model.grid.Y.coords.entries()) {
    if (model.grid.Y.slope) {
      const name = model.grid.Y.names[i]!;
      const xEnd = maxX > minX ? maxX : minX + 1000;
      const ends = axisOnSheet(
        { x: sx(minX), y: sy(yGridAt(model, y, minX)) }, { x: sx(xEnd), y: sy(yGridAt(model, y, xEnd)) },
        W, H, M - 40,
      );
      if (!ends) continue;
      const [a, b] = ends;
      parts.push(
        `<g data-axis="${esc(name)}"><line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="${palette.grid}" stroke-width="0.8" stroke-dasharray="${gridDash(opts)}"/>`,
        `<circle cx="${a.x}" cy="${a.y}" r="11" fill="${palette.paper}" stroke="${palette.grid}" stroke-width="1"/>`,
        `<text x="${a.x}" y="${a.y + 3.5}" text-anchor="middle" font-size="10" fill="${palette.grid}">${esc(name)}</text></g>`,
      );
      continue;
    }
    if (y < minY - 1 || y > maxY + 1) continue;
    parts.push(
      `<line x1="${M - 26}" y1="${sy(y)}" x2="${W - M + 26}" y2="${sy(y)}" stroke="${palette.grid}" stroke-width="0.8" stroke-dasharray="${gridDash(opts)}"/>`,
      `<circle cx="${M - 40}" cy="${sy(y)}" r="11" fill="none" stroke="${palette.grid}" stroke-width="1"/>`,
      `<text x="${M - 40}" y="${sy(y) + 3.5}" text-anchor="middle" font-size="10" fill="${palette.grid}">${model.grid.Y.names[i]!}</text>`,
    );
  }

  for (const name of [...(model.axes?.keys() ?? [])].sort()) {
    const axis = model.axes!.get(name)!;
    const ends = axisOnSheet(
      { x: sx(axis.a.x), y: sy(axis.a.y) }, { x: sx(axis.b.x), y: sy(axis.b.y) }, W, H, M - 42,
    );
    if (!ends) continue;
    const [a, b] = ends;
    // Put the extra bubble on the bottom or right where the Cartesian grid has no labels.
    const score = (p: Pt) => Math.min(W - p.x, H - p.y);
    const label = score(a) < score(b) ? a : b;
    parts.push(
      `<g data-axis="${esc(axis.name)}"><line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="${palette.grid}" stroke-width="0.9" stroke-dasharray="${gridDash(opts)}"/>`,
      `<circle cx="${label.x}" cy="${label.y}" r="11" fill="${palette.paper}" stroke="${palette.grid}" stroke-width="1"/>`,
      `<text x="${label.x}" y="${label.y + 3.5}" text-anchor="middle" font-size="10" fill="${palette.ink}">${esc(axis.name)}</text></g>`,
    );
  }

  // Marks copy Form geometry. This page adds only colour, weight, dash, glyph and wording; another
  // consumer can render the same marks differently.
  if (form.profile || form.storeys) {
    const rails = new Set(form.boundaries.filter(b=>b.air).map(b=>b.ref));
    const windows = new Set(form.openings.filter(o=>o.kind==="window").map(o=>o.ref));
    for(const e of plan.entities) {
      if (!e.polygon) continue;
      const rail = e.of==="boundary" && rails.has(e.ref) && e.class!=="above";
      if (!rail && !(e.of==="opening" && e.class==="cut")) continue;
      const color = windows.has(e.ref) ? palette.grid : palette.ink;
      measure?.contours.push({subject:e.ref,rings:[e.polygon],closed:true});
      parts.push(`<path ${subjectAttrs(e.of,e.ref)} d="${path2d(e.polygon)}" fill="${color}" stroke="${color}" stroke-width="0.45"/>`);
    }
  }
  const segByRef = new Map(form.segs.map((g) => [g.ref, g]));
  // A generic room label over a stair repeats what the treads already say and obscures the arrow.
  // Seed the set from actual stair runs, then follow only vertical boundaries connected to them so
  // ramps, escalators and lift shafts keep their existing labels.
  const stairSpaces = new Set(form.runs.filter((r) => r.device === "stair").map((r) => r.path));
  let grew = true;
  while (grew) {
    grew = false;
    for (const b of model.boundaries) {
      if (b.kind !== "stair" || (!stairSpaces.has(b.a) && !stairSpaces.has(b.b))) continue;
      if (!stairSpaces.has(b.a)) {
        stairSpaces.add(b.a);
        grew = true;
      }
      if (!stairSpaces.has(b.b)) {
        stairSpaces.add(b.b);
        grew = true;
      }
    }
  }
  // A boundary reference may cover several sides of the same space.
  const segments = new Map<Pt[], number>();
  form.boundaries.forEach((b, i) => {
    if (b.level !== level || !b.material || b.material.panels.length < 2) return;
    for (const p of b.material.panels) segments.set(p.footprint, i);
  });
  const painted = faces(marks, (a, b) => {
    if (a.role !== b.role || a.class !== b.class) return false;
    if (a.role === "roof" && a.class === "above")
      return a.ref === b.ref && !!a.polygon && !!b.polygon && !a.lines && !b.lines;
    return a.role === "wall" && (form.storeys ? a.ref === b.ref :
      segments.has(a.polygon!) && segments.get(a.polygon!) === segments.get(b.polygon!));
  }, k => k.polygon!);
  for (const [k, loops] of painted) {
    switch (k.role) {
      // Space faces and subdivision bands are rendered from their full outlines elsewhere. Upper
      // void projections are deliberately placed behind space labels.
      case "space":
      case "space-semi-outdoor":
      case "space-outdoor":
      case "space-void":
      case "void-hatch":
      case "void-above":
        break;
      // An uncounted segment can mark a wall specification change. Only the annotation wording is
      // recovered from the source. `written.boundary` indexes canonical order, never declaration
      // order, so a harmless source reorder cannot move the note to another boundary.
      case "seg": {
        parts.push(fill(k.polygon!, palette.segment));
        const spec = writtenOf(model).segSpec(k.written!.boundary, k.written!.index!);
        const g = segByRef.get(k.ref);
        if (typeof spec === "string" && g) {
          const h = g.segment.horizontal;
          parts.push(
            `<text x="${sx(g.cx) + (h ? 0 : 8)}" y="${sy(g.cy) + (h ? -7 : 3)}" text-anchor="${h ? "middle" : "start"}" font-size="8" fill="${palette.segment}">${esc(spec)}</text>`,
          );
        }
        break;
      }
      // A boundary with no matter remains legible as a light dashed relation.
      case "open":
        for (const g of k.lines ?? []) parts.push(line(g, palette.faint, 1, "6 4"));
        break;
      // A rail stays lighter than a wall, while the endpoint posts keep a short rail from reading
      // as an accidental construction line. The axis itself comes from Form; the circles are a
      // paper convention and add no building geometry.
      case "rail":
        parts.push(`<g class="boundary-rail">`);
        for (const [i, g] of (k.lines ?? []).entries()) {
          parts.push(line(g, palette.ink, 1.1));
          if (i === 0 || !form.storeys)
            parts.push(`<circle class="boundary-rail-post" cx="${sx(g.x1)}" cy="${sy(g.y1)}" r="1.45" fill="${palette.ink}"/>`);
          if (i === k.lines!.length - 1 || !form.storeys)
            parts.push(`<circle class="boundary-rail-post" cx="${sx(g.x2)}" cy="${sy(g.y2)}" r="1.45" fill="${palette.ink}"/>`);
        }
        parts.push(`</g>`);
        break;
      // Only intervals and columns cut by the plane become black bodies. Sill walls lie below the
      // cut; no paper-coloured mask is needed to erase openings.
      case "wall":
        measure?.contours.push({subject:k.ref,rings:loops??[k.polygon!],closed:true});
        if (k.class === "below") {
          parts.push(`<path d="${(loops ?? [k.polygon!]).map(path2d).join(" ")}" fill="${palette.paper}" stroke="${palette.ink}" stroke-width="0.9"/>`);
          break;
        }
        parts.push(`<path d="${(loops??[k.polygon!]).map(path2d).join(" ")}" ${cutStyle(palette.ink)}/>`);
        break;
      case "column":
        parts.push(`<g ${subjectAttrs(k.of, k.ref)}><path d="${path2d(k.polygon!)}" ${cutStyle(palette.ink)}/></g>`);
        break;
      case "roof":
      case "beam":
      case "foundation": {
        const ink = palette.members[k.role];
        const dash = k.class === "above" ? "6 3" : k.class === "footprint" ? "2 3" : "";
        parts.push(`<g ${subjectAttrs(k.of, k.ref)} data-class="${k.class}">`);
        if (k.polygon) {
          const opacity = k.class === "cut" ? 0.55 : k.class === "footprint" ? 0 : 0.08;
          const path = (loops ?? [k.polygon]).map(path2d).join(" ");
          parts.push(`<path d="${path}" fill="${ink}" fill-opacity="${opacity}" stroke="${ink}" stroke-width="1.1"${dash ? ` stroke-dasharray="${dash}"` : ""}/>`);
        }
        for (const g of k.lines ?? []) parts.push(line(g, ink, 1.4));
        parts.push("</g>");
        break;
      }
      // A sliding leaf has no swing trace. Its solid line closes the opening; the thin dashed
      // continuation says which way it retracts without turning the opening into a box.
      case "slide-panel":
        parts.push(`<g class="opening-slide-panel">`);
        for (const g of k.lines ?? []) parts.push(line(g, palette.ink, 1.2));
        parts.push(`</g>`);
        break;
      case "slide-centre":
        parts.push(`<g class="opening-slide-centre">`);
        for (const g of k.lines ?? []) parts.push(line(g, palette.ink, 0.7));
        parts.push(`</g>`);
        break;
      case "slide-tail":
        parts.push(`<g class="opening-slide-guide">`);
        for (const g of k.lines ?? []) parts.push(line(g, palette.ink, 0.65, "5 3"));
        parts.push(`</g>`);
        break;
      case "auto-direction":
        parts.push(`<g class="opening-auto-direction">`);
        for (const g of k.lines ?? []) parts.push(line(g, palette.ink, 0.65));
        parts.push(`</g>`);
        break;
      case "entrance":
        parts.push(`<g class="opening-entrance">`);
        for (const g of k.lines ?? []) parts.push(line(g, palette.ink, 0.75));
        parts.push(`</g>`);
        break;
      case "gate-post":
        parts.push(`<g class="opening-gate-post">`);
        for (const g of k.lines ?? []) parts.push(line(g, palette.ink, 2));
        parts.push(`</g>`);
        break;
      case "rolling-shutter":
        parts.push(`<g class="opening-rolling-shutter">`);
        for (const g of k.lines ?? []) {
          parts.push(line(g, palette.ink, 1));
          parts.push(
            `<rect x="${sx(g.x1) - 1.5}" y="${sy(g.y1) - 1.5}" width="3" height="3" fill="${palette.ink}"/>`,
            `<rect x="${sx(g.x2) - 1.5}" y="${sy(g.y2) - 1.5}" width="3" height="3" fill="${palette.ink}"/>`,
          );
        }
        parts.push(`</g>`);
        break;
      case "overhead-door":
        parts.push(`<g class="opening-overhead-door">`);
        for (const g of k.lines ?? []) parts.push(line(g, palette.ink, 1.1, "2 1"));
        parts.push(`</g>`);
        break;
      case "door-leaf":
        for (const g of k.lines ?? []) parts.push(line(g, palette.ink, 1.1));
        break;
      case "window-leaf":
        parts.push(`<g class="opening-window-leaf">`);
        for (const g of k.lines ?? []) parts.push(line(g, palette.ink, 0.8));
        parts.push(`</g>`);
        break;
      case "door-arc":
      case "window-arc": {
        const a = k.arc!;
        const r = a.r * scale;
        // World counter-clockwise becomes clockwise after the SVG y-axis is inverted.
        const sweep = a.ccw ? 0 : 1;
        const window = k.role === "window-arc";
        parts.push(
          `<path class="${window ? "opening-window-arc" : "opening-door-arc"}" d="M ${sx(a.from.x)} ${sy(a.from.y)} A ${r} ${r} 0 0 ${sweep} ${sx(a.to.x)} ${sy(a.to.y)}" fill="none" stroke="${palette.ink}" stroke-width="${window ? 0.55 : 0.7}"/>`,
        );
        break;
      }
      case "window": {
        const cut = k.class === "cut";
        const stroke = cut ? palette.ink : palette.faint;
        const dash = cut ? "" : "5 3";
        parts.push(`<g class="opening-window">`);
        if (k.polygon && k.polygon.length >= 4) {
          const p = k.polygon;
          measure?.contours.push({subject:k.ref,rings:[[p[0]!,p[1]!],[p[3]!,p[2]!]],closed:false});
          // A window continues the two faces of the wall as unfilled lines. Closing this path
          // would add jamb caps and turn the window back into a boxed door opening.
          parts.push(
            `<path d="M ${sx(p[0]!.x)} ${sy(p[0]!.y)} L ${sx(p[1]!.x)} ${sy(p[1]!.y)} M ${sx(p[3]!.x)} ${sy(p[3]!.y)} L ${sx(p[2]!.x)} ${sy(p[2]!.y)}" fill="none" stroke="${stroke}" stroke-width="0.8"${dash ? ` stroke-dasharray="${dash}"` : ""}/>`,
          );
        } else {
          for (const g of k.lines ?? []) parts.push(line(g, stroke, 0.55, dash));
        }
        parts.push(`</g>`);
        break;
      }
      case "window-sash":
        parts.push(`<g class="opening-window-sash">`);
        for (const g of k.lines ?? []) parts.push(line(g, palette.ink, 0.7));
        parts.push(`</g>`);
        break;
      case "window-fixed":
        parts.push(`<g class="opening-window-fixed">`);
        for (const g of k.lines ?? []) parts.push(line(g, palette.ink, 0.65));
        parts.push(`</g>`);
        break;
      case "curtain-wall-mullion":
        parts.push(`<g class="opening-curtain-wall-mullion">`);
        for (const g of k.lines ?? []) parts.push(line(g, palette.ink, 0.55));
        parts.push(`</g>`);
        break;
      case "window-sash-centre":
        parts.push(`<g class="opening-window-sash-centre">`);
        for (const g of k.lines ?? []) parts.push(line(g, palette.ink, 0.55));
        parts.push(`</g>`);
        break;
      case "run-outline":
        for (const g of k.lines ?? []) parts.push(line(g, palette.ink, 1.1));
        break;
      case "run-tread":
        for (const g of k.lines ?? []) parts.push(line(g, palette.ink, 0.7));
        break;
      case "run-break":
        for (const g of k.lines ?? []) parts.push(...breakMark(g, line, palette.ink));
        break;
      case "run-arrow":
        parts.push(...arrow(k, line, sx, sy, palette));
        break;
      // Wording and rounding begin here; the mark carries only unrounded facts.
      case "run-note": {
        const n = k.note;
        if (!n || n.of === "direction" || n.of === "stair") break;
        const text = `${n.lanes > 1 ? `${n.lanes} ${t("units")} ` : ""}${t("slope")} ${slopeText(n.slope)}`;
        parts.push(
          `<text class="run-note" x="${sx(k.at!.x)}" y="${sy(k.at!.y) + 42}" text-anchor="middle" font-size="8" fill="${palette.label}" stroke="${palette.paper}" stroke-width="3" paint-order="stroke">${esc(text)}</text>`,
        );
        break;
      }
    }
  }

  for (const [i, r] of (plan.replacements ?? []).entries()) {
    const id = "jamb-" + i;
    parts.push(
      r.fullPaths ? "" : `<defs><clipPath id="${id}"><path d="${r.clip.map(path2d).join(" ")}"/></clipPath></defs>`,
      `<g ${subjectAttrs(r.joint?"joint":"opening", r.ref)} data-detail="${esc(r.detail)}"${r.fullPaths ? "" : ` clip-path="url(#${id})"`} stroke="${palette.ink}" stroke-linejoin="round">`,
    );
    for (const s of r.paths) {
      const part = s.kind === "part";
      measure?.contours.push({subject:r.ref+" "+s.id,rings:[s.points],closed:part});
      const path = s.points.map((p, j) => (j ? "L" : "M") + sx(p.x) + " " + sy(p.y)).join(" ") + (part ? "Z" : "");
      parts.push(
        `<path ${subjectAttrs(s.kind, s.id)} data-material="${esc(s.material).replace(/"/g, "&quot;")}" fill="${part ? palette.room : "none"}" stroke-width="${part ? 0.86 : 0.58}" d="${path}"/>`,
      );
    }
    parts.push("</g>");
  }

  const labels:Box[]=[];
  const anchors = opts.openingTags && opts.openingTags!=="none"
    ? tagAnchors(model,base,level,opts.openingTags,sx,sy,crop) : [];
  // Prefer the centre, then check the entire label against the room.
  for (const s of rooms) {
    if (stairSpaces.has(s.path)) continue;
    const space = model.spaces.get(s.path)!;
    const poly = [...s.outline].sort((a, b) => polyArea(b) - polyArea(a))[0]!;
    const r = polyBounds(form.storeys || form.profile ? s.outline.flat() : poly);
    let cx = sx((r.x1 + r.x2) / 2);
    let cy = sy((r.y1 + r.y2) / 2);
    const areaLabel = s.areaM2 == null ? "" : roundAreaM2(s.areaM2).toFixed(2);
    const sub =
      s.void
        ? t("void")
        : opts.language==="ja" ? `${areaLabel} m²${s.semiOutdoor ? " · "+t("semi-outdoor") : ""}`
        : `${s.type ? `${esc(s.type)} · ` : ""}${form.storeys || form.profile ? areaLabel : s.areaM2} m2${s.semiOutdoor ? " · semi-outdoor" : ""}`;
    const halo = opts.language==="ja" ? ` paint-order="stroke" stroke="${palette.room}" stroke-width="2.5"` : "";
    let roomWidth = Math.max(24,(r.x2-r.x1)*scale-10);
    for (const {positions} of anchors) for (const p of positions)
      if (p.y>=cy-22 && p.y<=cy+33)
        roomWidth=Math.min(roomWidth,Math.max(24,2*Math.abs(p.x-cx)-12));
    const width=Math.min(roomWidth,Math.max(textWidth(displayName(space),14),textWidth(sub,10),opts.language==="ja"?0:textWidth(s.path,8.5)));
    const height=opts.language==="ja"?35:49;
    const bounds=(x:number,y:number)=>({x:x-width/2,y:y-19,width,height});
    const world=(x:number,y:number)=>({x:minX+(x-M)/scale,y:maxY-(y-M)/scale});
    let fallback:Pt|undefined;
    search: for(const f of [.5,.25,.75,.1,.9]) for(const g of [.5,.25,.75,.1,.9]) {
      const x=sx(r.x1+(r.x2-r.x1)*f),y=sy(r.y1+(r.y2-r.y1)*g);
      const box=bounds(x,y), anchor=world(x,y);
      if(labels.some(b=>overlaps(b,box)) || !s.outline.some(ring=>pointIn(anchor,ring)))continue;
      // If a narrow room admits no complete box, retain its first clear anchor.
      fallback??={x,y};
      const left=box.x,right=left+width,top=box.y,bottom=top+height;
      if(!subtract([world(left,bottom),world(right,bottom),world(right,top),world(left,top)],s.outline).length) {
        fallback={x,y};
        break search;
      }
    }
    if(fallback)({x:cx,y:cy}=fallback);
    labels.push(bounds(cx,cy));
    const fit = (s:string,n:number) => textWidth(s,n)>roomWidth
      ? ` textLength="${roomWidth}" lengthAdjust="spacingAndGlyphs"` : "";
    parts.push(
      `<text x="${cx}" y="${cy - 4}"${fit(displayName(space),14)}${halo} text-anchor="middle" font-size="14" fill="${palette.ink}">${esc(displayName(space))}</text>`,
      `<text x="${cx}" y="${cy + 13}"${fit(sub,10)}${halo} text-anchor="middle" font-size="10" fill="${palette.label}">${sub}</text>`,
      opts.language==="ja" ? "" : `<text x="${cx}" y="${cy + 27}"${fit(s.path,8.5)} text-anchor="middle" font-size="8.5" fill="${palette.faint}">${esc(s.path)}</text>`,
    );
  }

  // Projection from above the cut, including an upper void, drawn after space labels.
  for (const k of marks) {
    if (k.role !== "void-above") continue;
    parts.push(
      `<path d="${path2d(k.polygon!)}" fill="none" stroke="${palette.faint}" stroke-width="0.8" stroke-dasharray="6 4"/>`,
      `<text x="${sx(k.at!.x)}" y="${sy(k.at!.y) + 40}" text-anchor="middle" font-size="9" fill="${palette.faint}">${t("void above")}</text>`,
    );
  }

  // North arrow (ADR-0057): drawn only when azimuth is written. It is presentation rather than
  // shape, so it is placed directly in sheet coordinates instead of entering Form. The picture
  // exposes a reversed bearing, a complementary angle or copied magnetic north.
  //
  // On screen model +Y is up and +X is right; true azimuth remains clockwise from +Y.
  if (model.azimuth) {
    const rad = (model.azimuth.deg * Math.PI) / 180;
    const nx = Math.sin(rad);
    const ny = -Math.cos(rad);
    const cx = W - M / 2 + rowMargin(opts); // centre of the right margin, separated from the grid bubbles
    const cy = M / 2;
    const R = 21;
    const px = -ny; // perpendicular direction for the arrowhead base
    const py = nx;
    const r2 = (n: number): string => String(Math.round(n * 100) / 100);
    const head = [
      [cx + nx * R, cy + ny * R],
      [cx + nx * R * 0.42 + px * 4.6, cy + ny * R * 0.42 + py * 4.6],
      [cx + nx * R * 0.42 - px * 4.6, cy + ny * R * 0.42 - py * 4.6],
    ]
      .map(([x, y]) => `${r2(x!)},${r2(y!)}`)
      .join(" ");
    parts.push(
      `<g class="north-arrow">`,
      `<line x1="${r2(cx - nx * R * 0.8)}" y1="${r2(cy - ny * R * 0.8)}" x2="${r2(cx + nx * R)}" y2="${r2(cy + ny * R)}" stroke="${palette.ink}" stroke-width="1"/>`,
      `<polygon points="${head}" fill="${palette.ink}"/>`,
      `<text x="${r2(cx + nx * (R + 10))}" y="${r2(cy + ny * (R + 10) + 3.4)}" text-anchor="middle" font-size="9" fill="${palette.ink}">N</text>`,
      `</g>`,
    );
  }

  if (anchors.length) {
    let clip:Box|undefined;
    if(crop) {
      const [l,b,r,t]=crop.split(",").map(Number) as [number,number,number,number];
      clip={x:sx(l),y:sy(t),width:sx(r)-sx(l),height:sy(b)-sy(t)};
    }
    parts.push(...planTags(anchors,base,level,sx,sy,W,H,labels,palette,clip));
  }

  if (rowMargin(opts)) {
    const xs=model.grid.X.coords.filter(x=>x>=minX-1 && x<=maxX+1);
    const ys=model.grid.Y.coords.map(c=>yGridAt(model,c,maxX)).filter(y=>y>=minY-1 && y<=maxY+1);
    measure?.axes.push(xs,ys);
    parts.push(dimensionRows(opts,palette,xs,sx,H-M+58),dimensionRows(opts,palette,ys,sy,W-M+58,true));
  }
  // Sheet title.
  const title = `${model.name ?? t("Untitled")} — ${level} ${t(model.mode === "spatial" ? "spatial plan" : "plan")}`;
  if (model.mode === "spatial") parts.push(`<text x="${M - 62}" y="${H - 38}" font-size="9" fill="${palette.faint}">${t("Dashed: unresolved boundary")}</text>`);
  parts.push(`<text x="${M - 62}" y="${H - 18}" font-size="12" fill="${palette.ink}">${esc(title)}</text>`);

  parts.push("</svg>");
  return {
    svg: parts.join("\n") + "\n",
    width: W,
    height: H,
    labelBounds: labels,
    modelToSheet: [scale, 0, 0, -scale, sx(0), sy(0)],
  };
}

type Line = (
  g: { x1: number; y1: number; x2: number; y2: number },
  stroke: string,
  w: number,
  dash?: string,
) => string;

/**
 * Form supplies the segment crossing the flight. The renderer scales the supplied 10 by 40 break
 * glyph to that width and rotates it 30 degrees as a paper convention.
 */
function breakMark(g: { x1: number; y1: number; x2: number; y2: number }, line: Line, ink: string): string[] {
  const glyph = ARCHITECTURAL_PLAN_CONVENTION.stairs.breakGlyph;
  const dx = g.x2 - g.x1;
  const dy = g.y2 - g.y1;
  const width = Math.hypot(dx, dy) || 1;
  const ax = dx / width;
  const ay = dy / width;
  const tx = dy / width;
  const ty = -dx / width;
  const cx = (g.x1 + g.x2) / 2;
  const cy = (g.y1 + g.y2) / 2;
  const angle = glyph.angleDegrees * Math.PI / 180;
  const longX = ax * Math.cos(angle) + tx * Math.sin(angle);
  const longY = ay * Math.cos(angle) + ty * Math.sin(angle);
  const crossX = -ax * Math.sin(angle) + tx * Math.cos(angle);
  const crossY = -ay * Math.sin(angle) + ty * Math.cos(angle);
  const scale = width / (glyph.height * Math.cos(angle));
  const point = (x: number, y: number) => ({
    x: cx + (longX * y + crossX * x) * scale,
    y: cy + (longY * y + crossY * x) * scale,
  });
  const halfHeight = glyph.height / 2;
  // Exact geometry of the convention's break glyph, centred and rotated on the flight.
  const paths = [
    [point(0, -halfHeight), point(0, -glyph.notch), point(-glyph.notch, -glyph.notch), point(0, 0)],
    [point(0, 0), point(glyph.notch, glyph.notch), point(0, glyph.notch), point(0, halfHeight)],
  ];
  return [
    `<g class="run-break-zigzag">`,
    ...paths.flatMap((points) =>
      points.slice(0, -1).map((p, i) =>
        line({ x1: p.x, y1: p.y, x2: points[i + 1]!.x, y2: points[i + 1]!.y }, ink, 1.35),
      ),
    ),
    `</g>`,
  ];
}

/** A light, open direction arrow. Its line already points where the presentation mark intends. */
function arrow(
  k: Mark,
  line: Line,
  sx: (x: number) => number,
  sy: (y: number) => number,
  palette: SheetPalette,
): string[] {
  const lines = k.lines ?? [];
  const first = lines[0];
  const g = lines[lines.length - 1];
  if (!first || !g) return [];
  // The head is paper-sized, not a dimension of the building. Keeping it in SVG coordinates
  // makes the same stair legible on a compact house and a large floor plate.
  const screenLen = Math.hypot(sx(g.x2) - sx(g.x1), sy(g.y2) - sy(g.y1)) || 1;
  const vx = (sx(g.x2) - sx(g.x1)) / screenLen;
  const vy = (sy(g.y2) - sy(g.y1)) / screenLen;
  const px = -vy;
  const py = vx;
  const head = ARCHITECTURAL_PLAN_CONVENTION.stairs.arrowHead;
  const tip = { x: sx(g.x2), y: sy(g.y2) };
  const back = { x: tip.x - vx * head.length, y: tip.y - vy * head.length };
  return [
    `<g class="run-direction-arrow">`,
    ...lines.map((segment) => line(segment, palette.ink, 0.8)),
    ...(k.class === "below"
      ? []
      : [`<circle class="run-direction-arrow-start" cx="${sx(first.x1)}" cy="${sy(first.y1)}" r="${head.startRadius}" fill="${palette.paper}" stroke="${palette.ink}" stroke-width="0.8"/>`]),
    `<path class="run-direction-arrow-head" d="M ${back.x + px * head.halfWidth} ${back.y + py * head.halfWidth} L ${tip.x} ${tip.y} L ${back.x - px * head.halfWidth} ${back.y - py * head.halfWidth}" fill="none" stroke="${palette.ink}" stroke-width="0.8" stroke-linecap="round" stroke-linejoin="round"/>`,
    `</g>`,
  ];
}

function polyArea(poly: Pt[]): number {
  let s = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!;
    const b = poly[(i + 1) % poly.length]!;
    s += a.x * b.y - b.x * a.y;
  }
  return Math.abs(s / 2);
}
