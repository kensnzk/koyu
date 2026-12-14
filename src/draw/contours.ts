import type { Pt } from "../core/model.js";
import { onEdge, signedArea } from "../core/poly.js";
// Only absorb projection roundoff. A visible gap must survive at any sheet scale.
const COINCIDENT_MM = 1e-9;

/** Trace the perimeter of a partition. Opposite edges cancel. Point contacts
 * stay separate and the winding of a hole opposes its surrounding face. */
export function contours(pieces: Pt[][]): Pt[][] | undefined {
  if (pieces.length < 2) return;
  const points: Pt[] = [];
  const rings = pieces.map(poly => {
    const ids = poly.map(p => {
      const i = points.findIndex(q =>
        Math.abs(p.x - q.x) < COINCIDENT_MM && Math.abs(p.y - q.y) < COINCIDENT_MM &&
        (p.x === q.x || p.y === q.y || Math.hypot(p.x - q.x, p.y - q.y) < COINCIDENT_MM));
      return i < 0 ? points.push(p) - 1 : i;
    });
    return signedArea(poly) < 0 ? ids.reverse() : ids;
  });

  // A short edge can meet only part of a long edge, as at a window jamb.
  const start: number[] = [];
  const next: number[] = [];
  for (const ring of rings) {
    const first = start.length;
    ring.forEach((id, i) => {
      const a = points[id]!, b = points[ring[(i + 1) % ring.length]!]!;
      if (a === b) return;
      const edge = [a, b];
      const left = Math.min(a.x, b.x) - COINCIDENT_MM, right = Math.max(a.x, b.x) + COINCIDENT_MM;
      const low = Math.min(a.y, b.y) - COINCIDENT_MM, high = Math.max(a.y, b.y) + COINCIDENT_MM;
      const distance = (p: Pt) => Math.hypot(p.x - a.x, p.y - a.y);
      const inner: number[] = [];
      points.forEach((p, j) => {
        if (p === a || p === b || p.x < left || p.x > right || p.y < low || p.y > high) return;
        if (onEdge(p, edge, COINCIDENT_MM)) inner.push(j);
      });
      start.push(id, ...inner.sort((j, k) => distance(points[j]!) - distance(points[k]!)));
    });
    for (let i = first; i < start.length; i++) next[i] = i + 1 === start.length ? first : i + 1;
  }

  // Pair shared edges so tracing can cross to the neighbouring piece.
  const edges = new Map<string, number>();
  const twin = new Map<number, number>();
  for (const [i, a] of start.entries()) {
    const b = start[next[i]!]!;
    const reverse = edges.get(`${b},${a}`);
    if (reverse === undefined) edges.set(`${a},${b}`, i);
    else {
      edges.delete(`${b},${a}`);
      twin.set(reverse, i);
      twin.set(i, reverse);
    }
  }
  if (!twin.size) return;
  const seen = new Set<number>();
  const loops: Pt[][] = [];
  for (let i = 0; i < start.length; i++) {
    if (seen.has(i) || twin.has(i)) continue;
    const loop: Pt[] = [];
    let j = i;
    do {
      seen.add(j);
      loop.push(points[start[j]!]!);
      j = next[j]!;
      while (twin.has(j)) j = next[twin.get(j)!]!;
    } while (j !== i);
    loops.push(loop);
  }
  return loops;
}

/** Join adjacent pieces in paint order without moving a face past another subject. */
export function* faces<T>(
  items: T[], same: (a: T, b: T) => boolean, polygon: (item: T) => Pt[],
): Generator<[T, Pt[][]?]> {
  for (let i = 0; i < items.length;) {
    const start = i;
    const first = items[i++]!;
    while (i < items.length && same(first, items[i]!)) i++;
    if (i > start + 1) {
      const loops = contours(items.slice(start, i).map(polygon));
      if (loops) {
        yield [first, loops];
        continue;
      }
    }
    for (let j = start; j < i; j++) yield [items[j]!];
  }
}
