// koyu — 縦動線の導出 (ADR-0021)
// 階段・斜路・エスカレーター・昇降機は「レベル間を通れる」という一つの関係の、
// 装置の違いにすぎない。トポロジー (どのレベルとどのレベルが繋がるか) は
// 垂直境界 (type:stair — graph.ts) が持ち、ここが答えるのは形である。
//
// 形はソースに無い。空間の領域と階高と「上る向き」の宣言だけから、
// 段割り・踊り場・勾配・立体・平面の切断をルールで生成する。
// 段数も踏面も勾配も書かれない — 書かないが検査する (RUN06 / RUN07)。

import { jointModel } from "./joints.js";
import { hasFloorChanges, receivingRooms, runFloor } from "./run-floors.js";
import { directions } from "./row-fields.js";
import { SourceError, frameGridRef, framePoint, allocatedPieces, type GridFrame, hasPolygonAllocation, hasRegion, gridRef, isNewerVersion, usesMuro2, levelsSorted, regionOf, type Edge, type Model, type Pt, type Rect, type Space } from "./model.js";
import { pathStair, stairSolids, stairPlan, type Station } from "./stairs.js";
import type { StairBuild } from "./stair-spec.js";
import { boundsOf, rectToPoly, subtract } from "./poly.js";
import { EPS, SPAN_EPS } from "./tolerance.js";

import { runDecls, type RunDevice, CUT_HEIGHT, ARROW_SPAN_MIN, DEFAULT_RISER_MAX, ENTRY_LANDING,
  LANDING_MIN, LANE_ESCALATOR, SLAB_T, STEP_MARK, TREAD_SOLID, TREAD_TARGET } from "./run-spec.js";
export { runDecls, type RunDevice, CUT_HEIGHT, ARROW_SPAN_MIN, DEFAULT_RISER_MAX, ENTRY_LANDING,
  LANDING_MIN, LANE_ESCALATOR, SLAB_T, STEP_MARK, TREAD_SOLID, TREAD_TARGET };
export { RUN_KEYS, type RunDecl } from "./run-spec.js";

/** Forms of a directional run. A named stair uses its path instead. */
export type RunForm = "straight" | "return";
export const RUN_FORMS: readonly RunForm[] = ["straight", "return"];

/** 走りと踊り場の一区間。局所座標は t (走り方向) と s (進行方向の左からの幅) */
export interface RunPart {
  name?:string;
  stations?:Station[];
  /** The first tread under the upper floor opening on a self-crossing flight. */
  openFrom?:number;
  widths?:{riser:number;mm:number}[];
  cells?:Pt[][];
  /** World footprint when rect is expressed in a rotated frame. */
  outline?: Pt[];
  kind: "flight" | "landing";
  rect: Rect;
  /** 走り方向の区間 mm (t0 < t1、宣言された向きの枠で測る) */
  t0: number;
  t1: number;
  /** 幅方向の区間 mm */
  s0: number;
  s1: number;
  /**
   * t0 における高さ / t1 における高さ。**幾何はこの二つが全てである** —
   * どちらへ傾くかも、段がどちらから上がるかも、ここから決まる
   */
  z0: number;
  z1: number;
  /**
   * **人の進む向きが「t の減る向き」か。**幾何とは独立である (ADR-0021 追記)。
   * 折返しの二本目は幾何も逆 (t0 側が高い) だが、並列の下りエスカレーターは
   * 幾何は上りと同じで進む向きだけが逆である。この一語を幾何の意味でも読んだために、
   * 下りの台が鏡像に傾き、DN矢印が上向きに描かれ、二台目が平面から消えていた。
   */
  reversed: boolean;
  /** 蹴上げの数 (階段の走りのみ) */
  risers?: number;
  /** 踏面 mm (階段の走りのみ) */
  tread?: number;
  /** 並列の何台目か (エスカレーター) */
  lane?: number;
}

export interface VerticalRun {
  /** With a rotated range, rects use local frame coordinates and outlines are world geometry. */
  frame?: Pick<GridFrame, "name" | "origin" | "basis">;
  outline?: Pt[];
  /** 宣言した空間のパス */
  path: string;
  device: RunDevice;
  form: RunForm | "path";
  build?:StairBuild;
  level: string;
  /** 上の到達先レベル (無ければ undefined — lift は同レベルで閉じる) */
  upper?: string;
  z0: number;
  z1: number;
  /** 上がる高さ mm */
  rise: number;
  /** 上る向き (lift は N を入れるが意味を持たない) */
  up: Edge;
  /** 折返しの向き: R=踊り場で右へ回る (既定) */
  turn: "L" | "R";
  rect: Rect;
  /** 走り方向の全長 mm */
  length: number;
  /** 幅 (走りと直交) mm */
  width: number;
  /** 乗り込みの床の奥行 mm (走りが領域の縁から始まらないための帯) */
  entry: number;
  /** 並列の台数 (エスカレーター。他は1) */
  lanes: number;
  parts: RunPart[];
  /** 蹴上げの数 (階段のみ) */
  risers: number;
  /** 蹴上げ mm (階段のみ) */
  riser: number;
  /** 踏面 mm (階段のみ)。走りごとに違うときは**最も窮屈な走り**が代表する (RUN06) */
  tread: number;
  /** 最も急な走りの勾配 (rise/走り長)。1/N の N は 1/slope */
  slope: number;
  /** 走りの水平長の合計 mm (踊り場を含まない) */
  going: number;
}

const EDGES = new Set<string>(directions);
const OPPOSITE: Record<Edge, Edge> = { N: "S", S: "N", E: "W", W: "E" };

// ---- 局所座標 (t = 進む向き / s = 進行方向の左からの距離) ----

/**
 * 走りの局所座標 (t,s) を世界の矩形へ写す。
 * t は進む向きに 0 から、s は**進行方向の左**から測る (折返しの左右がここで決まる)
 */
export function toWorld(rect: Rect, up: Edge, t0: number, t1: number, s0: number, s1: number): Rect {
  switch (up) {
    case "N":
      return { x1: rect.x1 + s0, x2: rect.x1 + s1, y1: rect.y1 + t0, y2: rect.y1 + t1 };
    case "S":
      return { x1: rect.x2 - s1, x2: rect.x2 - s0, y1: rect.y2 - t1, y2: rect.y2 - t0 };
    case "E":
      return { x1: rect.x1 + t0, x2: rect.x1 + t1, y1: rect.y2 - s1, y2: rect.y2 - s0 };
    case "W":
      return { x1: rect.x2 - t1, x2: rect.x2 - t0, y1: rect.y1 + s0, y2: rect.y1 + s1 };
  }
}

/** 走り方向の全長と幅 */
function extent(rect: Rect, up: Edge): { length: number; width: number } {
  const dx = rect.x2 - rect.x1;
  const dy = rect.y2 - rect.y1;
  return up === "N" || up === "S" ? { length: dy, width: dx } : { length: dx, width: dy };
}

// ---- 導出 ----

/**
 * モデル中の縦動線をすべて導く。
 * 宣言が壊れている空間 (値が方位でない・領域が単一矩形でない・レベル不明) は
 * ここでは黙って落とし、check が RUN01..RUN05 として言葉にする。
 */
export function verticalRuns(model: Model): VerticalRun[] {
  model=jointModel(model);
  const levels = levelsSorted(model);
  const out: VerticalRun[] = [];
  for (const s of model.spaces.values()) {
    const run = verticalRun(model, s, levels);
    if (run) out.push(run);
  }
  return out.sort((a, b) => (a.z0 - b.z0) || (a.path < b.path ? -1 : 1));
}

/** Existing run geometry needs an axis-aligned rectangle, whichever allocation spelling supplied it. */
function singleRunRect(space: Space): Rect | undefined {
  if (!hasPolygonAllocation(space)) return space.rects.length === 1 ? space.rects[0] : undefined;
  const pieces = allocatedPieces(space);
  if (pieces.length !== 1) return undefined;
  const corners = pieces[0]!;
  const bounds = boundsOf([corners]);
  if (corners.length !== 4 || !bounds) return undefined;
  return corners.every(p => (p.x === bounds.x1 || p.x === bounds.x2) &&
    (p.y === bounds.y1 || p.y === bounds.y2)) ? bounds : undefined;
}

/** The upper enclosure can supply the common frame above a separately allocated room. */
function runFrame(model: Model, s: Space, device: RunDevice, upper?: string): Rect | undefined {
  if (s.grids.length === 1 && frameGridRef(model, s.grids[0]!.xa)) {
    return subtract(allocatedPieces(s)[0]!, regionOf(s)).length === 0 ? s.rects[0] : undefined;
  }
  if (hasPolygonAllocation(s) || s.rects.length <= 1) return singleRunRect(s);
  if (!upper || device !== "stair" || s.attrs["form"] !== "return" || isNewerVersion("1.6", model.version)) return undefined;

  const bounds = boundsOf(regionOf(s));
  if (!bounds) return undefined;
  let arrival: Space | undefined;
  for (const boundary of model.boundaries) {
    if (boundary.kind !== "stair") continue;
    const peer = boundary.a === s.path ? boundary.b : boundary.b === s.path ? boundary.a : undefined;
    if (!peer) continue;
    const space = model.spaces.get(peer);
    if (space?.level !== upper) continue;
    if (arrival && arrival !== space) return undefined;
    arrival = space;
  }
  if (!arrival) return undefined;
  const rect = singleRunRect(arrival);
  if (!rect) return undefined;
  if (!sameRect(bounds, rect) || subtract(rectToPoly(rect), regionOf(arrival)).length) return undefined;
  return rect;
}

/** Resolve a station in the run's own grid and dimension, before measuring its signed depth. */
function runStation(model: Model, s: Space, token: string, axis: "X" | "Y"): number | undefined {
  const host = s.grids[0] && frameGridRef(model, s.grids[0].xa);
  if (host) {
    const ref = frameGridRef(model, token);
    return ref?.frame === host.frame && ref.index === (axis === "X" ? 0 : 1) ? ref.coord : undefined;
  }
  const ref = gridRef(model, token);
  return ref?.axis === axis ? ref.coord : undefined;
}

/** Two ordered transverse grid spans, expressed in the run's local s coordinates. */
function returnFlightSpans(model: Model, s: Space, rect: Rect, up: Edge): [number, number, number, number] | undefined {
  const width = extent(rect, up).width;
  const written = s.attrs["flights"];
  if (written === undefined) return [0, width / 2, width / 2, width];
  if (typeof written !== "string" || isNewerVersion("1.6", model.version)) return undefined;
  const acrossX = up === "N" || up === "S";
  const axis = acrossX ? "X" : "Y";
  const min = acrossX ? rect.x1 : rect.y1;
  const max = acrossX ? rect.x2 : rect.y2;
  const ranges = written.split(",");
  if (ranges.length !== 2) return undefined;
  const ends: number[] = [];
  for (const range of ranges) {
    const tokens = range.split("..");
    if (tokens.length !== 2) return undefined;
    for (const token of tokens) {
      const coord = runStation(model, s, token, axis);
      if (coord === undefined || coord < min || coord > max) return undefined;
      ends.push(coord);
    }
  }
  const [a, b, c, d] = ends as [number, number, number, number];
  if (!(a < b && b <= c && c < d)) return undefined;
  return up === "N" || up === "W"
    ? [a - min, b - min, c - min, d - min]
    : [max - d, max - c, max - b, max - a];
}

function returnArrival(model: Model, s: Space, rect: Rect, up: Edge, entry: number): number | undefined {
  const written = s.attrs["arrival-at"];
  if (written === undefined) return entry;
  if (typeof written !== "string" || isNewerVersion("1.8", model.version)) return undefined;
  const station = runStation(model, s, written, up === "N" || up === "S" ? "Y" : "X");
  if (station === undefined) return undefined;
  switch (up) {
    case "N": return station - rect.y1;
    case "S": return rect.y2 - station;
    case "E": return station - rect.x1;
    case "W": return rect.x2 - station;
  }
}

/** 一つの空間の縦動線。宣言が無い/壊れているときは undefined */
export function verticalRun(
  model: Model,
  s: Space,
  levels = levelsSorted(model),
): VerticalRun | undefined {
  const decls = runDecls(s);
  if (decls.length !== 1) return undefined;
  const { device, value } = decls[0]!;
  if (!s.level) return undefined;
  const li = levels.findIndex((l) => l.name === s.level);
  if (li < 0) return undefined;
  const upper = levels[li + 1];
  const rect = runFrame(model, s, device, upper?.name);
  if (!rect) return undefined;

  const routed=device==="stair" && value==="path" && !!s.stair?.parts.length;
  const up = device === "lift" || routed ? "N" : (value as Edge);
  if (!routed && device !== "lift" && !EDGES.has(value)) return undefined;
  if (device === "lift" && value !== "1") return undefined;

  const formRaw = String(s.attrs["form"] ?? "straight");
  if (!RUN_FORMS.includes(formRaw as RunForm)) return undefined;
  const form = formRaw as RunForm;
  if (device !== "stair" && device !== "ramp" && form !== "straight") return undefined;

  if ((s.attrs["flights"] !== undefined || s.attrs["arrival-at"] !== undefined) &&
      (device !== "stair" || form !== "return")) return undefined;

  let z0 = levels[li]!.z;
  if (!upper && device !== "lift") return undefined; // 上る先が無い — SUF04
  let z1 = upper?.z ?? z0;
  let rise = z1 - z0;

  const turn = s.attrs["turn"] === "L" ? "L" : "R";
  const { length, width } = extent(rect, up);

  const reference = s.grids.length === 1 && frameGridRef(model, s.grids[0]!.xa);
  const frame = reference && model.frames?.get(reference.frame);
  const base = {
    ...(frame ? {frame: {name:frame.name, origin:frame.origin, basis:frame.basis},
      outline: rectToPoly(rect).map(p => framePoint(frame, p.x, p.y))} : {}),
    ...(s.stair?.build?{build:s.stair.build}:{}),
    path: s.path,
    device,
    form,
    level: s.level,
    ...(upper ? { upper: upper.name } : {}),
    z0,
    z1,
    rise,
    up,
    turn: turn as "L" | "R",
    rect,
    length,
    width,
  };
  if(routed) return pathStair(model,s,base);
  if (device === "lift") {
    return { ...base, entry: 0, lanes: 1, parts: [], risers: 0, riser: 0, tread: 0, slope: 0, going: 0 };
  }

  // 乗り込みの床 (ADR-0021)。走りは領域の縁からは始まらない — 縁から始めると、
  // 階段室の扉が段板に直接ぶつかる。近端 (と直階段では遠端) に階の床が残り、
  // そこが扉の開く場所になる。この帯は走りではないので部品にはしない (階の床である)。
  const entry = Math.max(0, numAttr(s, "entry") ?? ENTRY_LANDING);
  const usable = form === "return" ? length - entry : length - entry * 2;
  if (usable <= 0) return undefined; // 乗り込みが全長を食う — RUN05

  // 並列の台数 (エスカレーター)。一台の呼び幅は lane: (既定1200mm)。
  // 上りと下りが並ぶのが実機の姿なので、台ごとに走る向きが交互になる
  const lane = Math.max(1, numAttr(s, "lane") ?? (device === "escalator" ? LANE_ESCALATOR : width));
  const lanes = device === "escalator" ? Math.max(1, Math.floor(width / lane)) : 1;
  const laneW = device === "escalator" ? Math.min(lane, width / lanes) : width;
  const laneMargin = (width - laneW * lanes) / 2;

  const spans = form === "return" ? returnFlightSpans(model,s,rect,up) : undefined;
  const arrival = form === "return" ? returnArrival(model,s,rect,up,entry) : length-entry;
  if (arrival===undefined || arrival<0 || form==="return" && !spans) return undefined;
  if (usesMuro2(model)) {
    const receivers=receivingRooms(model,s,upper!.name);
    if (hasFloorChanges(s) || receivers.some(hasFloorChanges)) {
      const [l0,l1,r0,r1]=spans??[laneMargin,width-laneMargin,laneMargin,width-laneMargin];
      const turnLeft=form==="return" && turn==="L";
      const x=(t:number,v:number)=>worldPoint(base,t,v);
      const start={left:x(entry,turnLeft?r0:l0),right:x(entry,turnLeft?r1:l1)};
      const end=form==="return"
        ? {left:x(arrival,turnLeft?l1:r1),right:x(arrival,turnLeft?l0:r0)}
        : {left:x(arrival,l0),right:x(arrival,l1)};
      z0=runFloor(model,[s],start,z0,false);
      z1=runFloor(model,receivers,end,z1,true);
      rise=z1-z0;
      if (rise<=0) return undefined;
      Object.assign(base,{z0,z1,rise});
    }
  }
  const parts: RunPart[] = [];
  let risersTotal = 0;
  let riser = 0;
  let tread = 0;

  if (form === "return") {
    // 折返し: 幅を二分し、遠端に中間踊り場。turn:R なら第一の走りが進行方向の左
    const mid = returnLanding(s, device, rise, length - entry, width);
    const flightLen = length - entry - mid;
    if (flightLen <= 0) return undefined; // RUN05
    const [leftStart, leftEnd, rightStart, rightEnd] = spans!;
    const [aS, aE] = turn === "R" ? [leftStart, leftEnd] : [rightStart, rightEnd];
    const [bS, bE] = turn === "R" ? [rightStart, rightEnd] : [leftStart, leftEnd];
    const tA0 = entry;
    const tA1 = entry + flightLen;

    if (device === "stair") {
      risersTotal = Math.max(2, Math.ceil(rise / (numAttr(s, "riser") ?? DEFAULT_RISER_MAX)));
      riser = rise / risersTotal;
      const k = Math.min(risersTotal - 1, Math.max(1, Math.round(risersTotal / 2)));
      const zMid = z0 + k * riser;
      if (arrival >= tA1) return undefined;
      const returnLength = flightLen + (entry - arrival);
      tread = flightLen / Math.max(1, k - 1);
      parts.push(
        flight(rect, up, tA0, tA1, aS, aE, z0, zMid, false, k, flightLen / Math.max(1, k - 1)),
        landingPart(rect, up, tA1, length, leftStart, rightEnd, zMid),
        // 二本目は遠端から近端へ戻る — t が減る向きに走り、z は増える
        flight(rect, up, arrival, tA1, bS, bE, z1, zMid, true, risersTotal - k, returnLength / Math.max(1, risersTotal - k - 1)),
      );
    } else {
      const zMid = z0 + rise / 2;
      parts.push(
        flight(rect, up, tA0, tA1, aS, aE, z0, zMid, false),
        landingPart(rect, up, tA1, length, 0, width, zMid),
        flight(rect, up, tA0, tA1, bS, bE, z1, zMid, true),
      );
    }
  } else {
    const t0 = entry;
    const t1 = length - entry;
    if (device === "stair") {
      risersTotal = Math.max(2, Math.ceil(rise / (numAttr(s, "riser") ?? DEFAULT_RISER_MAX)));
      riser = rise / risersTotal;
      tread = usable / Math.max(1, risersTotal - 1);
      parts.push(flight(rect, up, t0, t1, 0, width, z0, z1, false, risersTotal, tread));
    } else {
      // 並列の台。台ごとに走る向きが交互 — 上りの隣は上から降りてくる一台である
      for (let i = 0; i < lanes; i++) {
        const s0 = laneMargin + i * laneW;
        parts.push(flight(rect, up, t0, t1, s0, s0 + laneW, z0, z1, i % 2 === 1, undefined, undefined, i));
      }
    }
  }

  const going = parts
    .filter((p) => p.kind === "flight" && (p.lane ?? 0) === 0)
    .reduce((a, p) => a + (p.t1 - p.t0), 0);

  // **踏面は走りごとに違う。**折返しの二本目は段数が多い分だけ細かいので、
  // 一本目だけを見ると窮屈な走りが検査 (RUN06) をすり抜ける。最も窮屈な走りが代表する
  const perFlight = parts.flatMap((p) => (p.kind === "flight" && p.tread ? [p.tread] : []));
  if (perFlight.length > 0) tread = Math.min(...perFlight);

  const slope = Math.max(
    ...parts
      .filter((p) => p.kind === "flight")
      .map((p) => (p.t1 - p.t0 > 0 ? Math.abs(p.z1 - p.z0) / (p.t1 - p.t0) : 0)),
  );

  if (frame) {
    for (const part of parts) part.outline = rectToPoly(part.rect).map(p => framePoint(frame, p.x, p.y));
  }
  return { ...base, entry, lanes, parts, risers: risersTotal, riser, tread, slope, going };
}

/** 走りの部品。z0/z1 は t0/t1 における高さ (走る向きは reversed が言う) */
function flight(
  rect: Rect,
  up: Edge,
  t0: number,
  t1: number,
  s0: number,
  s1: number,
  z0: number,
  z1: number,
  reversed: boolean,
  risers?: number,
  tread?: number,
  lane?: number,
): RunPart {
  return {
    kind: "flight",
    rect: toWorld(rect, up, t0, t1, s0, s1),
    t0,
    t1,
    s0,
    s1,
    z0,
    z1,
    reversed,
    ...(risers !== undefined ? { risers } : {}),
    ...(tread !== undefined ? { tread } : {}),
    ...(lane !== undefined ? { lane } : {}),
  };
}

function landingPart(
  rect: Rect,
  up: Edge,
  t0: number,
  t1: number,
  s0: number,
  s1: number,
  z: number,
): RunPart {
  return {
    kind: "landing",
    rect: toWorld(rect, up, t0, t1, s0, s1),
    t0,
    t1,
    s0,
    s1,
    z0: z,
    z1: z,
    reversed: false,
  };
}

function numAttr(s: Space, key: string): number | undefined {
  const v = s.attrs[key];
  return typeof v === "number" ? v : undefined;
}

/**
 * 折返しの中間踊り場の奥行 mm。`landing:` があればそれ、無ければ導く。
 *
 * 走り長・踏面・踊り場は一つの式で結ばれていて、書けるのは高々二つである。
 * 領域 (平面が決める) と目標踏面 (快適さの定数) を与えると、踊り場は残余として決まる。
 * 逆に踊り場を書けば踏面が残余になる — **設計者が握りたいのは踏面の快適さ**なので、
 * 既定では残余を踊り場へ寄せる。踊り場が設計量になる場合は `landing:` で書き、
 * その結果の踏面は RUN06 が検査する (ADR-0021)。
 */
function returnLanding(
  s: Space,
  device: RunDevice,
  rise: number,
  length: number,
  width: number,
): number {
  const written = numAttr(s, "landing");
  if (written !== undefined) return Math.max(LANDING_MIN, written);
  if (device !== "stair") {
    // 斜路: 走りが長いほど勾配が緩い。踊り場は要る分だけ (幅の半分か最小値)
    return Math.max(LANDING_MIN, Math.min(width / 2, length / 3));
  }
  const target = numAttr(s, "tread") ?? TREAD_TARGET;
  const riserMax = numAttr(s, "riser") ?? DEFAULT_RISER_MAX;
  const n = Math.max(2, Math.ceil(rise / riserMax));
  const k = Math.min(n - 1, Math.max(1, Math.round(n / 2)));
  const treads = Math.max(1, Math.max(k - 1, n - k - 1));
  return Math.max(LANDING_MIN, Math.min(length - treads * target, length - LANDING_MIN));
}

/** 勾配の 1/N 表記 (N は小数第1位) */
export function slopeText(slope: number): string {
  if (slope <= 0) return "—";
  return `1/${(1 / slope).toFixed(1).replace(/\.0$/, "")}`;
}

// ---- 局所座標の点 ----

/** 走りの局所座標 (t,s) を世界の点へ (toWorld の点版 — 向きが保たれる) */
export function toPoint(rect: Rect, up: Edge, t: number, s: number): Pt {
  switch (up) {
    case "N":
      return { x: rect.x1 + s, y: rect.y1 + t };
    case "S":
      return { x: rect.x2 - s, y: rect.y2 - t };
    case "E":
      return { x: rect.x1 + t, y: rect.y2 - s };
    case "W":
      return { x: rect.x2 - t, y: rect.y1 + s };
  }
}

/** A position measured along a run, expressed in world plan coordinates. */
export function runPoint(run: VerticalRun, t: number, s: number): Pt {
  return worldPoint(run, t, s);
}

function worldPoint(run: Pick<VerticalRun, "rect" | "up" | "frame">, t: number, s: number): Pt {
  const p = toPoint(run.rect, run.up, t, s);
  return run.frame ? framePoint(run.frame, p.x, p.y) : p;
}

// ---- 立体 (ビルド) ----

/**
 * 生成された立体 — 依存ゼロの素の記述。ビュアーはこれを幾何へ写すだけで、
 * 段割りや勾配の判断は一切持たない (README の「ビュアーは答えを持たない」)
 */
export type RunSolid = (
  /** 軸平行の直方体 — 段板・踊り場・エスカレーターの端部・かご */
  | { kind: "box"; rect: Rect; z0: number; z1: number }
  /** 傾いた版 — rect の up 側へ z0→z1 で上がる厚さ t の板 (斜路・トラス・欄干) */
  | { kind: "incline"; rect: Rect; up: Edge; z0: number; z1: number; t: number }
) & { outline?: Pt[]; bottom?:number[]; top?:number[];
  component?:"stair"|"handrail"|"post"|"sidewall"|"curb"; part?:string; step?:number };

/** 縦動線の三次元形状。段は段として、斜路は傾いた版として立ち上がる */
export function runSolids(run: VerticalRun): RunSolid[] {
  if(run.form==="path" || run.build) return stairSolids(run);
  const solids = localRunSolids(run);
  if (run.frame) {
    const frame = run.frame;
    for (const solid of solids) solid.outline = rectToPoly(solid.rect).map(p => framePoint(frame, p.x, p.y));
  }
  return solids;
}

function localRunSolids(run: VerticalRun): RunSolid[] {
  const out: RunSolid[] = [];
  if (run.device === "lift") {
    const m = Math.min(300, (run.rect.x2 - run.rect.x1) / 6, (run.rect.y2 - run.rect.y1) / 6);
    out.push({
      kind: "box",
      rect: { x1: run.rect.x1 + m, y1: run.rect.y1 + m, x2: run.rect.x2 - m, y2: run.rect.y2 - m },
      z0: run.z0 + 60,
      z1: run.z0 + 2400,
    });
    return out;
  }

  for (const p of run.parts) {
    if (p.kind === "landing") {
      out.push({ kind: "box", rect: p.rect, z0: p.z0 - SLAB_T, z1: p.z0 });
      continue;
    }
    const len = p.t1 - p.t0;
    // **傾きは z から決める。**reversed (人の進む向き) では決めない —
    // 下りのエスカレーターは幾何としては上りと同じ向きに傾いている
    const dir = p.z1 >= p.z0 ? run.up : OPPOSITE[run.up];
    const zLow = Math.min(p.z0, p.z1);
    const zHigh = Math.max(p.z0, p.z1);

    if (run.device === "stair") {
      const k = p.risers ?? 1;
      const treads = Math.max(1, k - 1);
      const d = len / treads;
      const rise = (zHigh - zLow) / k;
      for (let i = 1; i <= treads; i++) {
        // 走る向きに i 段目。段板は蹴上げ+控えの厚みを持ち、隣と重なって連続した段形になる
        const fromT1 = p.z0 > p.z1; // 高いのが t0 側なら、段は t1 から t0 へ上がる
        const a = fromT1 ? p.t1 - i * d : p.t0 + (i - 1) * d;
        const b = fromT1 ? p.t1 - (i - 1) * d : p.t0 + i * d;
        const top = zLow + i * rise;
        out.push({
          kind: "box",
          rect: toWorld(run.rect, run.up, Math.min(a, b), Math.max(a, b), p.s0, p.s1),
          z0: top - rise - TREAD_SOLID,
          z1: top,
        });
      }
      continue;
    }
    // 斜路・エスカレーター: 傾いた版。dir 側へ上がる
    out.push({ kind: "incline", rect: p.rect, up: dir, z0: zLow, z1: zHigh, t: SLAB_T });
    if (run.device === "escalator") {
      // 欄干 (両側の傾いた薄板) — 一台ごとに二枚。見た目がエスカレーターになる最小
      const bal = Math.min(140, (p.s1 - p.s0) / 8);
      for (const [q0, q1] of [
        [p.s0, p.s0 + bal],
        [p.s1 - bal, p.s1],
      ] as const) {
        out.push({
          kind: "incline",
          rect: toWorld(run.rect, run.up, p.t0, p.t1, q0, q1),
          up: dir,
          z0: zLow + 900,
          z1: zHigh + 900,
          t: 100,
        });
      }
    }
  }
  return out;
}

// ---- 平面 (切断) ----

export interface Seg2 {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/**
 * 進む向きを指す線分。**文字列は持たない** — "UP" と "DN" は言葉であって形ではない
 * (docs/reference/scope.md)。この面で人が上るかどうかを `up` が言い、注記は描画側が組む
 */
export interface RunArrow extends Seg2 {
  trace?:Seg2[];
  /** この面でこの走りを進むと上るか */
  up: boolean;
}

/**
 * そのレベルで切った縦動線の作図。平面図とビュアーが共有する唯一の答え。
 * **色も線種も注記文字列も持たない** (docs/reference/scope.md / docs/reference/form/index.md)
 */
export interface RunDraw {
  path: string;
  device: RunDevice;
  /** この面に現れるのは上る走りか、下りる走りか */
  dir: "up" | "down";
  /** 段鼻 (階段) / 段の刻み (エスカレーター) */
  treads: Seg2[];
  /** 輪郭 — 走りの側線・踊り場の縁 */
  outline: Seg2[];
  /** 走りが切断面を跨ぐ位置を、走りの幅いっぱいに横切る線分。作図慣習の二本の斜線は描画側が引く */
  breaks: Seg2[];
  arrows: RunArrow[];
  /** 注記を置く座 (上る走りにだけ、一つ)。**言葉は持たない** — 数は VerticalRun にある */
  anchor?: { x: number; y: number };
}

type Interval = [number, number];

/**
 * 上る走りのうち、**切断面より下に残る**区間 (部品ごと、原点の枠での [t0,t1])。
 *
 * 判定は幾何 — 部品の z の範囲と切断面の高さだけで決まる。部品の番号 (何本目か) では
 * 決めない。並列の台は同じ高さで切られるので、この書き方でしか二台目に窓が出ない。
 */
function upWindows(run: VerticalRun, cutZ: number): Array<Interval | undefined> {
  return run.parts.map((p) => {
    const lo = Math.min(p.z0, p.z1);
    const hi = Math.max(p.z0, p.z1);
    if (cutZ >= hi - SPAN_EPS) return [p.t0, p.t1] as [number, number]; // 丸ごと切断面より下
    if (cutZ <= lo + SPAN_EPS || hi - lo < SPAN_EPS) return undefined; // 丸ごと上 (踊り場もここ)
    const t = p.t0 + ((cutZ - p.z0) / (p.z1 - p.z0)) * (p.t1 - p.t0);
    const [a, b] = p.z0 < p.z1 ? [p.t0, t] : [t, p.t1];
    return b - a > SPAN_EPS ? ([a, b] as [number, number]) : undefined;
  });
}

/**
 * 下りる走りは、**双子の上る走りが隠した残り**に現れる。
 *
 * 平面図が「そのレベルで切った断面」である以上、同じ枠を共有する二つの走りは
 * 補い合う — 上りが切断線までを占め、その先に下りが見える。双子が無い (上る走りが
 * 無い / 枠が違う) なら、下りる走りは丸ごと見える。
 */
function downWindows(run: VerticalRun, twin: Array<Interval | undefined> | undefined): Interval[][] {
  return run.parts.map((p, i) => {
    const cover = twin?.[i];
    if (!cover) return [[p.t0, p.t1]];
    const before: Interval = [p.t0, Math.min(cover[0], p.t1)];
    const after: Interval = [Math.max(cover[1], p.t0), p.t1];
    return [before, after].filter(([lo, hi]) => hi - lo > SPAN_EPS);
  });
}

/**
 * そのレベルの平面に現れる縦動線を描く。
 *
 * 一枚の平面には二つの走りが出る — このレベルから**上る**走り (切断線で切れる) と、
 * このレベルへ**下りる**走り (下階の走りを上から見たもの)。切断より先には上る走りは
 * 描かれず、その位置から先に下りる走りが見える。これが階段が階ごとに違う姿で現れる
 * 理由であり、平面図が「そのレベルで切った断面」だという事実そのものである。
 */
export function runDrawsForLevel(model: Model, level: string, cut = CUT_HEIGHT): RunDraw[] {
  const z = model.levels[level]?.z;
  if (z === undefined) return [];
  const cutZ = z + cut;
  const runs = verticalRuns(model);
  const out: RunDraw[] = [];
  const upRuns = runs.filter((r) => r.level === level);

  for (const r of upRuns) {
    if(r.form==="path") { out.push(stairPlan(r,"up",cutZ)); continue; }
    const wins = upWindows(r, cutZ).map(w => w ? [w] : []);
    out.push(drawRun(r, wins, r.device === "lift" ? undefined : crossings(r, cutZ), "up"));
  }
  for (const r of runs.filter((x) => x.upper === level)) {
    if (r.device === "lift") continue; // かごの記号は自レベルに一つで足りる
    if(r.form==="path") {
      const twin=upRuns.find(u=>u.form==="path" && u.frame?.name===r.frame?.name && sameRect(u.rect,r.rect));
      out.push(stairPlan(r,"down",cutZ,twin));
      continue;
    }
    const twin = upRuns.find((u) => sameFrame(u, r));
    out.push(drawRun(r, downWindows(r, twin ? upWindows(twin, cutZ) : undefined), undefined, "down"));
  }
  return out;
}

function sameRect(a: Rect, b: Rect): boolean {
  return Math.abs(a.x1 - b.x1) < SPAN_EPS && Math.abs(a.y1 - b.y1) < SPAN_EPS
    && Math.abs(a.x2 - b.x2) < SPAN_EPS && Math.abs(a.y2 - b.y2) < SPAN_EPS;
}

/**
 * 同じ枠を共有する走りか。**位置だけでは足りない** — 向き (up) と形 (form) と
 * 台数が揃って初めて部品が番号どおりに対応する。向きが違う走りに双子の切断位置を
 * 当てると、鏡像の平面が出る。
 */
function sameFrame(a: VerticalRun, b: VerticalRun): boolean {
  return (
    a.frame?.name === b.frame?.name && sameRect(a.rect, b.rect) &&
    a.up === b.up &&
    a.form === b.form &&
    a.device === b.device &&
    a.parts.length === b.parts.length &&
    a.parts.every((part, i) => Math.abs(part.s0 - b.parts[i]!.s0) < SPAN_EPS && Math.abs(part.s1 - b.parts[i]!.s1) < SPAN_EPS)
  );
}

/** 走りが切断面を跨ぐ位置 (部品ごと、跨がなければ undefined) */
function crossings(run: VerticalRun, cutZ: number): Array<number | undefined> {
  return run.parts.map((p) => {
    if (p.kind !== "flight") return undefined;
    const lo = Math.min(p.z0, p.z1);
    const hi = Math.max(p.z0, p.z1);
    if (cutZ < lo || cutZ > hi || hi - lo < SPAN_EPS) return undefined;
    return p.t0 + ((cutZ - p.z0) / (p.z1 - p.z0)) * (p.t1 - p.t0);
  });
}


function drawRun(
  run: VerticalRun,
  windows: Interval[][],
  cross: Array<number | undefined> | undefined,
  dir: "up" | "down",
): RunDraw {
  const draw: RunDraw = {
    path: run.path,
    device: run.device,
    dir,
    treads: [],
    outline: [],
    breaks: [],
    arrows: [],
  };
  const seg = (t0: number, s0: number, t1: number, s1: number): Seg2 => {
    const a = runPoint(run, t0, s0);
    const b = runPoint(run, t1, s1);
    return { x1: a.x, y1: a.y, x2: b.x, y2: b.y };
  };

  if (run.device === "lift") {
    // 昇降機の記号: かごの輪郭と対角線 (作図慣習)
    const m = Math.min(250, run.width / 8);
    const [t0, t1, s0, s1] = [m, run.length - m, m, run.width - m];
    draw.outline.push(
      seg(t0, s0, t1, s0),
      seg(t0, s1, t1, s1),
      seg(t0, s0, t0, s1),
      seg(t1, s0, t1, s1),
    );
    draw.treads.push(seg(t0, s0, t1, s1), seg(t0, s1, t1, s0));
    return draw;
  }

  for (let i = 0; i < run.parts.length; i++) {
    const p = run.parts[i]!;
    const intervals = windows[i]!;
    for (const [lo, hi] of intervals) {
      draw.outline.push(seg(lo, p.s0, hi, p.s0), seg(lo, p.s1, hi, p.s1));
      if (p.kind === "landing") continue;

      if (run.device === "stair") {
        const d = (p.t1 - p.t0) / Math.max(1, (p.risers ?? 2) - 1);
        for (let t = p.t0 + d; t < p.t1 - SPAN_EPS; t += d) {
          if (t < lo - EPS || t > hi + EPS) continue;
          draw.treads.push(seg(t, p.s0, t, p.s1));
        }
      } else if (run.device === "escalator") {
        for (let t = lo + STEP_MARK; t < hi - SPAN_EPS; t += STEP_MARK) {
          draw.treads.push(seg(t, p.s0, t, p.s1));
        }
      }

    }
    if (p.kind !== "flight" || !intervals.length) continue;
    // A partial overlap can expose both ends. Keep one arrow on the longer visible interval.
    const [lo, hi] = intervals.reduce((a, b) => b[1] - b[0] > a[1] - a[0] ? b : a);
    // 矢印: 一台ごと (エスカレーターの上り/下りが並ぶ)。折返しは走りごとには描かず、
    // 出発する走り (上り) / 到着する走り (下り) に一本だけ
    const isFirst = i === run.parts.findIndex((q) => q.kind === "flight");
    const isLast = i === run.parts.map((q) => q.kind).lastIndexOf("flight");
    const wantArrow = run.device === "escalator" ? true : dir === "up" ? isFirst : isLast;
    if (wantArrow && hi - lo > ARROW_SPAN_MIN) {
      const c = (p.s0 + p.s1) / 2;
      // **矢印は人の進む向きだけから決まる。**reversed が「t の減る向きに進む」、
      // 昇り降りは進む先の高さで決まる。エスカレーターは機械の向きが固定なので
      // どちらの平面でも同じ向きを指し、階段と斜路は下りの平面で反転する
      const partUp = (p.reversed ? p.z0 : p.z1) > (p.reversed ? p.z1 : p.z0);
      const flip = run.device !== "escalator" && dir === "down";
      const goUp = flip ? !partUp : partUp;
      const back = flip ? !p.reversed : p.reversed; // t が減る向きに進むか
      const from = back ? hi - 150 : lo + 150;
      const to = back ? lo + 150 : hi - 150;
      draw.arrows.push({ ...seg(from, c, to, c), up: goUp });
    }
  }

  // 切断線: 走りが切断面を跨ぐ位置を、走りの幅いっぱいに横切る一本の線分として返す。
  // **作図慣習 (平行な二本の斜線・その振り分け寸法) は描画側が持つ** — 形は跨いだ位置だけである
  if (dir === "up" && cross) {
    // 並列の台はどれも同じ高さで切られる。切断線は**跨いだ走りに、その走り自身の
    // 位置で**引く — 一台の位置を全台に配ると、何も無い所に線が乗る
    for (let i = 0; i < run.parts.length; i++) {
      const p = run.parts[i]!;
      const ct = cross[i];
      if (ct === undefined || !windows[i]?.length) continue;
      draw.breaks.push(seg(ct, p.s0, ct, p.s1));
    }
  }

  // 注記の座だけを返す。段数も勾配も VerticalRun が持っており、言葉にするのは描画側である
  if (dir === "up") draw.anchor = runPoint(run, run.length / 2, run.width / 2);
  return draw;
}

// ---- 検査の材料 (check.ts が言葉にする) ----

/**
 * runIssues が出しうる診断コード (ADR-0016 の台帳の部分集合 — check の emit が型で受ける)。
 * SUF04 だけ族が違う — 「形が一つも生成されない」は縦動線の話ではなく充足性の話であり、
 * コードは SUF に属したまま、この走査の順に出る (節の粒度は走査単位である — ADR-0028 / ADR-0034)
 */
export type RunCode = "RUN01" | "RUN02" | "RUN03" | "RUN05" | "SUF04";

export interface RunIssue {
  code: RunCode;
  message: string;
  path: string;
  line: number;
  file?: string;
}

/**
 * 縦動線の構造整合 (RUN01..03 / RUN05 と、形が一つも生成されない SUF04) — **宣言から形が一意に決まるか**だけを見る。
 * 決まった形が登りやすいか (段の窮屈さ・勾配・上下の繋がり) は建築の側の判断で、
 * 検証の面 (src/validate/runs.ts) が持つ。ここは合否を言わない (ADR-0021)。
 */
export function runIssues(model: Model): RunIssue[] {
  const out: RunIssue[] = [];
  const levels = levelsSorted(model);
  for (const s of model.spaces.values()) {
    const decls = runDecls(s);
    const at = { path: s.path, line: s.line, ...(s.file !== undefined ? { file: s.file } : {}) };
    const returnAttribute = ["flights", "arrival-at"].find(key => s.attrs[key] !== undefined);
    if (returnAttribute && (s.attrs["stair"] === undefined || s.attrs["form"] !== "return")) {
      out.push({ code: "RUN05", message: `${returnAttribute} requires a stair with form:return`, ...at });
      continue;
    }
    if (decls.length === 0) continue;
    if (decls.length > 1) {
      out.push({
        code: "RUN01",
        message: `More than one vertical circulation declaration: ${decls.map((d) => `${d.device}:${d.value}`).join(" ")} (one space carries one)`,
        ...at,
      });
      continue;
    }
    const { device, value } = decls[0]!;
    if (device === "lift" ? value !== "1" : !EDGES.has(value) && !(device==="stair" && value==="path" && s.stair?.parts.length)) {
      out.push({
        code: "RUN02",
        message:
          device === "lift"
            ? `The value of lift is 1: lift:${value}`
            : `The value of ${device} is the direction it rises, N/E/S/W: ${device}:${value}`,
        ...at,
      });
      continue;
    }
    const li = levels.findIndex((l) => l.name === s.level);
    const frame = runFrame(model, s, device, li < 0 ? undefined : levels[li + 1]?.name);
    if (!frame) {
      out.push({
        code: "RUN03",
        message:
          !hasRegion(s)
            ? `Vertical circulation requires a region: ${s.path}`
            : `The region of vertical circulation is a single rectangle (a union leaves the step division undetermined): ${s.path}`,
        ...at,
      });
      continue;
    }
    if (s.attrs["flights"] !== undefined && !returnFlightSpans(model, s, frame, value as Edge)) {
      out.push({ code: "RUN05", message: "flights requires muro 1.6 and two ordered, non-overlapping transverse grid spans within the stair frame", ...at });
      continue;
    }
    if (!s.level) {
      out.push({ code: "RUN03", message: `The level of the vertical circulation cannot be determined: ${s.path}`, ...at });
      continue;
    }
    const formRaw = String(s.attrs["form"] ?? "straight");
    if (!RUN_FORMS.includes(formRaw as RunForm)) {
      out.push({
        code: "RUN05",
        message: `form is ${RUN_FORMS.join(" / ")}: form:${formRaw}` +
          (device === "stair" && formRaw === "spiral" ? " (for a spiral stair use stair:path with a flight in muro 2.0.0)" : ""),
        ...at,
      });
      continue;
    }
    if (device !== "stair" && device !== "ramp" && formRaw !== "straight") {
      out.push({
        code: "RUN05",
        message: `form:${formRaw} may not be written on ${device} (only a stair and a ramp turn back)`,
        ...at,
      });
      continue;
    }

    if (s.attrs["arrival-at"] !== undefined) {
      const up = value as Edge;
      const { length, width } = extent(frame, up);
      const entry = Math.max(0, numAttr(s, "entry") ?? ENTRY_LANDING);
      const arrival = returnArrival(model, s, frame, up, entry);
      const next = li >= 0 ? levels[li + 1] : undefined;
      const mid = next
        ? returnLanding(s, device, next.z - levels[li]!.z, length - entry, width)
        : numAttr(s, "landing") ?? 0;
      const landingStart = length - mid;
      // A finish changes the riser count and thus the automatic landing.
      // Defer that comparison to verticalRun, where the actual rise is known.
      const variable = next && usesMuro2(model) &&
        (hasFloorChanges(s) || receivingRooms(model, s, next.name).some(hasFloorChanges));
      if (arrival === undefined || arrival < 0 || arrival >= length ||
          (!variable && landingStart > entry && arrival >= landingStart)) {
        out.push({ code: "RUN05", message: "arrival-at requires muro 1.8 and a longitudinal grid station within the stair enclosure, before the intermediate landing", ...at });
        continue;
      }
    }

    if (device !== "lift" && (li < 0 || !levels[li + 1])) {
      out.push({
        code: "SUF04",
        message: `No level sits above ${s.level}, so no form is generated for ${s.path}`,
        ...at,
      });
      continue;
    }

    let run;
    try { run=verticalRun(model,s,levels); }
    catch (e) {
      if (!(e instanceof SourceError)) throw e;
      out.push({code:"RUN05",message:e.raw,...at});
      continue;
    }
    if (!run) {
      out.push({
        code: "RUN05",
        message: `The form of the vertical circulation is undetermined: ${s.path} (check that the landing does not exceed the full length)`,
        ...at,
      });
      continue;
    }
  }
  return out;
}
