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
import { hasCeiling, CEILING_T, ROOF_T, slabs, type Slab } from "./fabric.js";
import { boundarySegments, gapIndex, placeBand, segmentLength, unresolvedBoundaries, type UnresolvedBoundary, type Segment } from "./graph.js";
import {
  hasRegion,
  hasPolygonAllocation,
  areaM2,
  columnsFor,
  sectionRectangle as columnRect,
  heff,
  isCoveredAbove,
  SourceError,
  isSemiOutdoor,
  interiorCandidate,
  levelsSorted,
  polyBounds,
  polygonAreaM2,
  rectToPoly,
  regionOf,
  srcRef, type Boundary,
  type BoundaryKind,
  type Column,
  type Model,
  type Opening,
  type Pt,
  type Space,
  compareCanonical,
  canonicalBoundaryOrder,
  canonicalOpeningOrder,
  canonicalSegOrder,
  canonicalSpaceOrder,
  isOutside,
  isVoid,
  isNewerVersion, usesMuro2,
} from "./model.js";
import { finishStairs } from "./stair-placements.js";
import { placeDetails } from "./placed-details.js";
import { applyJointPlans, jointModel, resolveJoints, type JointInstance } from "./joints.js";
import { resolveDetail, resolveInstance, type DetailInstance, type FormDetail } from "./detail.js";
import { memberPlanEntities } from "./member-plans.js";
import { joinWalls } from "./wall-joins.js";
import { thicken, overlaps } from "./poly.js";
import { EPS, SPAN_EPS } from "./tolerance.js";
import { structuralMembers, type FormMember, type FormFoundation } from "./members.js";
import { placedComponents, type PlacedComponent } from "./components.js";
import {
  CUT_HEIGHT,
  ARROW_SPAN_MIN,
  DEFAULT_RISER_MAX,
  ENTRY_LANDING,
  LANDING_MIN,
  LANE_ESCALATOR,
  runDecls,
  SLAB_T,
  STEP_MARK,
  TREAD_SOLID,
  TREAD_TARGET,
} from "./run-spec.js";
import {
  runDrawsForLevel,
  runSolids,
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

/** Read only inputs available before the detail binding. */
export function openingInput(input: Record<string, unknown>, kind: Opening["kind"]) {
  const height = Number(input.h ?? (kind === "door" ? OPENING_HEAD : OPENING_H));
  const sill = Number(input.sill ?? (kind === "door" ? 0 : OPENING_HEAD - height));
  return {width: input.w === undefined ? undefined : Number(input.w), height, sill, head:sill+height};
}

export function openingInterval(model: Model, opening: Opening, level = 0): [number, number] {
  const decl = opening.detail ? model.details!.get(opening.detail) : undefined;
  const binding = decl?.bindings.opening;
  if (binding && !decl?.readsOpening) return [level + binding.sill, level + binding.head];
  const door = opening.kind === "door";
  const height = opening.h ?? (door ? OPENING_HEAD : OPENING_H);
  if (usesMuro2(model) && typeof opening.attrs.sill === "number") {
    const bottom = level + opening.attrs.sill;
    return [bottom, bottom + height];
  }
  const head = level + OPENING_HEAD;
  return door ? [level, level + height] : [head - height, head];
}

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

import { voidRegions, heightRegions, envelopes, regionAtCut, type HeightRegion } from "./height-regions.js";
export interface FormSpace {
  heightRegions?: HeightRegion[];
  detail?: string;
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
  /** Muro 2.0 type name. The placement keeps its own ref. */
  asset?: string;
  detail?: string;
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
  /** Fitted specification band at the plan cut, measured along the datum. */
  footprint?: Pt[];
  stations?: [number,number];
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
  guards?:import("./bodies.js").FormBody[];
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
export type PlanRole = "rail" | "outline" | "tread" | "break" | "arrow";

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

import { applyPlanDetails, operation, spans, wallPanelClass, type PlanReplacement } from "./placements.js";
export interface FormPlan {
  replacements?:PlanReplacement[];
  heights?: (HeightRegion & {space:string})[];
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
import {type ProfileGeometry} from "./profiles.js";
import {buildStoreys,flatStairArrivals,type Storeys} from "./storeys.js";
export interface Form {
  storeys?:Storeys;
  profile?:ProfileGeometry;
  joints?: JointInstance[];
  details?: FormDetail[];
  detailInstances?: DetailInstance[];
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
export function boundaryRoom(model: Model, b: Boundary): Space | undefined {
  const sa = model.spaces.get(b.a);
  const sb = model.spaces.get(b.b);
  if (sa && hasRegion(sa)) return sa;
  if (sb && hasRegion(sb)) return sb;
  return sa ?? sb;
}

// Parsing resolves opening dimensions before jointModel builds its private
// view. Read an unambiguous bind here without making it a written boundary
// attribute. jointModel still checks ownership, scope and conflicts.
export function wallThickness(model: Model, b: Boundary): number {
  if (b.t !== undefined) return b.t;
  let bound: number | undefined;
  for (const a of b.attachments ?? []) {
    const t = model.details?.get(a.detail)?.bindings.decisions?.t;
    if (t === undefined) continue;
    if (bound !== undefined || a.scope === "local" || !(t > 0)) return WALL_T;
    bound = t;
  }
  return bound ?? WALL_T;
}

/** Use the same room and wall as the body builder. The opening may be
 * on either side of a boundary written in either order. */
export function openingDetail(model: Model, b: Boundary, o: Opening, pitch: number, cut = CUT_HEIGHT) {
  const decl = model.details!.get(o.detail!)!;
  const room = boundaryRoom(model, b)!;
  const scope = o.scope ?? (decl.mixed ? "both" : "opening");
  const insert = o.insert;
  try {
    if (scope === "both" && room.profiles?.ceiling)
      throw new SourceError(o.line, "The detail needs a constant ceiling at this opening", b.file);
    const ceilingTop = scope === "both" && hasCeiling(room, isSemiOutdoor(model, room)) ? heff(model, room) : undefined;
    const ceiling = ceilingTop === undefined ? undefined : ceilingTop - CEILING_T;
    const inputs = decl.readsOpening ? { cut, input: openingInput({
      ...(o.ref ? model.assets.get(o.ref)?.attrs : {}), ...o.requested
    },o.kind) } : decl.projectOpenings && cut !== CUT_HEIGHT ? {cut} : {};
    const host = { ...inputs, thickness: wallThickness(model, b), scope, ...(ceiling !== undefined ? { ceiling } : {}) } as const;
    const detail = resolveInstance(decl, host, pitch, insert !== undefined);
    return { ...detail, room: room.path, host, insert } as const;
  } catch (e) {
    if (!(e instanceof SourceError)) throw e;
    const file = e.file ?? decl.file;
    const source = (file ? file + ", " : "") + "line " + e.line;
    throw new SourceError(o.line, `Detail ${decl.path} (${source}) at ${o.attrs.name ?? o.kind} in ${room.path}: ${e.raw}`, b.file);
  }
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
export { thicken };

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
    return { poly, bottom: s.bottom ?? poly.map(() => s.z0), top: s.top ?? poly.map(() => s.z1) };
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

/**
 * 形を導く。**これが形の唯一の入口である。**
 *
 * 引数は原本と、形を決める引数だけ (切断高さ)。返る `Form` は見た目を持たない。
 */
export function derive(model: Model, opts: DeriveOptions = {}): Form {
  const form = deriveBase(model, opts);
  applyPlanDetails(form);
  applyJointPlans(form);
  return form;
}

/** Keep the ordinary plan cuts available until a sheet selects its local insertions. */
export function deriveBase(model: Model, opts: DeriveOptions = {}): Form {
  if (model.curveIssue) throw model.curveIssue;
  model=jointModel(model);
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
  // An ordinary room profile does not require fitting the building envelope.
  // Preserve run cutouts and hosts without a ceiling on their existing path.
  const runHosts = new Set(orderedBoundaries.flatMap((b) =>
    b.kind === "stair" || b.kind === "shaft" ? [b.a, b.b] : []));
  const stacked = usesMuro2(model) && roofs.length > 1 &&
    roofs.every(r => r.thickness > 0 && !r.assumptions.length && r.faces.length &&
      Math.abs(r.modeledProjectionM2 - r.projectedAreaM2) <= 1e-6) &&
    roofs.some((r,i)=>roofs.slice(0,i).some(q=>r.level===q.level && overlaps(q.outline,r.outline)));
  const shaped = stacked || orderedBoundaries.some((b) => b.route || b.stations || b.limits) ||
    model.roofs?.some((r) => r.trim || r.lining || r.surface || r.partial) === true ||
    orderedSpaces.some((s) => s.profiles && (runHosts.has(s.path) || !hasCeiling(s, index.semiOutdoor.has(s.path))));
  const voids = orderedBoundaries.filter(b => b.kind === "void");
  const upper = new Map<string,Space[]>();
  if (!shaped && usesMuro2(model)) for (const b of voids) {
    const a = model.spaces.get(b.a), c = model.spaces.get(b.b);
    if (!a?.level || !c?.level || !hasRegion(a) || !hasRegion(c)) continue;
    const [low,high] = zOf.get(a.level)! < zOf.get(c.level)! ? [a,c] : [c,a];
    if (!isVoid(high) || isVoid(low)) continue;
    const list = upper.get(low.path) ?? [];
    list.push(high);
    upper.set(low.path,list);
  }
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
    const varying = (!shaped && !!s.profiles) || !!s.jointFloor || s.attrs["ceiling-z"] != null ||
      s.areas.some((a) => a.attrs["floor-z"] != null || a.attrs["ceiling-z"] != null);
    const floorOnly = isOutside(s) || semiOutdoor;
    const runFloor = varying && runDecls(s).some(r=>r.device!=="lift") &&
      !s.profiles?.ceiling && s.attrs["ceiling-z"] == null && !s.areas.some(a=>a.attrs["ceiling-z"] != null);
    if (varying && (z == null || isVoid(s) || (!floorOnly && (h == null || !runFloor && !hasCeiling(s, semiOutdoor)))))
      throw new SourceError(s.line, "Missing base room elevations at " + s.path, s.file);
    if (isOutside(s) && s.profiles?.floor)
      throw new SourceError(s.line, "Use a named floor area on an outdoor space", s.file);
    if (floorOnly && (s.attrs["ceiling-z"] != null || s.profiles?.ceiling))
      throw new SourceError(s.line, "An outdoor space cannot set a ceiling elevation", s.file);
    let regions = varying ? heightRegions(model, s, z!, floorOnly ? undefined : z! + h! - (runFloor ? 0 : CEILING_T), shaped) : undefined;
    const openings = upper.get(s.path);
    if (openings && !floorOnly && z != null && h != null && hasCeiling(s,semiOutdoor) && model.levels[s.level!]!.slab) {
      const nextZ = zOf.get(openings[0]!.level!)!;
      if (z + h <= nextZ) regions = voidRegions(s, regions, z, z+h-CEILING_T, nextZ, openings);
    }
    spaces.push({
      ...(regions ? { heightRegions: regions } : {}),
      path: s.path,
      ...(typeof s.attrs.detail === "string" ? { detail: s.attrs.detail } : {}),
      ...(s.type !== undefined ? { type: s.type } : {}),
      ...(s.level !== undefined ? { level: s.level } : {}),
      outline: regionOf(s),
      ...(area !== undefined ? { areaM2: area } : {}),
      ...(!regions && z !== undefined && h !== undefined ? { z0: z, z1: z + h } : {}),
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
  const instances: DetailInstance[] = [];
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
    const t = b.air ? Math.min(b.t ?? RAIL_T, RAIL_T_MAX) : wallThickness(model, b);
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
        const [oz0, oz1] = z0 === undefined ? [0, 0] : openingInterval(model, p.o, z0);
        holes.push({ lo: d - p.o.w / 2, hi: d + p.o.w / 2, z0: oz0, z1: oz1 });
        const style = p.o.attrs["style"];
        const panels = p.o.attrs["panels"];
        const sliding = typeof style === "string" && NON_SWING_OPENING_STYLES.has(style);
        const rawName = p.o.attrs["name"];
        const name = typeof rawName === "number" && usesMuro2(model) ? String(rawName) : rawName;
        const openingRef = `${ref}/${p.index}`;
        if (p.o.detail && pitch !== undefined && b.kind === "wall" && !b.air) {
          // A file move may change diagnostics, never the geometry or its serialization.
          instances.push(Object.defineProperty({
            ...openingDetail(model, b, p.o, pitch, cut), ref: openingRef, boundaryRef: ref,
            ...(typeof name === "string" ? { label: name } : {}),
          }, "source", {value:srcRef(p.o.line,b.file)}));
        }
        openings.push({
          ref: openingRef,
          boundary: bi,
          index: p.index,
          a: b.a,
          b: b.b,
          kind: p.o.kind,
          ...(usesMuro2(model) && p.o.ref ? { asset: p.o.ref } : {}),
          ...(p.o.detail ? { detail: p.o.detail } : {}),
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
  joinWalls(boundaries, !shaped && usesMuro2(model));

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
  const plans = levels.map((l) =>
    planOf(model, l.name, l.z + cut, cut, voids, { spaces, boundaries, openings, columns, roofs, beams, foundations }),
  );

  const derived:Form = {
    ...(model.mode === "spatial" ? { mode: model.mode, unresolved: unresolvedBoundaries(model, index, orderedSpaces) } : {}),
    input: { cut, ...(roofs.length ? { roofSketches } : {}) },
    levels: formLevels,
    spaces,
    boundaries,
    openings,
    ...(model.details?.size ? {
      details: [...model.details.values()].filter(d => !d.needsHost)
        .sort((a, b) => compareCanonical(a.path, b.path)).map(d => resolveDetail(d)),
      ...(instances.length ? { detailInstances: instances } : {}),
    } : {}),
    ...(components.length > 0 ? { components } : {}),
    segs,
    slabs: replaceRoofSlabs(envelopes(model, slabs(model, orderedSpaces, index.semiOutdoor), spaces), roofs),
    ...(roofs.length ? { roofs } : {}),
    columns,
    ...(beams.length ? { beams } : {}),
    ...(foundations.length ? { foundations } : {}),
    runs,
    site,
    plans,
  };
  if (shaped) buildStoreys(model, derived, orderedBoundaries);
  else if(usesMuro2(model)) flatStairArrivals(model,derived,orderedBoundaries);
  resolveJoints(model,derived,orderedBoundaries);
  finishStairs(model,derived);
  placeDetails(model,derived);
  return derived;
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
    const slices = s.heightRegions?.map((r) => regionAtCut(r, cutZ)).filter((p) => p.length) ?? s.outline;
    for (const poly of slices) {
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
    const byHeight = usesMuro2(model);
    for (const [i, p] of b.material.panels.entries()) {
      entities.push({
        class: wallPanelClass(b, i, cutZ, byHeight),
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
    if (o.swing && (!usesMuro2(model) || o.kind !== "door" || spans(o.z0, o.z1, cutZ)))
      entities.push(operation(o));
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
        lines: a.trace ?? [{ x1: a.x1, y1: a.y1, x2: a.x2, y2: a.y2 }],
        anchor: { x: a.x1, y: a.y1, up: a.up },
      });
    }
    if (d.anchor) entities.push({ class: "anchor", of: "run", ref: d.path, anchor: d.anchor });
  }

  // 上部吹抜けの投影 — 切断面より上のものが下階の平面に落ちる。
  // **落とすのは導出された形である** — 割付で落とすと、切られた吹抜けが切られる前の姿で出る
  const projected = new Set<string>();
  for (const b of voids) {
    const sa = model.spaces.get(b.a);
    const sb = model.spaces.get(b.b);
    if (!sa?.level || !sb?.level) continue;
    const za = model.levels[sa.level]?.z;
    const zb = model.levels[sb.level]?.z;
    if (za === undefined || zb === undefined) continue;
    const lower = za < zb ? sa : sb;
    const upper = za < zb ? sb : sa;
    if (lower.level !== level || projected.has(upper.path)) continue;
    projected.add(upper.path);
    for (const poly of regionOf(upper)) {
      entities.push({ class: "above", of: "space", ref: upper.path, polygon: poly });
    }
  }

  for (const member of memberPlanEntities(form, level, cutZ)) entities.push(member);
  const heights = form.spaces.filter(s=>s.level===level).flatMap(s=>(s.heightRegions??[]).map(r=>({...r,space:s.path})));
  return {level,cut,cutZ,entities,...(heights.length?{heights}:{})};
}
