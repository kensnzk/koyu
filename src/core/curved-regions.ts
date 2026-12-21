// Boundary selection and placement still need the straight chord. Measurements
// need the perimeter at the storey datum, before jambs add sampling stations.
import { areaOf } from "./poly.js";
import { boundarySegments } from "./graph.js";
import {
  canonicalBoundaryOrder, hasRegion, isOutside, regionOf, SourceError,
  type Curve, type Model, type Space,
} from "./model.js";
import { perimeter, roomStrips, type RunEdge } from "./profiles.js";
import { spline, spanOn, type Spline } from "./spline.js";

function unresolved(model: Model, issue: SourceError): void {
  model.curveIssue = issue;
  // A failed pass may leave later runs unvisited. Never measure those as chords.
  for (const b of model.boundaries) {
    if (!b.route) continue;
    for (const path of [b.a, b.b]) {
      const s = model.spaces.get(path);
      if (s && !isOutside(s) && !s.curvedRegion) s.curveIssue = issue;
    }
  }
}

export function deriveCurvedRegions(model: Model): void {
  if (!model.boundaries.some(b => b.route)) return;
  const curves = new Map<Curve, Spline>();
  const edges = new Map<Space, RunEdge[]>();
  for (const b of canonicalBoundaryOrder(model)) {
    if (!b.route) continue;
    const route = typeof b.route === "string" ? model.paths!.find(p => p.path === b.route)! : b.route;
    try {
      const curve = curves.get(route) ?? spline(model, route);
      curves.set(route, curve);
      for (const { x1, y1, x2, y2 } of boundarySegments(model, b)) {
        const a = { x:x1, y:y1 }, z = { x:x2, y:y2 };
        const span = spanOn(curve, a, z);
        const inner = span.stations.sort((x,y) => x-y).map(d => {
          const { x, y } = span.byDistance(d);
          return { x, y };
        });
        const edge = { line:[a, ...inner, z], extra:span.extra };
        for (const path of [b.a, b.b]) {
          const space = model.spaces.get(path);
          if (!space || !hasRegion(space) || isOutside(space)) continue;
          const list = edges.get(space) ?? [];
          list.push(edge);
          edges.set(space, list);
        }
      }
    } catch (error) {
      // Preserve the location and diagnostic phase of a failed geometric check.
      if (!(error instanceof SourceError) && !(error instanceof Error && error.constructor === Error)) throw error;
      return unresolved(model, new SourceError(route.line, error instanceof SourceError ? error.raw : error.message, route.file));
    }
  }
  for (const [space, runs] of edges) {
    try {
      const { outlines, measured, projected } = perimeter(regionOf(space), runs);
      const pieces = [...roomStrips(model, space, outlines)];
      if (Math.abs(areaOf(pieces) - projected) > 1) throw Error("Inconsistent curved room contours");
      space.curvedRegion = { outline: outlines[0]!, ...(outlines.length > 1 ? { rings: outlines } : {}),
        pieces, areaM2: measured / 1e6 };
    } catch (error) {
      if (!(error instanceof Error && error.constructor === Error)) throw error;
      return unresolved(model, new SourceError(space.line, error.message, space.file));
    }
  }
}
