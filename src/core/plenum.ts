import { type Pt } from "./model.js";
import { gradient, clipHalf, splitByConvex } from "./poly.js";

type Floor = { ring: Pt[]; datum: number; underside: number | number[] };
type Face = { poly: Pt[]; cap?: Pt[]; bottom: number[]; top: number[] };

// Separate cells at all changes of slope, including where a sloping
// board meets the slab underside. A drop can lose plenum, never board.
export function plane(poly: Pt[], z: number[]) {
  const origin = poly[0]!;
  const n = gradient(poly, z);
  if (!n) throw Error("Degenerate ceiling panel");
  const at = (p: Pt) => z[0]! + (p.x - origin.x) * n.x + (p.y - origin.y) * n.y;
  function split(points: Pt[], h = 0) {
    if (points.every(p => at(p) <= h + 1e-7) || points.every(p => at(p) >= h - 1e-7)) return [points];
    const d = (h - z[0]!) / (n!.x ** 2 + n!.y ** 2);
    const p = { x: origin.x + n!.x * d, y: origin.y + n!.y * d };
    const q = { x: p.x - n!.y, y: p.y + n!.x };
    return [true, false].map(side => clipHalf(points, p, q, side, 1e-7)).filter(r => r.length);
  }
  return { at, split };
}

export function limitPlenum(face: Face, datum: number, thickness: number, floors: Floor[]): Face[] {
  const active = floors.filter(f => f.datum > datum && Math.max(...face.top) >
    (typeof f.underside === "number" ? f.underside : Math.min(...f.underside)));
  if (!active.length || face.top.every((z, i) => z <= face.bottom[i]! + thickness + 1e-7)) return [face];
  const low = plane(face.poly, face.bottom), high = plane(face.poly, face.top);
  const cap = face.cap ?? face.poly;
  const motion = (key: "x" | "y") => plane(face.poly, cap.map((p,i) =>
    (p[key] - face.poly[i]![key]) / (face.top[i]! - face.bottom[i]!))).at;
  const x = motion("x"), y = motion("y");
  type Limit = (p: Pt) => number;
  const cross = (r: Pt[], a: Limit, b: Limit, extra = 0) =>
    plane(r, r.map(p => a(p) + extra - b(p))).split(r);
  let pieces: { ring: Pt[]; limit?: Limit }[] = [{ ring: face.poly }];
  for (const { ring, underside } of active) {
    const next = typeof underside === "number" ? () => underside : plane(ring, underside).at;
    pieces = pieces.flatMap(piece => {
      const prev = piece.limit;
      if (piece.ring.every(p => high.at(p) <= next(p)) ||
          (prev && piece.ring.every(p => prev(p) <= next(p)))) return [piece];
      const { inside, outside } = splitByConvex([piece.ring], ring, 1e-7);
      return [
        ...inside.flatMap(r => prev ? cross(r,prev,next) : [r]).map(ring => ({
          ring, limit: prev && ring.every(p => prev(p) <= next(p) + 1e-7) ? prev : next,
        })),
        ...outside.map(ring => ({ ...piece, ring })),
      ];
    });
  }
  if (pieces.length === 1 && !pieces[0]!.limit) return [face];
  return pieces.flatMap(({ ring, limit }) => {
    const parts = limit ? cross(ring,high.at,limit).flatMap(r => cross(r,low.at,limit,thickness)) : [ring];
    return parts.map(poly => {
      const bottom = poly.map(low.at);
      const top = poly.map((p, i) => Math.max(bottom[i]! + thickness, Math.min(high.at(p), limit?.(p) ?? Infinity)));
      const cap = poly.map((p,i) => {
        const h = top[i]! - bottom[i]!;
        return { x: p.x + x(p) * h, y: p.y + y(p) * h };
      });
      return { poly, cap, bottom, top };
    });
  });
}
