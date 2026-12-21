import { gridPoint, SourceError, type Pt, type Model, type Curve } from "./model.js";

const number = /^[-+]?(?:\d+(?:\.\d+)?|\.\d+)$/;

// Each grid-to-grid chord owns the local coordinates of its handles and interior knots.
export function localPair(token: string, line: number): Pt {
  const v = token.split(",");
  if (v.length !== 2 || v.some((n) => !number.test(n) || !Number.isFinite(+n)))
    throw new SourceError(line, "Expected local coordinates u,v in mm: " + token);
  return { x: +v[0]!, y: +v[1]! };
}
// Station names can start with digits. Only a pair of numbers is local.
export function isLocal(token: string): boolean {
  const [u, v, extra] = token.split(",");
  return !!u && !!v && extra === undefined && number.test(u) && number.test(v);
}
/** Group numeric knots with the grid chord that supplies their local basis. */
export function chords(curve: Curve): Curve[] {
  const result: Curve[] = [];
  let start = curve.start, from = 0;
  for (const [i, step] of curve.steps.entries()) {
    if (i + 1 < curve.steps.length && isLocal(step.end)) continue;
    result.push({ ...curve, start, steps: curve.steps.slice(from, i + 1) });
    from = i + 1;
    start = step.end;
  }
  return result;
}

export function resolveSpans(m: Model, curve: Curve) {
  const line = curve.line,
    anchor = (ref: string) => gridPoint(m, ref, line);
  const groups: ([Pt, Pt, Pt, Pt] | [Pt, Pt, Pt])[] = [];
  for (const chord of chords(curve)) {
    const start = anchor(chord.start),
      end = anchor(chord.steps.at(-1)!.end),
      dx = end.x - start.x,
      dy = end.y - start.y,
      l = Math.hypot(dx, dy);
    if (l < 1e-6) throw new SourceError(line, "Curve chord has coincident endpoints");
    function world(token: string) {
      const { x: u, y: v } = localPair(token, line);
      return { x: start.x + (dx * u - dy * v) / l, y: start.y + (dy * u + dx * v) / l };
    }
    let last = start;
    for (const [j, r] of chord.steps.entries()) {
      const next = j === chord.steps.length - 1 ? end : world(r.end);
      const at = (t: number) => ({ x: last.x + t * (next.x - last.x), y: last.y + t * (next.y - last.y) });
      groups.push(r.kind === "arc" ? [last, isLocal(r.via) ? world(r.via) : anchor(r.via),next] :
        r.kind === "line" ? [last, at(1 / 3), at(2 / 3), next] : [last, world(r.c1), world(r.c2), next]);
      last = next;
    }
  }
  return groups;
}
