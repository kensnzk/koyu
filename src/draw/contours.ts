import type { Pt } from "../core/model.js";
import { onEdge, signedArea } from "../core/poly.js";
import { PARALLEL_EPS } from "../core/tolerance.js";

/** Trace the perimeter of a partition. Opposite edges cancel. Point contacts
 * stay separate and the winding of a hole opposes its surrounding face. */
export function contours(pieces: Pt[][]): Pt[][] {
  if (pieces.length < 2) return pieces;
  const points: Pt[] = [];
  const rings = pieces.map(poly => {
    const ids = poly.map(p => {
      const i = points.findIndex(q => Math.hypot(p.x - q.x, p.y - q.y) < PARALLEL_EPS);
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
      const distance = (p: Pt) => Math.hypot(p.x - a.x, p.y - a.y);
      const inner: number[] = [];
      points.forEach((p, j) => {
        if (p !== a && p !== b && onEdge(p, edge, PARALLEL_EPS)) inner.push(j);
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
  if (!twin.size) return pieces;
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
): Generator<[T, Pt[][]]> {
  for (let i = 0; i < items.length;) {
    const first = items[i++]!;
    if (i === items.length || !same(first, items[i]!)) {
      yield [first, [polygon(first)]];
      continue;
    }
    const pieces = [polygon(first)];
    while (i < items.length && same(first, items[i]!)) pieces.push(polygon(items[i++]!));
    const loops = contours(pieces);
    if (loops !== pieces) yield [first, loops];
    else for (const [j, piece] of pieces.entries()) yield [items[i - pieces.length + j]!, [piece]];
  }
}
