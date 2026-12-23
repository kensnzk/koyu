import { attachmentBasis, hostPoint, includesKey, placements, readAttachment, readFields } from "./row-fields.js";
// koyu v0 — 記法パーサ
// 一行が一文。図面が数百年運んできた抽象度を、そのままテキストにする。
// import による合成 (ADR-0010): ファイル群を重ねて一つの模型にする。
// 分担して書き、合成時のコンフリクト (パス・アセット・グリッドの重複) は言葉のエラーになる。

import { openingInput, wallThickness, WALL_T } from "./derive.js";
import { stairRow } from "./stair-spec.js";
import { verticalRun } from "./vertical.js";
import { deriveCurvedRegions } from "./curved-regions.js";
import {readChain, arc} from "./chain.js";
import { spline } from "./spline.js";
import {chords,isLocal,localPair,resolveSpans} from "./curve-frame.js";
import {
  type Area,
  type Asset,
  type Attrs,
  type AttrValue,
  type Boundary,
  canonicalPointRef,
  frameAxisEndpoints,
  frameLineName,
  familyFrame,
  type GridFrame,
  DEFAULT_LANGUAGE_VERSION,
  type Edge,
  gridRef, levelPoint, profilePoints, heff,
  frameGridRef,
  gridRangeOutline,
  gridPoint as resolvePoint,
  type GridPosition,
  isNewerVersion, usesMuro2,
  KOYU_VERSION,
  LAST_KOYU_SPELLED_VERSION,
  MURO_KEYWORD,
  NEWEST_LANGUAGE_VERSION,
  type Level,
  type Model,
  normalizeRegionOrder,
  type Opening,
  type Pt,
  type Rect,
  type RoofDecl,
  type Seg,
  SourceError,
  type Space,
  SUPPORTED_LANGUAGE_VERSIONS,
  type Zone,
} from "./model.js";
import { bounds, convexPieces, signedArea } from "./poly.js";
import { matOutline, memberRef, type BeamDecl, type FoundationDecl } from "./members.js";
import { openingProjection, declareDetail, finishDetail, resolveDetail, type DetailDecl } from "./detail.js";
import { readRoofGeometry,roofOffset } from "./roof.js";
import { deriveDefaultBoundaries, derivePieces } from "./graph.js";

const EDGES = new Set(["N", "E", "S", "W"]);

/**
 * 帯 (band, ADR-0019) の宣言 — parse の局所状態であり Model には入らない。
 * 帯は「位置ではなく寸法と並び」を書く記法で、垂直の矩計 (level の積み上げ) の水平版である。
 * 展開すると通常の Space になるので、下流 (check/plan/graph/diff/light/site) は帯を知らない。
 */
interface BandDecl {
  axis: "X" | "Y";
  /** 割る向きの区間 mm */
  lo: number;
  hi: number;
  /** 帯の両端と直交方向の両端は「書かれた綴り」のまま要素へ渡す (意味保存の要) */
  loRef: string;
  hiRef: string;
  crossA: string;
  crossB: string;
  members: BandMember[];
  line: number;
}

interface BandMember {
  path: string;
  /** 自由なラベル。space と同じく任意 */
  type?: string;
  /** 帯の向きの寸法mm。"rest" は残りを吸収する印 (帯に高々一つ) */
  w: number | "rest";
  attrTokens: string[];
  line: number;
}

function checkModeVersion(model: Model): void {
  const first = model.details?.values().next().value;
  if (first && !usesMuro2(model)) throw new SourceError(first.line, "detail requires muro 2.0.0", first.file);
  for (const s of model.spaces.values()) {
    if (!usesMuro2(model) && (s.attrs["ceiling-z"] != null ||
      s.areas.some(a=>a.attrs["floor-z"]!=null || a.attrs["ceiling-z"]!=null)))
      throw new SourceError(s.line,"Surface elevations require muro 2.0.0",s.file);
    if (s.profiles?.ceiling || s.attrs["ceiling-z"] != null) heff(model, s);
    const id = s.attrs.detail;
    if (id === undefined) continue;
    if (typeof id === "string" && model.details?.get(id)?.mixed && model.details.get(id)?.bindings.ceiling === undefined) {
      throw new SourceError(s.line, "A host-dependent ceiling detail cannot supply the room height", s.file);
    }
    if (typeof id !== "string" || model.details?.get(id)?.bindings.ceiling === undefined) {
      throw new SourceError(s.line, "Unknown ceiling detail: " + id, s.file);
    }
    if (s.attrs.h !== undefined || s.attrs.ceiling === 0) {
      throw new SourceError(s.line, "A ceiling detail conflicts with h or ceiling:0", s.file);
    }
  }
  for (const asset of model.assets.values()) {
    if (asset.attrs.scope !== undefined || asset.attrs.insert !== undefined) {
      throw new SourceError(asset.line, "Set scope and insert on the opening placement", asset.file);
    }
    if (asset.attrs.detail !== undefined) {
      if (!usesMuro2(model) || asset.kind === "component") {
        throw new SourceError(asset.line, "A detail requires a muro 2.0.0 door or window asset", asset.file);
      }
      if (model.version === openingProjection.version) {
        const decl = model.details?.get(String(asset.attrs.detail));
        if (!decl?.bindings.opening && !decl?.readsOpening)
          throw new SourceError(asset.line, "Unknown opening detail: " + asset.attrs.detail, asset.file);
        dimensions(asset.attrs, asset.line, asset.file);
      } else checkTypeDimensions(model, asset, String(asset.attrs.detail), asset.line, asset.file);
    }
  }
  if (!isNewerVersion(model.version, "1.8")) {
    const named = namedStationSource(model);
    if (named) throw new SourceError(named.line, "Explicit grid names require muro 1.9", named.file);
    for (const b of model.boundaries) {
      const gap = b.openings.find(o => o.gap) ?? b.segs.find(o => o.gap);
      if (gap) throw new SourceError(gap.line, "Wall end dimensions require muro 1.9", b.file);
    }
    for (const a of model.assets.values()) {
      if (a.kind !== "component" && (a.attrs["from-start"] !== undefined || a.attrs["from-end"] !== undefined))
        throw new SourceError(a.line, "Wall end dimensions require muro 1.9", a.file);
    }
  } else {
    for (const a of model.assets.values()) {
      if (a.kind !== "component" && hasPosition(a.attrs)) parseAt({ ...a.attrs }, a.line, model, a.file);
    }
  }
  if (!isNewerVersion(model.version, "1.7")) {
    const oriented = model.columns.find(c => c.frame) ?? model.foundations?.find(f => "frame" in f && f.frame);
    if (oriented) throw new SourceError(oriented.line, "A structural section frame requires muro 1.8", oriented.file, "VER12");
    for (const b of model.boundaries) {
      const handed = b.openings.find(o => o.hinge === "L" || o.hinge === "R");
      if (handed) throw new SourceError(handed.line, "Swing-relative hinge sides require muro 1.8", b.file, "VER12");
    }
    const slope = model.grid.Y.slopeSource;
    if (slope) throw new SourceError(slope.line, "Sloped Y grid lines require muro 1.8", slope.file, "VER12");
    const frame = model.frames?.values().next().value;
    if (frame) throw new SourceError(frame.line, "Rotated grid frames require muro 1.8", frame.file, "VER12");
    const axis = model.axes?.values().next().value;
    if (axis) throw new SourceError(axis.line, "Named grid axes require muro 1.8", axis.file, "VER12");
    for (const space of model.spaces.values()) {
      if (space.cell) throw new SourceError(space.line, "A grid cell requires muro 1.8", space.file, "VER12");
    }
  }
  const structural = model.columns.find(c => c.at !== undefined) ?? model.beams?.[0] ?? model.foundations?.[0];
  if (structural && !isNewerVersion(model.version, "1.6")) {
    throw new SourceError(structural.line, "Explicit column centres, beams and foundations require muro 1.7", structural.file, "VER11");
  }
  for (const f of model.foundations ?? []) {
    const { type } = f;
    if (type === "mat" && f.outline.length === 0) throw new SourceError(f.line, "A mat foundation requires an outline", f.file);
  }
  const roof = model.roofs?.[0];
  if (roof && !isNewerVersion(model.version, "1.6")) {
    throw new SourceError(roof.line, "roof requires muro 1.7", roof.file, "VER11");
  }
  for (const declaredRoof of model.roofs ?? []) readRoofGeometry(model, declaredRoof);
  if (model.mode && !isNewerVersion(model.version, "1.5")) {
    throw new SourceError(model.modeSource?.line ?? 0, "mode spatial requires muro 1.6", model.modeSource?.file, "VER10");
  }
}

function emptyModel(): Model {
  return {
    version: DEFAULT_LANGUAGE_VERSION,
    unit: "mm",
    grid: { X: { names: [], coords: [] }, Y: { names: [], coords: [] } },
    levels: {},
    spaces: new Map(),
    zones: new Map(),
    assets: new Map(),
    boundaries: [],
    polygons: new Map(),
    columns: [],
    layers: [],
    attrSrc: new Map(),
    compositionEdits: [],
  };
}

/** レイヤーの読み込み口 — import の解決。fs版は parse-file.ts が、仮想版は parseFiles が与える。
 *  fromKey が undefined のときは entry 自身の解決 */
export type LayerLoader = (
  fromKey: string | undefined,
  ref: string,
) => { key: string; src: string };

// Keep authored values separate while composing. A value equal to a type
// default may still be an explicit override. No parse state escapes in Model.
interface Placement {
  kind: Opening["kind"];
  asset?: Asset;
  attrs: Attrs;
  line: number;
  file?: string;
  legacy?: Opening;
}

class Composition {
  seen = new Set<string>();
  placements = new Map<Boundary, Placement[]>();

  openings(boundary: Boundary): Placement[] {
    const existing = this.placements.get(boundary);
    if (existing) return existing;
    const rows: Placement[] = [];
    this.placements.set(boundary, rows);
    return rows;
  }
}

export function parse(source: string): Model {
  const model = emptyModel();
  const state = new Composition();
  ingest(model, source, undefined, state, undefined);
  return finishModel(model, state);
}

/** ローダーを介した合成の入口。entry もローダーで読む (ADR-0010) */
export function parseWith(loader: LayerLoader, entry: string): Model {
  const model = emptyModel();
  let layer: { key: string; src: string };
  try {
    layer = loader(undefined, entry);
  } catch {
    throw new SourceError(0, `Cannot read file: ${entry}`);
  }
  const state = new Composition();
  ingestLayer(model, layer.key, layer.src, state, loader);
  return finishModel(model, state);
}

function finishModel(model: Model, state: Composition): Model {
  resolveOpeningTypes(model, state);
  // Put the region spellings into canonical order before cutting — both the cutting and the
  // default boundaries read `rects`, so without this the written order of `+` stays in the shape
  normalizeRegionOrder(model);
  // 描かれた線で領域を切り分けてから、既定の壁を導く (ADR-0022 / docs/reference/form/index.md)。
  // 逆順だと、線で接触が消えた組にも既定境界が生まれ、線分ゼロの境界に
  // 出所の無い BND04 が出る — 書いていない関係を責めることになる
  checkModeVersion(model);
  derivePieces(model);
  deriveDefaultBoundaries(model);
  deriveCurvedRegions(model);
  for(const s of model.spaces.values()) {
    if(!s.stair && s.attrs.stair!=="path") continue;
    const fail=(msg:string)=>{throw new SourceError(s.line,msg+" at "+s.path,s.file);};
    if(!usesMuro2(model)) fail("Stair rows require muro 2.0.0");
    if(s.attrs.stair==="path") {
      if(s.stair?.parts.at(-1)?.kind!=="flight") fail("stair:path requires a flight and must end with one");
      for(const key of ["form","entry","flights","landing","turn","arrival-at","riser","tread"])
        if(s.attrs[key]!==undefined) fail("stair:path conflicts with "+key);
    } else if(s.stair?.parts.length) fail("Named flights require stair:path");
    if(!verticalRun(model,s)) fail("Stair rows require a resolvable run between two levels");
  }
  return model;
}

/** 仮想ファイル群からの合成 — fsの無い環境 (ブラウザ等) 向け。
 *  キーはPOSIX風の相対パス (`L1.muro`, `floors/L1.muro`)。import はキー空間の中で解決される */
export function parseFiles(files: Record<string, string>, entry: string): Model {
  const map = new Map(Object.entries(files).map(([k, v]) => [normKey(k), v]));
  return parseWith((from, ref) => {
    const key = from === undefined ? normKey(ref) : joinKey(dirKey(from), ref);
    const src = map.get(key);
    if (src === undefined) throw new Error(key);
    return { key, src };
  }, entry);
}

function normKey(p: string): string {
  return joinKey("", p);
}
function dirKey(p: string): string {
  const i = p.lastIndexOf("/");
  return i < 0 ? "" : p.slice(0, i);
}
function joinKey(dir: string, rel: string): string {
  const out: string[] = dir ? dir.split("/") : [];
  for (const seg of rel.split("/")) {
    if (seg === "" || seg === ".") continue;
    if (seg === "..") out.pop();
    else out.push(seg);
  }
  return out.join("/");
}

function ingestLayer(
  model: Model,
  key: string,
  src: string,
  state: Composition,
  loader: LayerLoader | undefined,
): void {
  if (state.seen.has(key)) return; // 同じレイヤーは一度だけ合成される (USDのsublayerと同じ)
  state.seen.add(key);
  // **この push の順序が層の強度順序である** (docs/reference/muro/import.md 規則1)。
  // entry が添字0で最も弱く、後の層ほど強い。同じ層が二度 import されても最初の位置を保つ
  model.layers.push(key);
  ingest(model, src, key, state, loader);
}

function ingest(
  model: Model,
  source: string,
  file: string | undefined,
  state: Composition,
  loader: LayerLoader | undefined,
): void {
  /** この層の強度。単一ソースの parse では層が無いので 0 とする */
  const layer = file === undefined ? 0 : Math.max(0, model.layers.indexOf(file));
  let current: Boundary[] = [];
  let currentSpaces: Space[] = [];
  let currentColumn: Model["columns"][number] | undefined;
  let currentMat: (FoundationDecl & { type: "mat" }) | undefined;
  let currentRoof: RoofDecl | undefined;
  let detail: DetailDecl | undefined;
  let over: OverTarget | undefined;
  let band: BandDecl | undefined; // 帯は次の非字下げ行か層の終わりで展開される (ADR-0019)
  // **原本は NFC として読む** (ADR-0036)。`が` は一つの符号位置とも「か + 濁点」とも綴れ、
  // 正規化しなければ同じに見える二つのパスが別の空間になり (パス重複のエラーも出ない)、
  // 正準JSONには見分けのつかないキーが二つ並ぶ。同一性はここで一つに決める。
  // NFKC は採らない — ㎡ や ① を書き換えてしまい、それは書かれた表記の保存に反する
  const lines = source.normalize("NFC").split(/\r?\n/);
  // Imported layers and preceding declarations use the entry's language.
  // Leave validation, duplicate detection and error locations to the main pass.
  if (layer === 0) {
    for (const [i, raw] of lines.entries()) {
      if (!/^[mk"]/.test(raw)) continue;
      let row: string[];
      try { row = tokenize(raw, i + 1); } catch { break; }
      const [word, version] = row;
      if (word !== "muro" && word !== "koyu") continue;
      if (row.length === 2 && version && SUPPORTED_LANGUAGE_VERSIONS.includes(version))
        model.version = version;
      break;
    }
  }

  for (let i = 0; i < lines.length; i++) {
    try {
      const raw = lines[i]!;
      const ln = i + 1;
      const tokens = tokenize(raw, ln);
      if (tokens.length === 0) continue;
      const indented = /^\s/.test(raw);
      const [head, ...rest] = tokens as [string, ...string[]];

    if (indented) {
      if (detail) {
        if (
          head === "plan" ||
          head === "elevation" ||
          head === "section" ||
          head === "bind" ||
          head === "use" ||
          head === "let" ||
          head === "part" ||
          head === "extend" ||
          head === "group" ||
          head === "match" ||
          head === "replace"
        ) {
          detail.rows.push({ tokens, line: ln });
        } else throw new SourceError(ln, "Unknown detail instruction: " + head);
      } else if (over && (head === "+" || head === "-" || head === "=")) {
        // 1.0 の語である — 出所を残す (VER04。上書きの跡は合成後に残らない — ADR-0038)
        model.compositionEdits.push({ word: head, subject: rest.join(" "), line: ln, file });
        applySetEdit(model, over, head, rest, ln, state, file);
      } else if (over) {
        throw new SourceError(ln, `Only + (add) / - (remove) / = (replace) may sit directly under over: ${head}`);
      } else if (currentRoof && head === "trim") {
        if (
          !usesMuro2(model) ||
          currentRoof.trim ||
          rest.length !== 3 ||
          !["S","N","E","W"].includes(rest[0]!) ||
          !Number.isFinite(+rest[2]!)
        )
          throw new SourceError(ln, "Expected trim S|N|E|W /curve offset");
        currentRoof.trim = { side: rest[0] as "S"|"N"|"E"|"W", curve: rest[1]!, dy: +rest[2]! };
      } else if (currentRoof && head === "tolerance") {
        if (
          !usesMuro2(model) ||
          currentRoof.tolerance != null ||
          rest.length !== 1 ||
          !(Number(rest[0]) > 0) ||
          !Number.isFinite(+rest[0]!)
        )
          throw new SourceError(ln, "Expected a positive surface tolerance in mm");
        currentRoof.tolerance = Number(rest[0]);
      } else if (currentRoof && head === "lining") {
        if (
          !usesMuro2(model) ||
          !rest.every((x) => Number.isFinite(+x)) ||
          currentRoof.lining ||
          rest.length !== 2 ||
          !(+rest[0]! >= 0 && +rest[1]! > 0)
        )
          throw new SourceError(ln, "Expected lining gap thickness");
        currentRoof.lining = { gap: +rest[0]!, t: +rest[1]! };
      } else if (currentRoof && (head === "outline" || head === "hole" || head === "face" || head === "surface")) {
        if (rest.length < 3) throw new SourceError(ln, `A roof ${head} needs at least three vertices`);
        const vertices = rest.map((vertex) => {
          if (head !== "face" && head !== "surface") return memberRef(model, vertex, ln);
          const parts = vertex.split(",");
          if (parts.length !== 3) throw new SourceError(ln, "A face vertex takes X-ref,Y-ref,level-relative-z");
          const token = parts.pop()!;
          const z =
            usesMuro2(model) && /^[^+0-9.\-]/u.test(token) ? token : toNumber(token, ln, "Face elevation");
          if (!Number.isFinite(roofOffset(model, currentRoof!.level, z, ln)))
            throw new SourceError(ln, "A roof face elevation must be finite");
          return `${memberRef(model, parts.join(","), ln)},${z}`;
        });
        if (head === "surface") {
          if (!usesMuro2(model)) throw new SourceError(ln, "A roof surface requires muro 2.0.0");
          (currentRoof.surface ??= []).push(vertices);
        } else if (head === "face") currentRoof.faces.push(vertices);
        else if (head === "hole") currentRoof.holes.push(vertices);
        else {
          if (currentRoof.outline) throw new SourceError(ln, "A roof has one outer outline");
          currentRoof.outline = vertices;
        }
      } else if (currentSpaces.length && (head === "flight" || head === "landing" || head === "construction" || (head === "attach" && currentSpaces.every(s=>s.attrs.stair!=null)))) {
        for(const space of currentSpaces) stairRow(space,head,rest,ln);
      } else if (head === "hole") {
        if (!currentSpaces.length || currentSpaces.some((s) => !s.cell)) {
          throw new SourceError(ln, "A space hole is written directly under a space with a cell perimeter");
        }
        const hole = { ...parseCellRing(model, rest, ln), line: ln };
        for (const s of currentSpaces) (s.cell!.holes ??= []).push(hole);
      } else if ((head === "floor" || head === "ceiling") && currentSpaces.length) {
        if (!usesMuro2(model) || rest.length < 2)
          throw new SourceError(ln, "Expected two or more grid,level pairs in muro 2.0.0");
        const points = profilePoints(model, rest, ln);
        for (const space of currentSpaces) {
          const table = (space.profiles ??= {});
          if (table[head]) throw new SourceError(ln, "Duplicate surface profile");
          table[head] = points;
        }
      } else if ((head === "bottom" || head === "top") && current.length) {
        if (!usesMuro2(model) || rest.length !== 1)
          throw new SourceError(ln, "Expected a level reference or a roof path for the upper limit");
        for (const b of current) {
          const limits = (b.limits ??= {});
          if (limits[head]) throw new SourceError(ln, "Duplicate wall limit");
          limits[head] = { height: rest[0]!, line: ln };
        }
      } else if (head === "door" || head === "window") {
        if (current.length === 0) {
          throw new SourceError(ln, `${head} is written indented directly under boundary`);
        }
        for (const b of current) state.openings(b).push(parseOpening(head, rest, ln, model, file));
      } else if (head === "section") {
        if (!currentColumn?.at)
          throw new SourceError(ln, "A section override is written directly under a column with an explicit centre");
        const levels = columnLevels(model, rest[0], ln, true);
        const attrs = parseAttrs(rest.slice(1), ln);
        const w = memberDimension(attrs, "w", ln);
        const d = memberDimension(attrs, "d", ln);
        rejectExtraMemberAttrs(attrs, ln);
        const sections = (currentColumn.sections ??= []);
        if (levels.some((l) => !currentColumn!.levels.includes(l) || sections.some((s) => s.levels.includes(l)))) {
          throw new SourceError(
            ln,
            "Column section levels must belong to the column run and may be assigned only once",
          );
        }
        sections.push({ levels, w, d });
      } else if (head === "outline" && currentMat) {
        if (currentMat.outline.length) throw new SourceError(ln, "A mat foundation has one outline");
        currentMat.outline = rest.map((token) => memberRef(model, token, ln));
        matOutline(model, currentMat);
      } else if (head === "attach") {
        if (!current.length || !usesMuro2(model))
          throw new SourceError(ln,"Use attach below a muro 2.0.0 wall boundary");
        const {label, detail, fields} = readAttachment("boundary.attach", rest, ln, message => {
          throw new SourceError(ln, message, file);
        });
        const {at=0.5,span=1,scope="both",room,area,edge,corner,roof,member}=fields;
        for(const b of current) {
          if(b.kind!=="wall" || b.air) throw new SourceError(ln,"A joint needs a material wall");
          (b.attachments??=[]).push({label,detail,room:room??b.a,at,span,scope,
            ...(edge?{edge}:{}),...(corner?{corner}:{}),
            ...(member?{member}:{}),...(roof?{roof}:{}),...(area?{area}:{}),line:ln});
        }
      } else if (head === "seg") {
        if (current.length === 0) {
          throw new SourceError(ln, "seg is written indented directly under boundary");
        }
        for (const b of current) b.segs.push(parseSeg(rest, ln, model));
      } else if (head === "line") {
        // 描かれた線 (ADR-0022) — 境界の実現を、隣接からの導出ではなく設計の行為で与える
        if (current.length === 0) {
          throw new SourceError(ln, "line is written indented directly under boundary");
        }
        const height = rest.at(-1)?.startsWith("z:")
          ? readFields("boundary.line", [rest.pop()!], reason => { throw new SourceError(ln, reason, file); }).z
          : undefined;
        if (!usesMuro2(model) && (height !== undefined || rest.length !== 2))
          throw new SourceError(ln, "A line needs two grid points. Paths and heights require muro 2.0.0");
        for (const b of current) {
          if (
            (b.drawn || b.route || b.stations) &&
            !(height !== undefined && b.stations?.length)
          )
            throw new SourceError(ln, "One boundary carries one line: " + b.a + " | " + b.b);
          if (height !== undefined && rest.length === 2) {
            levelPoint(model, height, ln);
            parseDrawnLine(rest, ln, model);
            (b.stations ??= []).push({ height, from: rest[0]!, to: rest[1]!, line: ln });
          } else if (rest.length === 2) {
            b.drawn = parseDrawnLine(rest, ln, model);
          } else {
            const ref = rest.length === 1 && rest[0]?.startsWith("/") ? rest[0] : undefined;
            const route = ref ? model.paths?.find((p) => p.path === ref) : readRoute(model, rest, "line", ln, file);
            if (!route) throw new SourceError(ln, "Unknown path: " + ref);
            // A diagonal chord first cuts the allocation using the existing two-point rule.
            const ends = [route.start, route.steps.at(-1)!.end];
            const chord = parseDrawnLine(ends, ln, model);
            if (height !== undefined) {
              levelPoint(model, height, ln);
              if (b.stations) {
                b.stations.push({height,from:ends[0]!,to:ends[1]!,line:ln,route: ref ?? route});
                continue;
              }
              b.stations = [{ height, from: ends[0]!, to: ends[1]!, line: ln }];
            }
            b.route = ref ?? route;
            if (chord.a.x !== chord.b.x && chord.a.y !== chord.b.y) b.drawn = chord;
            const step = route.steps[0]!;
            if (step.kind === "arc" && route.steps.length === 1 && !isLocal(step.via)) b.arc = { points: [route.start, step.via, step.end], line: ln };
          }
        }
      } else if (head === "area") {
        if (band) {
          throw new SourceError(
            ln,
            "area may not be written on a band member (its region is derived — write a room that needs area by position)",
          );
        }
        if (currentSpaces.length === 0) {
          throw new SourceError(ln, "area is written indented directly under space");
        }
        for (const s of currentSpaces) s.areas.push(parseArea(rest, ln, model));
      } else if (head === "space") {
        // 帯の要素 — 領域の代わりに幅 w: を持つ space 行 (ADR-0019)
        if (!band) throw new SourceError(ln, "an indented space is written directly under band");
        band.members.push(parseBandMember(rest, ln));
      } else {
        throw new SourceError(
          ln,
          `Only door / window / seg / line / area / space (a band member) may sit on an indented line: ${head}`,
        );
      }
      continue;
    }

    // 帯は次の非字下げ行の直前に展開する (パス重複の検出順を宣言順に保つ)
    if (band) {
      expandBand(model, band, file);
      band = undefined;
    }
    current = [];
    currentSpaces = [];
    currentColumn = undefined;
    currentMat = undefined;
    currentRoof = undefined;
    if (detail) finishDetail(detail,model);
    detail = undefined;
    over = undefined;
    switch (head) {
      // **The version line is the only declaration that names the language, which is why it
      // was the one that carried the wrong name.** `koyu` is the implementation; the language
      // is muro. One spelling per version, never both: two ways to write the same declaration
      // would end the uniqueness the canonical form rests on.
      case "koyu":
      case "muro": {
        const v = rest[0];
        const spelling = head;
        if (!v) {
          throw new SourceError(ln, `${spelling} takes a version: ${MURO_KEYWORD} ${NEWEST_LANGUAGE_VERSION}`);
        }
        if (rest.length > 1) {
          throw new SourceError(ln, `Extra tokens on the ${spelling} version declaration: ${rest.slice(1).join(" ")}`);
        }
        // **A version nobody ever released has no keyword to enforce.** `muro 0.6` is not a
        // file whose author picked the wrong word — 0.6 does not exist, and answering with
        // "a 0.6 file declares itself koyu 0.6" would send them to write a second invalid
        // thing. Unknown-and-not-plausibly-future is settled first, on its own terms.
        const known = SUPPORTED_LANGUAGE_VERSIONS.includes(v);
        const future = isNewerVersion(v, NEWEST_LANGUAGE_VERSION);
        if (!known && !future) {
          throw new SourceError(
            ln,
            `Unsupported ${spelling} version: ${v} (this tool supports ${SUPPORTED_LANGUAGE_VERSIONS.join(", ")})`,
          );
        }

        // **The spelling belongs to the version, and that is true of every build.** Decided
        // before anything about what this build supports: `koyu 9.9` is not a file from the
        // future, it is a declaration no version ever accepts, and telling its author to
        // upgrade would send them to fix the one thing that is not wrong.
        const wants = isNewerVersion(v, LAST_KOYU_SPELLED_VERSION) ? "muro" : "koyu";
        if (spelling !== wants) {
          throw new SourceError(
            ln,
            wants === "muro"
              ? `muro ${v} names itself muro: write "muro ${v}". The koyu spelling names the implementation and stops at ${LAST_KOYU_SPELLED_VERSION}`
              : `The muro keyword arrives in 1.2, and a ${v} processor cannot read it — a ${v} file declares itself "koyu ${v}"`,
          );
        }

        if (future) {
          // **A file from the future is not a broken file.** It says the reader is behind, and
          // the only useful advice is to upgrade — the opposite of the advice for a version
          // that never existed. Both used to print the same sentence, so a viewer could not
          // tell a stale build from a corrupt file, and one downstream rebuilt the
          // distinction for itself out of the version list.
          throw new SourceError(
            ln,
            `This file is written in muro ${v}, and this build of koyu (${KOYU_VERSION}) reads up to ${NEWEST_LANGUAGE_VERSION}. The file is not the problem — upgrade koyu`,
            undefined,
            "VER06",
          );
        }

        // 版はbase層 (entry) でのみ・一度だけ宣言する — 合成順による黙った上書きを禁じる (ADR-0017)。
        // gridの規律に合わせ、再宣言は同値でもエラー
        if (file !== undefined && model.layers[0] !== file) {
          throw new SourceError(ln, "The version is declared only in the base layer (the entry)");
        }
        if (model.versionDeclared) {
          throw new SourceError(ln, `The version is declared once (already ${model.version})`);
        }
        // A version declaration can follow an earlier boundary or import.
        if (isNewerVersion(v, "1.8")) {
          for (const b of model.boundaries) {
            const ref = state.placements.get(b)?.find(p => p.legacy?.atRef)?.legacy ?? b.segs.find(o => o.atRef);
            if (ref) centreRatio(ref.atRef, ref.line, b.file);
          }
        }
        model.version = v;
        model.versionDeclared = true;
        break;
      }
      case "mode": {
        if (rest.length !== 1 || rest[0] !== "spatial") throw new SourceError(ln, "mode takes exactly one value: spatial");
        if (file !== undefined && model.layers[0] !== file) throw new SourceError(ln, "The mode is declared only in the base layer (the entry)");
        if (model.mode) throw new SourceError(ln, "The mode is declared once");
        model.mode = "spatial";
        model.modeSource = { line: ln, ...(file ? { file } : {}) };
        break;
      }
      case "import": {
        const rel = rest[0];
        if (!rel) throw new SourceError(ln, "import takes a relative path: import ./assets.muro");
        if (!loader) {
          throw new SourceError(
            ln,
            "import is available only in file composition (parseFile / parseFiles / CLI)",
          );
        }
        let layer: { key: string; src: string };
        try {
          layer = loader(file, rel);
        } catch {
          throw new SourceError(ln, `Cannot read file: ${rel}`);
        }
        ingestLayer(model, layer.key, layer.src, state, loader);
        break;
      }
      case "over": {
        // 上書き (合成の規則2・4)。**定義ではない** — 対象が既に無ければエラーである
        model.compositionEdits.push({ word: "over", subject: rest.join(" "), line: ln, file });
        over = resolveOverTarget(model, rest, ln);
        const attrs = parseAttrs(rest.filter((t) => t.includes(":") && !t.startsWith("/")), ln, over.kind === "space" && namedStationSource(model) ? ["arrival-at"] : []);
        const subject = overSubject(over);
        for (const [key, v] of Object.entries(attrs)) {
          switch (over.kind) {
            case "space":
              applySpaceAttr(model, over.space, key, v, layer, ln);
              break;
            case "zone":
              applyAttr(model, "zone", subject, over.zone.attrs, key, v, layer, ln, layerOf(model, over.zone.file));
              break;
            case "asset":
              applyAttr(model, "asset", subject, over.asset.attrs, key, v, layer, ln, layerOf(model, over.asset.file));
              break;
            case "level":
              applyLevelAttr(model, over.level, key, v, layer, ln);
              break;
            case "boundary":
              for (const b of over.boundaries) {
                applyBoundaryAttr(model, b, key, v, layer, ln);
              }
              break;
          }
        }
        break;
      }
      case "drop": {
        // 集合からの削除 (合成の規則3)。暗黙の消滅は無い — 消すと書いたものだけが消える
        model.compositionEdits.push({ word: "drop", subject: rest.join(" "), line: ln, file });
        applyDrop(model, rest, ln);
        break;
      }
      case "asset": {
        // Referenced type. Door/window assets attach to boundaries; component assets attach to
        // named uncounted areas and may carry external plan artwork.
        const aname = rest[0];
        const akind = rest[1];
        if (!aname || aname.includes(":") || aname.startsWith("/")) {
          throw new SourceError(ln, "asset takes the form asset <name> door|window|component [attributes...]");
        }
        if (akind !== "door" && akind !== "window" && akind !== "component") {
          throw new SourceError(ln, `An asset kind is door / window / component: ${akind}`);
        }
        const prevA = model.assets.get(aname);
        if (prevA) {
          throw new SourceError(
            ln,
            `Duplicate asset name: ${aname} (first seen in ${prevA.file ?? "the same file"} at line ${prevA.line})`,
          );
        }
        model.assets.set(aname, {
          name: aname,
          kind: akind,
          attrs: parseAttrs(rest.slice(2), ln),
          line: ln,
          ...(file ? { file } : {}),
        });
        break;
      }
      case "attach": {
        const fail = (msg:string):never => { throw new SourceError(ln,msg,file); };
        if (model.version !== openingProjection.version) fail("Detail placement requires muro " + openingProjection.version);
        const {label, detail:name, fields} = readAttachment("attach",rest,ln,fail);
        if (model.placements?.some(p=>p.path===label)) fail("Duplicate attachment " + label);
        if ((fields.area || fields.face) && !fields.on) fail("area or face requires on");
        const coords=fields.at.split(",");
        const basis=attachmentBasis(fields.at);
        const local=basis==="host",contact=basis==="contact",path=basis==="path"||basis==="perimeter";
        if(!fields.on && (local||contact||basis==="grid")) fail("Placements without a level require on");
        if(contact && (!fields.at.includes("/")||fields.at===fields.on)) fail("Expected a second element reference");
        if(fields.edge && !contact) fail("edge requires a shared edge");
        if(fields.offset!==undefined) {
          if(!contact&&!path) fail("offset requires a contact or a path");
          if(!hostPoint(fields.offset,2)) fail("Expected offset:x,y in mm");
          fields.offset=fields.offset.split(",").map(Number).join(",");
          if(fields.offset==="0,0") delete fields.offset;
        }
        if(contact && (fields.to||fields.count)) fail("A contact selects one station");
        if(fields.to && local!==hostPoint(fields.to,2)) fail("Use the same coordinate system for at and to");
        if(basis==="perimeter"&&!fields.area) fail("A perimeter station requires area");
        if (fields.count && !fields.to && !path) fail("count requires to or a path");
        if (path && fields.to) fail("A path station cannot take to");
        if (fields.to && fields.angle !== undefined) fail("Choose to or angle");
        if (fields.to && !fields.count && fields.span) fail("A continuous segment already sets its span");
        if(local) {
          fields.at=coords.map(Number).join(",");
          if(fields.to) fields.to=fields.to.split(",").map(Number).join(",");
        } else if(!contact) {
          const height=basis==="grid" ? undefined : coords.pop()!;
          if(height!==undefined) levelPoint(model,height,ln);
          if(path) {
            const fraction=coords.at(-1)!;
            if(!/^\d+(\.\d+)?$/.test(fraction) || Number(fraction)>1) fail("Expected a path fraction from 0 to 1");
            coords[coords.length-1]=String(Number(fraction));
          }
          fields.at=(path ? coords.join(",") : memberRef(model,coords.join(","),ln))+
            (height===undefined?"":","+height.replace(/[+-]0+$/,""));
          if(fields.to) fields.to=memberRef(model,fields.to,ln);
        }
        if(fields.angle!==undefined) {
          const a=Number(fields.angle)%360;
          if(!a) delete fields.angle;
          else fields.angle=String(a<0?a+360:a);
        }
        (model.placements??=[]).push({path:label,detail:name,...fields,line:ln,file});
        break;
      }
      case "detail":
        detail = declareDetail(model, rest, ln, file);
        if (model.version === openingProjection.version && !detail.joint) detail.projectOpenings = true;
        break;
      case "path": {
        const name=rest[0];
        if(!usesMuro2(model) || !name?.startsWith("/") || name.split("/").slice(1).some(p=>!p) || model.paths?.some(p=>p.path===name))
          throw new SourceError(ln, "Expected a unique path /name in muro 2.0.0");
        const route=readRoute(model,rest.slice(1),name,ln,file);
        (model.paths??=[]).push(route);
        break;
      }
      case "roof": {
        const roof = parseRoof(rest, ln, file, model);
        if (model.roofs?.some((other) => other.path === roof.path)) throw new SourceError(ln, `Duplicate roof: ${roof.path}`);
        (model.roofs ??= []).push(roof);
        currentRoof = roof;
        break;
      }
      case "polygon": {
        // 敷地形状 (ADR-0011) — 所与のジオメトリ。唯一、書かれる形。
        // polygon /site -2600,-7000 38000,-7000 38000,15600 2000,16800 -2600,12000
        const ppath = rest[0];
        if (!ppath || !ppath.startsWith("/")) {
          throw new SourceError(ln, "polygon takes the form polygon /zone-path x,y x,y x,y ...");
        }
        const pts = rest.slice(1).map((tok) => {
          const m = /^(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/.exec(tok);
          if (!m) throw new SourceError(ln, `Cannot read the vertex (x,y in mm): ${tok}`);
          return { x: Number(m[1]), y: Number(m[2]) };
        });
        if (pts.length < 3) throw new SourceError(ln, "polygon takes three or more vertices");
        const prevP = model.polygons.get(ppath);
        if (prevP) {
          throw new SourceError(
            ln,
            `Duplicate site shape: ${ppath} (first seen in ${prevP.file ?? "the same file"} at line ${prevP.line})`,
          );
        }
        model.polygons.set(ppath, {
          path: ppath,
          points: pts,
          line: ln,
          ...(file ? { file } : {}),
        });
        break;
      }
      case "origin": {
        // 測地の枠 — 位置 (ADR-0057)。所与であって設計ではない。**core は持つだけで、投影も
        // 子午線収差角も計算しない。**値はメートル — モデルの中の長さではなく外の枠の中の点だから
        // origin epsg:6677 easting:-8000.123 northing:-34000.456 elevation:2.35 vertical:6695
        if (model.origin) {
          throw new SourceError(
            ln,
            `Duplicate origin: a model has one frame (first seen in ${model.origin.file ?? "the same file"} at line ${model.origin.line})`,
          );
        }
        const attrs = parseAttrs(rest, ln);
        const epsg = takeNumber(attrs, "epsg", ln, { positive: true });
        const easting = takeNumber(attrs, "easting", ln);
        const northing = takeNumber(attrs, "northing", ln);
        const elevation = takeNumber(attrs, "elevation", ln);
        const vertical = takeNumber(attrs, "vertical", ln, { positive: true });
        // **origin は attrs を持たない。**残ったキーは正準JSONにも痕跡を残さず消えるので、
        // ここで拒まないと `eastign:` が黙って原点の無いモデルになる (level と同じ理由 — ADR-0033)
        for (const key of Object.keys(attrs)) {
          throw new SourceError(
            ln,
            `origin carries ${key}:, which is not in the ledger (origin reads epsg / easting / northing / elevation / vertical)`,
          );
        }
        if (epsg === undefined) {
          throw new SourceError(ln, "origin requires epsg: (the EPSG code of a projected CRS)");
        }
        if (!Number.isInteger(epsg)) {
          throw new SourceError(ln, `epsg is written as an EPSG code (a whole number): ${epsg}`);
        }
        // 東距と北距は対 — 片方だけの原点は点を指さない
        if (easting === undefined || northing === undefined) {
          throw new SourceError(
            ln,
            "origin requires easting: and northing: together (metres, in the CRS that epsg: names)",
          );
        }
        // **高さは基準を言わずには受けない。**平面直角座標系の CRS は 2D で鉛直軸を持たないので、
        // 高さだけを書けば何から測ったかが言われない。日本では T.P. / A.P. / O.P. / Y.P. が 1m 超違い、
        // 楕円体高と正標高はジオイド高 (約30〜40m) だけ違う
        if ((elevation === undefined) !== (vertical === undefined)) {
          throw new SourceError(
            ln,
            "elevation: and vertical: are written together (a height needs the datum it is measured from)",
          );
        }
        if (vertical !== undefined && !Number.isInteger(vertical)) {
          throw new SourceError(ln, `vertical is written as an EPSG code (a whole number): ${vertical}`);
        }
        // 桁の上限は測地の規則ではなく書式の規則である — 正準JSONは指数表記を使わないと約束している
        if (Math.abs(easting) > 1e7) {
          throw new SourceError(ln, `easting is out of range for a coordinate in metres: ${easting}`);
        }
        if (Math.abs(northing) > 1e7) {
          throw new SourceError(ln, `northing is out of range for a coordinate in metres: ${northing}`);
        }
        if (elevation !== undefined && Math.abs(elevation) > 1e4) {
          throw new SourceError(ln, `elevation is out of range in metres: ${elevation}`);
        }
        model.origin = {
          epsg,
          easting,
          northing,
          ...(elevation !== undefined ? { elevation } : {}),
          ...(vertical !== undefined ? { vertical } : {}),
          line: ln,
          ...(file ? { file } : {}),
        };
        break;
      }
      case "azimuth": {
        // 測地の枠 — 真北 (ADR-0057)。**+Y 軸の真方位角**であって回転角ではない。
        // 「+Y から北へ時計回り」と綴れば逆向きの方位角になり、読者の既定の読みが定義の逆になる
        // azimuth Y 347.5
        if (model.azimuth) {
          throw new SourceError(
            ln,
            `Duplicate azimuth: a model has one frame (first seen in ${model.azimuth.file ?? "the same file"} at line ${model.azimuth.line})`,
          );
        }
        if (rest[0] !== "Y") {
          throw new SourceError(
            ln,
            `azimuth takes the form azimuth Y <degrees> (the bearing of the +Y axis): ${rest[0] ?? ""}`,
          );
        }
        if (rest.length !== 2) throw new SourceError(ln, "azimuth takes one value, in degrees");
        const deg = toNumber(rest[1]!, ln, "The azimuth");
        // **畳まずに拒む。**370 を黙って 10 にすれば誤りが隠れる。360 も受けない (0 の二つ目の綴り)
        if (!(deg >= 0 && deg < 360)) {
          const hint = deg < 0 && deg > -360 ? ` (write ${deg + 360})` : "";
          throw new SourceError(
            ln,
            `azimuth is a bearing clockwise from true north, 0 <= v < 360: ${deg}${hint}`,
          );
        }
        model.azimuth = { deg, line: ln, ...(file ? { file } : {}) };
        break;
      }
      case "name": {
        const nm = rest.join(" ");
        if (!nm) throw new SourceError(ln, "name takes a value");
        if (model.name !== undefined && model.name !== nm) {
          throw new SourceError(ln, `name is declared once (already "${model.name}" — in the base layer when composing)`);
        }
        model.name = nm;
        break;
      }
      case "unit": {
        if (rest[0] !== "mm") throw new SourceError(ln, `The only unit in v0 is mm: ${rest[0]}`);
        break;
      }
      case "frame": {
        parseFrame(model, rest, ln, file);
        break;
      }
      case "axis": {
        const [name, start, end] = rest;
        if (rest.length !== 3 || !name || !start || !end) {
          throw new SourceError(ln, "axis takes a name and two X,Y grid points");
        }
        if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(name) || /^[XY](?:\d+)?$/.test(name)) {
          throw new SourceError(ln, `Invalid or reserved axis name: ${name}`);
        }
        if (lineExists(model, name)) throw new SourceError(ln, `Duplicate named axis: ${name}`);
        for (const ref of [start, end]) {
          const words = ref.split(",");
          if (words.length !== 2 || words.some(word => !gridRef(model, word))) {
            throw new SourceError(ln, `A named axis is defined by X,Y grid points: ${ref}`);
          }
        }
        const p = resolvePoint(model, start, ln), q = resolvePoint(model, end, ln);
        if (p.x === q.x && p.y === q.y) throw new SourceError(ln, `An axis requires two distinct points: ${name}`);
        const forward = p.x < q.x || (p.x === q.x && p.y < q.y);
        const [from, to, a, b] = forward ? [start, end, p, q] as const : [end, start, q, p] as const;
        (model.axes ??= new Map()).set(name, { name, from, to, a, b, line: ln, file });
        break;
      }
      case "grid": {
        const axis = rest[0];
        if (axis !== "X" && axis !== "Y") {
          throw new SourceError(ln, `A grid axis is X or Y: ${axis}`);
        }
        if (model.grid[axis].coords.length > 0) {
          throw new SourceError(ln, `grid ${axis} is declared once (in the base layer when composing)`);
        }
        const tokens: string[] = [];
        let slope: number | undefined;
        for (const token of rest.slice(1)) {
          if (token.startsWith("slope:")) {
            if (axis !== "Y") throw new SourceError(ln, "Only the Y grid family takes slope:");
            if (slope !== undefined) throw new SourceError(ln, "The Y grid takes a single slope:");
            slope = readRatio(token.slice(6));
            if (!Number.isFinite(slope)) throw new SourceError(ln, "Grid slope requires a finite signed rise/run ratio");
          } else {
            tokens.push(token);
          }
        }
        const { coords, names } = readStations(model, axis, tokens, ln);
        if (coords.length < 2) throw new SourceError(ln, "grid takes two or more coordinates");
        for (let k = 1; k < coords.length; k++) {
          if (coords[k]! <= coords[k - 1]!) {
            throw new SourceError(ln, "grid coordinates are written in ascending order");
          }
        }
        model.grid[axis] = {
          names: names ?? coords.map((_, k) => `${axis}${k + 1}`),
          ...(names ? { namedAt: { line: ln, file } } : {}),
          coords,
          ...(slope !== undefined ? { slope, slopeSource: { line: ln, file } } : {}),
        };
        break;
      }
      case "level": {
        const name = rest[0];
        if (!name) throw new SourceError(ln, "level requires a name");
        const z = toNumber(rest[1] ?? "", ln, "The level height (z)");
        const attrs = parseAttrs(rest.slice(2), ln);
        const h = takeNumber(attrs, "h", ln, { positive: true });
        const slab = takeNumber(attrs, "slab", ln, { positive: true });
        const pitch = takeNumber(attrs, "pitch", ln, { positive: true });
        const under = takeNumber(attrs, "underground", ln);
        // **level は attrs を持たない。**残ったキーは正準JSONにも痕跡を残さず消えるので、
        // ここで拒まないと `undergound:1` が黙って地上階になる (ADR-0033)
        for (const key of Object.keys(attrs)) {
          throw new SourceError(
            ln,
            `level carries ${key}:, which is not in the ledger (level reads h / slab / pitch / underground)`,
          );
        }
        if (under !== undefined && under !== 0 && under !== 1) {
          throw new SourceError(ln, "underground is given as 0 / 1 (1 = below ground)");
        }
        const ug = under === 1 ? { underground: true } : {};

        // 範囲宣言: level L3..L9 6700 pitch:2900 — 基準階のレベルを一度に宣言する
        const range = /^([A-Za-z]+)(\d+)\.\.([A-Za-z]+)(\d+)$/.exec(name);
        if (range) {
          const [, p1, n1, p2, n2] = range;
          if (p1 !== p2 || Number(n1) >= Number(n2)) {
            throw new SourceError(ln, `Cannot read the level range: ${name}`);
          }
          if (pitch === undefined || pitch <= 0) {
            throw new SourceError(ln, `A level range requires pitch: (the storey height in mm): ${name}`);
          }
          for (let k = Number(n1); k <= Number(n2); k++) {
            const nm = `${p1}${k}`;
            if (model.levels[nm]) throw new SourceError(ln, `Duplicate level: ${nm}`);
            model.levels[nm] = {
              name: nm,
              z: z + pitch * (k - Number(n1)),
              line: ln,
              ...(file !== undefined ? { file } : {}),
              ...(h !== undefined ? { h } : {}),
              ...(slab !== undefined ? { slab } : {}),
              ...ug,
            };
          }
          break;
        }
        if (pitch !== undefined) {
          throw new SourceError(ln, "pitch is available only on a level range declaration (L?..L?)");
        }
        if (model.levels[name]) throw new SourceError(ln, `Duplicate level: ${name}`);
        model.levels[name] = {
          name,
          z,
          line: ln,
          ...(file !== undefined ? { file } : {}),
          ...(h !== undefined ? { h } : {}),
          ...(slab !== undefined ? { slab } : {}),
          ...ug,
        };
        break;
      }
      case "beam":
      case "foundation": {
        const member = parseMember(model, head, rest, ln, file);
        if ("type" in member) {
          (model.foundations ??= []).push(member);
          const { type } = member;
          if (type === "mat") currentMat = member;
        } else {
          (model.beams ??= []).push(member);
        }
        break;
      }
      case "column": {
        // 柱 (ADR-0023) — 寸法と階と通りだけを書く。位置は通り芯の交点から導出される
        const size = toNumber(rest[0] ?? "", ln, "The column dimension");
        if (size <= 0) throw new SourceError(ln, "A column dimension is written as a positive value in mm");
        const attrs = parseAttrs(rest.slice(2), ln, ["x", "y"]);
        const centre = takeString(attrs, "at");
        const levels = columnLevels(model, rest[1], ln, centre !== undefined);
        const at = centre === undefined ? undefined : memberRef(model, centre, ln);
        const depth = takeNumber(attrs, "d", ln, { positive: true });
        const names = (key: "x" | "y"): string[] | undefined => {
          const v = takeString(attrs, key);
          if (v === undefined) return undefined;
          const list = v.split(",").filter(Boolean);
          for (const n of list) {
            if (!model.grid[key === "x" ? "X" : "Y"].names.includes(n)) {
              throw new SourceError(ln, `Undefined grid line name: ${n}`);
            }
          }
          if (list.length === 0) throw new SourceError(ln, `${key}: takes grid line names`);
          return list;
        };
        const xNames = names("x");
        const yNames = names("y");
        if (at && (xNames || yNames)) throw new SourceError(ln, "A column uses at: or the x:/y: array selectors");
        currentColumn = {
          size,
          ...(at ? { at } : {}),
          ...takeMemberFrame(model, attrs, ln),
          ...(depth !== undefined ? { depth } : {}),
          levels,
          ...(xNames ? { xNames } : {}),
          ...(yNames ? { yNames } : {}),
          attrs,
          line: ln,
          ...(file ? { file } : {}),
        };
        model.columns.push(currentColumn);
        break;
      }
      case "band": {
        // 帯 (ADR-0019) — 寸法と並びを書き、位置を導く。宣言はここ、展開は次の非字下げ行の直前
        band = parseBandHead(rest, ln, model);
        break;
      }
      case "space": {
        const path = rest[0];
        if (!path) throw new SourceError(ln, "space requires a path");
        // w: は帯の要素の語 — 字下げを落とした要素が「領域なしの空間」として黙って通るのを防ぐ
        if (rest.some((t) => t === "w:" || t.startsWith("w:"))) {
          throw new SourceError(ln, W_ON_SPACE);
        }
        for (const [p] of expandSpan(model, [path], ln)) {
          const space = parseSpace([p!, ...rest.slice(1)], ln, model);
          const prevS = model.spaces.get(space.path);
          if (prevS) {
            throw new SourceError(
              ln,
              `Duplicate space path: ${space.path} (first seen in ${prevS.file ?? "the same file"} at line ${prevS.line})`,
            );
          }
          if (file) space.file = file;
          model.spaces.set(space.path, space);
          currentSpaces.push(space);
        }
        break;
      }
      case "boundary": {
        const pa = rest[0];
        const pb = rest[1];
        if (!pa || !pb) {
          throw new SourceError(ln, "boundary takes the form boundary /pathA /pathB [attributes...]");
        }
        for (const [ea, eb] of expandSpan(model, [pa, pb], ln)) {
          const b = parseBoundary([ea!, eb!, ...rest.slice(2)], ln);
          if (file) b.file = file;
          model.boundaries.push(b);
          current.push(b);
        }
        break;
      }
      case "zone": {
        // 数える集約 — 住戸・部門など。幾何は持たず、パス接頭辞で空間を束ねる
        const zpath = rest[0];
        if (!zpath || !zpath.startsWith("/")) {
          throw new SourceError(ln, "zone takes the form zone /path [attributes...]");
        }
        for (const [p] of expandSpan(model, [zpath], ln)) {
          const prevZ = model.zones.get(p!);
          if (prevZ) {
            throw new SourceError(
              ln,
              `Duplicate zone path: ${p} (first seen in ${prevZ.file ?? "the same file"} at line ${prevZ.line})`,
            );
          }
          model.zones.set(p!, {
            path: p!,
            attrs: parseAttrs(rest.slice(1), ln),
            line: ln,
            ...(file ? { file } : {}),
          });
        }
        break;
      }
      case "stack": {
        // 垂直に連続する空間列: stack ev L1..L10 type:shaft
        const leaf = rest[0];
        const span = rest[1];
        if (!leaf || leaf.startsWith("/") || !span) {
          throw new SourceError(ln, "stack takes the form stack <name> <L?..L?> type:stair|shaft|void");
        }
        const levels = resolveSpanLevels(model, span, ln);
        const attrs = parseAttrs(rest.slice(2), ln);
        const kind = takeString(attrs, "type");
        if (kind !== "stair" && kind !== "shaft" && kind !== "void") {
          throw new SourceError(ln, `A stack type is stair / shaft / void: ${kind}`);
        }
        for (let i = 0; i + 1 < levels.length; i++) {
          const b: Boundary = {
            a: `/${levels[i]!}/${leaf}`,
            b: `/${levels[i + 1]!}/${leaf}`,
            kind,
            attrs: { ...attrs },
            openings: [],
            segs: [],
            line: ln,
            ...(file ? { file } : {}),
          };
          model.boundaries.push(b);
          current.push(b);
        }
        break;
      }
      default:
        throw new SourceError(ln, `Unknown keyword: ${head}`);
    }
    } catch (e) {
      // 合成時はどのファイルのエラーかを言葉にする
      if (e instanceof SourceError && !e.file && file) {
        throw new SourceError(e.line, e.raw, file, e.code);
      }
      throw e;
    }
  }
  if (detail) finishDetail(detail,model);
  // 層の終わりで閉じる帯 (最終行が帯の要素だった場合)
  if (band) {
    try {
      expandBand(model, band, file);
    } catch (e) {
      if (e instanceof SourceError && !e.file && file) {
        throw new SourceError(e.line, e.raw, file, e.code);
      }
      throw e;
    }
  }
}

// ---- 各要素 ----

function namedStationSource(model: Model) {
  return model.grid.X.namedAt ?? model.grid.Y.namedAt ?? [...(model.frames?.values() ?? [])].find(f => f.names);
}

function lineExists(model: Model, name: string): boolean {
  return model.grid.X.names.includes(name) || model.grid.Y.names.includes(name) || !!model.axes?.has(name);
}

function readStations(model: Model, family: string, tokens: string[], line: number) {
  const named = tokens.some(t => t.includes(":"));
  const names = new Set<string>();
  const coords = tokens.map((token, i) => {
    const [value, mark, extra] = token.split(":");
    if (named && (!mark || extra !== undefined || !/^[\p{L}\p{N}_′]+$/u.test(mark))) {
      throw new SourceError(line, `Every station of ${family} requires a valid name: ${token}`);
    }
    const name = mark ?? family + (i + 1);
    if (names.has(name) || lineExists(model, name)) throw new SourceError(line, `Duplicate grid line: ${name}`);
    names.add(name);
    const coord = toNumber(value!, line, "The grid coordinate");
    if (!Number.isFinite(coord)) throw new SourceError(line, "Grid coordinates must be finite");
    return coord;
  });
  return { coords, names: named ? [...names] : undefined };
}

/** Two ordered families define a rigid local frame; their lines are exposed alongside named axes. */
function parseFrame(model: Model, words: string[], line: number, file?: string): void {
  const [name, ...tokens] = words;
  if (!name || !/^[A-Z]{2}$/.test(name) || /[XY]/.test(name) || name[0] === name[1]) {
    throw new SourceError(line, "A frame takes two distinct uppercase family letters other than X and Y");
  }
  const attrs = parseAttrs(tokens, line);
  const at = takeString(attrs, "at");
  const degree = takeNumber(attrs, "angle", line);
  if (!at || degree === undefined || !Number.isFinite(degree)) throw new SourceError(line, "A frame requires at: and a finite angle in degrees");
  const origin = resolvePoint(model, at, line);
  const marks: GridFrame["names"] = [undefined, undefined];
  const stations = (family: string): number[] => {
    if (familyFrame(model, family)) throw new SourceError(line, `Duplicate grid line: ${family} family`);
    const list = takeString(attrs, family);
    if (list === undefined) throw new SourceError(line, `Missing frame dimensions: ${family}`);
    const { coords: nums, names } = readStations(model, family, list.split(","), line);
    marks[family === name[0] ? 0 : 1] = names;
    if (nums.length < 2 || nums.some((n,i) => i > 0 && n <= nums[i-1]!)) {
      throw new SourceError(line, "Each local grid family requires at least two strictly increasing finite dimensions");
    }
    return nums;
  };
  const coords: [number[], number[]] = [stations(name[0]!), stations(name[1]!)];
  const extra = Object.keys(attrs);
  if (extra.length) throw new SourceError(line, `Unknown frame field: ${extra[0]}`);
  const turn = degree % 360;
  const angle = turn < 0 ? turn + 360 : turn;
  const quadrants = [{x:1,y:0},{x:0,y:1},{x:-1,y:0},{x:0,y:-1}];
  const radians = angle * Math.PI / 180;
  const u = quadrants[angle/90] ?? { x: Math.cos(radians), y: Math.sin(radians) };
  const frame: GridFrame = { name, ...(marks.some(Boolean) ? { names: marks } : {}), at: canonicalPointRef(model, at), angle, origin,
    basis: [u, { x: -u.y, y: u.x }], coords, line, file };
  for (const index of [0, 1] as const) {
    const family = name[index]!, opposite = index === 0 ? 1 : 0;
    const count = coords[index === 0 ? 1 : 0].length;
    for (const [k, coord] of coords[index].entries()) {
      const ref = frameLineName(frame, index, k);
      if (model.axes?.has(ref)) throw new SourceError(line, `Duplicate grid line: ${ref}`);
      const cross = (n: number) => {
        const other = frameLineName(frame, opposite, n - 1);
        return index === 0 ? `${ref},${other}` : `${other},${ref}`;
      };
      (model.axes ??= new Map()).set(ref, { name:ref, from:cross(1), to:cross(count),
        ...frameAxisEndpoints(frame, index, coord), local:{ frame:name, family, index, coord }, line, file });
    }
  }
  (model.frames ??= new Map()).set(name, frame);
}

function readRatio(text: string): number {
  const match = /^([+-]?\d+(?:\.\d+)?)(?:\/(\d+(?:\.\d+)?))?$/.exec(text);
  if (!match) return NaN;
  const rise = Number(match[1]), run = Number(match[2] ?? 1);
  return Number.isFinite(rise) && Number.isFinite(run) && run > 0 ? rise / run : NaN;
}

function parseRoof(rest: string[], ln: number, file: string | undefined, model: Model): RoofDecl {
  const path = rest[0];
  if (!path?.startsWith("/")) throw new SourceError(ln, "roof takes a path beginning with /");
  const attrs = parseAttrs(rest.slice(1), ln);
  const level = takeString(attrs, "level");
  if (!level || !Object.hasOwn(model.levels, level)) throw new SourceError(ln, "roof level must name a declared level");
  const type = takeString(attrs, "type");
  if (type !== undefined && !includesKey(placements.roof.type, type)) {
    throw new SourceError(ln, `Unknown roof type: ${type}`);
  }
  const cover = usesMuro2(model) ? takeString(attrs,"cover") : undefined;
  if (cover != null && !includesKey(placements.roof.cover, cover)) throw new SourceError(ln, "Use cover:partial or omit cover");
  const rise = takeString(attrs, "rise");
  const knownDirection = (axis: string) =>
    axis === "X" || axis === "Y" || !!familyFrame(model, axis);
  if (rise !== undefined && (type !== "shed" || !/^[+-][A-Z]$/.test(rise) || !knownDirection(rise.slice(1)))) {
    throw new SourceError(ln, "A shed rise requires a signed world or declared frame direction");
  }
  const ridgeAxis = takeString(attrs, "ridge-axis");
  if (ridgeAxis !== undefined && (type !== "gable" || !knownDirection(ridgeAxis))) {
    throw new SourceError(ln, "A gable ridge-axis requires a world or declared frame direction");
  }
  const rawSlope = takeString(attrs, "slope");
  let slope: number | undefined;
  if (rawSlope !== undefined) {
    slope = rawSlope.startsWith("+") ? NaN : readRatio(rawSlope);
    if (!Number.isFinite(slope) || slope <= 0) throw new SourceError(ln, "slope takes a positive rise/run ratio");
  }
  const zValue=(key:string)=>usesMuro2(model)&&typeof attrs[key]==="string"
    ?takeString(attrs,key):takeNumber(attrs,key,ln);
  const eaveZ=zValue("eave-z"), highZ=zValue("high-z");
  const resolve=(n:number|string)=>roofOffset(model,level,n,ln);
  const thickness = takeNumber(attrs, "t", ln, { positive: true });
  if ([eaveZ, highZ, thickness].some(value => value !== undefined && !Number.isFinite(resolve(value)))) {
    throw new SourceError(ln, "Roof heights and thickness must be finite");
  }
  if (highZ !== undefined && eaveZ !== undefined && (slope !== undefined || resolve(highZ) <= resolve(eaveZ))) {
    throw new SourceError(ln, "Use two increasing heights, or one height and a slope");
  }
  if (type === "flat" && (slope !== undefined || highZ !== undefined)) throw new SourceError(ln, "A flat roof uses eave-z");
  return { path, level, type, ...(cover ? {partial: true} : {}), rise: rise as RoofDecl["rise"], ridgeAxis, slope, eaveZ, highZ, thickness,
    holes: [], faces: [], attrs, line: ln, file };
}

function columnLevels(model: Model, span: string | undefined, line: number, namedEndpoints: boolean): string[] {
  if (!span) throw new SourceError(line, "A column or section requires a level or level range");
  if (namedEndpoints && Object.hasOwn(model.levels, span)) return [span];
  if (span.includes("..")) return resolveSpanLevels(model, span, line, namedEndpoints);
  if (!Object.hasOwn(model.levels, span)) throw new SourceError(line, `Undeclared level: ${span}`);
  return [span];
}

function memberDimension(attrs: Attrs, key: string, line: number): number {
  const value = takeNumber(attrs, key, line, { positive: true });
  if (!Number.isFinite(value)) throw new SourceError(line, `A finite positive dimension ${key}: is required`);
  return value!;
}

function rejectExtraMemberAttrs(attrs: Attrs, line: number): void {
  const key = Object.keys(attrs)[0];
  if (key) throw new SourceError(line, `Unexpected structural attribute: ${key}`);
}

function takeMemberFrame(model: Model, attrs: Attrs, line: number): { frame?: string } {
  const frame = takeString(attrs, "frame");
  if (frame === undefined) return {};
  if (frame !== "XY" && !model.frames?.has(frame)) throw new SourceError(line, `Unknown section frame: ${frame}`);
  return { frame };
}

function parseMember(model: Model, kind: "beam" | "foundation", rest: string[], line: number, file?: string): BeamDecl | FoundationDecl {
  const [path, ...tokens] = rest;
  if (!path?.startsWith("/") || path.length === 1) throw new SourceError(line, `A ${kind} requires its own path`);
  const siblings = kind === "beam" ? model.beams : model.foundations;
  if (siblings?.some(m => m.path === path)) throw new SourceError(line, `Duplicate ${kind} path: ${path}`);
  const attrs = parseAttrs(tokens, line);
  const level = takeString(attrs, "level");
  if (!level || !Object.hasOwn(model.levels, level)) throw new SourceError(line, `A ${kind} requires a declared level`);
  const top = takeNumber(attrs, "top", line);
  if (top !== undefined && !Number.isFinite(top)) throw new SourceError(line, "A structural top elevation must be finite");
  const base = { path, level, ...(top !== undefined ? { top } : {}), line, ...(file ? { file } : {}) };
  const dim = (key: string): number => memberDimension(attrs, key, line);
  const point = (key: string): string => memberRef(model, takeString(attrs, key) ?? "", line);
  function span() {
    const from = point("from"), to = point("to");
    const a = resolvePoint(model, from, line), b = resolvePoint(model, to, line);
    if (a.x === b.x && a.y === b.y) throw new SourceError(line, "The endpoints of a structural span must differ");
    return { from, to, w: dim("w") };
  }
  let member: BeamDecl | FoundationDecl;
  if (kind === "beam") {
    member = { ...base, ...span(), d: dim("d") };
  } else {
    const type = takeString(attrs, "type");
    const t = dim("t");
    if (!type || !includesKey(placements.foundation.type, type))
      throw new SourceError(line, "A foundation type is pad, strip or mat");
    if (type === "pad") member = { ...base, type, at: point("at"), ...takeMemberFrame(model, attrs, line), w: dim("w"), d: dim("d"), t };
    else if (type === "strip") member = { ...base, type, ...span(), t };
    else member = { ...base, type, outline: [], t };
  }
  rejectExtraMemberAttrs(attrs, line);
  return member;
}

function parseSpace(rest: string[], ln: number, model: Model): Space {
  const path = rest[0];
  if (!path || !path.startsWith("/")) {
    throw new SourceError(ln, "space takes the form space /path type [X?..X? Y?..Y? [+ ...]]");
  }
  // 型は任意である。**位置ではなく形で決まる** — 区画 (`..` を含む)・区画の区切り (`+`)・
  // 属性 (`k:v`) のどれでもない裸の語だけが型になる。
  //
  // 必須をやめたのは、必須である理由が無くなったからである。かつてこの位置には
  // `exterior` と `void` — 構成の事実 — が書かれ、だから必ず一語要った。二語が台帳へ移り、
  // core がこの位置を一切読まなくなった今、残っているのは自由なラベルであり、
  // ラベルを強制する言語は書き手に無意味な語を選ばせる。書かなければ何も無い
  // (既定は捏造しない — docs/why/silence.md)。
  const head = rest[1];
  const type = head !== undefined && head !== "+" && !head.includes("..") && !head.includes(":") ? head : undefined;

  // 領域は「+」区切りで複数書ける (L字などの合併)
  const groups: string[][] = [[]];
  const attrTokens: string[] = [];
  for (const t of rest.slice(type === undefined ? 1 : 2)) {
    if (t === "+") {
      groups.push([]);
    } else if (!t.includes(":") && t.includes("..")) {
      groups[groups.length - 1]!.push(t);
    } else {
      attrTokens.push(t);
    }
  }
  const attrs = parseAttrs(attrTokens, ln, namedStationSource(model) ? ["arrival-at"] : []);

  // レベルは既定でパス先頭から読む。階を跨ぐくくり (メゾネット等) は level: で明示する
  const explicit = takeString(attrs, "level");
  if (explicit !== undefined && !model.levels[explicit]) {
    throw new SourceError(ln, `Undeclared level: level:${explicit}`);
  }
  const seg = path.split("/")[1];
  const level = explicit ?? (seg && model.levels[seg] ? seg : undefined);

  const space: Space = {
    path,
    type,
    level,
    grids: [],
    rects: [],
    pieces: [],
    areas: [],
    attrs,
    line: ln,
  };
  for (const g of groups) {
    if (g.length === 0) continue;
    const r = parseRegion(g, ln, model);
    space.grids.push(r.grid);
    space.rects.push(r.rect);
  }
  if (space.rects.length && (model.grid.Y.slope || space.grids.some(g => frameGridRef(model, g.xa)))) {
    space.rangePolygons = space.rects.map((r, i) => gridRangeOutline(model, r, frameGridRef(model, space.grids[i]!.xa)?.frame));
  }
  const cell = takeString(attrs, "cell");
  if (cell !== undefined) {
    if (space.rects.length || groups.length > 1) throw new SourceError(ln, "A cell cannot also declare rectangle ranges");
    space.cell = parseCellRing(model, cell.split(";"), ln);
  }
  return space;
}

/** The one spelling retained by canonical JSON must also drive vertex order in Form. */
function parseCellRing(model: Model, refs: string[], ln: number): { refs: string[]; outline: Pt[]; pieces: Pt[][] } {
  const ring = refs.map(ref => ({ ...resolvePoint(model, ref, ln), ref: canonicalPointRef(model, ref) }));
  const fail = (message: string): never => { throw new SourceError(ln, `Invalid cell: ${message}`); };
  if (signedArea(ring) < 0) ring.reverse();
  const start = ring.reduce((min, vertex, i) => vertex.ref < ring[min]!.ref ? i : min, 0);
  const ordered = [...ring.slice(start), ...ring.slice(0, start)];
  const outline = ordered.map(({ x, y }) => ({ x, y }));
  const pieces = convexPieces(outline, fail);
  if (new Set(pieces.flat()).size !== outline.length) return fail("use distinct corners without collinear intermediate points");
  return { refs: ordered.map(p => p.ref), outline, pieces };
}

// ---- 帯 (band) — 寸法と並びから位置を導く (ADR-0019) ----

/** `band <軸> <X?..X?> <Y?..Y?>` の見出し行。key:value は書けない (帯は残らないので運び先が無い) */
function parseBandHead(rest: string[], ln: number, model: Model): BandDecl {
  const axis = rest[0];
  if (axis !== "X" && axis !== "Y") {
    throw new SourceError(
      ln,
      `A band divides along X or Y: ${axis ?? "(none)"} (it takes the form band X X1..X2 Y1..Y2)`,
    );
  }
  const tail = rest.slice(1);
  const extra = tail.filter((t) => !t.includes(".."));
  if (extra.length > 0) {
    throw new SourceError(
      ln,
      `Only the axis and the extent may be written on a band line (attributes go on the member space lines): ${extra.join(" ")}`,
    );
  }
  // 逆順表記は space では同じ矩形の別綴りだが、帯では並びの向きが意味を持つので許さない
  for (const t of tail) {
    const [p, q] = t.split("..");
    if (!p || !q) throw new SourceError(ln, `Cannot read the region: ${t}`);
    const rp = resolveRef(model, p, ln);
    const rq = resolveRef(model, q, ln);
    if (rp.axis === rq.axis && rp.coord > rq.coord) {
      throw new SourceError(
        ln,
        `A band range is written in ascending order (members run west to east / south to north): ${t}`,
      );
    }
  }
  const r = parseRegion(tail, ln, model); // 軸の対・幅ゼロ・未定義の通り名は既存の言葉で弾かれる
  return {
    axis,
    lo: axis === "X" ? r.rect.x1 : r.rect.y1,
    hi: axis === "X" ? r.rect.x2 : r.rect.y2,
    loRef: axis === "X" ? r.grid.xa : r.grid.ya,
    hiRef: axis === "X" ? r.grid.xb : r.grid.yb,
    crossA: axis === "X" ? r.grid.ya : r.grid.xa,
    crossB: axis === "X" ? r.grid.yb : r.grid.xb,
    members: [],
    line: ln,
  };
}

/** 帯の要素: `space <パス> <型> w:<mm>|w:rest [属性...]` — 領域の代わりに寸法を持つ space 行 */
function parseBandMember(rest: string[], ln: number): BandMember {
  const path = rest[0];
  if (!path?.startsWith("/")) {
    throw new SourceError(ln, "A band member takes the form space /path type w:(mm)");
  }
  // 帯の要素でも型は任意である (space と同じ規則)。`k:v` は属性であって型ではない
  const head2 = rest[1];
  const type = head2 !== undefined && !head2.includes(":") && !head2.includes("..") && head2 !== "+" ? head2 : undefined;
  let w: number | "rest" | undefined;
  const attrTokens: string[] = [];
  for (const t of rest.slice(type === undefined ? 1 : 2)) {
    if (t === "+" || (!t.includes(":") && t.includes(".."))) {
      throw new SourceError(ln, `A region may not be written on a band member (the band and w: give it): ${t}`);
    }
    if (t.startsWith("level:")) {
      throw new SourceError(
        ln,
        `level: may not be written on a band member (a band is a run on one level): ${t}`,
      );
    }
    if (t.startsWith("w:")) {
      if (w !== undefined) throw new SourceError(ln, "Duplicate attribute key: w");
      const v = t.slice(2);
      if (v === "rest") w = "rest";
      else if (/^\d+$/.test(v) && Number(v) > 0) w = Number(v);
      else throw new SourceError(ln, `A band member width is written as a positive integer in mm, or as rest: ${t}`);
      continue;
    }
    attrTokens.push(t);
  }
  if (w === undefined) {
    throw new SourceError(ln, `A band member requires a width, w:(mm) or w:rest: ${path}`);
  }
  return { path, type, w, attrTokens, line: ln };
}

/**
 * resolveRef の逆 — 導かれた切り位置を通り参照に綴る「床規則」:
 * その座標**以下**で最も大きい通り芯からのオフセット (オフセット0なら通り名だけ)。
 * 上の通り芯から引く綴り (Y2-1800) は導出では生じない。
 */
function spellRef(model: Model, axis: "X" | "Y", c: number, ln: number): string {
  const g = model.grid[axis];
  if (!Number.isInteger(c)) {
    throw new SourceError(ln, `The derived cut position is not an integer in mm: ${c}`);
  }
  let i = 0;
  for (let k = 0; k < g.coords.length; k++) if (g.coords[k]! <= c) i = k;
  const off = c - g.coords[i]!;
  if (off === 0) return g.names[i]!;
  return `${g.names[i]}${off > 0 ? "+" : ""}${off}`;
}

/** 帯を通常の Space へ展開する。一方向・順序付き・決定的 — 足し算と一回の引き算だけ */
function expandBand(model: Model, band: BandDecl, file: string | undefined): void {
  const { axis, lo, hi, members } = band;
  if (members.length === 0) {
    throw new SourceError(band.line, "band takes one or more indented space lines below it");
  }
  const extent = hi - lo;
  let sum = 0;
  let restAt = -1;
  for (let k = 0; k < members.length; k++) {
    const m = members[k]!;
    if (m.w === "rest") {
      if (restAt >= 0) {
        throw new SourceError(
          m.line,
          `Only one member per band absorbs the remainder (w:rest): ${members[restAt]!.path}, ${m.path}`,
        );
      }
      restAt = k;
    } else sum += m.w;
  }
  const list = members.map((m) => `  ${m.path} w:${m.w}`).join("\n");
  if (sum > extent) {
    throw new SourceError(
      band.line,
      `The dimensions sum to ${sum}mm against a band width of ${extent}mm, ${sum - extent}mm over\n${list}`,
    );
  }
  const widths = members.map((m) => (m.w === "rest" ? 0 : m.w));
  if (restAt >= 0) {
    if (sum === extent) {
      throw new SourceError(
        members[restAt]!.line,
        `The other dimensions use up the band width of ${extent}mm, leaving zero for ${members[restAt]!.path} (w:rest)`,
      );
    }
    widths[restAt] = extent - sum;
  } else if (sum < extent) {
    throw new SourceError(
      band.line,
      `The dimensions sum to ${sum}mm against a band width of ${extent}mm, ${extent - sum}mm short ` +
        `(fix a dimension, or make one of them w:rest)\n${list}`,
    );
  }

  // レベルスパンは全要素をまとめて一度だけ展開する (帯の中で揃っていることを先に確かめる)
  const iterations = expandSpan(model, members.map((m) => m.path), band.line);
  for (const it of iterations) {
    const lv = new Set(it.map((p) => p.split("/")[1]));
    if (lv.size > 1) {
      throw new SourceError(
        band.line,
        `Band members expand onto the same level: ${it.map((p) => `${p} → ${p.split("/")[1]}`).join(", ")}`,
      );
    }
  }

  for (const it of iterations) {
    let cursor = lo;
    for (let k = 0; k < members.length; k++) {
      const m = members[k]!;
      const a = cursor;
      const b = cursor + widths[k]!;
      cursor = b;
      // 帯の両端は書かれた綴りのまま。内側の切り位置だけを綴る (これが意味保存の要)
      const aRef = a === lo ? band.loRef : spellRef(model, axis, a, m.line);
      const bRef = b === hi ? band.hiRef : spellRef(model, axis, b, m.line);
      const along = `${aRef}..${bRef}`;
      const cross = `${band.crossA}..${band.crossB}`;
      const xTok = axis === "X" ? along : cross;
      const yTok = axis === "X" ? cross : along;
      const space = parseSpace(
        [it[k]!, ...(m.type !== undefined ? [m.type] : []), xTok, yTok, ...m.attrTokens],
        m.line,
        model,
      );
      const prev = model.spaces.get(space.path);
      if (prev) {
        throw new SourceError(
          m.line,
          `Duplicate space path: ${space.path} (first seen in ${prev.file ?? "the same file"} at line ${prev.line})`,
        );
      }
      if (file) space.file = file;
      model.spaces.set(space.path, space);
    }
  }
}

/** 領域指定 (X?..X? Y?..Y?) をグリッド参照とmm矩形に解決する */
function parseRegion(
  regionTokens: string[],
  ln: number,
  model: Model,
): { grid: { xa: string; xb: string; ya: string; yb: string }; rect: Rect } {
  if (regionTokens.length !== 2) {
    throw new SourceError(ln, "A region is given as two ranges, X?..X? and Y?..Y?");
  }
  let regionFrame: string | undefined;
  let xr: [number, number] | undefined;
  let yr: [number, number] | undefined;
  let xg: [string, string] | undefined;
  let yg: [string, string] | undefined;
  for (const t of regionTokens) {
    const [p, q] = t.split("..");
    if (!p || !q) throw new SourceError(ln, `Cannot read the region: ${t}`);
    const fp = frameGridRef(model, p);
    const fq = frameGridRef(model, q);
    if (fp?.frame !== fq?.frame || fp?.index !== fq?.index) {
      throw new SourceError(ln, `Both ends of a range belong to the same grid family: ${t}`);
    }
    const family = fp?.frame ?? "XY";
    if (regionFrame && regionFrame !== family) throw new SourceError(ln, "Both ranges of a region belong to the same grid frame");
    regionFrame = family;
    const rp = fp ? { axis: fp.index === 0 ? "X" : "Y", coord: fp.coord } : resolveRef(model, p, ln);
    const rq = fq ? { axis: fq.index === 0 ? "X" : "Y", coord: fq.coord } : resolveRef(model, q, ln);
    if (rp.axis !== rq.axis) {
      throw new SourceError(ln, `Both ends of a range are grid lines on the same axis: ${t}`);
    }
    // 逆順表記 (X2..X1) は同じ矩形の別綴り — 座標昇順に正規化して保存する (正準JSON・diffが揃う)
    const [lo, hi] = rp.coord <= rq.coord ? [[rp.coord, p] as const, [rq.coord, q] as const]
                                          : [[rq.coord, q] as const, [rp.coord, p] as const];
    if (rp.axis === "X") {
      xr = [lo[0], hi[0]];
      xg = [lo[1], hi[1]];
    } else {
      yr = [lo[0], hi[0]];
      yg = [lo[1], hi[1]];
    }
  }
  if (!xr || !yr || !xg || !yg) {
    throw new SourceError(ln, "A region uses one X range and one Y range");
  }
  if (xr[0] === xr[1] || yr[0] === yr[1]) throw new SourceError(ln, "The region has zero width");
  return {
    grid: { xa: xg[0], xb: xg[1], ya: yg[0], yb: yg[1] },
    rect: {
      x1: Math.min(xr[0], xr[1]),
      x2: Math.max(xr[0], xr[1]),
      y1: Math.min(yr[0], yr[1]),
      y2: Math.max(yr[0], yr[1]),
    },
  };
}

/**
 * 描かれた線 (ADR-0022) — `line X3,Y1 X4+600,Y3`。
 * 端点は通り語の対 (`<X通り>,<Y通り>`、どちらもオフセット可)。
 * **生の座標も角度も書けない** — 位置を定めるのは常に線であり、線の端点は通りである
 */
function readRoute(model:Model, tokens:string[], name:string, line:number, file?:string) {
  const chain = readChain(tokens,line,t=>{
    if (isLocal(t)) localPair(t,line);
    else resolvePoint(model,t,line);
    return t;
  });
  const route = {path:name,line,file,...chain};
  for (const span of resolveSpans(model,route))
    if (span.length === 3) arc(...span,line);
  return route;
}

function parseDrawnLine(
  rest: string[],
  ln: number,
  model: Model,
): { aRef: string; bRef: string; a: Pt; b: Pt; line: number } {
  if (rest.length !== 2) {
    throw new SourceError(ln, "line takes the form line <start> <end> (for example line X3,Y1 X4,Y3)");
  }
  const [aRef, bRef] = rest as [string, string];
  const a = resolvePoint(model, aRef, ln);
  const b = resolvePoint(model, bRef, ln);
  if (Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5) {
    throw new SourceError(ln, `Both ends of the line are the same point: ${aRef}`);
  }
  return { aRef: canonicalPointRef(model, aRef), bRef: canonicalPointRef(model, bRef), a, b, line: ln };
}

/** 数えない分節: 室内の領域 (床材の切替など) */
function parseArea(rest: string[], ln: number, model: Model): Area {
  const shape = rest[0];
  if (rest.slice(1).some(t => t.startsWith("cell:") || t.startsWith("path:")))
    throw new SourceError(ln, "Use one area outline before the attributes");
  if (shape?.startsWith("cell:") || shape?.startsWith("path:")) {
    if (!usesMuro2(model)) throw new SourceError(ln, "Area outlines require muro 2.0.0");
    const attrs = parseAttrs(rest.slice(1), ln);
    if (shape.startsWith("cell:")) {
      const { refs, outline, pieces } = parseCellRing(model, shape.slice(5).split(";"), ln);
      return { cell: refs, rect: bounds(outline), outline, pieces, attrs, line: ln };
    }
    const path = shape.slice(5), route = model.paths?.find(p => p.path === path);
    if (!route) throw new SourceError(ln, "Unknown area path " + path);
    const outline = [resolvePoint(model, route.start, ln)];
    for (const chord of chords(route)) {
      if (chord.steps.length !== 1 || chord.steps[0]!.kind !== "line")
        for (const {x, y} of spline(model, chord).samples.slice(1, -1)) outline.push({x, y});
      outline.push(resolvePoint(model, chord.steps.at(-1)!.end, ln));
    }
    const first = outline[0]!, last = outline.at(-1)!;
    if (Math.hypot(last.x - first.x, last.y - first.y) < 1e-6) outline.pop();
    if (signedArea(outline) < 0) outline.reverse();
    const pieces = convexPieces(outline, msg => { throw new SourceError(ln, path + " " + msg); });
    return { path, rect: bounds(outline), outline, pieces, attrs, line: ln };
  }
  const regionTokens = rest.filter((t) => t.includes(".."));
  const attrTokens = rest.filter((t) => !t.includes(".."));
  const r = parseRegion(regionTokens, ln, model);
  const frame = frameGridRef(model, r.grid.xa)?.frame;
  return { grid: r.grid, rect: r.rect, ...(frame ? { frame } : {}), attrs: parseAttrs(attrTokens, ln), line: ln };
}

/** 数えない分節: 境界上の区間 (壁材の途中変更など) */
function parseSeg(rest: string[], ln: number, model: Model): Seg {
  const attrs = parseAttrs(rest, ln);
  const w = takeNumber(attrs, "w", ln);
  if (w === undefined || w <= 0) {
    throw new SourceError(ln, "seg requires a width w:(mm)");
  }
  const at = parseAt(attrs, ln, model);
  const edge = takeEdge(attrs, ln);
  return { w, ...at, ...(edge ? { edge } : {}), attrs, line: ln };
}

function hasPosition(attrs: Attrs): boolean {
  return attrs.at !== undefined || attrs["from-start"] !== undefined || attrs["from-end"] !== undefined;
}

function centreRatio(value: unknown, line: number, file?: string): number {
  if (typeof value !== "number" || !(value >= 0 && value <= 1))
    throw new SourceError(line, "at is a centre ratio in 0..1", file);
  return value;
}

/** Position on one wall segment. Legacy references are resolved at the declaration. */
function parseAt(
  attrs: Attrs,
  ln: number,
  model: Model,
  file?: string,
): Pick<Seg, "at" | "gap" | "atRef" | "atAbs" | "atAxis"> {
  const start = attrs["from-start"], end = attrs["from-end"];
  if (start !== undefined || end !== undefined) {
    if (attrs.at !== undefined || (start !== undefined && end !== undefined)) {
      throw new SourceError(ln, "Choose only one of at, from-start and from-end", file);
    }
    const mm = start ?? end;
    if (typeof mm !== "number" || !Number.isFinite(mm) || mm < 0) throw new SourceError(ln, "A wall end gap must be nonnegative in mm", file);
    delete attrs["from-start"];
    delete attrs["from-end"];
    return { at: 0.5, gap: { end: start !== undefined ? "start" : "end", mm } };
  }
  const v = attrs["at"];
  if (v === undefined) return { at: 0.5 };
  delete attrs["at"];
  if (typeof v === "number" || isNewerVersion(model.version, "1.8")) return { at: centreRatio(v, ln, file) };
  if (frameGridRef(model, v)) return { at: 0.5, atRef: v };
  const r = resolveRef(model, v, ln);
  return { at: 0.5, atRef: v, atAbs: r.coord, atAxis: r.axis };
}

/** レベルのスパン (L2..L9) を、宣言済みレベルのz順の並びに解決する */
function resolveSpanLevels(model: Model, token: string, ln: number, namedEndpoints = false): string[] {
  const ends = token.split("..");
  if (ends.length !== 2 || ends.some(name => !name || (!namedEndpoints && !/^[A-Za-z]+\d+$/.test(name)))) {
    throw new SourceError(ln, `Cannot read the level range: ${token}`);
  }
  const [start, end] = ends as [string, string];
  const from = Object.hasOwn(model.levels, start) ? model.levels[start] : undefined;
  const to = Object.hasOwn(model.levels, end) ? model.levels[end] : undefined;
  if (!from || !to) {
    throw new SourceError(ln, `The range includes an undeclared level (declare level first): ${token}`);
  }
  if (from.z >= to.z) throw new SourceError(ln, `The range runs backwards: ${token}`);
  return Object.values(model.levels)
    .filter((l) => l.z >= from.z && l.z <= to.z)
    .sort((a, b) => a.z - b.z)
    .map((l) => l.name);
}

/**
 * パス中のレベルスパン (/L2..L9/A) を展開する。
 * 一行の中の複数パスは同じスパンを指す必要があり、同じレベルに揃って展開される (基準階の書き味)
 */
function expandSpan(model: Model, paths: string[], ln: number): string[][] {
  const spans = new Set<string>();
  for (const p of paths) {
    const seg = p.split("/")[1];
    if (seg && /^[A-Za-z]+\d+\.\.[A-Za-z]+\d+$/.test(seg)) spans.add(seg);
  }
  if (spans.size === 0) return [paths];
  if (spans.size > 1) {
    throw new SourceError(ln, `Level ranges on one line must agree: ${[...spans].join(", ")}`);
  }
  const span = [...spans][0]!;
  const levels = resolveSpanLevels(model, span, ln);
  return levels.map((lv) =>
    paths.map((p) => {
      const segs = p.split("/");
      if (segs[1] === span) segs[1] = lv;
      return segs.join("/");
    }),
  );
}

/**
 * 通り参照 (X2, X2+600, Y3-150 など) を軸と座標mmに解決する。
 *
 * The grammar itself is `gridRef` in model.ts — **one copy**, so that a position named from
 * outside the source (a section's `--at`) cannot resolve differently from one written in it.
 * What this adds is the source's own failure: the line it was written on.
 */
function resolveRef(model: Model, token: string, ln: number): GridPosition {
  const r = gridRef(model, token);
  if (!r) throw new SourceError(ln, `Undefined grid line name: ${token}`);
  return r;
}

function parseBoundary(rest: string[], ln: number): Boundary {
  const a = rest[0];
  const b = rest[1];
  if (!a?.startsWith("/") || !b?.startsWith("/")) {
    throw new SourceError(ln, "boundary takes the form boundary /pathA /pathB [attributes...]");
  }
  const attrs = parseAttrs(rest.slice(2), ln);
  const t = takeNumber(attrs, "t", ln, { positive: true });
  const kindRaw = takeString(attrs, "type") ?? "wall";
  if (!includesKey(placements.boundary.type, kindRaw)) {
    throw new SourceError(
      ln,
      `A boundary type is ${placements.boundary.type.join(" / ")}: ${kindRaw}`,
    );
  }
  const air = takeNumber(attrs, "air", ln);
  if (air !== undefined && air !== 0 && air !== 1) {
    throw new SourceError(ln, "air is given as 0 / 1 (1 = it does not block air or light: a railing, a fence)");
  }
  const edge = takeEdge(attrs, ln);
  return {
    a,
    b,
    kind: kindRaw,
    ...(t !== undefined ? { t } : {}),
    ...(air === 1 ? { air: true } : {}),
    ...(edge ? { edge } : {}),
    attrs,
    openings: [],
    segs: [],
    line: ln,
  };
}

function parseOpening(
  kind: "door" | "window",
  rest: string[],
  ln: number,
  model: Model,
  file?: string,
): Placement {
  // 先頭の非 key:value トークンは建具アセット参照 (Instance←Reference — ADR-0010)。
  // アセットの属性を既定とし、インスタンスの属性が上書きする
  let ref: string | undefined;
  let tokens = rest;
  if (rest[0] && !rest[0].includes(":") && !rest[0].startsWith("/")) {
    ref = rest[0];
    tokens = rest.slice(1);
  }
  const asset = ref ? model.assets.get(ref) : undefined;
  if (ref && !asset) throw new SourceError(ln, `Undefined opening asset: ${ref}`);
  if (asset && asset.kind !== kind) {
    throw new SourceError(ln, `The asset ${ref} is a ${asset.kind} (it cannot be used as a ${kind})`);
  }
  const attrs = parseAttrs(tokens, ln);
  if (usesMuro2(model) && attrs.detail !== undefined && !model.details?.has(String(attrs.detail))) {
    throw new SourceError(ln, "Unknown opening detail: " + attrs.detail);
  }
  // Older editions capture the defaults and resolve grid references at use.
  // In 2.0 the referenced asset remains live until all layers are composed.
  const legacy = usesMuro2(model) ? undefined : readOpening(kind, attrs, ln, model, asset);
  return { kind, asset, attrs, line: ln, file, legacy };
}

function mergeOpeningAttrs(attrs: Attrs, instance: Attrs): void {
  if (hasPosition(instance)) {
    delete attrs.at;
    delete attrs["from-start"];
    delete attrs["from-end"];
  }
  Object.assign(attrs, instance);
}

function resolveOpeningTypes(model: Model, state: Composition): void {
  for (const boundary of model.boundaries) {
    const rows = state.placements.get(boundary);
    if (!rows) continue;
    const thickness = wallThickness(model, boundary);
    boundary.openings = rows.map(({ kind, attrs, asset, line, file, legacy }) => {
      if (!usesMuro2(model) && legacy) return legacy;
      try {
        const resolved = readOpening(kind, attrs, line, model, asset, thickness);
        if (model.version !== openingProjection.version && asset && resolved.detail && resolved.detail !== asset.attrs.detail) {
          checkTypeDimensions(model, asset, resolved.detail, line, file);
        }
        return resolved;
      } catch (e) {
        if (e instanceof SourceError && !e.file) throw new SourceError(e.line, e.raw, file, e.code);
        throw e;
      }
    });
  }
}

function openingDimensions(model: Model, kind: Asset["kind"], detail: string, line: number, file?: string) {
  const binding = model.details?.get(detail)?.bindings.opening;
  if (!binding) throw new SourceError(line, "Unknown opening detail: " + detail, file);
  if (kind === "door" && binding.sill !== 0) {
    throw new SourceError(line, "A door detail must start at floor level", file);
  }
  return { w: binding.width, h: binding.head - binding.sill, sill: binding.sill };
}

// Compare only after all layers have supplied their defaults. The detail
// owns its dimensions. A type may state matching dimensions as constraints.
function checkTypeDimensions(model: Model, asset: Asset, detail: string, line: number, file?: string) {
  const actual = openingDimensions(model, asset.kind, detail, line, file);
  const standard = asset.attrs.detail;
  const inherited = standard !== undefined && standard !== detail
    ? openingDimensions(model, asset.kind, String(standard), asset.line, asset.file)
    : undefined;
  for (const key of ["w", "h", "sill"] as const) {
    const expected = asset.attrs[key] ?? inherited?.[key];
    if (expected !== undefined && expected !== actual[key]) {
      throw new SourceError(line,
        `Asset ${asset.name} requires ${key}:${expected} but detail ${detail} gives ${key}:${actual[key]}`, file);
    }
  }
}

function dimensions(input: Attrs, line: number, file?: string) {
  const out: NonNullable<Opening["requested"]> = {};
  for (const key of openingProjection.dimensions) {
    const n = input[key];
    if (n === undefined) continue;
    if (typeof n !== "number" || !Number.isFinite(n) || (key === "sill" ? n < 0 : n <= 0))
      throw new SourceError(line, "Invalid opening " + key, file);
    out[key] = n;
  }
  return out;
}

function readOpening(kind: Opening["kind"], instance: Attrs, ln: number, model: Model, asset?: Asset, thickness?: number): Opening {
  const ref = asset?.name;
  const attrs = { ...asset?.attrs };
  mergeOpeningAttrs(attrs, instance);

  const detail = takeString(attrs, "detail");
  const scope = takeString(attrs, "scope");
  const insert = takeString(attrs, "insert");
  if ((scope || insert) && !detail) throw new SourceError(ln, "scope and insert require a detail on the opening");
  if (scope !== undefined && !includesKey(placements.opening.scope, scope)) throw new SourceError(ln, "Expected scope:opening or scope:both");
  if (insert !== undefined && !includesKey(placements.opening.insert, insert)) throw new SourceError(ln, "Expected insert:left or insert:right");
  let requested: Opening["requested"];
  if (detail !== undefined && model.version === openingProjection.version) {
    const decl = model.details?.get(detail);
    if (!decl?.bindings.opening && !decl?.readsOpening) throw new SourceError(ln, "Unknown opening detail: " + detail);
    const written = dimensions(instance, ln);
    if (Object.keys(written).length) requested = written;
    const input = { ...dimensions(asset?.attrs ?? {}, asset?.line ?? ln, asset?.file), ...written };
    const size = decl.readsOpening
      ? resolveDetail(decl, { scope: "opening", thickness: thickness ?? WALL_T,
          input: openingInput(input, kind) }).opening!
      : decl.bindings.opening!;
    if (kind === "door" && size.sill !== 0) throw new SourceError(ln, "A door detail must start at floor level");
    attrs.w = size.width;
    attrs.h = size.head - size.sill;
    if (decl.readsOpening || attrs.sill !== undefined) attrs.sill = size.sill;
  } else if (detail !== undefined) {
    if (instance.w !== undefined || instance.h !== undefined || instance.sill !== undefined) {
      throw new SourceError(ln, "A detail supplies both opening dimensions. Omit w, h and sill on the placement");
    }
    const size = openingDimensions(model, kind, detail, ln);
    attrs.w = size.w;
    attrs.h = size.h;
  } else if (usesMuro2(model) && attrs.sill !== undefined &&
      (typeof attrs.sill !== "number" || !Number.isFinite(attrs.sill) || attrs.sill < 0)) {
    throw new SourceError(ln, "Expected a nonnegative sill");
  }
  const w = takeNumber(attrs, "w", ln);
  if (w === undefined || w <= 0) {
    throw new SourceError(ln, `${kind} requires a width w:(mm) (the asset may supply it)`);
  }
  const h = takeNumber(attrs, "h", ln, { positive: true });
  const at = parseAt(attrs, ln, model);
  const edge = takeEdge(attrs, ln);
  const hingeRaw = takeString(attrs, "hinge");
  if (hingeRaw !== undefined && !EDGES.has(hingeRaw) && hingeRaw !== "L" && hingeRaw !== "R") {
    throw new SourceError(ln, `hinge is given as N/E/S/W or L/R: ${hingeRaw}`);
  }
  const swingRaw = takeString(attrs, "swing");
  if (swingRaw !== undefined && swingRaw !== "a" && swingRaw !== "b") {
    throw new SourceError(ln, `swing is a / b, the side of the boundary it opens toward: ${swingRaw}`);
  }
  return {
    kind,
    ...(ref ? { ref } : {}),
    ...(detail ? { detail } : {}),
    ...(requested ? { requested } : {}),
    ...(scope ? { scope } : {}),
    ...(insert ? { insert } : {}),
    w,
    ...(h !== undefined ? { h } : {}),
    ...at,
    ...(edge ? { edge } : {}),
    ...(hingeRaw ? { hinge: hingeRaw as Opening["hinge"] } : {}),
    ...(swingRaw ? { swing: swingRaw as "a" | "b" } : {}),
    attrs,
    line: ln,
  };
}

// ---- 低レベル ----

/** 空白区切り。"..."内の空白は保持し、引用符外の # 以降はコメント */
export function tokenize(line: string, ln: number): string[] {
  const tokens: string[] = [];
  let cur = "";
  let inQuote = false;
  for (const ch of line) {
    if (ch === '"') {
      inQuote = !inQuote;
      continue;
    }
    if (!inQuote && ch === "#") break;
    if (!inQuote && /\s/.test(ch)) {
      if (cur) tokens.push(cur);
      cur = "";
      continue;
    }
    cur += ch;
  }
  if (inQuote) throw new SourceError(ln, "Unclosed quote");
  if (cur) tokens.push(cur);
  return tokens;
}

/**
 * 上書きの対象 (合成の規則4 — 定義と上書きの区別)。
 * `space` / `boundary` は**定義**であり、重複はエラーである。`over` は**上書き**であり、
 * 対象が既に定義されていなければエラーである。二つは別の文であって、書き方から区別がつく。
 */
type OverTarget =
  | { kind: "space"; space: Space }
  | { kind: "zone"; zone: Zone }
  | { kind: "boundary"; boundaries: Boundary[] }
  | { kind: "level"; level: Level }
  | { kind: "asset"; asset: Asset };

/** その要素を定義した層の添字 (出所が無ければ 0 = 最も弱い) */
function layerOf(model: Model, file: string | undefined): number {
  if (file === undefined) return 0;
  const i = model.layers.indexOf(file);
  return i < 0 ? 0 : i;
}

/** 出所の鍵 — `<種別>:<対象>:<属性キー>` */
function srcKey(kind: string, subject: string, key: string): string {
  return `${kind}:${subject}:${key}`;
}

/** その対象の、出所を記録するときの名前 */
function overSubject(t: OverTarget): string {
  switch (t.kind) {
    case "space":
      return t.space.path;
    case "zone":
      return t.zone.path;
    case "level":
      return t.level.name;
    case "asset":
      return t.asset.name;
    case "boundary":
      return t.boundaries.map((b) => `${b.a}|${b.b}`).join(",");
  }
}

/**
 * 属性を一つ、強度の規則に従って書き込む (合成の規則2 — 単一の値は最も強い層の意見が勝つ)。
 *
 * **走査の順ではなく強度で決める。**entry は添字0で最も弱いが、その行が
 * import より後に書かれていれば走査としては最後に来る。順序で決めると、
 * import 行を上下に動かしただけで結果が変わってしまう。
 *
 * 同じ層が同じ属性に二度意見を持つのは矛盾なのでエラーにする (`>=` ではなく `>`)。
 */
function applyAttr(
  model: Model,
  kind: string,
  subject: string,
  into: Attrs,
  key: string,
  value: AttrValue,
  layer: number,
  ln: number,
  defLayer = 0,
): void {
  const k = srcKey(kind, subject, key);
  // 出所が記録されていなければ、値は**定義した層**が与えたものである。
  // entry (添字0) が import より後ろに over を書いても、定義した層の方が強ければ通らない —
  // 強度は走査の順ではなく宣言された順序で決まる (規則1)
  const prev = model.attrSrc.get(k) ?? (into[key] !== undefined ? defLayer : undefined);
  if (prev !== undefined) {
    if (prev > layer) return; // 強い層が既に決めている — 弱い層の意見は通らない
    if (prev === layer) {
      throw new SourceError(
        ln,
        `One layer holds two opinions about ${key} on ${subject} (which one wins is undetermined)`,
      );
    }
  }
  into[key] = value;
  model.attrSrc.set(k, layer);
}

/** 集合の要素を名で引く (合成の規則3 — 同一性は「含む対象 + その中で一意な名」) */
function editName(item: { attrs: Attrs; legacy?: Opening }): string {
  return String((item.legacy ?? item).attrs.name ?? "");
}

function findNamed<T extends { attrs: Attrs }>(list: T[], name: string): T[] {
  return list.filter(x => editName(x) === name);
}

/**
 * `over` の対象を解く。**書き方から種別が決まる** — 先頭のトークンが指す先で分かれる。
 *
 *   over /L5/A/ldk h:2600           空間 (パス1つ)
 *   over /site area:1100.20         ゾーン (パス1つ・空間が無ければゾーン)
 *   over /L5/A/hall /L5/corridor    境界 (パス2つ)
 *   over level L3 h:2600            レベル
 *   over asset SD1 w:900            アセット
 *
 * 対象が存在しなければエラーである。**上書きは定義ではない** — 存在しないものに
 * 意見だけを足すのは、たいてい綴り違いか、層の順序の思い違いである。
 */
function resolveOverTarget(model: Model, rest: string[], ln: number): OverTarget {
  const head = rest[0];
  if (head === "level") {
    const name = rest[1];
    const lv = name ? model.levels[name] : undefined;
    if (!lv) throw new SourceError(ln, `No such level for over: ${name ?? "(no name)"}`);
    return { kind: "level", level: lv };
  }
  if (head === "asset") {
    const name = rest[1];
    const a = name ? model.assets.get(name) : undefined;
    if (!a) throw new SourceError(ln, `No such asset for over: ${name ?? "(no name)"}`);
    return { kind: "asset", asset: a };
  }
  const paths = rest.filter((t) => t.startsWith("/"));
  if (paths.length === 0) {
    throw new SourceError(
      ln,
      "over takes the form over /path … / over /pathA /pathB … / over level <name> … / over asset <name> …",
    );
  }
  if (paths.length === 1) {
    const path = paths[0]!;
    const sp = model.spaces.get(path);
    if (sp) return { kind: "space", space: sp };
    const zn = model.zones.get(path);
    if (zn) return { kind: "zone", zone: zn };
    throw new SourceError(ln, `No such target for over: ${path} (place it after the layer that defines it)`);
  }
  if (paths.length > 2) {
    throw new SourceError(ln, `Too many paths on the over target: ${paths.join(" ")}`);
  }
  const [a, b] = paths as [string, string];
  const hit = model.boundaries.filter(
    (x) => (x.a === a && x.b === b) || (x.a === b && x.b === a),
  );
  if (hit.length === 0) {
    throw new SourceError(ln, `No such boundary for over: ${a} | ${b}`);
  }
  return { kind: "boundary", boundaries: hit };
}

/** レベルの上書き — typed field なので属性の器を持たない。台帳の四語だけを受ける */
function applyLevelAttr(
  model: Model,
  lv: Level,
  key: string,
  v: AttrValue,
  layer: number,
  ln: number,
): void {
  const k = srcKey("level", lv.name, key);
  const prev = model.attrSrc.get(k) ?? layerOf(model, lv.file);
  if (prev > layer) return;
  if (prev === layer) {
    throw new SourceError(ln, `One layer holds two opinions about ${key} on level ${lv.name}`);
  }
  if (key === "h" || key === "slab") {
    if (typeof v !== "number" || !(v > 0)) {
      throw new SourceError(ln, `A level ${key} is written as a positive number: ${key}:${v}`);
    }
    lv[key] = v;
  } else if (key === "underground") {
    if (v !== 0 && v !== 1) throw new SourceError(ln, "underground is given as 0 / 1");
    lv.underground = v === 1;
  } else {
    throw new SourceError(ln, `Only h / slab / underground may be overridden on a level: ${key}`);
  }
  model.attrSrc.set(k, layer);
}

/** 境界の上書き — typed field (type/t/air/edge) と自由属性の両方を受ける */
/** The words for a band-member key written on `space`. Declaration and `over` refuse it alike */
const W_ON_SPACE = "w: may not be written on space (a space written by width sits indented under band)";

/**
 * Applies an attribute an `over` wrote on a space.
 *
 * **A word the `space` declaration refuses, `over` refuses too; a word the declaration takes as
 * a typed field, `over` sets as a typed field.** Otherwise one word means different things
 * depending on how it was written, and composition rule 5 — an overridden model and one written
 * that way from the start give the same canonical form — breaks. Handing this to the generic
 * `applyAttr` looked at no key at all: `w:` let a write meant as "make it this wide" land
 * silently in `attrs`, and `level:` left a dead attribute behind without moving the space.
 * Both kept `check` green.
 */
function applySpaceAttr(
  model: Model,
  s: Space,
  key: string,
  v: AttrValue,
  layer: number,
  ln: number,
): void {
  if (key === "w") throw new SourceError(ln, W_ON_SPACE);
  if (key !== "level") {
    applyAttr(model, "space", s.path, s.attrs, key, v, layer, ln, layerOf(model, s.file));
    return;
  }
  // level is a typed field, so it carries its own strength check (same shape as applyBoundaryAttr)
  const k = srcKey("space", s.path, key);
  const prev = model.attrSrc.get(k) ?? layerOf(model, s.file);
  if (prev > layer) return;
  if (prev === layer) {
    throw new SourceError(ln, `One layer holds two opinions about level on space ${s.path}`);
  }
  const name = String(v);
  if (!model.levels[name]) throw new SourceError(ln, `Undeclared level: level:${name}`);
  s.level = name;
  model.attrSrc.set(k, layer);
}

function applyBoundaryAttr(
  model: Model,
  b: Boundary,
  key: string,
  v: AttrValue,
  layer: number,
  ln: number,
): void {
  const subject = `${b.a}|${b.b}`;
  const k = srcKey("boundary", subject, key);
  const prev = model.attrSrc.get(k) ?? layerOf(model, b.file);
  if (prev > layer) return;
  if (prev === layer) {
    throw new SourceError(ln, `One layer holds two opinions about ${key} on boundary ${subject}`);
  }
  if (key === "type") {
    const kind = String(v);
    if (!includesKey(placements.boundary.type, kind)) {
      throw new SourceError(ln, `A boundary type is ${placements.boundary.type.join(" / ")}: ${kind}`);
    }
    b.kind = kind;
  } else if (key === "t") {
    if (typeof v !== "number" || !(v > 0)) throw new SourceError(ln, `t is written as a positive number: t:${v}`);
    b.t = v;
  } else if (key === "air") {
    b.air = v === 1 ? true : undefined;
  } else if (key === "edge") {
    if (!EDGES.has(String(v))) throw new SourceError(ln, `edge is given as N/E/S/W: ${v}`);
    b.edge = String(v) as Edge;
  } else {
    b.attrs[key] = v;
  }
  model.attrSrc.set(k, layer);
}

/**
 * 集合の編集 (合成の規則3 — 追加 / 削除 / 置換)。**暗黙のマージをしない。**
 *
 *   + door SD1 w:900 at:X4 name:D9     追加
 *   - door D9                          削除 (名で指す)
 *   = door D9 w:1200                   置換 (名で指し、書いた属性だけを差し替える)
 *
 * 同一性は「含む対象 + その中で一意な名」である (docs/reference/scope.md)。
 * 名を持たない要素は編集の対象にできない — 指す言葉が無いからである。
 */
function applySetEdit(
  model: Model,
  target: OverTarget,
  op: "+" | "-" | "=",
  rest: string[],
  ln: number,
  state: Composition,
  file?: string,
): void {
  const what = rest[0];
  if (!what) throw new SourceError(ln, `${op} takes door / window / seg / area after it`);
  const args = rest.slice(1);

  if (target.kind === "space") {
    if (what !== "area") {
      throw new SourceError(ln, `over on a space edits area: ${what}`);
    }
    editList(model, target.space.areas, op, args, ln, () => parseArea(args, ln, model), "area");
    return;
  }
  if (target.kind !== "boundary") {
    throw new SourceError(ln, `over on ${target.kind} has no set edits`);
  }
  for (const b of target.boundaries) {
    if (what === "door" || what === "window") {
      editList(model, state.openings(b), op, args, ln, () => parseOpening(what, args, ln, model, file), what);
    } else if (what === "seg") {
      editList(model, b.segs, op, args, ln, () => parseSeg(args, ln, model), "seg");
    } else {
      throw new SourceError(ln, `over on a boundary edits door / window / seg: ${what}`);
    }
  }
}

/** 一つの集合に対する追加・削除・置換 */
function editList<T extends Area | Placement | Seg>(
  model: Model,
  list: T[],
  op: "+" | "-" | "=",
  args: string[],
  ln: number,
  make: () => T,
  what: string,
): void {
  if (op === "+") {
    const made = make();
    if (editName(made) === "") {
      throw new SourceError(ln, `A ${what} added with + requires name: (it is the name later statements point to)`);
    }
    if (findNamed(list, editName(made)).length > 0) {
      throw new SourceError(ln, `Duplicate ${what} name: ${editName(made)}`);
    }
    list.push(made);
    return;
  }
  const name = args[0];
  if (!name || name.includes(":")) {
    throw new SourceError(ln, `${op} ${what} takes the name it points to (${op} ${what} D1)`);
  }
  const hit = findNamed(list, name);
  if (hit.length === 0) throw new SourceError(ln, `No such ${what}: ${name}`);
  if (hit.length > 1) throw new SourceError(ln, `The ${what} name ${name} is not unique`);
  const idx = list.indexOf(hit[0]!);
  if (op === "-") {
    list.splice(idx, 1);
    return;
  }
  // = は書いた属性だけを差し替える (全置換ではない — 名は残る)
  const patch = parseAttrs(args.slice(1), ln);
  const target: Area | Placement | Seg = list[idx]!;
  let item: Area | Opening | Seg;
  if ("kind" in target) {
    if (patch.detail !== undefined || patch.scope !== undefined || patch.insert !== undefined) {
      throw new SourceError(ln, "Replace a detail-bound opening with - and + to change its binding");
    }
    if (usesMuro2(model)) {
      if (hasPosition(patch)) parseAt({ ...patch }, ln, model);
      for (const k of ["w", "h"]) takeNumber({ ...patch }, k, ln, { positive: true });
      if (patch.sill !== undefined && (typeof patch.sill !== "number" || patch.sill < 0 || !Number.isFinite(patch.sill))) {
        throw new SourceError(ln, "Expected a nonnegative sill");
      }
    }
    mergeOpeningAttrs(target.attrs, patch);
    if (!target.legacy || usesMuro2(model)) return;
    item = target.legacy;
  } else {
    item = target;
  }
  if ("at" in item && (patch["from-start"] !== undefined || patch["from-end"] !== undefined ||
      (isNewerVersion(model.version, "1.8") && patch.at !== undefined))) {
    const position = parseAt(patch, ln, model);
    delete item.gap;
    delete item.atRef;
    delete item.atAbs;
    delete item.atAxis;
    Object.assign(item, position);
  }
  Object.assign(item.attrs, patch);
  applyTypedPatch(item, patch, ln);
}

/** 置換で typed field (w/h/at) に触れたぶんを反映する */
function applyTypedPatch(item: Area | Opening | Seg, patch: Attrs, ln: number): void {
  for (const key of ["w", "h"]) {
    const v = patch[key];
    if (v === undefined) continue;
    if (typeof v !== "number" || !(v > 0)) {
      throw new SourceError(ln, `${key} is written as a positive number: ${key}:${v}`);
    }
    Object.assign(item, { [key]: v });
    delete item.attrs[key];
  }
}

/**
 * 削除 (合成の規則3)。**消えるのは、消すと書いたものだけである。**
 *
 *   drop /L5/A/store          空間 (その空間に繋がる境界も一緒に消える)
 *   drop /L5/a /L5/b          境界
 *   drop column <名>          柱の宣言
 */
function applyDrop(model: Model, rest: string[], ln: number): void {
  if(rest[0]==="attach" && model.version===openingProjection.version) {
    const i=model.placements?.findIndex(p=>p.path===rest[1])??-1;
    if(rest.length!==2 || i<0) throw new SourceError(ln,"Expected drop attach <existing label>");
    model.placements!.splice(i,1);
    if(!model.placements!.length) delete model.placements;
    return;
  }
  if (rest[0] === "beam" || rest[0] === "foundation") {
    const members = rest[0] === "beam" ? model.beams : model.foundations;
    const index = members?.findIndex(m => m.path === rest[1]) ?? -1;
    if (rest.length !== 2 || index < 0 || !members) throw new SourceError(ln, `No such ${rest[0]}: ${rest[1] ?? ""}`);
    members.splice(index, 1);
    return;
  }
  if (rest[0] === "column") {
    const name = rest[1];
    if (!name) throw new SourceError(ln, "drop column takes the name of a column");
    const hit = findNamed(model.columns, name);
    if (hit.length === 0) throw new SourceError(ln, `No such column: ${name}`);
    // **消えるのは、消すと書いたものだけである。**名が二本の柱を指しているなら
    // どちらを消すのかは書かれていない — 黙って両方消さずに拒む (ADR-0039)。
    // 開口・seg の集合編集 (editList) と同じ規律である
    if (hit.length > 1) throw new SourceError(ln, `The column name ${name} is not unique`);
    model.columns = model.columns.filter((c) => c !== hit[0]);
    return;
  }
  const paths = rest.filter((t) => t.startsWith("/"));
  if (paths.length === 1) {
    const path = paths[0]!;
    if (model.spaces.delete(path)) {
      // 空間が消えれば、その空間を端に持つ関係も消える — 関係は空間の間にしか無い
      model.boundaries = model.boundaries.filter((b) => b.a !== path && b.b !== path);
      return;
    }
    if (model.zones.delete(path)) return;
    throw new SourceError(ln, `No such target for drop: ${path}`);
  }
  if (paths.length === 2) {
    const [a, b] = paths as [string, string];
    const before = model.boundaries.length;
    model.boundaries = model.boundaries.filter(
      (x) => !((x.a === a && x.b === b) || (x.a === b && x.b === a)),
    );
    if (model.boundaries.length === before) {
      throw new SourceError(ln, `No such boundary for drop: ${a} | ${b}`);
    }
    return;
  }
  throw new SourceError(ln, "drop takes the form drop /path / drop /pathA /pathB / drop column <name>");
}

function parseAttrs(tokens: string[], ln: number, references: string[] = []): Attrs {
  const attrs: Attrs = {};
  for (const t of tokens) {
    const idx = t.indexOf(":");
    if (idx <= 0) throw new SourceError(ln, `An attribute is written key:value: ${t}`);
    const key = t.slice(0, idx);
    const rawVal = t.slice(idx + 1);
    if (rawVal === "") throw new SourceError(ln, `The attribute ${key} has no value`);
    if (attrs[key] !== undefined) {
      // 後勝ちの黙認はtypoとマージ事故を隠す — 同一行内の重複はエラー (ADR-0013)
      throw new SourceError(ln, `Duplicate attribute key: ${key}`);
    }
    attrs[key] = references.includes(key) ? rawVal : maybeNumber(rawVal);
  }
  return attrs;
}

function maybeNumber(v: string): AttrValue {
  return /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : v;
}

function toNumber(v: string, ln: number, what: string): number {
  if (!/^-?\d+(\.\d+)?$/.test(v)) throw new SourceError(ln, `${what} is not a number: ${v}`);
  return Number(v);
}

/**
 * Takes a typed field out of the attribute bag.
 *
 * `positive` mirrors what the ledger already requires of the keys that stay in the bag — ATT01
 * says "is written as a positive number". A key lifted into a typed field never reaches ATT01, so
 * without this the same promise held on one path and not the other: `level L1 0 h:-2400 slab:-150`
 * went green and put negative values into the canonical JSON, inverting floor and ceiling.
 */
function takeNumber(
  attrs: Attrs,
  key: string,
  ln: number,
  opts: { positive?: boolean } = {},
): number | undefined {
  const v = attrs[key];
  if (v === undefined) return undefined;
  delete attrs[key];
  if (typeof v !== "number") {
    // NaNの黙認はcheck緑のまま導出を壊す (typo h:24O0 など) — その場のエラーにする
    throw new SourceError(ln, `The attribute ${key} is written as a number: ${v}`);
  }
  if (opts.positive && !(v > 0)) {
    throw new SourceError(ln, `${key} is written as a positive number: ${key}:${v}`);
  }
  return v;
}

function takeString(attrs: Attrs, key: string): string | undefined {
  const v = attrs[key];
  if (v === undefined) return undefined;
  delete attrs[key];
  return String(v);
}

function takeEdge(attrs: Attrs, ln: number): Edge | undefined {
  const v = takeString(attrs, "edge");
  if (v === undefined) return undefined;
  if (!EDGES.has(v)) throw new SourceError(ln, `edge is given as N/E/S/W: ${v}`);
  return v as Edge;
}
