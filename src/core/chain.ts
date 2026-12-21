import { SourceError, type Pt } from "./model.js";
import { CROSS_EPS } from "./tolerance.js";

export type Step<P> =
  { kind: "line"; end: P } | { kind: "arc"; via: P; end: P } | { kind: "cubic"; c1: P; c2: P; end: P };
export type Chain<P> = { start: P; steps: Step<P>[] };

// Parents provide the coordinate domain. Only the operator determines arity.
export function readChain<P>(tokens: string[], line: number, point: (token: string) => P): Chain<P> {
  let i = 0;
  const take = (): P => {
    const token = tokens[i++];
    if (!token || token === "arc" || token === "cubic")
      throw new SourceError(line, "Expected a path point at position " + i);
    return point(token);
  };
  const start = take(),
    steps: Step<P>[] = [];
  while (i < tokens.length) {
    switch (tokens[i]) {
      case "arc":
        i++;
        steps.push({ kind: "arc", via: take(), end: take() });
        break;
      case "cubic":
        i++;
        steps.push({ kind: "cubic", c1: take(), c2: take(), end: take() });
        break;
      default:
        steps.push({ kind: "line", end: take() });
    }
  }
  if (!steps.length) throw new SourceError(line, "A path needs at least one segment");
  return { start, steps };
}

export function arc(start: Pt, via: Pt, end: Pt, line: number, file?: string) {
  // Circumcentre relative to start avoids squaring absolute building coordinates.
  const ax = via.x - start.x,
    ay = via.y - start.y;
  const bx = end.x - start.x,
    by = end.y - start.y;
  const cross = ax * by - ay * bx;
  if (Math.abs(cross) <= CROSS_EPS) throw new SourceError(line, "An arc needs three distinct non-collinear points", file);
  const a2 = ax * ax + ay * ay,
    b2 = bx * bx + by * by;
  const x = (by * a2 - ay * b2) / (2 * cross);
  const y = (ax * b2 - bx * a2) / (2 * cross);
  const center = { x: start.x + x, y: start.y + y };
  const radius = Math.hypot(x, y);
  if (![center.x, center.y, radius].every(Number.isFinite)) throw new SourceError(line, "Invalid arc extent", file);
  // An acute inscribed angle subtends the major arc between start and end.
  return { kind: "arc" as const, via, end, center, radius, large: a2 > ax * bx + ay * by, ccw: cross > 0 };
}
