// koyu — 整合チェック
// コミットのたびに自動で回る検証の芽。構成の矛盾はここで言葉として現れる。
// 高さ方向の一貫性 — BIMが3Dであることで暗黙に担保していたもの — は、
// ここでは宣言された不変量 (天井高 + 上階slab ≤ 階高) の検査として明示的に持つ。
// 吹抜け (type:void) はこの不変量の宣言的な免除である。
//
// 診断契約 (ADR-0016): 一次形式は checkDiagnostics の Diagnostic[] — code / severity /
// 本文 / 出所 / 対象パス。check は互換層で、従来の文字列 (位置接頭辞つき) を組み立てる。
// severity はコードの不変属性 — 重さを変えたくなったら新コードを切る。

import {
  envelopeGaps,
  placeBand,
  placeOpening,
  planOverlap,
  segmentLength,
  runsAlongYGrid,
  segmentsFor,
  spacesOverlap,
} from "./graph.js";
import { SourceError, hasRegion, heff, isSemiOutdoor, levelsSorted, SUPPORTED_LANGUAGE_VERSIONS, type Attrs, type Boundary, type Edge, type Level, type Model, type Space,
  canonicalOpeningOrder, canonicalBoundaryOrder, usesMuro2,
  columnSites,
  sameColumnCentre,
  allocatedPieces,
  openingIdentity,
  containsFootprint,
  measuredPieces,
  columnsFor,
  areaPieces,
  levelPoint,
  hasPolygonAllocation,
  srcRef,
  polygonSelfIntersection,
  isOutside,
  isVoid,
  EXTERIOR
} from "./model.js";
import {
  MURO_1_5_OPENING_ATTRS,
  MURO_1_5_OPENING_STYLES,
  MURO_1_5_COMPONENT_AREA_ATTRS,
  attrSpec,
  assetElem,
  isNamespaced,
  openingStyleOwner,
} from "./vocabulary.js";
import { openingProjection } from "./detail.js";
import { hasCeiling } from "./fabric.js";
import { formBodies } from "./bodies.js";
import { plane } from "./plenum.js";
import { jointModel } from "./joints.js";
import { heightsWithin, openingFit } from "./profiles.js";
import { boundaryRoom, derive, levelPitch, openingInterval, openingDetail } from "./derive.js";
import { runDecls, runIssues } from "./vertical.js";
import { areaOf, overlaps, subtract } from "./poly.js";
import { placedComponents } from "./components.js";

export interface CheckResult {
  errors: string[];
  warnings: string[];
}

/** 構造化診断 (ADR-0016)。message は本文のみ — 位置接頭辞「file:line N: 」を含まない */
export interface Diagnostic {
  /** 台帳 DIAGNOSTIC_CODES のコード (領域3字 + 2桁連番) */
  code: DiagnosticCode;
  severity: "error" | "warning";
  /** 本文 (位置接頭辞なし) */
  message: string;
  /** 出所の行 (位置を持たない診断は省略) */
  line?: number;
  /** 出所レイヤー (合成時) */
  file?: string;
  /** 対象の空間/ゾーン/polygonのパス (境界は両パス) */
  path?: string[];
  /** 関連位置 (重複の既出側・重なりの相手など) */
  related?: Array<{ line: number; file?: string }>;
}

/**
 * 診断コードの台帳 — 全コードと規範severity。公開文書の表 (docs/reference/diagnostics/index.md) とテストで一致を守る。
 * BND07 は欠番 — 「接しているのに境界が無い」警告はADR-0014 (既定境界) で廃止された。
 * HGT03・HGT04・HGT05・RUN04 も欠番 — この四つは「高さがどうか」「縦動線がどうか」ではなく
 * 「形を作るのに必要な情報が書かれていない」という一つの話であり、SUF01-04 へ合流した (ADR-0034)。
 * SYN01 は構文・合成エラー (SourceError) の写し — checkは例外を診断にしない。CLIの check --json だけが写す。
 */
export const DIAGNOSTIC_CODES = {
  REF01: "error", // 境界が未定義の空間パスを参照
  BND01: "error", // 同一空間同士の境界
  BND02: "error", // 同一空間対の境界の重複 (edge限定まで同一 — ADR-0013)
  BND03: "error", // 異レベルの空間への壁境界
  BND04: "error", // 接していない空間の境界
  BND05: "warning", // 同一空間対でedge限定の有無が混在
  BND06: "warning", // 境界線分がゼロ
  BND08: "warning", // 屋外に面する外周に境界が書かれていない — 既定の外壁を導いた (ADR-0065)
  LVL01: "error", // レベルzの重複
  GEO01: "error", // 自らの領域 (合併の矩形) 同士の重なり
  GEO03: "error", // The written path or elevation cannot form the requested geometry.
  GEO02: "error", // 同一レベルの空間同士の重なり
  VRT01: "error", // 垂直境界の前提 (領域とレベルを持つ空間同士)
  VRT02: "error", // 非隣接レベル間の垂直境界
  VRT03: "error", // 平面が重ならない垂直境界
  VRT04: "warning", // void境界の上側が非void
  VRT05: "warning", // 垂直境界の開口 (解釈されない)
  VRT06: "warning", // 垂直境界のseg (解釈されない)
  OPN01: "error", // hingeの軸違い
  OPN02: "error", // 開口同士の重なり
  OPN03: "warning", // open境界の開口 (通行に影響しない)
  OPN04: "error", // 開口を置ける境界線分が無い
  OPN05: "error", // 境界線分が複数で曖昧
  OPN06: "error", // 開口の幅が線分長を超える
  OPN07: "error", // 開口の明示位置の軸違い
  OPN08: "error", // 開口の明示位置のはみ出し
  OPN09: "error", // opening kind and operation disagree
  OPN10: "error", // curtain-wall panel layout is not applicable or not a whole count
  OPN11: "error", // An explicit vertical interval exceeds its host wall.
  OPN12: "error", // A detail is inconsistent at this opening.
  OPN14: "warning", // A more specific opening dimension overrides another written value.
  OPN13: "error", // An opening intersects a floor or ceiling finish.
  CMP01: "error", // component asset declaration or area reference cannot be resolved
  CMP02: "error", // transformed component footprint extends outside its host area
  SEG01: "error", // 領域を持たない空間へのarea
  SEG02: "warning", // areaのはみ出し
  SEG03: "warning", // open境界のseg (解釈されない)
  SEG04: "error", // segを置ける境界線分が無い
  SEG05: "error", // segの境界線分が複数で曖昧
  SEG06: "error", // segの幅が線分長を超える
  SEG07: "error", // segの明示位置の軸違い
  SEG08: "error", // segの明示位置のはみ出し
  ZON01: "warning", // 空のゾーン
  ZON02: "warning", // ゾーンと同パスの空間
  HGT01: "error", // 上階への食い込み (高さ不変量違反)
  HGT02: "error", // 部分吹抜けの被覆不足
  HGT06: "error", // No ceiling to receive the detail.
  SUF01: "error", // 天井高が決まらず、天井も屋根も生成できない (ADR-0034)
  SUF02: "error", // レベルが特定できず、立体が一つも生成できない
  SUF03: "warning", // レベルに slab が無く、床が一枚も生成されない
  SUF04: "warning", // 縦動線の宣言に対して形が一つも生成されない
  SIT01: "error", // 敷地形状の重複頂点
  SIT02: "error", // 敷地形状の自己交差
  SIT04: "warning", // 対応するゾーンの無いpolygon
  SIT06: "warning", // originがあってazimuthが無い — 位置は決まるが向きが決まらない (ADR-0057)
  UID01: "error", // 数字だけのuid (ADR-0015)
  UID02: "error", // 空白を含むuid
  UID03: "error", // uidの重複
  UID04: "error", // 含む対象の中で name が重複 (開口・seg・area・柱の同一性 — ADR-0039)
  ATT01: "error", // 解釈される属性の値が数値でない (ADR-0028)
  ATT02: "error", // 解釈される属性の値が台帳の語彙にない (ADR-0028)
  ATT03: "error", // 台帳に無い属性キー — 名前空間が無い (ADR-0033)
  DAY01: "error", // daylightの値が 0/1 以外 (ADR-0020)
  RUN01: "error", // 一つの空間に縦動線の宣言が複数 (ADR-0021)
  RUN02: "error", // 縦動線の値が上る向き (N/E/S/W) でない
  RUN03: "error", // 縦動線の領域が矩形一つでない / レベルが不明
  RUN05: "error", // form の値が不正、または形が決まらない
  LIN01: "error", // 描かれた線が二つの空間を分離しない (ADR-0022)
  LIN02: "error", // 垂直境界に描かれた線
  LIN03: "warning", // 描かれた線が何も切っていない
  COL01: "warning", // 柱の宣言に対して立つ柱が0本 (ADR-0023)
  COL02: "warning", // 同じ通りの交点に複数の柱宣言が重なる (先の宣言が勝つ)
  VER01: "error", // koyu 0.1 での既定境界の導出 (ADR-0017)
  VER02: "error", // koyu 0.3以前で採光の推定対象だった型に daylight が無い (ADR-0020)
  VER03: "error", // koyu 0.4以前のファイルに0.5の語 (縦動線・線・柱・地下)
  VER04: "error", // koyu 0.5以前のファイルに1.0の語 (over・drop・集合編集 — ADR-0035/0038)
  VER05: "error", // koyu 1.0以前のファイルの型の位置に exterior / void (ADR-0051)
  VER06: "error", // the file declares a language version newer than this build reads
  VER07: "error", // the file declares a version in which a key it writes is retired (ADR-0061)
  VER08: "error", // the file uses opening presentation introduced in muro 1.5 (ADR-0068/0074)
  VER09: "error", // the file uses component assets or area placement introduced in muro 1.5
  VER10: "error", // spatial mode requires muro 1.6
  VER12: "error", // named grid geometry requires muro 1.8
  VER11: "error", // explicit roofs and structural members require muro 1.7
  SYN01: "error", // 構文・合成エラー (SourceError の写し — check --json のみ)
} as const satisfies Record<string, "error" | "warning">;

/**
 * 診断コードの型 (ADR-0016)。台帳が唯一の出所であり、**登録していないコードは型が通らない**。
 * 以前は Record<string, ...> だったので、台帳に無いコードを emit すると severity が
 * undefined になり、error が黙って warning に落ち、--strict でも終了コード0になった。
 * 「忘れる自由は無い」という契約を、文ではなく型が守る。
 */
export type DiagnosticCode = keyof typeof DIAGNOSTIC_CODES;

const EPS = 0.5;
/** 敷地まわりの幾何の許容 (境界上は内側扱い) — ADR-0011の1mm */
const EPS_SITE = 1;
const VERTICAL = new Set(["stair", "shaft", "void"]);
/** 0.3以前が採光の対象と推定していた型 (ADR-0020で廃止)。旧版の受理条件の判定にだけ使う — 意味論には効かない */
const LEGACY_DAYLIT = new Set(["unit", "room", "ldk", "bedroom", "living"]);

/**
 * 1.0以前が型の位置から構造として読んでいた二語 (ADR-0051で廃止)。
 * **VER05 の受理条件の判定にだけ使う — 意味論には効かない。**
 * 型を読む場所がここにしか無いことは test/vocabulary.test.ts が守っている
 */
const RETIRED_STRUCTURAL_TYPES: Record<string, { decl: string; loses: string }> = {
  exterior: { decl: "outside:1", loses: "stops being outside (it becomes indoor floor area)" },
  void: { decl: "void:1", loses: "stops being a void (a floor is generated in it)" },
};

/**
 * 版の新旧は `SUPPORTED_LANGUAGE_VERSIONS` の並びで決まる。**辞書順で比べてはならない** —
 * 文字列としては "0.5" > "1.0" であり、比較を綴りに任せると新しい版が古い版と判定される
 */
const olderThan = (version: string, ref: string): boolean =>
  SUPPORTED_LANGUAGE_VERSIONS.indexOf(version) < SUPPORTED_LANGUAGE_VERSIONS.indexOf(ref);

/** 互換層 — 従来の文字列形式。位置を持つ診断は「file:line N: 本文」に組み立てる */
interface AttrSubject {
  /** 台帳を引く要素名 */
  elem: string;
  of: Attrs;
}

/**
 * 属性を検査すべき宣言を、出所つきで数え上げる — 母集団は**書かれた宣言**である。
 * 走査は宣言の順 (空間 → ゾーン → 境界 → その開口・seg → 空間の area → 柱)。
 */
function attrSubjects(
  model: Model,
): Array<[string, AttrSubject, { line?: number; file?: string; path?: string[] }]> {
  const out: Array<[string, AttrSubject, { line?: number; file?: string; path?: string[] }]> = [];
  for (const s of model.spaces.values()) {
    const at = { line: s.line, file: s.file, path: [s.path] };
    out.push([s.path, { elem: "space", of: s.attrs }, at]);
    for (const a of s.areas) {
      out.push([`area (${s.path})`, { elem: "area", of: a.attrs }, { line: a.line, file: s.file, path: [s.path] }]);
    }
  }
  for (const z of model.zones.values()) {
    out.push([`zone ${z.path}`, { elem: "zone", of: z.attrs }, { line: z.line, file: z.file, path: [z.path] }]);
  }
  for (const b of model.boundaries) {
    const at = { line: b.line, file: b.file, path: [b.a, b.b] };
    out.push([`boundary ${b.a} | ${b.b}`, { elem: "boundary", of: b.attrs }, at]);
    for (const o of b.openings) {
      out.push([
        `${o.kind} (${b.a} | ${b.b})`,
        { elem: "opening", of: o.attrs },
        { line: o.line, file: b.file, path: [b.a, b.b] },
      ]);
    }
    for (const g of b.segs) {
      out.push([
        `seg (${b.a} | ${b.b})`,
        { elem: "seg", of: g.attrs },
        { line: g.line, file: b.file, path: [b.a, b.b] },
      ]);
    }
  }
  for (const a of model.assets.values()) {
    out.push([`asset ${a.name}`, { elem: assetElem(a.kind), of: a.attrs }, { line: a.line, file: a.file }]);
  }
  for (const c of model.columns) {
    out.push([`column ${c.size}mm`, { elem: "column", of: c.attrs }, { line: c.line, file: c.file }]);
  }
  return out;
}

/** 書かれた通り語で矩形を名指す — 「どの組が重なっているか」を言えるようにする */
function gridRefText(s: Space, i: number): string {
  const g = s.grids[i];
  if (!g) return `#${i + 1}`;
  return `${g.xa}..${g.xb} ${g.ya}..${g.yb}`;
}

export function check(model: Model): CheckResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  for (const d of checkDiagnostics(model)) {
    const text = d.line !== undefined ? `${srcRef(d.line, d.file)}: ${d.message}` : d.message;
    (d.severity === "error" ? errors : warnings).push(text);
  }
  return { errors, warnings };
}

/**
 * 節が共有する文脈。**節をまたいで読まれる値だけ**がここに載る —
 * seenBoundary・pairEdges・siteZones・envelopedLevels・stood・uidOwners・
 * voidPartners・byLevel はどれも一つの節の内側で閉じているので、載せない。
 */
/** 診断の出所 (境界に対する診断が共有する) */
type At = { line?: number; file?: string; path?: string[]; related?: Array<{ line: number; file?: string }> };

interface Ctx {
  model: Model;
  emit: (
    code: DiagnosticCode,
    message: string,
    at?: {
      line?: number;
      file?: string;
      path?: string[];
      related?: Array<{ line: number; file?: string }>;
    },
  ) => void;
  loc: (line: number, file?: string) => { line: number; file?: string };
  /** 領域を持つ空間 (7つの節が読む) */
  withRect: Space[];
  /** z昇順のレベル */
  levels: Level[];
  /** レベル名 → z昇順の添字 (境界の妥当性と高さの節が読む) */
  levelIndex: Map<string, number>;
}

export function checkDiagnostics(model: Model): Diagnostic[] {
  const diags: Diagnostic[] = [];
  /** line:0 は「位置なし」— フィールドごと省略する (既定境界などの導出物) */
  const emit = (
    code: DiagnosticCode,
    message: string,
    at: {
      line?: number;
      file?: string;
      path?: string[];
      related?: Array<{ line: number; file?: string }>;
    } = {},
  ) => {
    diags.push({
      code,
      severity: DIAGNOSTIC_CODES[code],
      message,
      ...(at.line ? { line: at.line } : {}),
      ...(at.line && at.file !== undefined ? { file: at.file } : {}),
      ...(at.path ? { path: at.path } : {}),
      ...(at.related ? { related: at.related } : {}),
    });
  };
  const loc = (line: number, file?: string): { line: number; file?: string } => ({
    line,
    ...(file !== undefined ? { file } : {}),
  });

  try { model=jointModel(model); }
  catch(e){
    if(!(e instanceof SourceError)) throw e;
    emit("GEO03",e.raw,{line:e.line,file:e.file});
    return diags;
  }
  const withRect = [...model.spaces.values()].filter((s) => hasRegion(s));
  const levels = levelsSorted(model);
  const levelIndex = new Map(levels.map((l, i) => [l.name, i]));
  const ctx: Ctx = { model, emit, loc, withRect, levels, levelIndex };

  // **節の順序が出力の順序である。**互換層は診断を出た順に文字列へ写すので、
  // ここの並びを入れ替えると check の出力が変わる (test/diagnostics.test.ts が固定している)。
  // 節の粒度は「走査単位」であって「診断コードの族」ではない — 一つのループが
  // 複数のコードを出すとき、それらは走査の順に交互に出る。族で割ると並びが崩れる
  checkBoundaryRefs(ctx);
  checkBoundaryIdentity(ctx);
  checkLevelDepth(ctx);
  checkSelfOverlap(ctx);
  checkSpaceOverlap(ctx);
  checkDaylightScope(ctx);
  checkAttrValues(ctx);
  checkAssetOpenings(ctx);
  checkComponents(ctx);
  checkRuns(ctx);
  checkDrawnLines(ctx);
  checkColumns(ctx);
  checkLanguageVersion(ctx);
  checkUids(ctx);
  checkBoundaryValidity(ctx);
  checkEnvelope(ctx);
  checkAreas(ctx);
  checkZones(ctx);
  checkCeilingHosts(ctx);
  checkHeights(ctx);
  checkSpaceSufficiency(ctx);
  checkLevelSufficiency(ctx);
  checkSite(ctx);
  if (usesMuro2(model) && !diags.some((d) => d.severity === "error")) checkSurfaces(ctx);
  return diags;
}

function checkSurfaces(ctx: Ctx): void {
  const { model, emit } = ctx;
  const lined = new Set(model.roofs?.filter((r) => r.lining).map((r) => r.level));
  const rooms = [...model.spaces.values()].filter(
    (s) =>
      (s.level && lined.has(s.level)) ||
      s.stair ||
      s.profiles ||
      s.jointFloor ||
      s.attrs.detail ||
      s.attrs["ceiling-z"] != null ||
      s.areas.some((a) => a.attrs["floor-z"] != null || a.attrs["ceiling-z"] != null),
  );
  const exposed = new Set(rooms.map((s) => s.path));
  const host =
    model.placements?.[0] ?? model.boundaries.find(b=>b.attachments?.length) ??
    model.boundaries.find(
      (b) =>
        b.route ||
        b.stations ||
        b.limits ||
        b.kind === "void" ||
        b.openings.some((o) => o.insert || (o.kind === "door" && o.attrs.sill != null)),
    ) ??
    model.roofs?.find((r) => r.trim || r.lining || r.surface || r.partial) ??
    (model.roofs && model.roofs.length>1 ? model.roofs[0] : undefined) ?? rooms[0];
  if (!host) return;
  try {
    const form = derive(model);
    checkLoweredFloors(ctx, form);
    const raw = canonicalBoundaryOrder(model);
    const finish = openingFit(form);
    for (const o of form.openings) {
      const boundary = raw[o.boundary]!;
      const written = canonicalOpeningOrder(boundary)[o.index]!;
      if (model.version===openingProjection.version && written.insert && boundary.limits) {
        const d=form.detailInstances?.find(q=>q.ref===o.ref);
        const wall=form.boundaries.find(q=>q.ref===d?.boundaryRef)?.material;
        if(d?.replace && d.opening && wall) {
          const base=o.z0-d.opening.sill;
          for(const [side,z,limit] of [["bottom",base+d.replace[0].y,wall.z0],
              ["top",base+d.replace[2].y,wall.z1]] as const) {
            if(boundary.limits[side] && (side==="bottom" ? limit-z : z-limit)>EPS)
              emit("OPN12",o.ref+" "+d.name+" section seam at "+z+" mm exceeds wall "+side+" at "+limit+" mm",
                {line:written.line,file:boundary.file,path:[o.a,o.b]});
          }
        }
      }
      for (const ref of [o.a, o.b]) {
        if (!exposed.has(ref) && !(o.kind === "door" && written.attrs.sill != null)) continue;
        const { floor, ceiling } = finish(o, ref);
        for (const [face, amount] of [
          ["floor", floor - o.z0],
          ["ceiling", o.z1 - ceiling],
        ] as const) {
          if (amount > EPS)
            emit("OPN13", o.ref + " crosses the " + face + " of " + ref + " by " + Number(amount.toFixed(3)) + " mm", {
              line: written.line,
              file: boundary.file,
              path: [o.a, o.b],
            });
        }
      }
    }
  } catch (e) {
    if (e instanceof SourceError) emit("GEO03", e.raw, { line: e.line, file: e.file ?? host.file });
    else if (e instanceof Error && e.constructor === Error)
      emit("GEO03", e.message, { line: host.line, file: host.file });
    else throw e;
  }
}

// The storey invariant uses the nominal slab. Check the actual local
// underside over each lower ceiling, once per declaration and lower room.
function checkLoweredFloors({ model, emit }: Ctx, form: ReturnType<typeof derive>): void {
  const edits: {s:Space; z?:number; name:string; line:number; file?:string; area?:Space["areas"][number]}[] = [];
  for (const s of model.spaces.values()) {
    if (!s.level) continue;
    const datum = model.levels[s.level]!.z;
    if (s.jointFloor && s.jointFloor.z < datum) edits.push({ s, ...s.jointFloor });
    for (const a of s.areas) {
      const ref = a.attrs["floor-z"];
      if (ref == null) continue;
      const z = String(ref).includes(",") ? undefined : levelPoint(model, ref, a.line);
      if (z == null || z < datum) edits.push({ s, area:a, z, name:String(a.attrs.name), line:a.line, file:s.file });
    }
  }
  if (!edits.length) return;
  const slabs = formBodies(form).filter((b) => b.of === "slab");
  const ceilings = slabs.filter((b) => b.kind === "ceiling");
  for (const { s, area, z, name, line, file } of edits) {
    const level = model.levels[s.level!]!;
    const pieces = area && areaPieces(model, area);
    const hits = new Map<string, number>();
    for (const floor of slabs) {
      if (floor.ref !== s.path || floor.kind !== "floor" || (z != null && floor.top[0] !== z) ||
        floor.bottom.every(h => h >= level.z - level.slab!) ||
        (pieces && !overlaps(pieces, [floor.cap ?? floor.poly]))) continue;
      const underside = plane(floor.poly,floor.bottom).at;
      const min = Math.min(...floor.bottom);
      for (const c of ceilings) {
        if (model.levels[c.level!]!.z >= level.z || c.top.every((h) => h <= min + EPS)) continue;
        const roof = c.cap ?? c.poly;
        const delta = c.top.map((h,i) => h - underside(roof[i]!));
        const amount = Math.max(...heightsWithin(roof, delta, floor.poly));
        if (amount > EPS) hits.set(c.ref, Math.max(amount, hits.get(c.ref) ?? 0));
      }
    }
    for (const [ref, amount] of hits)
      emit("HGT01", `${ref} ceiling crosses the lowered floor of ${s.path} (${name}) by ${Number(amount.toFixed(3))} mm`,
        { line, file, path: [ref, s.path] });
  }
}

function checkCeilingHosts({ model, emit }: Ctx): void {
  if (!model.details) return;
  for (const s of model.spaces.values()) {
    if (s.attrs.detail && !(s.level && hasRegion(s) && hasCeiling(s, isSemiOutdoor(model, s)))) {
      emit("HGT06", "Detail " + s.attrs.detail + " needs a space with a ceiling", {
        line: s.line, file: s.file, path: [s.path],
      });
    }
  }
}

function curtainWallPanelIssue(kind: "door" | "window", attrs: Attrs): string | undefined {
  const panels = attrs["panels"];
  if (panels === undefined) return undefined;
  if (kind !== "window" || attrs["style"] !== "curtain-wall") {
    return "panels: may only be written on a window with style:curtain-wall";
  }
  // ATT01 owns non-numeric and non-positive values. This check adds the curtain-wall-specific
  // fact that a count cannot be fractional, without emitting two errors for the same spelling.
  if (typeof panels === "number" && panels > 0 && !Number.isInteger(panels)) {
    return `panels on a curtain wall is a positive whole number: panels:${panels}`;
  }
  return undefined;
}

/** Asset declarations are useful without an instance, so their own opening facts must be valid. */
function checkAssetOpenings(ctx: Ctx): void {
  const { model, emit } = ctx;
  if (olderThan(model.version, "1.5")) return;
  for (const asset of model.assets.values()) {
    if (asset.kind === "component") continue;
    const style = asset.attrs["style"];
    if (typeof style === "string") {
      const owner = openingStyleOwner(asset.kind, style);
      if (owner) {
        emit(
          "OPN09",
          `style:${style} is a ${owner}-only operation and cannot be used on ${asset.kind} asset ${asset.name}`,
          { line: asset.line, file: asset.file },
        );
      }
    }
    const issue = curtainWallPanelIssue(asset.kind, asset.attrs);
    if (issue) emit("OPN10", `${issue} on asset ${asset.name}`, { line: asset.line, file: asset.file });
  }
}

/** Component declarations and their area-hosted instances are checked in source order. */
function checkComponents(ctx: Ctx): void {
  const { model, emit } = ctx;
  for (const asset of model.assets.values()) {
    if (asset.kind !== "component") continue;
    const missing = ["w", "d", "plan-svg"].filter((key) => asset.attrs[key] === undefined);
    if (missing.length > 0) {
      emit(
        "CMP01",
        `Component asset ${asset.name} requires ${missing.map((key) => `${key}:`).join(" / ")}`,
        { line: asset.line, file: asset.file },
      );
    }
    const ref = asset.attrs["plan-svg"];
    if (ref !== undefined && (typeof ref !== "string" || (!ref.startsWith("./") && !ref.startsWith("../")))) {
      emit(
        "CMP01",
        `Component asset ${asset.name} plan-svg takes a relative path: ${String(ref)}`,
        { line: asset.line, file: asset.file },
      );
    }
  }
  for (const issue of placedComponents(model).issues) {
    emit(issue.code, issue.message, {
      line: issue.line,
      ...(issue.file ? { file: issue.file } : {}),
      path: issue.path,
    });
  }
}


/** 吹抜けが下階の空間の平面をどれだけ覆うか (0..1) */
function voidCoverage(s: Space, partners: Space[]): number {
  if (hasPolygonAllocation(s) || partners.some(hasPolygonAllocation)) {
    const source = allocatedPieces(s), covers = partners.flatMap(allocatedPieces);
    const area = areaOf(source);
    return area > 0 ? 1 - areaOf(source.flatMap(piece => subtract(piece, covers))) / area : 0;
  }
  let inter = 0;
  for (const r of s.rects) {
    for (const p of partners) {
      for (const pr of p.rects) {
        const o = planOverlap(r, pr);
        if (o) inter += (o.x2 - o.x1) * (o.y2 - o.y1);
      }
    }
  }
  const area = s.rects.reduce((sum, r) => sum + (r.x2 - r.x1) * (r.y2 - r.y1), 0);
  return area > 0 ? inter / area : 0;
}

/**
 * 屋外に面していながら境界が書かれていない外周 — BND08 (ADR-0065)。
 *
 * **これは穴の報告ではない。**1.4 からその面は壁であり、`deriveExteriorBoundaries` が既に
 * 一枚導いている。言っているのは「どの外部に面しているかを書いていない」ことのほうで、
 * 道路側か隣地側か庭かは書かれなければ誰にも分からない情報だからである (ADR-0014 決定2b が
 * 守ろうとし、ADR-0025 が失われる様を数えたもの)。
 *
 * **母集団は空間の宣言であり、順は宣言順である。**一つの空間につき一件で、区間ごとには言わない —
 * 直すのは一本の `boundary` 行であって、面の数だけ行を書くわけではない。
 */
function checkEnvelope(ctx: Ctx): void {
  const { model, emit } = ctx;
  for (const b of model.boundaries) {
    if (!b.derived || b.b !== EXTERIOR) continue;
    const s = model.spaces.get(b.a);
    if (!s) continue;
    const runs = envelopeGaps(model, s);
    if (runs.length === 0) continue;
    const total = runs.reduce((sum, r) => sum + segmentLength(r), 0);
    const faces = runs
      .map((r) => `${r.edgeOfA ?? (r.horizontal ? "N/S" : "E/W")} ${Math.round(segmentLength(r))}mm`)
      .join(" / ");
    emit(
      "BND08",
      `A default wall was derived where ${s.path} faces the outside: ${faces} (${Math.round(total)}mm over ${runs.length} run${runs.length === 1 ? "" : "s"}) — write a boundary to say which outside it faces`,
      { line: s.line, file: s.file, path: [s.path] },
    );
  }
}

/** 境界の参照先 — REF01 / BND01 */
function checkBoundaryRefs(ctx: Ctx): void {
  const { model, emit, loc, withRect, levels, levelIndex } = ctx;
  // 境界の参照先。**母集団は書かれた宣言である** — 導出された境界は誰も書いていないので
  // 参照の誤りを問えない。外部との既定境界 (ADR-0065) の相手は空間ですらない
  for (const b of model.boundaries) {
    if (b.derived) continue;
    for (const p of [b.a, b.b]) {
      if (!model.spaces.has(p)) {
        emit("REF01", `References an undefined space: ${p}`, { line: b.line, file: b.file, path: [b.a, b.b] });
      }
    }
    if (b.a === b.b) {
      emit("BND01", `A boundary between a space and itself cannot be written: ${b.a}`, { line: b.line, file: b.file, path: [b.a, b.b] });
    }
  }
}

/** 境界の同一性 — BND02 / BND05 */
function checkBoundaryIdentity(ctx: Ctx): void {
  const { model, emit, loc, withRect, levels, levelIndex } = ctx;
  // 境界の同一性: 同じ空間対 (edge限定まで同一) の重複宣言は矛盾の温床 — エラー (ADR-0013)。
  // wall/openの食い違いもこの検査が捕まえる。edge限定の有無が混在する対は線分が重なるため警告
  const seenBoundary = new Map<string, Boundary>();
  const pairEdges = new Map<string, Set<string>>();
  for (const b of model.boundaries) {
    const pair = [b.a, b.b].sort().join(" | ");
    // 描かれた線を持つ境界は、線そのものが実現なので同一性の鍵に線の綴りが入る。
    // 同じ空間対に二本の線 (二箇所の隅切りなど) を引くのは矛盾ではない
    const key = `${pair}#${b.edge ?? ""}#${b.drawn ? `${b.drawn.aRef}..${b.drawn.bRef}` : ""}`;
    const prev = seenBoundary.get(key);
    if (prev) {
      emit(
        "BND02",
        `Duplicate boundary: ${pair}${b.edge ? ` edge:${b.edge}` : ""} (first seen at ${srcRef(prev.line, prev.file)})`,
        { line: b.line, file: b.file, path: [b.a, b.b], related: [loc(prev.line, prev.file)] },
      );
    } else {
      seenBoundary.set(key, b);
    }
    // 線を持つ境界は外周の残りを取らない (線が線分そのもの) ので、edge の混在の話に入れない
    if (!b.drawn) {
      const set = pairEdges.get(pair) ?? new Set<string>();
      set.add(b.edge ?? "");
      pairEdges.set(pair, set);
    }
  }
  for (const [pair, edges] of pairEdges) {
    if (edges.has("") && edges.size > 1) {
      // 集合に対する診断でも、集合を作った宣言の行は必ず指す —
      // 「どこかで併存している」だけでは直す場所が無い
      const members = model.boundaries.filter((b) => !b.drawn && [b.a, b.b].sort().join(" | ") === pair);
      const first = members.find((b) => !b.edge) ?? members[0];
      emit("BND05", `The same pair of spaces carries both an edge-restricted and an unrestricted boundary (the segments overlap): ${pair}`, {
        ...(first ? { line: first.line, file: first.file } : {}),
        path: pair.split(" | "),
        related: members.filter((b) => b !== first).map((b) => loc(b.line, b.file)),
      });
    }
  }
}

/** レベルの重複 — LVL01 */
function checkLevelDepth(ctx: Ctx): void {
  const { model, emit, loc, withRect, levels, levelIndex } = ctx;
  // レベルの重複
  for (let i = 1; i < levels.length; i++) {
    if (Math.abs(levels[i]!.z - levels[i - 1]!.z) < EPS) {
      emit("LVL01", `Levels ${levels[i - 1]!.name} and ${levels[i]!.name} have the same z`, {
        line: levels[i]!.line,
        file: levels[i]!.file,
        related: [loc(levels[i - 1]!.line, levels[i - 1]!.file)],
      });
    }
  }
}

/** 自らの領域の重なり — GEO01 */
function checkSelfOverlap(ctx: Ctx): void {
  const { model, emit, loc, withRect, levels, levelIndex } = ctx;
  // 自らの領域 (合併の矩形同士) の重なり
  for (const s of withRect) {
    for (let i = 0; i < s.rects.length; i++) {
      for (let j = i + 1; j < s.rects.length; j++) {
        const overlapping = s.rangePolygons
          ? overlaps([s.rangePolygons[i]!], [s.rangePolygons[j]!])
          : planOverlap(s.rects[i]!, s.rects[j]!);
        if (overlapping) {
          // どの組かを言わなければ、三つ重なる空間にバイト同一の診断が三件並ぶ
          emit("GEO01", `Regions within ${s.path} overlap: ${gridRefText(s, i)} and ${gridRefText(s, j)}`, {
            line: s.line,
            file: s.file,
            path: [s.path],
          });
        }
      }
    }
  }
}

/** 空間同士の重なり — GEO02 */
function checkSpaceOverlap(ctx: Ctx): void {
  const { model, emit, loc, withRect, levels, levelIndex } = ctx;
  // 同一レベルでの空間同士の重なり
  for (let i = 0; i < withRect.length; i++) {
    for (let j = i + 1; j < withRect.length; j++) {
      const a = withRect[i]!;
      const b = withRect[j]!;
      if (a.level !== b.level) continue;
      if (spacesOverlap(a, b) ||
        ((a.curvedRegion || b.curvedRegion) && overlaps(measuredPieces(a), measuredPieces(b)))) {
        emit("GEO02", `Space regions overlap: ${a.path} and ${b.path}`, {
          line: a.line,
          file: a.file,
          path: [a.path, b.path],
          related: [loc(b.line, b.file)],
        });
      }
    }
  }
}

/** 採光の対象の宣言 — DAY01 */
function checkDaylightScope(ctx: Ctx): void {
  const { model, emit, loc, withRect, levels, levelIndex } = ctx;
  // 採光の対象の宣言 (ADR-0020): daylight は「この室に 1/7 の判定を掛ける」という二値の宣言。
  // 綴りの揺れ (daylight:true / daylight:yes) が黙って対象外に落ちるのを防ぐ
  for (const s of model.spaces.values()) {
    const v = s.attrs["daylight"];
    if (v === undefined) continue;
    if (v !== 0 && v !== 1) {
      emit("DAY01", `daylight is either 1 (in scope for the daylight check) or 0 (out of scope): ${s.path} carries daylight:${v}`, {
        line: s.line,
        file: s.file,
        path: [s.path],
      });
    }
  }
}

/** 解釈される属性の値 — ATT01 / ATT02 */
function checkAttrValues(ctx: Ctx): void {
  const { model, emit } = ctx;
  // 属性の三層 (docs/reference/scope.md)。**書いたのに解釈されなかったものを、黙って落とさない。**
  //
  // ADR-0028 は値を守った — `site:yes` は敷地の判定を、`h:35OO` は高さ不変量を、
  // それぞれ丸ごと無音にしていた。だが**キー**は無防備のままだった。
  // `heigh:2400` `sit:1` `stiar:N` は、一字違いで同じことを起こしながら緑で通る。
  //
  // 台帳に無いキーは、名前空間 (`acme.sensor`) を持たなければエラーである (ATT03) —
  // これが「見ていない」と「見て問題がない」を区別できる唯一の形である (ADR-0033)。
  for (const [where, subj, at] of attrSubjects(model)) {
    for (const [key, v] of Object.entries(subj.of)) {
      const spec = attrSpec(subj.elem, key);
      if (!spec) {
        if (isNamespaced(key)) continue; // 運搬層 — core は中身に一切の意味を与えない
        emit(
          "ATT03",
          `${where} carries ${key}:, which is not in the ledger (check the spelling, or add a namespace if the value is only carried — e.g. acme.${key}:${v})`,
          at,
        );
        continue;
      }
      if (spec.tier === "carry") continue; // 運搬層は値を見ない
      if (spec.of) {
        if (!spec.of.includes(v as string | number)) {
          emit("ATT02", `${key} on ${where} is one of ${spec.of.join(" / ")}: ${key}:${v}`, at);
        }
      } else if (spec.num && (typeof v !== "number" || !(v > 0))) {
        emit("ATT01", `${key} on ${where} is written as a positive number: ${key}:${v}`, at);
      }
    }
  }
}

/** 縦動線 — RUN01〜RUN03 / RUN05 / SUF04 (形が一意に決まるか。登りやすさは検証の面) */
function checkRuns(ctx: Ctx): void {
  const { model, emit, loc, withRect, levels, levelIndex } = ctx;
  // 縦動線 (ADR-0021): 宣言の妥当性と、**書かれていない導出値**の妥当性。
  // 段数も踏面も勾配も書かない — だから導出したものを検査する
  for (const i of runIssues(model)) {
    emit(i.code, i.message, { line: i.line, file: i.file, path: [i.path] });
  }
}

/** 描かれた線 — LIN01〜LIN03 */
function checkDrawnLines(ctx: Ctx): void {
  const { model, emit, loc, withRect, levels, levelIndex } = ctx;
  // 描かれた線 (ADR-0022): 線は二つの空間を実際に分離しなければならない。
  // 「宣言どおりに切れているか」は arrangement の検査であり、check の仕事
  for (const b of model.boundaries) {
    if (!b.drawn) continue;
    const bAt = { line: b.drawn.line, file: b.file, path: [b.a, b.b] };
    if (VERTICAL.has(b.kind)) {
      emit("LIN02", `A line cannot be drawn on a vertical boundary (drawing a line is an act of dividing a plan): ${b.a} | ${b.b}`, bAt);
      continue;
    }
    const sa = model.spaces.get(b.a);
    const sb = model.spaces.get(b.b);
    if (!sa || !sb) continue;
    if (!hasRegion(sa) && !hasRegion(sb)) {
      emit("LIN01", `A line cannot be drawn between spaces that have no region: ${b.a} | ${b.b}`, bAt);
      continue;
    }
    // **帰結は導出のその場で記録されている** (ADR-0041)。ここで計算し直すと、
    // 既に切られた形を相手に窓を組み立てることになり、母集団が食い違う —
    // 実際に切った線に「何も切っていない」と言う経路がそこにあった
    if (b.drawn.effect === "undetermined") {
      emit(
        "LIN01",
        hasRegion(sa) && hasRegion(sb)
          ? `Line ${b.drawn.aRef}..${b.drawn.bRef} does not separate ${b.a} and ${b.b} (draw it so the two allocations fall on opposite sides)`
          : `Line ${b.drawn.aRef}..${b.drawn.bRef} bisects the allocation exactly, so which side to keep is undetermined`,
        bAt,
      );
      continue;
    }
    if (b.drawn.effect === "nothing" && !(b.route && segmentsFor(model, b).length)) {
      emit(
        "LIN03",
        `Line ${b.drawn.aRef}..${b.drawn.bRef} cuts nothing (it is the same as the default adjacency line, or falls outside the allocation)`,
        bAt,
      );
    }
  }
}

/** 柱 — COL01 / COL02 */
function checkColumns(ctx: Ctx): void {
  const { model, emit, loc, withRect, levels, levelIndex } = ctx;
  // 柱 (ADR-0023): 位置は書かれない。宣言に対して一本も立たなければ、
  // 通りか階の指定が実際の床とすれ違っている
  //
  // **母集団は宣言である。**「このレベルに何本立ったか」ではなく「この宣言から何本立ったか」を
  // 問う。前者を数えると、同じ階の別の宣言が一本でも立てた瞬間に、一本も立たない宣言が
  // 黙って通る (ADR-0028)。Column.decl がその帰属を持つ。
  const stood = new Map<number, number>();
  const levelsOfDecl = new Set<string>();
  for (const c of model.columns) for (const lv of c.levels) levelsOfDecl.add(lv);
  for (const lv of levelsOfDecl) {
    for (const col of columnsFor(model, lv)) stood.set(col.decl, (stood.get(col.decl) ?? 0) + 1);
  }
  for (let ci = 0; ci < model.columns.length; ci++) {
    const c = model.columns[ci]!;
    if ((stood.get(ci) ?? 0) > 0) continue;
    const at = { line: c.line, file: c.file };
    // 一本も立たない理由は二つある。**狙う交点に床が無い**か、床はあるが先の宣言に
    // 取られたか。後者を「床がありません」と言うと、直しようのない場所へ人を送る
    const candidates = c.levels.flatMap(level => columnSites(model, c, level).map(p => ({...p, level})));
    if (candidates.length > 0) {
      const winners = new Set<number>();
      for (const candidate of candidates) {
        for (const placed of columnsFor(model, candidate.level)) {
          const sameCentre = sameColumnCentre(model, placed, candidate);
          const base = placed.grid.replace(/[+-]\d+/g, "");
          if (sameCentre || (!c.at && candidate.grid === base)) winners.add(placed.decl);
        }
      }
      const shadow = model.columns.filter((_, i) => winners.has(i));
      const explicit = shadow.some(o => o.at);
      emit(
        "COL02",
        explicit
          ? `This column declaration is superseded by an explicit centre at the same location or base crossing`
          : `This column declaration (${c.levels.join(",")} ${c.size}mm square) stands nowhere because an earlier declaration took the same intersections (at the same intersection the earlier declaration wins)`,
        { ...at, related: shadow.map((o) => loc(o.line, o.file)) },
      );
    } else {
      emit(
        "COL01",
        `Not one column stands for this declaration (the grid intersections have no floor): ${c.levels.join(",")} ${c.size}mm square`,
        at,
      );
    }
  }
}

/** Language-version acceptance: VER01–VER05 and VER07–VER08. Parsing raises VER06. */
function checkLanguageVersion(ctx: Ctx): void {
  const { model, emit, loc, withRect, levels, levelIndex } = ctx;
  // Language-version acceptance (ADR-0017): an older file is accepted only where meaning holds.
  // 既定境界 (ADR-0014) が導出されるファイルは、0.1の意味 (境界なし+警告) と食い違う — エラーで二択を示す
  if (model.version === "0.1") {
    for (const b of model.boundaries) {
      // 外部との既定境界は 1.4 の話であり、0.1 → 0.2 の二択ではない (ADR-0065)。
      // 版に関わらず導出され、書き忘れは BND08 が言う
      if (b.derived && b.b !== EXTERIOR) {
        emit(
          "VER01",
          `A koyu 0.1 file has a touching pair with no declared boundary: ${b.a} | ${b.b} — in 0.2 a default wall is derived and the meaning changes. Declare the boundary, or raise the version to koyu 0.2`,
          { path: [b.a, b.b] },
        );
      }
    }
  }

  // 0.3以前は型から採光の対象を推定していた (ADR-0020で廃止)。推定対象だった型の空間に daylight が
  // 書かれていなければ、0.4では判定から黙って外れる — 意味が変わるのでエラーで二択を示す
  if (["0.1", "0.2", "0.3"].includes(model.version)) {
    for (const s of model.spaces.values()) {
      if (s.type === undefined || !LEGACY_DAYLIT.has(s.type) || s.attrs["daylight"] !== undefined) continue;
      emit(
        "VER02",
        `A koyu ${model.version} file has a ${s.type} with no daylight: ${s.path} — 0.4 does not infer the daylight scope from the type, so it falls out of the check. Write daylight:1 (in scope) or daylight:0 (out of scope), then raise the version to koyu 0.4`,
        { line: s.line, file: s.file, path: [s.path] },
      );
    }
  }

  // 1.0 以前は型の位置に書かれた `exterior` と `void` が構造として読まれていた (ADR-0051 で廃止)。
  // 1.1 の処理系はそこを一切読まないので、**書き換えないまま版を上げないと黙って別の建物になる** —
  // 外部が屋内の床になり、吹抜けに床が生成される。実測で複合用途の例は延床 31,606.24㎡ が
  // 33,004.00㎡ に増えながら check は緑で通った。ADR-0020 が `daylight` で下したのと同じ判断で、
  // エラーにして二択を示す。
  if (olderThan(model.version, "1.1")) {
    for (const s of model.spaces.values()) {
      const retired = RETIRED_STRUCTURAL_TYPES[s.type ?? ""];
      if (!retired) continue;
      emit(
        "VER05",
        `A koyu ${model.version} file writes ${s.type} in the type position: ${s.path} — 1.1 reads no meaning from the type, so this space silently ${retired.loses}. Write ${retired.decl} instead, then raise the version to koyu 1.1`,
        { line: s.line, file: s.file, path: [s.path] },
      );
    }
    // 逆向きも同じ境界である — 1.1 で入った語を古い版で書けば、知らない処理系は
    // ATT03 で拒む。版の宣言と語彙は一致していなければならない (VER03/VER04 と同型)
    for (const s of model.spaces.values()) {
      if (s.type === undefined) {
        emit(
          "VER05",
          `A koyu ${model.version} file writes a space with no type: ${s.path} — the type became optional in 1.1, and an older processor refuses the line. Write a type, or raise the version to koyu 1.1`,
          { line: s.line, file: s.file, path: [s.path] },
        );
      }
      for (const key of ["outside", "void"]) {
        if (s.attrs[key] === undefined) continue;
        emit(
          "VER05",
          `A koyu ${model.version} file carries ${key}: on ${s.path} — that word arrives in 1.1. Raise the version to koyu 1.1`,
          { line: s.line, file: s.file, path: [s.path] },
        );
      }
    }
  }

  // 0.5 で入った語 (縦動線の宣言・描かれた線・柱・地下) は 0.4 以前の処理系が知らない。
  // 知らない処理系では黙って形が生成されないので、版を上げずに使うのはエラー (ADR-0017 決定3)
  if (olderThan(model.version, "0.5")) {
    const older = `A koyu ${model.version} file uses a 0.5 word`;
    for (const s of model.spaces.values()) {
      const d = runDecls(s);
      if (d.length > 0) {
        emit("VER03", `${older}: ${s.path} carries ${d[0]!.device}: (a vertical circulation) — raise the version to koyu 0.5`, {
          line: s.line,
          file: s.file,
          path: [s.path],
        });
      }
    }
    for (const b of model.boundaries) {
      if (b.drawn) {
        emit("VER03", `${older}: ${b.a} | ${b.b} carries line (a drawn line) — raise the version to koyu 0.5`, {
          line: b.drawn.line,
          file: b.file,
          path: [b.a, b.b],
        });
      }
    }
    for (const c of model.columns) {
      emit("VER03", `${older}: column — raise the version to koyu 0.5`, { line: c.line, file: c.file });
    }
    for (const l of Object.values(model.levels)) {
      if (l.underground) {
        emit("VER03", `${older}: level ${l.name} carries underground: — raise the version to koyu 0.5`, {
        line: l.line,
        file: l.file,
      });
      }
    }
  }

  // 1.0 で入った語 (上書き `over`・削除 `drop`・`over` 直下の集合編集 `+` `-` `=`) は
  // 0.5 以前の処理系が知らない。知らない処理系ではその行が語として読めず、上書きも削除も
  // 起きない — **黙って別の建物になる**。VER03 と同型の理屈である (ADR-0017 決定3 / ADR-0035)
  if (olderThan(model.version, "1.0")) {
    const older = `A koyu ${model.version} file uses a 1.0 word`;
    for (const e of model.compositionEdits) {
      const what =
        e.word === "over" ? "a composition override"
        : e.word === "drop" ? "a composition removal"
        : "a set edit under over";
      const paths = e.subject.split(" ").filter((t) => t.startsWith("/"));
      emit("VER04", `${older}: ${[e.word, e.subject].filter(Boolean).join(" ")} (${what}) — raise the version to koyu 1.0`, {
        line: e.line,
        file: e.file,
        ...(paths.length > 0 ? { path: paths } : {}),
      });
    }
  }

  // The expanded opening operation vocabulary arrives in muro 1.5. An older processor rejects
  // these values, so an older declaration may not use them even though this build can interpret
  // them. Scan written assets and opening declarations; do not report an instance a second time
  // when its value is inherited unchanged from an asset that is already reported.
  if (olderThan(model.version, "1.5")) {
    const introduced = new Set<string>(MURO_1_5_OPENING_STYLES);
    const introducedAttrs = new Set<string>(MURO_1_5_OPENING_ATTRS);
    for (const a of model.assets.values()) {
      const style = a.attrs["style"];
      const attr = Object.keys(a.attrs).find((key) => introducedAttrs.has(key));
      if (typeof style === "string" && introduced.has(style)) {
        emit(
          "VER08",
          `A muro ${model.version} file uses a 1.5 opening style: ${style} on asset ${a.name} — raise the version to muro 1.5`,
          { line: a.line, file: a.file },
        );
      } else if (attr) {
        emit(
          "VER08",
          `A muro ${model.version} file uses a 1.5 opening attribute: ${attr} on asset ${a.name} — raise the version to muro 1.5`,
          { line: a.line, file: a.file },
        );
      }
    }
    for (const b of model.boundaries) {
      for (const o of b.openings) {
        const style = o.attrs["style"];
        const inherited = o.ref === undefined ? undefined : model.assets.get(o.ref)?.attrs["style"];
        const assetAttrs = o.ref === undefined ? undefined : model.assets.get(o.ref)?.attrs;
        const attr = Object.keys(o.attrs).find(
          (key) => introducedAttrs.has(key) && assetAttrs?.[key] !== o.attrs[key],
        );
        if (typeof style === "string" && introduced.has(style) && inherited !== style) {
          emit(
            "VER08",
            `A muro ${model.version} file uses a 1.5 opening style: ${style} on ${o.kind} (${b.a} | ${b.b}) — raise the version to muro 1.5`,
            { line: o.line, file: b.file, path: [b.a, b.b] },
          );
        } else if (attr) {
          emit(
            "VER08",
            `A muro ${model.version} file uses a 1.5 opening attribute: ${attr} on ${o.kind} (${b.a} | ${b.b}) — raise the version to muro 1.5`,
            { line: o.line, file: b.file, path: [b.a, b.b] },
          );
        }
      }
    }
    const componentAreaAttrs = new Set<string>(MURO_1_5_COMPONENT_AREA_ATTRS);
    for (const asset of model.assets.values()) {
      if (asset.kind !== "component") continue;
      emit(
        "VER09",
        `A muro ${model.version} file declares a 1.5 component asset: ${asset.name} — raise the version to muro 1.5`,
        { line: asset.line, file: asset.file },
      );
    }
    for (const space of model.spaces.values()) {
      for (const area of space.areas) {
        const attr = Object.keys(area.attrs).find((key) => componentAreaAttrs.has(key));
        if (!attr) continue;
        emit(
          "VER09",
          `A muro ${model.version} file uses a 1.5 component placement attribute: ${attr} on area (${space.path}) — raise the version to muro 1.5`,
          { line: area.line, file: space.file, path: [space.path] },
        );
      }
    }
  }

  // A retired key is VER03/VER04 read from the other end. Those fire when a file declares an old
  // version and writes a word that version does not yet have; this one fires when a file declares
  // a new version and writes a word that version no longer has. Both say the same thing — the
  // declared version and the vocabulary have to agree (ADR-0061).
  //
  // **The comparison runs the other way round from the three guards above.** They ask "is this
  // file older than X", so the file's version sits on the left. Here the question is "has the
  // file moved past the version this key was retired after", so the ledger's version sits on the
  // left and the file's on the right.
  for (const [where, subj, at] of attrSubjects(model)) {
    for (const key of Object.keys(subj.of)) {
      const gone = attrSpec(subj.elem, key)?.retired;
      if (!gone || !olderThan(gone.after, model.version)) continue;
      emit(
        "VER07",
        `A muro ${model.version} file carries ${key}: on ${where} — ${key} is retired after muro ${gone.after}. Write ${gone.instead} instead, or keep the file at muro ${gone.after}`,
        at,
      );
    }
  }
}

/** 同一性 — UID01〜UID04 */
function checkUids(ctx: Ctx): void {
  const { model, emit, loc, withRect, levels, levelIndex } = ctx;
  // uid (ADR-0015): 不透明トークン、space/zone横断でモデル全体一意。
  // 数字だけの形は禁じる — parseの数値化で 0123 が 123 になり、書いたトークンの区別が失われる
  const uidOwners = new Map<string, Array<{ kind: string; path: string; line: number; file?: string }>>();
  const collectUid = (kind: string, path: string, attrs: Attrs, line: number, file?: string) => {
    const v = attrs["uid"];
    if (v === undefined) return;
    if (typeof v === "number") {
      emit("UID01", `A uid cannot be a token of digits alone: uid:${v} (write something like sp-${v})`, {
        line,
        file,
        path: [path],
      });
      return;
    }
    if (v === "" || /\s/.test(v)) {
      emit("UID02", `A uid cannot contain whitespace: "${v}"`, { line, file, path: [path] });
      return;
    }
    const arr = uidOwners.get(v) ?? [];
    arr.push({ kind, path, line, file });
    uidOwners.set(v, arr);
  };
  for (const s of model.spaces.values()) collectUid("space", s.path, s.attrs, s.line, s.file);
  for (const z of model.zones.values()) collectUid("zone", z.path, z.attrs, z.line, z.file);
  for (const [uid, owners] of uidOwners) {
    if (owners.length > 1) {
      emit(
        "UID03",
        `Duplicate uid: ${uid} (${owners.map((o) => `${o.kind} ${o.path} — ${srcRef(o.line, o.file)}`).join(", ")})`,
        { path: owners.map((o) => o.path), related: owners.map((o) => loc(o.line, o.file)) },
      );
    }
  }

  // 開口・内包物の同一性は「含む対象 + その中で一意な名」から導かれる (docs/reference/scope.md)。
  // 名が重複していれば、その同一性は成り立たない — `over ... = door D1` はどちらを指すのか
  // 決められず、`drop column C1` は二本まとめて消してしまう。**推測せずに拒む** (ADR-0039)。
  // 名を書かない要素は同一性を主張していないので、母集団に入らない
  const dupNames = (
    what: string,
    where: string,
    items: Array<{ name?: string; line: number; file?: string }>,
    path?: string[],
  ) => {
    const byName = new Map<string, Array<{ line: number; file?: string }>>();
    for (const it of items) {
      if (it.name === undefined || it.name === "") continue;
      const arr = byName.get(it.name) ?? [];
      arr.push(loc(it.line, it.file));
      byName.set(it.name, arr);
    }
    for (const [name, at] of byName) {
      if (at.length < 2) continue;
      const last = at[at.length - 1]!;
      emit(
        "UID04",
        `Duplicate ${what} name within ${where}: ${name} (${at.map((o) => srcRef(o.line, o.file)).join(", ")}) — the name is what identifies it inside its container`,
        { line: last.line, file: last.file, ...(path ? { path } : {}), related: at.slice(0, -1) },
      );
    }
  };
  const written = (attrs: Attrs): string | undefined => {
    const n = attrs["name"];
    return n === undefined || n === "" ? undefined : String(n);
  };
  for (const b of model.boundaries) {
    const where = `boundary ${b.a} | ${b.b}`;
    const at = b.file !== undefined ? { file: b.file } : {};
    // 開口だけは、アセットから継いだ型の名を主張として数えない (ADR-0039)
    dupNames("opening", where, b.openings.map((o) => ({ name: openingIdentity(model, o), line: o.line, ...at })), [b.a, b.b]);
    dupNames("seg", where, b.segs.map((g) => ({ name: written(g.attrs), line: g.line, ...at })), [b.a, b.b]);
  }
  for (const s of model.spaces.values()) {
    const at = s.file !== undefined ? { file: s.file } : {};
    dupNames("area", `space ${s.path}`, s.areas.map((a) => ({ name: written(a.attrs), line: a.line, ...at })), [s.path]);
  }
  dupNames(
    "column",
    "the model",
    model.columns.map((c) => ({ name: written(c.attrs), line: c.line, ...(c.file !== undefined ? { file: c.file } : {}) })),
  );
}

/** 境界の妥当性 — VRT / BND03〜06 / OPN / SEG */
function checkBoundaryValidity(ctx: Ctx): void {
  const { model, emit } = ctx;
  // 境界の妥当性。**一本のループを保つ** — 一つの境界が出す複数のコードは
  // 走査の順に固まって出るので、コードの族で節に割ると並びが崩れる (ADR-0028)。
  // ループの `continue` は「この境界の残りを飛ばす」を意味するので、
  // 段に切り出すときは**呼び出し側の continue として残す** — 判定の綴りを
  // ヘルパの中へ持ち込むと、同じ条件が二箇所に分かれて片方だけ直る
  for (const b of model.boundaries) {
    const sa = model.spaces.get(b.a);
    const sb = model.spaces.get(b.b);
    if (!sa || !sb) continue; // 未定義の参照は REF01 が言う — 形の検査には進まない
    const bAt = { line: b.line, file: b.file, path: [b.a, b.b] };

    if (VERTICAL.has(b.kind)) {
      checkVerticalBoundary(ctx, b, sa, sb, bAt);
      continue; // 垂直境界は水平の検査 (線分・開口・seg) を一切受けない
    }
    if (hasRegion(sa) && hasRegion(sb) && sa.level !== sb.level) {
      emit(
        "BND03",
        `A wall boundary cannot be written to a space on a different level (vertical takes type:stair/shaft/void): ${b.a} | ${b.b}`,
        bAt,
      );
      continue; // レベルを跨ぐ壁は成立していない — 線分も開口も問わない
    }
    checkBoundarySegments(ctx, b, sa, sb, bAt);
    checkOpenings(ctx, b);
    checkBoundarySegs(ctx, b);
  }
}

/** 垂直境界 (stair/shaft/void) — VRT01〜VRT06 */
function checkVerticalBoundary(ctx: Ctx, b: Boundary, sa: Space, sb: Space, bAt: At): void {
  const { emit, levelIndex } = ctx;
  // 垂直境界: 隣り合うレベルの、平面で重なる空間同士にしか張れない
  if (!hasRegion(sa) || !hasRegion(sb) || !sa.level || !sb.level) {
    emit("VRT01", `A ${b.kind} boundary is written between spaces that have both a region and a level`, bAt);
    return; // 前提が崩れているので、以降の判定は意味を持たない
  }
  const ia = levelIndex.get(sa.level);
  const ib = levelIndex.get(sb.level);
  if (ia === undefined || ib === undefined || Math.abs(ia - ib) !== 1) {
    emit("VRT02", `A ${b.kind} boundary is written between adjacent levels: ${b.a} | ${b.b}`, bAt);
  } else if (!spacesOverlap(sa, sb)) {
    emit("VRT03", `The spaces of a ${b.kind} boundary do not overlap in plan: ${b.a} | ${b.b}`, bAt);
  }
  if (b.kind === "void") {
    const upper = (ia ?? 0) > (ib ?? 0) ? sa : sb;
    if (!isVoid(upper)) {
      emit("VRT04", `The space above a void boundary is expected to declare void:1: ${upper.path}`, bAt);
    }
  }
  // 咎めているのは字下げされた door / window / seg の行そのものなので、
  // 親の境界宣言ではなくその行を指す。宣言が複数あれば診断も複数出る
  for (const o of b.openings) {
    emit("VRT05", `A ${o.kind} on a vertical boundary is not interpreted`, { line: o.line, file: b.file, path: [b.a, b.b] });
  }
  for (const g of b.segs) {
    emit("VRT06", `A seg on a vertical boundary is not interpreted`, { line: g.line, file: b.file, path: [b.a, b.b] });
  }
}

/** 水平境界の線分がゼロ — BND04 / BND06 */
function checkBoundarySegments(ctx: Ctx, b: Boundary, sa: Space, sb: Space, bAt: At): void {
  const { model, emit } = ctx;
  // 線を持つ境界の線分ゼロは「接していない」ではない — 線が分離していないか
  // 何も切っていないかであり、それは LIN01 / LIN03 が言う
  if (b.drawn) return;
  const segs = segmentsFor(model, b);
  if (hasRegion(sa) && hasRegion(sb) && segs.length === 0) {
    // **線分がゼロの理由は二つある。**接していないか、edge: で絞った先に共有辺が
    // 無いか。前者だと断言すると、実際には接している二室について「割付を直せ」と
    // 言うことになる — 直すべきは方角一語である (N=+Y, S=-Y, E=+X, W=-X)
    const without = b.edge ? segmentsFor(model, { ...b, edge: undefined }) : [];
    if (without.length > 0) {
      const dirs = [...new Set(without.map((g) => g.edgeOfA))].filter((d): d is Edge => d !== undefined);
      emit(
        "BND04",
        `No shared edge on edge:${b.edge}: ${b.a} | ${b.b} (they actually touch on ${
          dirs.join(" / ") || "another edge"
        })`,
        bAt,
      );
    } else {
      emit("BND04", `The spaces do not touch, so no boundary can be derived: ${b.a} | ${b.b}`, bAt);
    }
  }
  if ((hasRegion(sa) ? 1 : 0) + (hasRegion(sb) ? 1 : 0) === 1 && segs.length === 0) {
    emit(
      "BND06",
      `No edge remains on the perimeter${b.edge ? ` for edge:${b.edge}` : ""}, so the boundary segment is of zero length: ${b.a} | ${b.b}`,
      bAt,
    );
  }
}

/**
 * 開口 — OPN03 / 配置エラー (OPN04〜08) / OPN01 / OPN02。
 * **一つの関数に保つ** — 配置に失敗した開口は OPN01 も受けず OPN02 の母集団からも外れる。
 * 配置の結果 (placedOnSeg) を跨いで持つのはここだけである
 */
function checkOpenings(ctx: Ctx, b: Boundary): void {
  const { model, emit, loc } = ctx;
  if (b.kind === "open" && b.openings.length > 0) {
    for (const o of b.openings) {
      emit("OPN03", `A ${o.kind} on an open boundary has no effect on passage (it is always passable)`, {
        line: o.line,
        file: b.file,
        path: [b.a, b.b],
      });
    }
  }
  const placedOnSeg: Array<{ o: (typeof b.openings)[number]; key: string; c: number }> = [];
  for (const o of b.openings) {
    const explicitHead = typeof o.attrs.sill === "number" || (o.kind === "door" && o.h != null);
    if (usesMuro2(model) && !o.detail && explicitHead && b.kind === "wall" && !b.limits?.top) {
      const level = boundaryRoom(model,b)?.level;
      const pitch = level && levelPitch(model,level,ctx.levels);
      const [,head] = openingInterval(model,o);
      if (pitch && head > pitch) emit("OPN11", (o.kind==="door"?"Door":"Window")+" head " + head + " mm exceeds the wall height " + pitch + " mm", {
        line: o.line, file: b.file, path: [b.a,b.b],
      });
    }
    if (o.detail) {
      const decl = model.details?.get(o.detail);
      const [sill,head] = openingInterval(model,o);
      const opening = decl?.projectOpenings ? {sill,head} : decl?.bindings.opening;
      const level = boundaryRoom(model, b)?.level;
      const pitch = level && levelPitch(model, level, ctx.levels);
      if (!opening || !pitch || b.kind !== "wall" || b.air || opening.sill < 0 || opening.head > pitch) {
        emit("OPN11", "Detail " + o.detail + " requires a wall containing the entire opening height", {
          line: o.line, file: b.file, path: [b.a, b.b],
        });
      } else {
        try {
          openingDetail(model, b, o, pitch);
          if (decl?.projectOpenings) {
            const asset = o.ref ? model.assets.get(o.ref) : undefined;
            for (const key of ["w","h","sill"] as const) {
              const final = key === "sill" ? sill : o[key];
              const request = o.requested?.[key];
              const type = asset?.attrs[key];
              if ((request !== undefined && request !== final) || (type !== undefined && type !== final)) {
                const inputs = [type !== undefined ? "type " + type : "", request !== undefined ? "placement " + request : ""];
                emit("OPN14", (o.attrs.name ?? o.kind) + " resolves " + key + " to " + final + " mm in " +
                  o.detail + " (" + inputs.filter(Boolean).join(", ") + ")", {
                    line:o.line,file:b.file,path:[b.a,b.b],related:[loc(decl.line,decl.file),
                      ...(asset && type !== undefined ? [loc(asset.line,asset.file)] : [])],
                  });
              }
            }
          }
        } catch (e) {
          if (!(e instanceof SourceError)) throw e;
          emit("OPN12", e.raw, { line: o.line, file: b.file, path: [b.a, b.b] });
        }
      }
    }
    if (!olderThan(model.version, "1.5")) {
      const style = o.attrs["style"];
      if (typeof style === "string") {
        const owner = openingStyleOwner(o.kind, style);
        const inherited = o.ref === undefined ? undefined : model.assets.get(o.ref)?.attrs["style"];
        if (owner && inherited !== style) {
          emit(
            "OPN09",
            `style:${style} is a ${owner}-only operation and cannot be used on a ${o.kind}`,
            { line: o.line, file: b.file, path: [b.a, b.b] },
          );
        }
      }
      const panelIssue = curtainWallPanelIssue(o.kind, o.attrs);
      if (panelIssue) {
        const asset = o.ref === undefined ? undefined : model.assets.get(o.ref);
        const inheritedIssue = asset && asset.kind !== "component"
          ? curtainWallPanelIssue(asset.kind, asset.attrs)
          : undefined;
        const unchanged = asset?.attrs["style"] === o.attrs["style"] && asset?.attrs["panels"] === o.attrs["panels"];
        if (!(inheritedIssue === panelIssue && unchanged)) {
          emit("OPN10", panelIssue, { line: o.line, file: b.file, path: [b.a, b.b] });
        }
      }
    }
    const placed = placeOpening(model, b, o);
    if ("error" in placed && placed.error) {
      emit(placed.code, placed.message, { line: placed.line, file: placed.file, path: [b.a, b.b] });
      continue; // 置けなかった開口は、以降 (hinge の軸・重なり) の対象にならない
    }
    if ("segment" in placed) {
      const s = placed.segment;
      placedOnSeg.push({
        o,
        key: `${s.x1},${s.y1},${s.x2},${s.y2}`,
        c: placed.path?.station ?? Math.hypot(placed.cx - s.x1, placed.cy - s.y1),
      });
    }
    if (o.hinge && o.hinge !== "L" && o.hinge !== "R" && "segment" in placed &&
      !(placed.segment.diagonal && !olderThan(model.version, "1.8"))) {
      const eastWest = placed.segment.horizontal || runsAlongYGrid(model, placed.segment);
      const okAxis = eastWest
        ? o.hinge === "W" || o.hinge === "E"
        : o.hinge === "N" || o.hinge === "S";
      if (!okAxis) {
        emit(
          "OPN01",
          `hinge:${o.hinge}: ${placed.segment.horizontal ? "a horizontal segment takes W/E" : eastWest ? "a wall parallel to the sloping Y grid takes W/E" : "a vertical segment takes N/S"}`,
          { line: o.line, file: b.file, path: [b.a, b.b] },
        );
      }
    }
  }
  // 同じ線分の上の開口同士は重なってはならない
  const byKey = new Map<string, typeof placedOnSeg>();
  for (const p of placedOnSeg) {
    const arr = byKey.get(p.key) ?? [];
    arr.push(p);
    byKey.set(p.key, arr);
  }
  for (const group of byKey.values()) {
    group.sort((p, q) => p.c - q.c);
    for (let k = 0; k + 1 < group.length; k++) {
      const p = group[k]!;
      const q = group[k + 1]!;
      const need = (p.o.w + q.o.w) / 2;
      if (q.c - p.c < need - EPS) {
        emit(
          "OPN02",
          `Openings overlap (${p.o.kind} and ${q.o.kind} — center to center ${Math.round(
            q.c - p.c,
          )}mm < the required ${Math.round(need)}mm)`,
          { line: q.o.line, file: b.file, path: [b.a, b.b], related: [loc(p.o.line, b.file)] },
        );
      }
    }
  }
}

/** 数えない分節 (seg) の配置 — SEG03 / SEG04〜08 */
function checkBoundarySegs(ctx: Ctx, b: Boundary): void {
  const { model, emit } = ctx;
  for (const g of b.segs) {
    if (b.kind === "open") {
      emit("SEG03", `A seg on an open boundary (there is no wall) is not interpreted`, { line: g.line, file: b.file, path: [b.a, b.b] });
      continue;
    }
    const placed = placeBand(model, b, g, "seg");
    if ("error" in placed && placed.error) {
      emit(placed.code, placed.message, { line: placed.line, file: placed.file, path: [b.a, b.b] });
    }
  }
}

/** 数えない分節 — SEG01 / SEG02 */
function checkAreas(ctx: Ctx): void {
  const { model, emit, loc, withRect, levels, levelIndex } = ctx;
  // 数えない分節 (area) は親の領域に収まっているか
  for (const s of model.spaces.values()) {
    for (const a of s.areas) {
      if (!hasRegion(s)) {
        emit("SEG01", `An area cannot be written on ${s.path}, which has no region`, {
          line: a.line,
          file: s.file,
          path: [s.path],
        });
        continue;
      }
      // 内包も導出された形で見る — 割付で見ると、切り落とした側に置いた床材が通ってしまう
      const inside = areaPieces(model, a).every(piece => containsFootprint(s, piece, EPS, usesMuro2(model)));
      if (!inside) {
        emit("SEG02", `The area spills outside the region of ${s.path}`, { line: a.line, file: s.file, path: [s.path] });
      }
    }
  }
}

/** ゾーン — ZON01 / ZON02 */
function checkZones(ctx: Ctx): void {
  const { model, emit, loc, withRect, levels, levelIndex } = ctx;
  // ゾーン: 束ねる空間が実在するか
  for (const z of model.zones.values()) {
    const children = [...model.spaces.keys()].filter((p) => p.startsWith(z.path + "/"));
    if (children.length === 0) {
      emit("ZON01", `There are no spaces beneath zone ${z.path}`, { line: z.line, file: z.file, path: [z.path] });
    }
    if (model.spaces.has(z.path)) {
      emit("ZON02", `A space shares its path with a zone (settle on one of them): ${z.path}`, {
        line: z.line,
        file: z.file,
        path: [z.path],
      });
    }
  }
}

/**
 * 高さ方向の一貫性 — HGT01 / HGT02。
 * **ここは「書かれた値が矛盾しているか」だけを見る。**値が書かれていないこと (上階の slab が無い、
 * 天井高が決まらない) は不変量の破れではなく情報の欠落なので、充足性の節が SUF01 / SUF03 で言う
 * (ADR-0034)。以前はここが HGT03 / HGT04 として二重に言っていた
 */
function checkHeights(ctx: Ctx): void {
  const { model, emit, loc, withRect, levels, levelIndex } = ctx;
  // 高さ方向の一貫性: 下階の空間の天井高 + 上階のslab ≤ 階高
  // 吹抜け (void境界) は宣言的な免除だが、免除が効くのは吹抜けが平面を覆う範囲まで —
  // 部分吹抜けでは下階の天井高は階高内に収める (吹抜け部分の高さは導出) (ADR-0006追記)
  const voidPartners = new Map<string, Space[]>();
  for (const b of model.boundaries) {
    if (b.kind !== "void") continue;
    const sa = model.spaces.get(b.a);
    const sb = model.spaces.get(b.b);
    if (!sa?.level || !sb?.level) continue;
    const ia = levelIndex.get(sa.level) ?? 0;
    const ib = levelIndex.get(sb.level) ?? 0;
    const lower = ia < ib ? sa : sb;
    const upper = ia < ib ? sb : sa;
    const key = `${lower.path}|${upper.level}`;
    const arr = voidPartners.get(key) ?? [];
    arr.push(upper);
    voidPartners.set(key, arr);
  }

  const byLevel = new Map<string, Space[]>();
  for (const s of withRect) {
    if (!s.level) continue;
    const arr = byLevel.get(s.level) ?? [];
    arr.push(s);
    byLevel.set(s.level, arr);
  }
  for (let i = 0; i + 1 < levels.length; i++) {
    const lb = levels[i]!;
    const lu = levels[i + 1]!;
    const below = byLevel.get(lb.name) ?? [];
    const above = byLevel.get(lu.name) ?? [];
    const pitch = lu.z - lb.z;
    for (const s of below) {
      if (isSemiOutdoor(model, s)) continue; // 屋外・半屋外 (庭・バルコニー等) に天井は無い
      // 縦動線の宣言的免除 (ADR-0021)。void の免除が「床の不在」だったのに対し、
      // こちらは「天井が面でない」— 階段室・斜路の天井は上の走りに沿って傾いている。
      // h を一つの数で語れない以上、この不変量は成立しない。頭上高さの検査は別の問い
      if (runDecls(s).length > 0) continue;
      const covered = above.some((u) => spacesOverlap(s, u)) || above.length === 0;
      if (!covered) continue;
      if (lu.slab === undefined) continue; // 立式に要る値が無い — SUF03 が言う
      const h = heff(model, s);
      if (h === undefined) continue; // 同上 — SUF01 が言う
      if (h + lu.slab > pitch + EPS) {
        const partners = voidPartners.get(`${s.path}|${lu.name}`) ?? [];
        const cover = partners.length ? voidCoverage(s, partners) : 0;
        if (cover >= 0.99) continue; // 全面吹抜け — 宣言的免除
        if (partners.length) {
          // 本文は HGT01 と同じ三項を出す — 決め手が上階の slab のとき
          // 「天井高3000は階高3000を超えます」という成り立たない不等式になっていた。
          // 被覆は免除しきい値 (99%) と衝突しないよう小数一桁で言う
          emit(
            "HGT02",
            `${s.path} collides into the floor above: ceiling height ${h} + ${lu.name}'s slab ${lu.slab} = ${
              h + lu.slab
            } > storey height ${pitch}. The void covers only ${(cover * 100).toFixed(1)}% — under a partial void keep the ceiling height within the storey height (the height of the void part is derived)`,
            { line: s.line, file: s.file, path: [s.path] },
          );
        } else {
          emit(
            "HGT01",
            `${s.path} collides into the floor above: ceiling height ${h} + ${lu.name}'s slab ${lu.slab} = ${h + lu.slab} > storey height ${pitch}`,
            { line: s.line, file: s.file, path: [s.path] },
          );
        }
      }
    }
  }
}

/**
 * 充足性 — 領域を持つ空間の走査 (SUF02 / SUF01)。
 *
 * **妥当性の判定ではなく、完全性の検査である** (docs/reference/scope.md-2)。形を作らないことと
 * 形を作れないことは違う — 天井高が決まらなければ押し出す高さが無く、レベルが決まらなければ
 * z が無い。どちらも「書いてある構成から一意な形が出る」という契約 (ADR-0034) の破れである。
 *
 * 除くのは、その空間の形が天井高に依らないものだけ — 吹抜け (床も天井も無い)、外部 (地面)、
 * 半屋外 (`fabric.ts` が天井も屋根も架けない)。**節の粒度は走査単位である** (ADR-0028) ので、
 * 一つの空間が出す二つのコードはこの一本のループの中で決まる
 */
function checkSpaceSufficiency(ctx: Ctx): void {
  const { model, emit, withRect } = ctx;
  for (const s of withRect) {
    const at = { line: s.line, file: s.file, path: [s.path] };
    if (!s.level) {
      emit("SUF02", `${s.path} has a region, but its level cannot be determined (give it at the head of the path or with level:)`, at);
      continue; // z が決まらない空間には、天井高を問う意味が無い
    }
    if (model.mode === "spatial" || isVoid(s) || isOutside(s) || isSemiOutdoor(model, s)) continue;
    if (heff(model, s) === undefined) {
      emit(
        "SUF01",
        `The ceiling height of ${s.path} cannot be determined (neither the space's h: nor level ${s.level}'s h: is there)`,
        at,
      );
    }
  }
}

/**
 * 充足性 — レベルの走査 (SUF03)。
 *
 * 床は level の `slab` (床組み厚) だけが与える (ADR-0024) ので、書かなければその階に床は
 * 一枚も生成されない。**形そのものは定まる**ので警告である — 「slab が無ければ床要素を作らない」は
 * 決定的な規則であり、複数の形が出るわけではない。ただし床の無い建物になることは知らされるべきである
 */
function checkLevelSufficiency(ctx: Ctx): void {
  if (ctx.model.mode === "spatial") return;
  const { emit, withRect, levels } = ctx;
  for (const l of levels) {
    if (l.slab !== undefined) continue;
    // 床を持ちうる空間が一つも載っていない階 (最上階の上限を与えるだけの屋上レベルなど) には
    // 言うことが無い — 生成されなかった床が無いのだから
    const n = withRect.filter(
      (s) => s.level === l.name && !isVoid(s) && !isOutside(s),
    ).length;
    if (n === 0) continue;
    emit("SUF03", `Level ${l.name} has no slab:, so not one floor is generated on this storey`, {
      line: l.line,
      file: l.file,
    });
  }
}

/** 敷地形状と測地の枠 — SIT06 / SIT01 / SIT02 / SIT04 (与件の健全性。建物との関係の判断は検証の面) */
function checkSite(ctx: Ctx): void {
  const { model, emit, loc, withRect, levels, levelIndex } = ctx;
  // 測地の枠 (ADR-0057): 位置だけ書いて向きを書かないモデルは配置できない。回転を受け取らなかった
  // 消費者は 0 と仮定して最大360度間違える — 両方書かないより悪い静かな失敗なので警告する。
  // 逆は警告しない: azimuth 単独は完結した言明である (向きを知り、位置を知らない)
  if (model.origin && !model.azimuth) {
    emit("SIT06", "origin is written without azimuth, so the model has a position but no bearing", {
      line: model.origin.line,
      file: model.origin.file,
    });
  }
  // 敷地形状 (ADR-0011): 形の妥当性、対応ゾーンの存在、宣言面積との照合、建物のはみ出し検査。
  // はみ出しは四隅の内包に加え、多角形の頂点の入り込みと辺の交差を見る — 凹敷地でも正しい (ADR-0013)。
  // 地上の外部空間タイル (庭・通路) は近似なので検査しない — 面積の真は多角形が持つ
  for (const poly of model.polygons.values()) {
    for (let i = 0; i < poly.points.length; i++) {
      const a = poly.points[i]!;
      const b = poly.points[(i + 1) % poly.points.length]!;
      if (Math.hypot(b.x - a.x, b.y - a.y) <= EPS_SITE) {
        emit("SIT01", `The site shape has a duplicate vertex (${Math.round(a.x)},${Math.round(a.y)})`, {
          line: poly.line,
          file: poly.file,
          path: [poly.path],
        });
      }
    }
    const selfX = polygonSelfIntersection(poly.points);
    if (selfX) {
      emit("SIT02", `The site shape is self-intersecting (near ${Math.round(selfX.x)},${Math.round(selfX.y)})`, {
        line: poly.line,
        file: poly.file,
        path: [poly.path],
      });
      continue; // 不正な形に対する包含・面積は判定しない
    }
    const zone = model.zones.get(poly.path);
    if (!zone) {
      emit("SIT04", `No zone corresponds to polygon ${poly.path}`, {
        line: poly.line,
        file: poly.file,
        path: [poly.path],
      });
      continue;
    }
  }
}
