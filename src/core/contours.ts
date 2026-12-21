import type { Pt } from "./model.js";
import { onEdge, signedArea } from "./poly.js";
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

  // Opposing edges are internal to the partition.
  const edges = new Map<string, number>();
  const joined = new Set<number>();
  for (const [i, a] of start.entries()) {
    const b = start[next[i]!]!;
    const reverse = edges.get(`${b},${a}`);
    if (reverse !== undefined) {
      joined.add(i);
      joined.add(reverse);
      edges.delete(`${b},${a}`);
    }
    else edges.set(`${a},${b}`, i);
  }
  if (!joined.size) return;
  const border = new ContourEdges();
  for (const [i, a] of start.entries()) {
    if (!joined.has(i)) border.add(points[a]!, points[start[next[i]!]!]!);
  }
  return border.loops();
}

type Vertex = { point: Pt; exits: Vertex[] };

/** Trace a directed boundary with material on the left. Accept edges from
 * either a disjoint partition or a sweep over the visible parts of faces. */
export class ContourEdges {
  private readonly vertices = new Map<string, Vertex>();

  private vertex(point: Pt): Vertex {
    const key = point.x + "," + point.y;
    let v = this.vertices.get(key);
    if (!v) this.vertices.set(key, v = { point, exits: [] });
    return v;
  }

  add(a: Pt, b: Pt) {
    if (a.x !== b.x || a.y !== b.y) this.vertex(a).exits.push(this.vertex(b));
  }

  loops(): Pt[][] {
    const loops: Pt[][] = [];
    for (const start of this.vertices.values()) while (start.exits.length) {
      const path: Vertex[] = [];
      const index = new Map<Vertex, number>();
      let v = start;
      for (;;) {
        const seen = index.get(v);
        if (seen !== undefined) {
          // A hole can touch another ring at a single vertex. Close it
          // separately before continuing around the rest of the perimeter.
          const closed = path.splice(seen);
          const ring = closed.map(q => q.point);
          if (ring.length >= 3 && signedArea(ring) !== 0) loops.push(ring);
          if (!path.length) break;
          for (const q of closed) index.delete(q);
        }
        const previous = path.at(-1);
        index.set(v, path.length);
        path.push(v);
        const out = v.exits;
        if (!out.length) throw new Error("Unclosed contour");
        if (out.length === 1 || !previous) {
          v = out.pop()!;
          continue;
        }
        // At a point contact take the leftmost exit to stay on the
        // component that supplied the entering edge.
        const a = previous.point, b = v.point;
        const dx = b.x - a.x, dy = b.y - a.y;
        let best = -Infinity, choice = 0;
        for (let i = 0; i < out.length; i++) {
          const c = out[i]!.point, x = c.x - b.x, y = c.y - b.y;
          const turn = Math.atan2(dx * y - dy * x, dx * x + dy * y);
          if (turn > best) { best = turn; choice = i; }
        }
        v = out.splice(choice, 1)[0]!;
      }
    }
    return loops;
  }
}
