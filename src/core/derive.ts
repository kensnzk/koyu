// koyu — 形の参照実装 (ADR-0040 / docs/reference/form/index.md)
//
// **`derive(model)` が形の唯一の入口である。**
//
// ここまで、形は消費者ごとに組み立てられていた — `src/draw/plan.ts` が `segmentsFor` と
// `placeOpening` を呼び、ugatsu の `PlanView` と `buildScene` も同じ部品を別々に呼んでいた。
// 部品は共有されていても**組み立ての規則は共有されていない**ので、同じ原本から違う形が出た:
// 上部吹抜けの投影が ugatsu の平面から 11 件落ち、最上階の壁の上端は koyu と ugatsu で
// 150mm 割れ、壁厚の既定 100mm は四箇所に別々のリテラルとして書かれていた。
//
// **Form は見た目を持たない** (docs/reference/scope.md)。返すのは座標・厚み・z 範囲・向き・
// そして対象の同一性だけである。色も書体も線幅も注記文字列も記号も縮尺も紙面の余白も、
// この型のどこにも現れない。`src/draw/` と ugatsu はこれを描くだけである。
//
// **平面は純粋な断面ではない。**扉の軌跡 (動きの記号)、上部吹抜けの投影 (切断面より上)、
// 切断線 (切れたことの位置)、下りる走り (切断面より下の見えがかり) は、立体を平面で切っても
// 出てこない。だから Form は平面を**分類つきの2Dエンティティ集合**として持つ — 各要素が
// (幾何・分類・対象の同一性) を持ち、分類は cut / below / above / swing / anchor に割れる。
// 切断高さは Form の**入力**であって中身ではない。

import { roofForms, replaceRoofSlabs, type FormRoof } from "./roof.js";
import { CEILING_T, ROOF_T, slabs, type Slab } from "./fabric.js";
import { boundarySegments, gapIndex, placeBand, segmentLength, unresolvedBoundaries, type UnresolvedBoundary, type Segment } from "./graph.js";
import {
  hasRegion,
  hasPolygonAllocation,
  areaM2,
  columnsFor,
  sectionRectangle as columnRect,
  heff,
  isCoveredAbove,
  interiorCandidate,
  levelsSorted,
  polyBounds,
  polygonAreaM2,
  rectToPoly,
  regionOf,
  type Boundary,
  type BoundaryKind,
  type Column,
  type Model,
  type Opening,
  type Pt,
  type Space,
  canonicalBoundaryOrder,
  canonicalOpeningOrder,
  canonicalSegOrder,
  canonicalSpaceOrder,
  isOutside,
  isVoid,
  isNewerVersion,
} from "./model.js";
import { memberPlanEntities } from "./member-plans.js";
import { clipHalf } from "./poly.js";
import { EPS, PARALLEL_EPS, POINT_EPS, SPAN_EPS } from "./tolerance.js";
import { structuralMembers, type FormMember, type FormFoundation } from "./members.js";
import { placedComponents, type PlacedComponent } from "./components.js";
import {
  CUT_HEIGHT,
  ARROW_SPAN_MIN,
  DEFAULT_RISER_MAX,
  ENTRY_LANDING,
  LANDING_MIN,
  LANE_ESCALATOR,
  runDrawsForLevel,
  runSolids,
  SLAB_T,
  STEP_MARK,
  TREAD_SOLID,
  TREAD_TARGET,
  verticalRuns,
  type RunSolid,
  type Seg2,
  type VerticalRun,
} from "./vertical.js";

// ---- 導出の定数 ----------------------------------------------------------
//
// **台帳の既定ではない。**台帳 (vocabulary.ts) が定めるのは「何を書いてよいか」であり、
// ここが定めるのは「書かれなかったときに何を導くか」である。書けば必ず書いた値が勝つ。

/** 壁厚の既定 mm。芯線に対して両側へ t/2 ずつ振り分ける (`t:` で上書き) */
export const WALL_T = 100;
/** 遮蔽しない境界 (air:1 — 手すり・柵) の厚みの既定 mm (`t:` で上書き) */
export const RAIL_T = 60;
/** 遮蔽しない境界の厚みの上限 mm。`t:` に何を書いてもここで頭打ちになる */
export const RAIL_T_MAX = 80;
/** 遮蔽しない境界の天端高 mm (境界の `h:` で上書き) */
export const RAIL_H = 1100;
/** 開口のまぐさ高 mm。扉はここまで立ち上がり、それ以外はここから下がる */
export const OPENING_HEAD = 2000;
/** 扉以外の開口の高さの既定 mm (開口の `h:` で上書き) */
export const OPENING_H = 1200;

/**
 * 導出の定数の台帳。**docs/reference/form/index.md の表の唯一の出所である** —
 * `test/derive.test.ts` が表とここの一致を縛る (語彙台帳と docs/reference/muro/attributes.md と同じ構え)。
 */
export const DERIVATION_CONSTANTS: Readonly<Record<string, number>> = {
  WALL_T,
  RAIL_T,
  RAIL_T_MAX,
  RAIL_H,
  OPENING_HEAD,
  OPENING_H,
  CEILING_T,
  ROOF_T,
  CUT_HEIGHT,
  DEFAULT_RISER_MAX,
  TREAD_TARGET,
  ARROW_SPAN_MIN,
  LANDING_MIN,
  ENTRY_LANDING,
  LANE_ESCALATOR,
  TREAD_SOLID,
  SLAB_T,
  STEP_MARK,
};

// ---- Form ----------------------------------------------------------------

/** 導出の入力 — **形を決める引数**。縮尺も余白も向きもここには無い (それは見た目である) */
export interface DeriveOptions {
  /** Supply documented working dimensions for typed roof sketches. Defaults to building mode only. */
  roofSketches?: boolean;
  /** 平面の切断面の高さ mm (FL から。既定 1200) */
  cut?: number;
}

export interface FormInput {
  cut: number;
  /** Present when a roof declaration makes this input relevant. */
  roofSketches?: boolean;
}

export interface FormLevel {
  name: string;
  z: number;
  h?: number;
  slab?: number;
  /**
   * 階高 mm — 壁と柱がどこまで立つか。上のレベルがあればその差、無ければ
   * その階の最大天井高 + 屋根版の厚さ (屋根の頂点に揃う)。決まらなければ undefined で、
   * そのレベルには壁も柱も**立たない** (SUF01 が既に error として言う)
   */
  pitch?: number;
}

export interface FormSpace {
  path: string;
  /** 書かれた自由なラベル。導出はこれを読まない — 構成の事実は [[outside]] / [[void]] にある */
  type?: string;
  level?: string;
  /** 導出された領域 (凸片)。反時計回り */
  outline: Pt[][];
  areaM2?: number;
  /** 気積 — 天井高が決まるときだけ */
  z0?: number;
  z1?: number;
  indoor: boolean;
  semiOutdoor: boolean;
  /** 建物の外部と宣言されているか (`outside:1`)。半屋外は外部ではない — [[indoor]] と併せて読む */
  outside: boolean;
  /** 吹抜けと宣言されているか (`void:1`)。床が無いので面積にも通行にも数えない */
  void: boolean;
  /** 上に空間が重なっているか */
  covered: boolean;
}

/** 壁の実体。開口で割られた区間の一枚 */
export interface FormPanel {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  z0: number;
  z1: number;
  /**
   * The body of this interval, with the junctions at both ends resolved. It is the centre line
   * thickened where nothing joins; where walls meet it runs on past the end or stops short of it,
   * so **the centre line above is not the axis of this outline** and cannot be recovered from it
   */
  footprint: Pt[];
}

/** 境界の実体 — 芯線分と、物があるならその材 */
export interface FormBoundary {
  /** 関係の同一性 — 両端の空間と、宣言の並びの中の位置 (docs/reference/scope.md) */
  ref: string;
  boundary: number;
  a: string;
  b: string;
  kind: BoundaryKind;
  /** 接触から導かれた既定境界か (ADR-0014) */
  derived: boolean;
  level?: string;
  air: boolean;
  segment: Segment;
  /** 物があるとき (kind:wall) だけ。open は線だけを持ち、材を持たない */
  material?: {
    t: number;
    z0: number;
    z1: number;
    /** 開口で割られた区間 (全高・腰壁・垂れ壁)。**平面の欠き取りはここから消える** */
    panels: FormPanel[];
  };
}

/** 扉が開く先と、その軌跡の幾何。円弧の中心・半径・掃き方向は形である */
export interface FormSwing {
  /** 開く先の空間 */
  into: string;
  /** 吊元 */
  hinge: Pt;
  /** 葉が開ききった先 (吊元から開く側へ幅のぶん) */
  leaf: Pt;
  /** 開口の反対の側柱 (吊元から線分に沿って幅のぶん) */
  jamb: Pt;
  /** 軌跡が反時計回りか */
  ccw: boolean;
}

export interface FormOpening {
  /** 開口の同一性 — 境界と、その中の並びの位置 (docs/reference/scope.md) */
  ref: string;
  boundary: number;
  index: number;
  a: string;
  b: string;
  kind: "door" | "window";
  name?: string;
  level?: string;
  segment: Segment;
  /** 中心 mm */
  cx: number;
  cy: number;
  w: number;
  z0: number;
  z1: number;
  /** 建具の見付け厚 = 壁厚 */
  t: number;
  style?: string;
  /** Explicit equal panel count for a curtain wall. One when omitted. */
  panels?: number;
  /** 扉が開く先 (引戸・自動扉なら軌跡ではなく引き込みの向き) */
  swing?: FormSwing;
  /** whether the opening has no swing arc because its operation is sliding or non-swinging */
  sliding: boolean;
}

const NON_SWING_OPENING_STYLES = new Set([
  "sliding",
  "sliding-double",
  "sliding-bypass",
  "auto",
  "auto-single",
  "auto-double",
  "entrance",
  "gate-sliding",
  "rolling-shutter",
  "overhead",
  "projecting",
  "curtain-wall",
]);

const WINDOW_SWING_STYLES = new Set([
  "hinged",
  "hinged-double",
  "sliding",
  "sliding-double",
  "sliding-bypass",
  "projecting",
]);

export interface FormSeg {
  /** 分節の同一性 — 境界と、その中の並びの位置 */
  ref: string;
  boundary: number;
  index: number;
  level?: string;
  segment: Segment;
  cx: number;
  cy: number;
  w: number;
  /** 帯の厚み = 壁厚 */
  t: number;
}

export interface FormColumn extends Column {
  ref: string;
  z0: number;
  z1: number;
}

export interface FormRun extends VerticalRun {
  solids: RunSolid[];
}

export interface FormSite {
  path: string;
  points: Pt[];
  areaM2: number;
}

/** A component footprint placed by a named uncounted area. Artwork remains a draw concern. */
export interface FormComponent extends PlacedComponent {}

/** 2Dエンティティの分類 — 平面が純粋な断面でないことを、この五つが言う */
export type PlanClass =
  /** 切断面が切ったもの */
  | "cut"
  /** 切断面より下の見えがかり */
  | "below"
  /** 切断面より上のものの投影 */
  | "above"
  /** 動きの軌跡 (扉) */
  | "swing"
  /** 記号を置く座 */
  | "anchor"
  /** An authored footprint whose surface elevation is unspecified. */
  | "footprint";

export type PlanSubject = "space" | "boundary" | "opening" | "column" | "run" | "roof" | "beam" | "foundation";

/** 縦動線のエンティティが何の線か (作図の役) */
export type PlanRole = "outline" | "tread" | "break" | "arrow";

export interface PlanEntity {
  class: PlanClass;
  of: PlanSubject;
  /** 対象の同一性 */
  ref: string;
  role?: PlanRole;
  polygon?: Pt[];
  lines?: Seg2[];
  arc?: { cx: number; cy: number; r: number; from: Pt; to: Pt; ccw: boolean };
  /** 記号・注記を置く座と、そこで人が上るか */
  anchor?: { x: number; y: number; up?: boolean };
}

export interface FormPlan {
  level: string;
  /** FL からの切断高さ mm (Form の入力) */
  cut: number;
  /** 世界座標での切断面の高さ mm */
  cutZ: number;
  entities: PlanEntity[];
}

/**
 * 形。**見た目を一つも持たない** (docs/reference/scope.md)。
 * 座標・厚み・z 範囲・向き・対象の同一性だけを持ち、描き方は消費者が決める
 */
export interface Form {
  roofs?: FormRoof[];
  /** Present only in spatial mode. These faces have no physical or passage meaning. */
  mode?: "spatial";
  unresolved?: UnresolvedBoundary[];
  input: FormInput;
  levels: FormLevel[];
  spaces: FormSpace[];
  boundaries: FormBoundary[];
  openings: FormOpening[];
  /** Present only when the source places a component, preserving older Form bytes otherwise. */
  components?: FormComponent[];
  /** 数えない分節 (ADR-0003) — 面積にもグラフにも現れないが、位置は導出される */
  segs: FormSeg[];
  slabs: Slab[];
  columns: FormColumn[];
  beams?: FormMember[];
  foundations?: FormFoundation[];
  runs: FormRun[];
  site: FormSite[];
  plans: FormPlan[];
}

// ---- 導出 ----------------------------------------------------------------

/**
 * レベルの階高 mm — 壁と柱がどこまで立つか。
 *
 * 上のレベルがあれば、その差がそのまま階高である。**上が無いときは屋根の頂点に揃える** —
 * `slabs()` が最上階の屋根を `level.z + heff + ROOF_T` に架けるので、同じ式でなければ
 * 壁が屋根を突き抜けるか、屋根の下に隙間が空く。天井高が一つも決まらなければ階高も
 * 決まらず、そのレベルには壁も柱も立たない (既定値を捏造しない — SUF01 が言う)。
 */
export function levelPitch(model: Model, level: string, levels = levelsSorted(model)): number | undefined {
  const li = levels.findIndex((l) => l.name === level);
  if (li < 0) return undefined;
  const l = levels[li]!;
  const up = levels[li + 1];
  if (up) return up.z - l.z;
  let top: number | undefined = l.h;
  for (const s of model.spaces.values()) {
    if (s.level !== level || !hasRegion(s)) continue;
    const h = heff(model, s);
    if (h !== undefined && (top === undefined || h > top)) top = h;
  }
  return top === undefined ? undefined : top + (model.mode === "spatial" ? 0 : ROOF_T);
}

/** 境界が立つレベル — 領域を持つ側の空間が決める (a を先に見る) */
function boundaryRoom(model: Model, b: Boundary): Space | undefined {
  const sa = model.spaces.get(b.a);
  const sb = model.spaces.get(b.b);
  if (sa && hasRegion(sa)) return sa;
  if (sb && hasRegion(sb)) return sb;
  return sa ?? sb;
}

/** 関係の同一性の綴り。`#` は色の綴りと紛れるので使わない (test/derive.test.ts が縛る) */
const boundaryRef = (b: Boundary, i: number): string => `${b.a}|${b.b}@${i}`;

/** 線分上の距離 u の点 */
function alongPoint(seg: Segment, u: number, len: number): Pt {
  const f = len > 0 ? u / len : 0;
  return { x: seg.x1 + f * (seg.x2 - seg.x1), y: seg.y1 + f * (seg.y2 - seg.y1) };
}

/** 二つの線分が同じか (座標の厳密一致 — 導出された線分の同一性の粒度) */
const sameSegment = (a: Segment, b: Segment): boolean =>
  a.x1 === b.x1 && a.y1 === b.y1 && a.x2 === b.x2 && a.y2 === b.y2;

/**
 * 壁を開口で割る。**「壁の黒帯を紙の色で塗り潰す」という操作は、これがあれば要らない。**
 * 平面でも立体でも、壁は最初から穴の空いた区間の列として現れる。
 */
function panelsOf(
  seg: Segment,
  t: number,
  z0: number,
  z1: number,
  holes: Array<{ lo: number; hi: number; z0: number; z1: number }>,
): FormPanel[] {
  const len = segmentLength(seg);
  const out: FormPanel[] = [];
  const push = (u0: number, u1: number, a: number, b: number): void => {
    if (u1 - u0 <= SPAN_EPS || b - a <= SPAN_EPS) return;
    const p = alongPoint(seg, u0, len);
    const q = alongPoint(seg, u1, len);
    // The body before any junction is resolved — `joinWalls` rewrites the ends that meet a wall
    out.push({ x1: p.x, y1: p.y, x2: q.x, y2: q.y, z0: a, z1: b, footprint: thicken(p.x, p.y, q.x, q.y, t) });
  };
  let cursor = 0;
  for (const h of [...holes].sort((p, q) => p.lo - q.lo)) {
    const lo = Math.max(cursor, Math.min(len, h.lo));
    const hi = Math.max(lo, Math.min(len, h.hi));
    push(cursor, lo, z0, z1);
    push(lo, hi, z0, Math.max(z0, Math.min(z1, h.z0)));
    push(lo, hi, Math.max(z0, Math.min(z1, h.z1)), z1);
    cursor = Math.max(cursor, hi);
  }
  push(cursor, len, z0, z1);
  return out;
}

/**
 * 扉の開く先と軌跡。
 *
 * 開く先は `swing:a/b`、無ければ領域を持つ側 (a を先に見る)。向きは開く先の**導出された形**の
 * うち、開口に最も近い凸片の中心へ向かう成分で決める。**割付ではなく形を読む** —
 * 描かれた線で切られた空間では、最も近い割付の中心が線の反対側に落ちうる。
 */
function swingOf(
  model: Model,
  b: Boundary,
  o: Opening,
  seg: Segment,
  cx: number,
  cy: number,
): FormSwing | undefined {
  const sa = model.spaces.get(b.a);
  const sb = model.spaces.get(b.b);
  let into: Space | undefined;
  if (o.swing === "a") into = sa;
  else if (o.swing === "b") into = sb;
  else into = sa && hasRegion(sa) ? sa : sb;
  if (!into) return undefined;
  // An unbounded exterior has no outline. At its door, the outside normal
  // points away from the room on the other side of the boundary.
  const outward = isOutside(into) && !hasRegion(into) && isNewerVersion(model.version, "1.7");
  const reference = outward ? (into === sa ? sb : sa) : into;
  if (!reference || (outward && isOutside(reference))) return undefined;
  const pieces = regionOf(reference);
  if (pieces.length === 0) return undefined;
  const centre = pieces
    .map((p) => {
      // A convex cell's bounding-box centre can lie exactly on its oblique door wall.
      // The mean of its corners lies strictly inside, so the swing has a side.
      if (hasPolygonAllocation(reference)) {
        return { x: p.reduce((sum, v) => sum + v.x, 0) / p.length,
          y: p.reduce((sum, v) => sum + v.y, 0) / p.length };
      }
      const r = polyBounds(p);
      return { x: (r.x1 + r.x2) / 2, y: (r.y1 + r.y2) / 2 };
    })
    .sort((p, q) => (p.x - cx) ** 2 + (p.y - cy) ** 2 - ((q.x - cx) ** 2 + (q.y - cy) ** 2))[0]!;

  const dx = seg.x2 - seg.x1, dy = seg.y2 - seg.y1;
  const len = Math.hypot(dx, dy);
  const tangent = seg.diagonal ? { x: dx / len, y: dy / len }
    : seg.horizontal ? { x: 1, y: 0 } : { x: 0, y: 1 };
  const normal = { x: -tangent.y, y: tangent.x };
  const towardRoom = normal.x * (centre.x - cx) + normal.y * (centre.y - cy);
  // On a centre-line tie, preserve the earlier horizontal and vertical conventions.
  const side = towardRoom === 0 ? (seg.horizontal ? -1 : 1) : Math.sign(towardRoom);
  if (outward && Math.abs(towardRoom) <= EPS) return undefined;
  const towardSwing = outward ? -side : side;
  const inward = { x: normal.x * towardSwing, y: normal.y * towardSwing };
  let along = tangent;
  if (o.hinge === "L" || o.hinge === "R") {
    // From the swing room the viewer faces away from inward, so screen-right is its left normal.
    const sign = o.hinge === "L" ? 1 : -1;
    along = { x: -inward.y * sign, y: inward.x * sign };
  } else if (o.hinge) {
    // Earlier editions attached a diagonal leaf to the start end regardless of its compass hint.
    const useCompass = !seg.diagonal || isNewerVersion(model.version, "1.7");
    if (useCompass) {
      const end = o.hinge === "E" ? tangent.x : o.hinge === "W" ? -tangent.x : o.hinge === "N" ? tangent.y : -tangent.y;
      if (end > 0) along = { x: -tangent.x, y: -tangent.y };
    }
  }
  const hinge = { x: cx - along.x * o.w / 2, y: cy - along.y * o.w / 2 };
  const leaf = { x: hinge.x + inward.x * o.w, y: hinge.y + inward.y * o.w };
  const jamb = { x: hinge.x + along.x * o.w, y: hinge.y + along.y * o.w };
  const cross =
    (leaf.x - hinge.x) * (jamb.y - hinge.y) - (leaf.y - hinge.y) * (jamb.x - hinge.x);
  return { into: into.path, hinge, leaf, jamb, ccw: cross > 0 };
}

// ---- 実体の構成子 --------------------------------------------------------
//
// **Form が持つのは芯線と厚みと z である。**そこから実体 (厚みのある四辺形・立体の角柱) を
// 組み立てる規則も導出の一部なので、ここが唯一の実装を持つ (docs/reference/form/index.md)。
// 描画側がそれぞれ書き直せば、同じ Form から違う形が出る余地がまた開く — ADR-0040 が
// 数えた「壁厚 100mm が四箇所に別々のリテラルとして書かれていた」のと同じ壊れ方である。

/**
 * 芯線を厚みのある四辺形へ。**厚みは芯線に対して両側へ半分ずつ振り分ける**
 * (docs/reference/form/index.md)。単位法線へ ±t/2 だけ振るので斜めの線分でも同じ一つの式である。
 * 頂点は 始点+n → 終点+n → 終点−n → 始点−n の順で、`0番と3番の中点`〜`1番と2番の中点`が芯線に戻る。
 */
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

/** 帯 (開口・seg) が線分上で占める区間 — 中心から線分の向きへ幅の半分ずつ */
export function bandLine(seg: Segment, cx: number, cy: number, w: number): Seg2 {
  const len = segmentLength(seg) || 1;
  const ux = ((seg.x2 - seg.x1) / len) * (w / 2);
  const uy = ((seg.y2 - seg.y1) / len) * (w / 2);
  return { x1: cx - ux, y1: cy - uy, x2: cx + ux, y2: cy + uy };
}

/** 帯を厚みのある四辺形へ (開口の建具・seg の帯はどちらもこれ) */
export function band(seg: Segment, cx: number, cy: number, w: number, t: number): Pt[] {
  const g = bandLine(seg, cx, cy, w);
  return thicken(g.x1, g.y1, g.x2, g.y2, t);
}

/** Column footprint in world coordinates. */
export { columnRect };

/** 立体の一片 — 底面の輪郭と、頂点ごとの下端/上端 z。箱も傾いた版もこれで足りる */
export interface FormPrism {
  poly: Pt[];
  bottom: number[];
  top: number[];
}

/**
 * 縦動線の立体を角柱へ。**傾いた版の四隅の高さは、走る向きに線形で振る** —
 * `up` 側が高い (docs/reference/form/index.md)。箱は四隅とも同じ高さになる。
 */
export function runPrism(s: RunSolid): FormPrism {
  const local = rectToPoly(s.rect);
  const poly = s.outline ?? local;
  if (s.kind === "box") {
    return { poly, bottom: poly.map(() => s.z0), top: poly.map(() => s.z1) };
  }
  const r = s.rect;
  const top = local.map((p) => {
    const u =
      s.up === "E"
        ? (p.x - r.x1) / Math.max(1, r.x2 - r.x1)
        : s.up === "W"
          ? (r.x2 - p.x) / Math.max(1, r.x2 - r.x1)
          : s.up === "N"
            ? (p.y - r.y1) / Math.max(1, r.y2 - r.y1)
            : (r.y2 - p.y) / Math.max(1, r.y2 - r.y1);
    return s.z0 + u * (s.z1 - s.z0);
  });
  return { poly, bottom: top.map((z) => z - s.t), top };
}

// ---- Wall joins ----------------------------------------------------------
//
// A boundary segment is a centre line, so thickening it about that line leaves the corner of a
// junction empty. Two walls meeting at a right angle each stop at the point they share, and the
// square of t/2 by t/2 outside it belongs to neither: `examples/two-rooms.muro` had one such hole
// at each of the four corners of the building, and `examples/complex` had 206.
//
// **Nothing is merged.** A wall stays one body per interval, keeping its own identity, thickness
// and z range. What the join decides is which of the walls meeting at a point runs through and
// where the others stop: **the winner runs through, and every wall that ends at the node is cut
// back to the winner's face.** Two bodies that meet along that face close the corner between them
// without becoming one body, and the cut is what keeps them from occupying the same matter twice.
//
// **The cut is against the winner, and against nothing else.** Two losing ends leaning to the same
// side of the winner are each cut to that one face and not to each other, so their bodies overlap
// between the face and the point where their centre lines part. It takes a wall that is neither
// parallel nor perpendicular to reach that state — with axis-parallel walls a node has at most one
// end per side — and an overlap is not a hole.
//
// The election is a total order, so one model always gives one shape (promise 1 of the shape):
//
//   1. a wall that does not end at the node beats one that does — it is already running through
//   2. the thicker wall wins
//   3. the centre line that comes first in ascending coordinate order wins
//
// Nothing in it reads declaration order, and nothing reads which boundary a segment came from.

/** A half plane — the points `x` with `(x − q)·m ≥ 0`. The face a losing end is cut back to */
interface Trim {
  q: Pt;
  m: Pt;
  /** the z range of the wall that won — a cut reaches only as high as the matter that makes it */
  z0: number;
  z1: number;
}

/** A wall taking part in the joins of one level */
interface JoinBody {
  panels: FormPanel[];
  /** half the thickness */
  a: number;
  /** the z range of the whole wall */
  z0: number;
  z1: number;
  /** unit direction of the centre line, and the normal to its left */
  u: Pt;
  n: Pt;
  /** the two ends of the centre line, in its own direction */
  ends: [Pt, Pt];
  /** how far the body runs past each end. Only the winner of a node extends */
  ext: [number, number];
  trim: [Trim | undefined, Trim | undefined];
}

/** An end of a wall at a node, or — with no `end` — a wall running through it */
interface Incident {
  body: JoinBody;
  end?: 0 | 1;
}

const dot = (a: Pt, b: Pt): number => a.x * b.x + a.y * b.y;
const cross = (a: Pt, b: Pt): number => a.x * b.y - a.y * b.x;
const along = (p: Pt, d: Pt, k: number): Pt => ({ x: p.x + d.x * k, y: p.y + d.y * k });
const same = (p: Pt, q: Pt): boolean => Math.abs(p.x - q.x) <= POINT_EPS && Math.abs(p.y - q.y) <= POINT_EPS;

/** Where the line through `p` along `d` meets the line through `q` along `e` (parallel: none) */
function meet(p: Pt, d: Pt, q: Pt, e: Pt): Pt | undefined {
  const den = cross(d, e);
  if (Math.abs(den) < PARALLEL_EPS) return undefined;
  return along(p, d, cross({ x: q.x - p.x, y: q.y - p.y }, e) / den);
}

/** The direction out of a wall at one of its ends (an end runs against it) */
const outward = (b: JoinBody, end: 0 | 1): Pt =>
  end === 0 ? { x: -b.u.x, y: -b.u.y } : b.u;

/** The direction into a wall from one of its ends */
const inward = (b: JoinBody, end: 0 | 1): Pt => outward(b, end === 0 ? 1 : 0);

/** The centre line in ascending coordinate order — the spelling the election breaks ties by */
function lineKey(b: JoinBody): [number, number, number, number] {
  const [p, q] = b.ends;
  const first = p.x < q.x || (p.x === q.x && p.y <= q.y);
  return first ? [p.x, p.y, q.x, q.y] : [q.x, q.y, p.x, p.y];
}

/** The election. Negative when `x` beats `y` */
function beats(x: Incident, y: Incident): number {
  if ((x.end === undefined) !== (y.end === undefined)) return x.end === undefined ? -1 : 1;
  if (x.body.a !== y.body.a) return y.body.a - x.body.a;
  const kx = lineKey(x.body);
  const ky = lineKey(y.body);
  for (let i = 0; i < 4; i++) if (kx[i]! !== ky[i]!) return kx[i]! - ky[i]!;
  return 0;
}

/**
 * How far the winner has to run past the node so that its face carries the whole cut edge of a
 * losing end. The loser is cut back to the winner's face, and that cut edge reaches as far as the
 * loser's own sides do — at a right angle exactly half the loser's thickness, further where the
 * loser leans back over the winner. A loser running along the winner needs no extension: the two
 * simply butt.
 */
function extensionFor(winner: Incident, loser: Incident, p: Pt): number {
  if (winner.end === undefined) return 0;
  const w = outward(winner.body, winner.end);
  const v = inward(loser.body, loser.end!);
  if (Math.abs(cross(winner.body.u, v)) < PARALLEL_EPS) return 0;
  const side = dot(v, winner.body.n) >= 0 ? 1 : -1;
  const face = along(p, winner.body.n, side * winner.body.a);
  let e = 0;
  for (const s of [1, -1]) {
    const q = meet(face, winner.body.u, along(p, loser.body.n, s * loser.body.a), v);
    if (q) e = Math.max(e, dot({ x: q.x - p.x, y: q.y - p.y }, w));
  }
  return e;
}

/** The face a losing end is cut back to — the winner's side, or its end cap when the two run along each other */
function trimFor(winner: Incident, loser: Incident, p: Pt): Trim | undefined {
  const v = inward(loser.body, loser.end!);
  const z = { z0: winner.body.z0, z1: winner.body.z1 };
  if (Math.abs(cross(winner.body.u, v)) < PARALLEL_EPS) {
    if (winner.end === undefined) return undefined;
    const w = outward(winner.body, winner.end);
    return { q: along(p, w, winner.body.ext[winner.end]), m: w, ...z };
  }
  const side = dot(v, winner.body.n) >= 0 ? 1 : -1;
  return {
    q: along(p, winner.body.n, side * winner.body.a),
    m: { x: winner.body.n.x * side, y: winner.body.n.y * side },
    ...z,
  };
}

/**
 * Whether `p` lies on the centre line of `b` without being one of its ends.
 * **Lying on the line is `EPS`**, the same tolerance the rest of the geometry uses for two edges
 * being collinear — not `POINT_EPS`, which is the wider "on the edge of a region" of a column
 */
function runsThrough(b: JoinBody, p: Pt): boolean {
  if (same(p, b.ends[0]) || same(p, b.ends[1])) return false;
  const d = { x: p.x - b.ends[0].x, y: p.y - b.ends[0].y };
  const s = dot(d, b.u);
  const len = dot({ x: b.ends[1].x - b.ends[0].x, y: b.ends[1].y - b.ends[0].y }, b.u);
  return s > 0 && s < len && Math.abs(cross(b.u, d)) <= EPS;
}

/** Rounded to the millimetre — coordinates are millimetres, so a node is one cell */
const cellKey = (p: Pt): string => `${Math.round(p.x)}|${Math.round(p.y)}`;

/**
 * Join the walls of one level, in place. Two passes: every winner is elected and extended before
 * any loser is cut back, because a loser is cut back to the winner's **extended** face.
 */
function joinLevel(bodies: JoinBody[]): void {
  const nodes = new Map<string, { p: Pt; ends: Incident[] }>();
  for (const body of bodies) {
    for (const end of [0, 1] as const) {
      const p = body.ends[end];
      const k = cellKey(p);
      const node = nodes.get(k) ?? { p, ends: [] };
      node.ends.push({ body, end });
      nodes.set(k, node);
    }
  }

  // Walls that may run through a node without ending there, looked up by the line they lie on
  const byX = new Map<number, JoinBody[]>();
  const byY = new Map<number, JoinBody[]>();
  const oblique: JoinBody[] = [];
  for (const b of bodies) {
    const [p, q] = b.ends;
    const index = Math.abs(p.y - q.y) <= EPS ? byY : Math.abs(p.x - q.x) <= EPS ? byX : undefined;
    if (index === undefined) {
      oblique.push(b);
      continue;
    }
    const at = Math.round(index === byY ? p.y : p.x);
    const g = index.get(at) ?? [];
    g.push(b);
    index.set(at, g);
  }
  const through = (p: Pt): JoinBody[] => {
    const out: JoinBody[] = [];
    for (const d of [-1, 0, 1]) {
      for (const b of byY.get(Math.round(p.y) + d) ?? []) if (runsThrough(b, p)) out.push(b);
      for (const b of byX.get(Math.round(p.x) + d) ?? []) if (runsThrough(b, p)) out.push(b);
    }
    for (const b of oblique) if (runsThrough(b, p)) out.push(b);
    return out;
  };

  const elected: Array<{ p: Pt; winner: Incident; ends: Incident[] }> = [];
  for (const node of nodes.values()) {
    const incident: Incident[] = [...through(node.p).map((body) => ({ body })), ...node.ends];
    if (incident.length < 2) continue;
    const winner = incident.reduce((best, i) => (beats(i, best) < 0 ? i : best));
    elected.push({ p: node.p, winner, ends: node.ends });
    if (winner.end === undefined) continue;
    let e = winner.body.ext[winner.end];
    for (const loser of node.ends) {
      if (loser.body === winner.body && loser.end === winner.end) continue;
      e = Math.max(e, extensionFor(winner, loser, node.p));
    }
    winner.body.ext[winner.end] = e;
  }

  for (const { p, winner, ends } of elected) {
    for (const loser of ends) {
      if (loser.body === winner.body && loser.end === winner.end) continue;
      loser.body.trim[loser.end!] = trimFor(winner, loser, p);
    }
  }

  for (const body of bodies) {
    if (body.ext[0] === 0 && body.ext[1] === 0 && !body.trim[0] && !body.trim[1]) continue;
    for (const panel of body.panels) {
      const at: [boolean, boolean] = [
        same({ x: panel.x1, y: panel.y1 }, body.ends[0]),
        same({ x: panel.x2, y: panel.y2 }, body.ends[1]),
      ];
      const s = at[0] ? along({ x: panel.x1, y: panel.y1 }, body.u, -body.ext[0]) : { x: panel.x1, y: panel.y1 };
      const t = at[1] ? along({ x: panel.x2, y: panel.y2 }, body.u, body.ext[1]) : { x: panel.x2, y: panel.y2 };
      let foot = thicken(s.x, s.y, t.x, t.y, body.a * 2);
      for (const end of [0, 1] as const) {
        const cut = at[end] ? body.trim[end] : undefined;
        if (!cut) continue;
        // **A cut reaches only as high as the wall that made it.** A rail wins a junction against
        // a wall thinner than itself, and cutting the wall back over its whole height would take
        // a slice out of it above the rail's own top and leave a notch there. Where the winner
        // does not span the interval, the interval keeps its body and the two overlap instead
        if (panel.z0 < cut.z0 - SPAN_EPS || panel.z1 > cut.z1 + SPAN_EPS) continue;
        // The directed line whose left side is `m`. **A cut that would leave nothing does not
        // happen** — a wall swallowed whole by the one it runs into keeps the body it had
        const kept = clipHalf(foot, cut.q, { x: cut.q.x + cut.m.y, y: cut.q.y - cut.m.x }, true);
        if (kept.length >= 3) foot = kept;
      }
      panel.footprint = foot;
    }
  }
}

/** Close the junctions of every wall of the model. Levels are joined independently */
function joinWalls(boundaries: FormBoundary[]): void {
  const byLevel = new Map<string, JoinBody[]>();
  for (const b of boundaries) {
    if (!b.material || b.material.panels.length === 0) continue;
    const seg = b.segment;
    const len = segmentLength(seg);
    if (len <= EPS) continue;
    const u = { x: (seg.x2 - seg.x1) / len, y: (seg.y2 - seg.y1) / len };
    const k = b.level ?? "";
    const g = byLevel.get(k) ?? [];
    g.push({
      panels: b.material.panels,
      a: b.material.t / 2,
      z0: b.material.z0,
      z1: b.material.z1,
      u,
      n: { x: -u.y, y: u.x },
      ends: [{ x: seg.x1, y: seg.y1 }, { x: seg.x2, y: seg.y2 }],
      ext: [0, 0],
      trim: [undefined, undefined],
    });
    byLevel.set(k, g);
  }
  for (const bodies of byLevel.values()) joinLevel(bodies);
}

const spans = (z0: number, z1: number, z: number): boolean => z >= z0 - SPAN_EPS && z <= z1 + SPAN_EPS;

/**
 * 形を導く。**これが形の唯一の入口である。**
 *
 * 引数は原本と、形を決める引数だけ (切断高さ)。返る `Form` は見た目を持たない。
 */
export function derive(model: Model, opts: DeriveOptions = {}): Form {
  const cut = opts.cut ?? CUT_HEIGHT;
  const levels = levelsSorted(model);

  // ---- レベル ----
  const formLevels: FormLevel[] = levels.map((l) => {
    const pitch = levelPitch(model, l.name, levels);
    return {
      name: l.name,
      z: l.z,
      ...(l.h !== undefined ? { h: l.h } : {}),
      ...(l.slab !== undefined ? { slab: l.slab } : {}),
      ...(pitch !== undefined ? { pitch } : {}),
    };
  });
  const pitchOf = new Map(formLevels.map((l) => [l.name, l.pitch]));
  const roofSketches = opts.roofSketches ?? model.mode !== "spatial";
  const roofs = roofForms(model, roofSketches, pitchOf);
  const zOf = new Map(levels.map((l) => [l.name, l.z]));

  // ---- 空間 ----
  // Canonical order, not declaration order. The canonical form discards declaration order,
  // so a shape that reads it yields two different `Form`s for one building (promise 1)
  const index = gapIndex(model);
  const orderedSpaces = canonicalSpaceOrder(model);
  const orderedBoundaries = canonicalBoundaryOrder(model);
  const floors = new Map<string, Space[]>();
  const spaces: FormSpace[] = [];
  for (const s of orderedSpaces) {
    if (!hasRegion(s)) continue;
    const h = heff(model, s);
    const z = s.level !== undefined ? zOf.get(s.level) : undefined;
    const area = areaM2(s);
    const semiOutdoor = index.semiOutdoor.has(s.path);
    const covered = isCoveredAbove(model, s);
    const interior = interiorCandidate(s);
    if (s.level !== undefined && interior && (!semiOutdoor || covered)) {
      const row = floors.get(s.level) ?? [];
      row.push(s);
      floors.set(s.level, row);
    }
    spaces.push({
      path: s.path,
      ...(s.type !== undefined ? { type: s.type } : {}),
      ...(s.level !== undefined ? { level: s.level } : {}),
      outline: regionOf(s),
      ...(area !== undefined ? { areaM2: area } : {}),
      ...(z !== undefined && h !== undefined ? { z0: z, z1: z + h } : {}),
      indoor: interior && !semiOutdoor,
      semiOutdoor,
      outside: isOutside(s),
      void: isVoid(s),
      covered,
    });
  }

  // ---- 境界と開口 ----
  const boundaries: FormBoundary[] = [];
  const openings: FormOpening[] = [];
  const segs: FormSeg[] = [];
  // **関係の同一性の綴りは正準順で振る** — 宣言順で振ると、正準JSONが同じでも
  // `a|b@0` と `a|b@1` に割れる (ADR-0041)
  for (const [bi, b] of orderedBoundaries.entries()) {
    const wallSegs = boundarySegments(model, b, index);
    if (wallSegs.length === 0) continue;
    const room = boundaryRoom(model, b);
    const level = room?.level;
    const z0 = level !== undefined ? zOf.get(level) : undefined;
    const pitch = level !== undefined ? pitchOf.get(level) : undefined;
    const ref = boundaryRef(b, bi);

    // この境界の開口を、載っている線分ごとに集める
    const placed: Array<{ o: Opening; index: number; seg: Segment; cx: number; cy: number }> = [];
    // Canonical order, not declaration order — the index is part of the identity spelling
    for (const [oi, o] of canonicalOpeningOrder(b).entries()) {
      const p = placeBand(model, b, o, o.kind, wallSegs);
      if ("error" in p) continue;
      placed.push({ o, index: oi, seg: p.segment, cx: p.cx, cy: p.cy });
    }

    const bands = canonicalSegOrder(b).map(g => ({ g, p: placeBand(model, b, g, "seg", wallSegs) }));
    const t = b.air ? Math.min(b.t ?? RAIL_T, RAIL_T_MAX) : (b.t ?? WALL_T);
    let top: number | undefined;
    if (z0 !== undefined) {
      if (b.air) {
        const written = b.attrs["h"];
        top = z0 + (typeof written === "number" ? written : RAIL_H);
      } else if (pitch !== undefined) {
        top = z0 + pitch;
      }
    }

    for (const seg of wallSegs) {
      const mine = placed.filter((p) => sameSegment(p.seg, seg));
      const len = segmentLength(seg);
      const holes: Array<{ lo: number; hi: number; z0: number; z1: number }> = [];
      for (const p of mine) {
        const d = Math.hypot(p.cx - seg.x1, p.cy - seg.y1);
        // 開口の z: 扉は床から立ち上がり、それ以外はまぐさ高から高さのぶん下がる。
        // **窓台 (sill) は運搬層なので core は見ない** — 頭を揃えることで下端が決まる
        const oz0 =
          z0 === undefined
            ? 0
            : p.o.kind === "door"
              ? z0
              : z0 + OPENING_HEAD - (p.o.h ?? OPENING_H);
        const oz1 =
          z0 === undefined
            ? 0
            : p.o.kind === "door"
              ? z0 + (p.o.h ?? OPENING_HEAD)
              : z0 + OPENING_HEAD;
        holes.push({ lo: d - p.o.w / 2, hi: d + p.o.w / 2, z0: oz0, z1: oz1 });
        const style = p.o.attrs["style"];
        const panels = p.o.attrs["panels"];
        const sliding = typeof style === "string" && NON_SWING_OPENING_STYLES.has(style);
        const name = p.o.attrs["name"];
        openings.push({
          ref: `${ref}/${p.index}`,
          boundary: bi,
          index: p.index,
          a: b.a,
          b: b.b,
          kind: p.o.kind,
          ...(typeof name === "string" ? { name } : {}),
          ...(level !== undefined ? { level } : {}),
          segment: seg,
          cx: p.cx,
          cy: p.cy,
          w: p.o.w,
          z0: oz0,
          z1: oz1,
          t,
          ...(typeof style === "string" ? { style } : {}),
          ...(typeof panels === "number" ? { panels } : {}),
          ...(p.o.kind === "door" || (
            !isNewerVersion("1.5", model.version)
            && typeof style === "string"
            && WINDOW_SWING_STYLES.has(style)
          )
            ? (() => {
                const sw = swingOf(model, b, p.o, seg, p.cx, p.cy);
                return sw ? { swing: sw } : {};
              })()
            : {}),
          sliding,
        });
      }
      for (const [gi, { g, p }] of bands.entries()) {
        if ("error" in p || !sameSegment(p.segment, seg)) continue;
        segs.push({
          ref: `${ref}~${gi}`,
          boundary: bi,
          index: gi,
          ...(level !== undefined ? { level } : {}),
          segment: seg,
          cx: p.cx,
          cy: p.cy,
          w: g.w,
          t,
        });
      }
      boundaries.push({
        ref,
        boundary: bi,
        a: b.a,
        b: b.b,
        kind: b.kind,
        derived: b.derived === true,
        ...(level !== undefined ? { level } : {}),
        air: b.air === true,
        segment: seg,
        ...(b.kind === "wall" && z0 !== undefined && top !== undefined && len > EPS
          ? { material: { t, z0, z1: top, panels: panelsOf(seg, t, z0, top, holes) } }
          : {}),
      });
    }
  }

  // The bodies of the walls are settled here, once every wall of every level is known — a
  // junction is a fact about two walls, so no single boundary can answer it on its own
  joinWalls(boundaries);

  // ---- 柱 ----
  const columns: FormColumn[] = [];
  for (const l of levels) {
    const pitch = pitchOf.get(l.name);
    if (pitch === undefined) continue;
    for (const c of columnsFor(model, l.name, floors.get(l.name) ?? [])) {
      columns.push({ ...c, ref: `${l.name}/${c.grid}`, z0: l.z, z1: l.z + pitch });
    }
  }

  // ---- 縦動線 ----
  const runs: FormRun[] = verticalRuns(model).map((r) => ({ ...r, solids: runSolids(r) }));

  // ---- 敷地 (与件) ----
  const site: FormSite[] = [...model.polygons.values()].map((p) => ({
    path: p.path,
    points: p.points,
    areaM2: polygonAreaM2(p.points),
  }));

  // ---- Area-hosted components ----
  const components = placedComponents(model).components;
  const { beams, foundations } = structuralMembers(model);

  // ---- 平面 ----
  const voids = orderedBoundaries.filter(b => b.kind === "void");
  const plans = levels.map((l) =>
    planOf(model, l.name, l.z + cut, cut, voids, { spaces, boundaries, openings, columns, roofs, beams, foundations }),
  );

  return {
    ...(model.mode === "spatial" ? { mode: model.mode, unresolved: unresolvedBoundaries(model, index, orderedSpaces) } : {}),
    input: { cut, ...(roofs.length ? { roofSketches } : {}) },
    levels: formLevels,
    spaces,
    boundaries,
    openings,
    ...(components.length > 0 ? { components } : {}),
    segs,
    slabs: replaceRoofSlabs(slabs(model, orderedSpaces, index.semiOutdoor), roofs),
    ...(roofs.length ? { roofs } : {}),
    columns,
    ...(beams.length ? { beams } : {}),
    ...(foundations.length ? { foundations } : {}),
    runs,
    site,
    plans,
  };
}

function planOf(
  model: Model,
  level: string,
  cutZ: number,
  cut: number,
  voids: Boundary[],
  form: Pick<Form, "spaces" | "boundaries" | "openings" | "columns" | "roofs" | "beams" | "foundations">,
): FormPlan {
  const entities: PlanEntity[] = [];

  // 空間の領域 — 切断面が気積を切った姿
  for (const s of form.spaces) {
    if (s.level !== level) continue;
    for (const poly of s.outline) {
      entities.push({ class: "cut", of: "space", ref: s.path, polygon: poly });
    }
  }

  // 境界 — 物があれば開口で割られた区間のうち切断面を含むもの、無ければ芯線分だけ
  for (const b of form.boundaries) {
    if (b.level !== level) continue;
    if (!b.material) {
      entities.push({
        class: "cut",
        of: "boundary",
        ref: b.ref,
        lines: [{ x1: b.segment.x1, y1: b.segment.y1, x2: b.segment.x2, y2: b.segment.y2 }],
      });
      continue;
    }
    // An interval carries **both the footprint (its body, with the junctions settled) and the
    // centre line**. Whether to draw it as something thick or as a single line (a rail or a fence
    // that does not enclose) is a judgement about appearance, so the consumer chooses.
    // The junction takes the axis of the body off the centre line, so the centre line cannot be
    // recovered from the outline
    for (const p of b.material.panels) {
      entities.push({
        class: spans(p.z0, p.z1, cutZ) ? "cut" : p.z1 < cutZ ? "below" : "above",
        of: "boundary",
        ref: b.ref,
        polygon: p.footprint,
        lines: [{ x1: p.x1, y1: p.y1, x2: p.x2, y2: p.y2 }],
      });
    }
  }

  // 開口 — 建具そのもの (切断面に掛かるか、下にあるか)
  for (const o of form.openings) {
    if (o.level !== level) continue;
    const g = bandLine(o.segment, o.cx, o.cy, o.w);
    entities.push({
      class: spans(o.z0, o.z1, cutZ) ? "cut" : o.z1 < cutZ ? "below" : "above",
      of: "opening",
      ref: o.ref,
      polygon: thicken(g.x1, g.y1, g.x2, g.y2, o.t),
      lines: [g],
    });
    if (!o.swing) continue;
    const sw = o.swing;
    entities.push({
      class: "swing",
      of: "opening",
      ref: o.ref,
      lines: [{ x1: sw.hinge.x, y1: sw.hinge.y, x2: sw.leaf.x, y2: sw.leaf.y }],
      ...(o.sliding
        ? {}
        : {
            arc: {
              cx: sw.hinge.x,
              cy: sw.hinge.y,
              r: o.w,
              from: sw.leaf,
              to: sw.jamb,
              ccw: sw.ccw,
            },
          }),
    });
  }

  // 柱
  for (const c of form.columns) {
    if (c.level !== level) continue;
    entities.push({
      class: spans(c.z0, c.z1, cutZ) ? "cut" : "below",
      of: "column",
      ref: c.ref,
      polygon: columnRect(c),
    });
  }

  // 縦動線 — 上る走りは切断面で切れ、下りる走りはその残りに現れる
  for (const d of runDrawsForLevel(model, level, cut)) {
    const cls: PlanClass = d.dir === "up" ? "cut" : "below";
    if (d.outline.length > 0) entities.push({ class: cls, of: "run", ref: d.path, role: "outline", lines: d.outline });
    if (d.treads.length > 0) entities.push({ class: cls, of: "run", ref: d.path, role: "tread", lines: d.treads });
    if (d.breaks.length > 0) entities.push({ class: "cut", of: "run", ref: d.path, role: "break", lines: d.breaks });
    for (const a of d.arrows) {
      entities.push({
        class: cls,
        of: "run",
        ref: d.path,
        role: "arrow",
        lines: [{ x1: a.x1, y1: a.y1, x2: a.x2, y2: a.y2 }],
        anchor: { x: a.x1, y: a.y1, up: a.up },
      });
    }
    if (d.anchor) entities.push({ class: "anchor", of: "run", ref: d.path, anchor: d.anchor });
  }

  // 上部吹抜けの投影 — 切断面より上のものが下階の平面に落ちる。
  // **落とすのは導出された形である** — 割付で落とすと、切られた吹抜けが切られる前の姿で出る
  for (const b of voids) {
    const sa = model.spaces.get(b.a);
    const sb = model.spaces.get(b.b);
    if (!sa?.level || !sb?.level) continue;
    const za = model.levels[sa.level]?.z;
    const zb = model.levels[sb.level]?.z;
    if (za === undefined || zb === undefined) continue;
    const lower = za < zb ? sa : sb;
    const upper = za < zb ? sb : sa;
    if (lower.level !== level) continue;
    for (const poly of regionOf(upper)) {
      entities.push({ class: "above", of: "space", ref: upper.path, polygon: poly });
    }
  }

  for (const member of memberPlanEntities(form, level, cutZ)) entities.push(member);
  return { level, cut, cutZ, entities };
}
