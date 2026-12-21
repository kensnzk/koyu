// koyu — 凸片の幾何 (ADR-0022 / docs/reference/form/index.md)
//
// 空間の形は**凸片の集合** (`Pt[][]`) である (ADR-0022)。矩形はその入口の綴りにすぎない。
// この層が存在しなかったあいだ、面積・被覆・切り分けの計算が model / graph / fabric /
// check / axo に散り、シューレース公式が三通り、矩形で切る処理が三通りあった。そして
// **「判定に使う集合」と「操作する集合」がずれる**という一つの誤りが、七箇所で別々に
// 現れた — 離れた翼が隅切りの向きを裏返して室が消え、上階を切ると下階の屋根が消え、
// 軸平行の線が「何も切っていない」と誤報された。どれも check が緑のまま起きた。
//
// ここに集めるのは、その規律である。**窓 (window) を渡さない操作を作らない** —
// どの範囲で測り、どの範囲を切るのかを、呼び手が必ず一緒に言う。

import type { Pt, Rect } from "./model.js";
import { AREA_EPS, CROSS_EPS, EPS, POINT_EPS } from "./tolerance.js";

/** 幾何の許容 mm — 台帳は tolerance.ts が持つ (ADR-0040) */
export { EPS };

// ---- 基本 ----

/** 符号つき面積 mm² (反時計回りが正)。**シューレースはここにしか無い** */
// Keep the established evaluation order where the rounding of each
// coordinate product is below the cross-product tolerance.
const productLimit = Math.sqrt(CROSS_EPS / Number.EPSILON);
export function signedArea(poly: Pt[]): number {
  // Subtract one vertex before multiplication. Absolute survey coordinates
  // otherwise cancel the area of small roof triangles and finish strips.
  if (poly.length < 3) return 0;
  const first = poly[0]!;
  const ox = Math.abs(first.x) > productLimit ? first.x : 0;
  const oy = Math.abs(first.y) > productLimit ? first.y : 0;
  let s = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!, b = poly[(i + 1) % poly.length]!;
    s += (a.x - ox) * (b.y - oy) - (b.x - ox) * (a.y - oy);
  }
  return s / 2;
}

/** 面積 mm² */
export const area = (poly: Pt[]): number => Math.abs(signedArea(poly));

/** 凸片の集合の面積 mm² (片同士は重ならない前提 — check の GEO01/GEO02 が保証する) */
export const areaOf = (pieces: Pt[][]): number => pieces.reduce((a, p) => a + area(p), 0);

/** Offset either side of a directed segment by half its thickness. */
export function thicken(x1: number, y1: number, x2: number, y2: number, t: number): Pt[] {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const nx = (-dy / len) * (t / 2);
  const ny = (dx / len) * (t / 2);
  return [
    { x: x1 + nx, y: y1 + ny },
    { x: x2 + nx, y: y2 + ny },
    { x: x2 - nx, y: y2 - ny },
    { x: x1 - nx, y: y1 - ny },
  ];
}

/** Decompose one simple ring into disjoint convex polygons, retaining the original vertex data. */
export function convexPieces<T extends Pt>(raw: T[], invalid: (message: string) => never): T[][] {
  if (raw.length < 3 || area(raw) <= AREA_EPS) return invalid("A ring needs positive projected area");
  const ring = signedArea(raw) < 0 ? [...raw].reverse() : [...raw];
  const cross = (a: Pt, b: Pt, p: Pt) => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
  const between = (p: Pt, a: Pt, b: Pt) =>
    Math.min(a.x, b.x) <= p.x && p.x <= Math.max(a.x, b.x) &&
    Math.min(a.y, b.y) <= p.y && p.y <= Math.max(a.y, b.y);
  const count = ring.length;
  for (let i = 0; i < count; i++) {
    const a = ring[i]!, b = ring[(i + 1) % count]!;
    if (a.x === b.x && a.y === b.y) return invalid("Repeated polygon vertex");
    for (let j = i + 2; j < count; j++) {
      if ((j + 1) % count === i) continue;
      const c = ring[j]!, d = ring[(j + 1) % count]!;
      const ac = cross(a, b, c), ad = cross(a, b, d), ca = cross(c, d, a), cb = cross(c, d, b);
      if ((ac * ad < 0 && ca * cb < 0) ||
          (ac === 0 && between(c, a, b)) || (ad === 0 && between(d, a, b)) ||
          (ca === 0 && between(a, c, d)) || (cb === 0 && between(b, c, d))) {
        return invalid("A polygon ring crosses itself");
      }
    }
  }
  const corners = ring.filter((p, i) =>
    Math.abs(cross(ring[(i + count - 1) % count]!, p, ring[(i + 1) % count]!)) > CROSS_EPS);
  const convexAt = (p: T, i: number) =>
    cross(corners[(i + corners.length - 1) % corners.length]!, p, corners[(i + 1) % corners.length]!) > 0;
  if (corners.every(convexAt)) return [corners];
  const output: T[][] = [];
  while (corners.length > 3) {
    const n = corners.length;
    const ear = corners.findIndex((b, i) => {
      const a = corners[(i + n - 1) % n]!, c = corners[(i + 1) % n]!;
      return convexAt(b, i) && !corners.some(p => p !== a && p !== b && p !== c &&
        cross(a, b, p) >= 0 && cross(b, c, p) >= 0 && cross(c, a, p) >= 0);
    });
    if (ear < 0) return invalid("A polygon ring must be simple");
    output.push([corners[(ear + n - 1) % n]!, corners[ear]!, corners[(ear + 1) % n]!]);
    corners.splice(ear, 1);
  }
  output.push(corners);
  return output;
}

export function rectToPoly(r: Rect): Pt[] {
  return [
    { x: r.x1, y: r.y1 },
    { x: r.x2, y: r.y1 },
    { x: r.x2, y: r.y2 },
    { x: r.x1, y: r.y2 },
  ];
}

export function bounds(poly: Pt[]): Rect {
  let x1 = Infinity, x2 = -Infinity, y1 = Infinity, y2 = -Infinity;
  for (const p of poly) {
    x1 = Math.min(x1,p.x); x2 = Math.max(x2,p.x);
    y1 = Math.min(y1,p.y); y2 = Math.max(y2,p.y);
  }
  return {x1,x2,y1,y2};
}

/** 凸片の集合の外接矩形 (空なら undefined) */
export function boundsOf(pieces: Pt[][]): Rect | undefined {
  const all = pieces.flat();
  return all.length ? bounds(all) : undefined;
}

// ---- 切る ----

/**
 * 凸多角形を半平面で切る (Sutherland–Hodgman)。
 * 半平面は有向線分 a→b の左側 (外積>0)。**面積が退化した結果は空として返す** —
 * 以前は 1e-9 m² を閾値にしていたので mm² では 1e-3 mm² となり、
 * 実質どんな破片も生き残っていた。
 */
export function clipHalf(poly: Pt[], a: Pt, b: Pt, keepLeft: boolean, minArea: number = AREA_EPS): Pt[] {
  const side = (p: Pt): number => {
    const v = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
    return keepLeft ? v : -v;
  };
  const out: Pt[] = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i]!;
    const q = poly[(i + 1) % poly.length]!;
    const sp = side(p);
    const sq = side(q);
    if (sp >= -CROSS_EPS) out.push(p);
    if ((sp > CROSS_EPS && sq < -CROSS_EPS) || (sp < -CROSS_EPS && sq > CROSS_EPS)) {
      const t = sp / (sp - sq);
      out.push({ x: p.x + t * (q.x - p.x), y: p.y + t * (q.y - p.y) });
    }
  }
  return out.length >= 3 && area(out) > minArea ? out : [];
}

/** 軸平行の窓の内と外へ割る (どちらも凸片のまま) */
export function splitByRect(pieces: Pt[][], w: Rect): { inside: Pt[][]; outside: Pt[][] } {
  return splitByConvex(pieces, rectToPoly(w));
}

/** Partition convex pieces by a convex footprint in world coordinates. */
export function splitByConvex(pieces: Pt[][], ring: Pt[], minArea = AREA_EPS): { inside: Pt[][]; outside: Pt[][] } {
  const left = signedArea(ring) > 0;
  const outside: Pt[][] = [];
  let inside = pieces;
  for (const [i, u] of ring.entries()) {
    const v = ring[(i + 1) % ring.length]!;
    const next: Pt[][] = [];
    for (const p of inside) {
      const keep = clipHalf(p, u, v, left, minArea);
      const drop = clipHalf(p, u, v, !left, minArea);
      if (keep.length) next.push(keep);
      if (drop.length) outside.push(drop);
    }
    inside = next;
  }
  return { inside, outside };
}

/** Split a convex tile against a disjoint convex partition of an area. */
export function splitByRegion(tile: Pt[], pieces: Pt[][]) {
  const inside: Pt[][] = [];
  let outside = [tile];
  for (const part of pieces) {
    const box = bounds(part);
    outside = outside.flatMap(p => {
      if (p.every(v => v.x <= box.x1) || p.every(v => v.x >= box.x2) ||
          p.every(v => v.y <= box.y1) || p.every(v => v.y >= box.y2)) return [p];
      const cut = splitByConvex([p], part, 1e-7);
      if (!cut.inside.length) return [p];
      inside.push(...cut.inside);
      return cut.outside;
    });
    if (!outside.length) break;
  }
  return { inside, outside };
}

/**
 * 凸片から凸片群を引く (差集合)。結果も凸片の集合。
 *
 * 一つの凸な引き手について、その各辺の外側を残す — 凸な穴の補集合は、辺ごとの
 * 半平面の和で正確に覆える。引き手が複数なら順に適用する。
 * **これが軸平行の矩形しか引けなかったせいで、斜めに切られた上階の下に屋根が
 * 架からなかった** (ADR-0024 が謳った部分被覆が、斜めでは効いていなかった)。
 */
export function subtract(piece: Pt[], covers: Pt[][]): Pt[][] {
  let rest: Pt[][] = [piece];
  for (const c of covers) {
    if (c.length < 3) continue;
    const ccw = signedArea(c) > 0 ? c : [...c].reverse();
    const next: Pt[][] = [];
    for (const r of rest) {
      // r ∩ c が空なら丸ごと残す (辺ごとに削ると重複が出るため先に見る)
      let inter: Pt[] = r;
      for (let i = 0; i < ccw.length && inter.length; i++) {
        inter = clipHalf(inter, ccw[i]!, ccw[(i + 1) % ccw.length]!, true);
      }
      if (inter.length === 0) {
        next.push(r);
        continue;
      }
      // 各辺の外側を順に取り、取った分は以降の候補から外す (重なりなく分割される)
      let remain = r;
      for (let i = 0; i < ccw.length && remain.length; i++) {
        const u = ccw[i]!;
        const v = ccw[(i + 1) % ccw.length]!;
        const out = clipHalf(remain, u, v, false);
        if (out.length) next.push(out);
        remain = clipHalf(remain, u, v, true);
      }
    }
    rest = next;
  }
  return rest;
}

/**
 * 凸片の集合の**合併**面積 mm² (重なりを二重に数えない)。
 * 建築面積 (水平投影) のように、階をまたぐ床を重ねて数える場面のための計算。
 * 積んだものから順に引きながら足す — 座標圧縮と違い、斜めの片にも厳密である。
 */
export function unionArea(pieces: Pt[][]): number {
  const acc: { box: Rect; poly: Pt[] }[] = [];
  let total = 0;
  for (const p of pieces) {
    if (p.length < 3) continue;
    const box = bounds(p);
    const covers = acc.filter(q => boxesOverlap(box, q.box)).map(q => q.poly);
    total += areaOf(subtract(p, covers));
    acc.push({box, poly:p});
  }
  return total;
}

/** Where an axis-parallel line meets the boundary of a piece. */
export interface Crossing {
  /** the coordinate along the line — y for a line `x = at`, x for a line `y = at` */
  at: number;
  /** the edge it sits on: `poly[edge]` → `poly[(edge + 1) % n]` */
  edge: number;
  /** how far along that edge, 0..1 */
  t: number;
}

/**
 * Where the axis-parallel line at `at` crosses a ring — the two extreme crossings, ascending.
 *
 * `axis:"X"` means the line `x = at`. **A convex ring meets a line in exactly one interval**, which
 * is what makes two crossings a whole answer rather than a first one, and every ring in a `Form` is
 * convex (ADR-0022). Handed a ring that is not, it returns the outermost pair, which spans the true
 * answer and is never less than it.
 *
 * **The edge and the parameter come back with the coordinate** because the caller usually holds a
 * value per vertex — the top and bottom z of a prism — and has to read it at the crossing. Handing
 * back the coordinate alone would leave that caller re-deriving where on the ring it was.
 *
 * A vertex on the line counts, so an edge lying along the line is returned as itself. Touching a
 * single corner is not being crossed, and comes back `undefined`.
 */
export function crossing(poly: Pt[], axis: "X" | "Y", at: number): [Crossing, Crossing] | undefined {
  /** across the line */
  const c = (p: Pt): number => (axis === "X" ? p.x : p.y);
  /** along the line */
  const o = (p: Pt): number => (axis === "X" ? p.y : p.x);
  const found: Crossing[] = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i]!;
    const q = poly[(i + 1) % poly.length]!;
    const dp = c(p) - at;
    const dq = c(q) - at;
    if (Math.abs(dp) <= EPS) found.push({ at: o(p), edge: i, t: 0 });
    if ((dp > EPS && dq < -EPS) || (dp < -EPS && dq > EPS)) {
      const t = dp / (dp - dq);
      found.push({ at: o(p) + t * (o(q) - o(p)), edge: i, t });
    }
  }
  if (found.length < 2) return undefined;
  found.sort((a, b) => a.at - b.at);
  const lo = found[0]!;
  const hi = found[found.length - 1]!;
  return hi.at - lo.at > EPS ? [lo, hi] : undefined;
}

/**
 * The convex hull of a set of points, counter-clockwise (Andrew's monotone chain).
 *
 * **The projection of a convex solid is the hull of its projected vertices**, which is why this is
 * here: a body in a `Form` is a prism over a convex ring whose top and bottom vary linearly, so it
 * is convex, and its silhouette is exact rather than approximate.
 *
 * Collinear points are dropped, so the result carries no vertex that is not a corner.
 */
export function hull(points: Pt[]): Pt[] {
  if (points.length < 3) return [...points];
  const pts = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  const cross = (o: Pt, a: Pt, b: Pt): number =>
    (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const half = (src: Pt[]): Pt[] => {
    const out: Pt[] = [];
    for (const p of src) {
      while (out.length >= 2 && cross(out[out.length - 2]!, out[out.length - 1]!, p) <= 0) out.pop();
      out.push(p);
    }
    out.pop();
    return out;
  };
  const ring = [...half(pts), ...half([...pts].reverse())];
  return ring.length >= 3 ? ring : [];
}

// ---- 窓 (どの範囲で測り、どの範囲を切るか) ----

/**
 * 描かれた線の及ぶ窓 (ADR-0022)。
 *
 * **線に沿っては線自身の区間、線を横切っては相手を含む範囲。**
 * この非対称が要である — 無限直線として扱うと離れた翼を巻き込み、
 * 線分の外接矩形として扱うと軸平行の線で退化して何も切れない。
 * どちらの誤りも実際に起きた (室が消える / LIN03 が誤報する)。
 *
 * `across` に相手の範囲を渡すと二空間の分け直しの窓 (沿っては積・横切っては和) になり、
 * 省くと外皮を切る窓 (沿っては線の区間・横切っては自分の全体) になる。
 */
export function lineWindow(a: Pt, b: Pt, self: Rect, across?: Rect): Rect {
  const vertical = Math.abs(b.y - a.y) >= Math.abs(b.x - a.x);
  const lo = { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y) };
  const hi = { x: Math.max(a.x, b.x), y: Math.max(a.y, b.y) };
  const span = (s: number, t: number, o1?: number, o2?: number): [number, number] =>
    o1 === undefined || o2 === undefined
      ? [Math.min(s, t), Math.max(s, t)]
      : [Math.min(s, o1), Math.max(t, o2)];
  if (vertical) {
    // 沿う = y、横切る = x
    const [y1, y2] = across
      ? [Math.max(self.y1, across.y1), Math.min(self.y2, across.y2)]
      : [lo.y, hi.y];
    const [x1, x2] = span(self.x1, self.x2, across?.x1, across?.x2);
    return { x1, x2, y1, y2 };
  }
  const [x1, x2] = across
    ? [Math.max(self.x1, across.x1), Math.min(self.x2, across.x2)]
    : [lo.x, hi.x];
  const [y1, y2] = span(self.y1, self.y2, across?.y1, across?.y2);
  return { x1, x2, y1, y2 };
}

/** 窓が実体を持つか */
export const validWindow = (w: Rect): boolean => w.x2 - w.x1 > EPS && w.y2 - w.y1 > EPS;

/** 窓に触れる凸片だけを選ぶ。線が届かない翼を判定から外すための門 */
export function touching(pieces: Pt[][], w: Rect): Pt[][] {
  return pieces.filter((p) => {
    const r = bounds(p);
    return r.x2 > w.x1 - EPS && r.x1 < w.x2 + EPS && r.y2 > w.y1 - EPS && r.y1 < w.y2 + EPS;
  });
}

/**
 * 線が触れる凸片が、線のどちら側に偏っているか (正=左 / 負=右 / 0=偏りなし)。
 *
 * **母集団は「線が触れる凸片」であり、それを丸ごと測る。**二つの誤りの間を通る:
 * 全ての凸片を測ると、線が届かない離れた翼が符号を支配して室が消える。
 * 窓の中だけを測ると、窓の外にある同じ片の大部分という判断材料を捨てて、
 * 隅から隅への線が「二等分」に見えてしまう。切るのは窓の中だけ、決めるのは片の全体。
 */
export function sideOfTouching(pieces: Pt[][], w: Rect, a: Pt, b: Pt): number {
  let left = 0;
  let right = 0;
  for (const p of touching(pieces, w)) {
    left += area(clipHalf(p, a, b, true));
    right += area(clipHalf(p, a, b, false));
  }
  const d = left - right;
  return Math.abs(d) < AREA_EPS ? 0 : d > 0 ? 1 : -1;
}

/** 窓の中で線が実際に切っているか (両側に面積が残るか) */
export function cutsInWindow(pieces: Pt[][], w: Rect, a: Pt, b: Pt): boolean {
  for (const p of splitByRect(touching(pieces, w), w).inside) {
    if (clipHalf(p, a, b, true).length > 0 && clipHalf(p, a, b, false).length > 0) return true;
  }
  return false;
}

// ---- 包含 ----

/** 点が多角形の辺の上にあるか */
export function onEdge(p: Pt, poly: Pt[], eps = POINT_EPS): boolean {
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!;
    const b = poly[(i + 1) % poly.length]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
    const qx = a.x + t * dx;
    const qy = a.y + t * dy;
    if ((p.x - qx) ** 2 + (p.y - qy) ** 2 <= eps * eps) return true;
  }
  return false;
}

/** 点が多角形の内側にあるか (境界上は内側扱い) */
export function pointIn(p: Pt, poly: Pt[], eps = POINT_EPS): boolean {
  if (onEdge(p, poly, eps)) return true;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!;
    const b = poly[j]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) {
      inside = !inside;
    }
  }
  return inside;
}

// Most strips of a curved perimeter have disjoint projections.
function boxesOverlap(a: Rect, b: Rect): boolean {
  return a.x1 < b.x2 && b.x1 < a.x2 && a.y1 < b.y2 && b.y1 < a.y2;
}

/** 二つの凸片の集合が平面上で重なるか */
export function overlaps(A: Pt[][], B: Pt[][]): boolean {
  const boxes = B.map(bounds);
  for (const a of A) {
    const box = bounds(a);
    for (let j = 0; j < B.length; j++) {
      if (!boxesOverlap(box, boxes[j]!)) continue;
      const b = B[j]!;
      let inter: Pt[] = a;
      const ccw = signedArea(b) > 0 ? b : [...b].reverse();
      for (let i = 0; i < ccw.length && inter.length; i++) {
        inter = clipHalf(inter, ccw[i]!, ccw[(i + 1) % ccw.length]!, true);
      }
      if (inter.length > 0) return true;
    }
  }
  return false;
}

/** World gradient of a planar face given heights by vertex. */
export function gradient(poly: Pt[], zs: number[]): Pt | undefined {
  const p = poly[0]!,
    q = poly[1]!,
    u = q.x - p.x,
    v = q.y - p.y;
  const j = poly.findIndex((r) => Math.abs(u * (r.y - p.y) - v * (r.x - p.x)) > 1e-7);
  if (j < 0) return;
  const r = poly[j]!,
    dx = r.x - p.x,
    dy = r.y - p.y,
    det = u * dy - v * dx;
  const a = zs[1]! - zs[0]!,
    h = zs[j]! - zs[0]!;
  return { x: (a * dy - h * v) / det, y: (h * u - a * dx) / det };
}
