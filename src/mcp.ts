#!/usr/bin/env node
// One stdio server for building operations and the installed documentation.
import { McpServer, fromJsonSchema, PROTOCOL_VERSION_META_KEY, UnsupportedProtocolVersionError } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { documentationAreas, exampleTypes, getDocumentation, searchDocumentation } from "./documentation-search.js";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { designSummary, details, geometry, geometryKinds } from "./mcp-form.js";
import { semanticDiff } from "./diff.js";
import type { FormOpening } from "./form.js";
import { listDrawings, renderDrawings, diffDrawings } from "./drawing-file.js";
import { isDrawingFile, writeLayer } from "./mcp-files.js";
import { daylightInputs } from "./core/light.js";
import {
  hasRegion,
  type Edge,
  gridRef,
  namedAxisGeometry,
  KOYU_VERSION,
  polygonAreaM2,
} from "./core/model.js";
import { referenceCut } from "./draw/section.js";
import { axisOf } from "./core/section.js";
import { placedComponents } from "./core/components.js";
import { check } from "./core/diagnose.js";
import { siteReport } from "./core/site.js";
import { assess } from "./validate/assessment.js";
import { createSchematicRegistry, SCHEMATIC_PROFILE_ID } from "./validate/builtin/index.js";
import { checkDiagnostics } from "./diagnostics.js";
import { DRAWING_STYLES, svgElevation, svgPlan, svgSection, type DrawingStyle } from "./draw/index.js";
import { doorsBetween } from "./graph.js";
import {
  areaM2,
  isIndoor,
  displayName,
  effectiveAttr,
  isOutside,
  isSemiOutdoor,
  isVoid,
  levelsSorted,
  newUids,
  toCanonical,
  zoneAreaM2,
  type Model,
  type Space,
} from "./model.js";
import { componentSvgFiles, parseFile, loadDrawingSet, checkDrawings } from "./parse-file.js";

// ---- モデルの読み込みと要約 ----

function load(file: string): Model {
  return parseFile(resolve(file));
}

/**
 * Every layer that took part in the composition — the Model records them all, whether or not
 * they carry elements (a layer holding only `grid`/`level` is not dropped).
 *
 * The entry is always index 0 (`ingestLayer` pushes every layer). **Do not add the spelled
 * `resolve(entry)`** — layer identity is filesystem identity, so adding a different spelling
 * (a symlink, another letter case) counts one layer twice.
 *
 * **The order is strength order, which is what `model.layers` already is** — never sorted. The
 * tool says "in strength order" and `koyu layers` prints the same order; sorting by path here made
 * the two disagree about the same question, and strength is the answer an agent needs (it decides
 * which layer's opinion wins).
 */
function layerFiles(model: Model): string[] {
  return [...model.layers];
}

function summarize(model: Model, file: string, by: readonly string[] = []): unknown {
  const rooms = [...model.spaces.values()].filter((s) => hasRegion(s) && s.level);
  const indoor = rooms.filter((s) => isIndoor(model, s));
  const semi = rooms.filter((s) => !isVoid(s) && isSemiOutdoor(model, s));
  const byLevel: Record<string, { rooms: number; subtotalM2: number }> = {};
  for (const lv of levelsSorted(model)) {
    const rs = indoor.filter((s) => s.level === lv.name);
    if (rs.length === 0) continue;
    byLevel[lv.name] = {
      rooms: rs.length,
      subtotalM2: Math.round(rs.reduce((a, s) => a + (areaM2(s) ?? 0), 0) * 100) / 100,
    };
  }
  // One grouping per key the caller asked for, and none at all when it asked for none.
  // A default key would put back the single privileged grouping that `use` was.
  const byM2: Record<string, Record<string, number>> = {};
  for (const key of by) {
    const bucket: Record<string, number> = {};
    for (const s of indoor) {
      const v = effectiveAttr(model, s, key);
      const label = v === undefined ? "(unspecified)" : String(v);
      bucket[label] = Math.round(((bucket[label] ?? 0) + (areaM2(s) ?? 0)) * 100) / 100;
    }
    byM2[key] = bucket;
  }
  const r = check(model);
  const components = placedComponents(model).components;
  return {
    name: model.name,
    design: designSummary(model),
    ...(model.mode ? { mode: model.mode } : {}),
    unit: model.unit,
    layers: layerFiles(model),
    levels: levelsSorted(model).map((l) => ({
      name: l.name,
      z: l.z,
      ...(l.h !== undefined ? { h: l.h } : {}),
      ...(l.slab !== undefined ? { slab: l.slab } : {}),
    })),
    spaces: model.spaces.size,
    boundaries: model.boundaries.length,
    // 敷地ゾーンに「専有床面積」の言葉は成り立たない — 敷地形状から導いた面積を返す
    // (同じ敷地について 160 と 3854 の二つの数字が返る、という状態を作らない。ADR-0028)
    zones: [...model.zones.values()].map((z) => {
      const site = z.attrs["site"] === 1;
      const poly = site ? model.polygons.get(z.path) : undefined;
      return {
        path: z.path,
        ...(typeof z.attrs["name"] === "string" ? { name: z.attrs["name"] } : {}),
        ...(site ? { site: true } : {}),
        areaM2: poly ? polygonAreaM2(poly.points) : zoneAreaM2(model, z.path),
      };
    }),
    assets: [...model.assets.values()].map((a) => ({ name: a.name, kind: a.kind, attrs: a.attrs })),
    ...(components.length > 0
      ? {
          componentPlacements: components.map((component) => ({
            space: component.space,
            area: component.area,
            asset: component.asset,
            level: component.level,
            centre: component.centre,
            rotation: component.rotation,
          })),
        }
      : {}),
    ...(model.polygons.size
      ? { sitePolygons: [...model.polygons.keys()] }
      : {}),
    // 測地の枠 (ADR-0057) — 書かれていれば返す。**何も導出されていない。**
    // origin の値はメートル、azimuth は +Y の真方位角 (真北から時計回り、0以上360未満)。
    // 不在は 0 ではなく「未知」なので、鍵ごと出ない
    ...(model.origin
      ? {
          origin: {
            epsg: model.origin.epsg,
            easting: model.origin.easting,
            northing: model.origin.northing,
            ...(model.origin.elevation !== undefined ? { elevation: model.origin.elevation } : {}),
            ...(model.origin.vertical !== undefined ? { vertical: model.origin.vertical } : {}),
          },
        }
      : {}),
    ...(model.azimuth ? { azimuth: model.azimuth.deg } : {}),
    totalFloorM2: Math.round(indoor.reduce((a, s) => a + (areaM2(s) ?? 0), 0) * 100) / 100,
    semiOutdoorM2: Math.round(semi.reduce((a, s) => a + (areaM2(s) ?? 0), 0) * 100) / 100,
    floorsM2: byLevel,
    ...(by.length > 0 ? { byM2 } : {}),
    check: { errors: r.errors.length, warnings: r.warnings.length },
    hint: "Read layer contents with layers, check with check, and edit with write_layer (check is the gatekeeper). Architectural verdicts come from validate.",
  };
}

function spaceInfo(model: Model, s: Space): unknown {
  return {
    path: s.path,
    // 型は任意の自由なラベルなので、書かれていなければ鍵ごと出ない。
    // **構成の事実はこの語ではなく下の二つが答える** — 型が無い空間について
    // 「外部か」「吹抜けか」を消費側が推測できてしまうと、廃止した推定が戻る
    ...(s.type !== undefined ? { type: s.type } : {}),
    name: displayName(s),
    level: s.level,
    areaM2: areaM2(s),
    ...(isOutside(s) ? { outside: true } : {}),
    ...(isVoid(s) ? { void: true } : {}),
    semiOutdoor: isSemiOutdoor(model, s),
    ...(s.file ? { layer: s.file } : {}),
  };
}

// ---- ツール定義 ----

type Json = Record<string, unknown>;
type DocumentationResult = ReturnType<typeof searchDocumentation | typeof getDocumentation>;
type Tool = {
  description: string;
  schema: Json;
} & ({ run(args: Json, warn: (message: string) => void): unknown } |
     { read(args: Json): DocumentationResult });

const versionField = {
  type: "string", pattern: "\\S", maxLength: 128,
  description: "Exact documentation version from a previous result. Omit to use the installed snapshot.",
};
const FILE_PROP = {
  file: { type: "string", description: "Path to the entry .muro file (imports are composed automatically)" },
};
const SHEET_PROPS = {
  ...FILE_PROP,
  language: {type:"string",enum:["en","ja"]},
  scale: {type:"number",exclusiveMinimum:0,description:"SVG units per model millimetre"},
  openingDetails: {oneOf:[{type:"boolean"},{enum:["all","none"]},{type:"array",items:{type:"string"},minItems:1}],
    description:"Show opening details or select door and window types by name"},
  drawingStyle: { type: "string", enum: DRAWING_STYLES, description: "Sheet palette (default: ink)" },
};
function optionalDrawingStyle(value: unknown): DrawingStyle | undefined {
  if (value === undefined) return undefined;
  const style = DRAWING_STYLES.find(name => name === value);
  if (!style) throw new Error(`drawingStyle must be one of ${DRAWING_STYLES.join(" / ")}`);
  return style;
}
const str = (v: unknown, name: string): string => {
  if (typeof v !== "string" || !v) throw new Error(`${name} (a string) is required`);
  return v;
};

const edge = (v: unknown, name: string): Edge => {
  const s = str(v, name);
  if (s !== "N" && s !== "E" && s !== "S" && s !== "W") {
    throw new Error(`${name} is one of N / E / S / W: ${s}`);
  }
  return s;
};

/** An optional array of attribute keys. Absent is not the same as empty, but both group nothing. */
const keys = (v: unknown, name: string): string[] => {
  if (v === undefined) return [];
  if (!Array.isArray(v) || v.some((k) => typeof k !== "string" || !k)) {
    throw new Error(`${name} (an array of attribute keys) must hold non-empty strings`);
  }
  return v as string[];
};

function optionalString(a: Json, key: string) {
  return a[key] === undefined ? undefined : str(a[key],key);
}

function optionalFlag(a: Json, key: string) {
  const v = a[key];
  if (v !== undefined && typeof v !== "boolean") throw Error(key + " must be boolean");
  return v;
}

function svgOptions(model: Model, args: Json) {
  const {language, scale, openingDetails} = args;
  if (language !== undefined && language !== "ja" && language !== "en") throw Error("language must be en or ja");
  if (scale !== undefined && (typeof scale !== "number" || !Number.isFinite(scale) || scale <= 0))
    throw Error("scale must be a positive number of SVG units per millimetre");
  function selection() {
    if (openingDetails === undefined || typeof openingDetails === "boolean") return openingDetails;
    if (openingDetails === "all" || openingDetails === "none") return openingDetails === "all";
    const names = keys(openingDetails, "openingDetails");
    if (!names.length) throw Error("Select at least one opening type");
    const assets = new Set(names);
    for (const name of names) {
      const asset = model.assets.get(name);
      if (!asset || asset.kind === "component") throw Error("Unknown opening asset " + name);
    }
    return (o: Readonly<FormOpening>) => !!o.asset && assets.has(o.asset);
  }
  return {drawingStyle: optionalDrawingStyle(args.drawingStyle), language: language as "ja"|"en"|undefined,
    scale, openingDetails:selection(), jointDetails: optionalFlag(args,"jointDetails")};
}

function probe(value: unknown) {
  if (value === undefined) return;
  if (value === null || typeof value !== "object" || Array.isArray(value) || Object.keys(value).some(k => k !== "x" && k !== "y"))
    throw Error("point needs only x and y");
  const {x,y} = value as Json;
  if (typeof x !== "number" || !Number.isFinite(x) || typeof y !== "number" || !Number.isFinite(y))
    throw Error("point needs finite x and y coordinates in millimetres");
  return {x,y};
}

const TOOLS: Record<string, Tool> = {
  model_summary: {
    description:
      "Summary of the building, including paths, levels, layers, zones, opening types, component placements, roofs, details, areas and check counts. Call this first. Pass by:[\"lease.category\"] to also get floor area grouped by those attribute keys",
    schema: {
      type: "object",
      properties: {
        ...FILE_PROP,
        by: {
          type: "array",
          items: { type: "string" },
          description:
            "Attribute keys to group indoor floor area by, e.g. [\"lease.category\"]. A space's own declaration wins, otherwise the deepest zone above it supplies the value; a space with no value falls into \"(unspecified)\". Omit for no grouping — there is no default key",
        },
      },
      required: ["file"],
    },
    run: (a) => {
      const file = str(a.file, "file");
      return summarize(load(file), file, keys(a.by, "by"));
    },
  },
  check: {
    description:
      "For a drawing entry, preflights all configured pages. For a building, composes the layers and checks structural consistency. Errors and warnings carry layer:line. Call it after every edit. **This says nothing about architectural soundness** — that is the validate tool",
    schema: { type: "object", properties: FILE_PROP, required: ["file"] },
    run: (a) => {
      const file = str(a.file, "file");
      if (isDrawingFile(file)) return checkDrawings(file);
      const m = load(file);
      const r = check(m);
      return {
        ok: r.errors.length === 0,
        spaces: m.spaces.size,
        boundaries: m.boundaries.length,
        ...r,
        // 構造化診断 (ADR-0016) — errors と warnings を足したものと同件。並びは走査の順で、
        // errors/warnings はそれを severity で二本に割ったものなので、連結して添字で対応させてはならない。
        // code/severity/path/relatedつき
        diagnostics: checkDiagnostics(m),
      };
    },
  },
  layers: {
    description: "Returns every layer (.muro file) taking part in the composition, in strength order (later layers are stronger), with its source — this is how you read the original",
    schema: { type: "object", properties: FILE_PROP, required: ["file"] },
    run: (a) => {
      const file = str(a.file, "file");
      if (isDrawingFile(file)) {
        const set = loadDrawingSet(file);
        return [...set.files, ...set.model.layers].map(f => ({
          file: f, kind: set.files.includes(f) ? "drawing" : "building", source: readFileSync(f, "utf8"),
        }));
      }
      return layerFiles(load(file)).map((f) => ({ file: f, source: readFileSync(f, "utf8") }));
    },
  },
  write_layer: {
    description:
      "Replace a whole layer. Building edits with consistency errors save by default and return ok: false with diagnostics. Set allowErrors to false to reject them. Unrelated layers, composition failures and failed drawing checks always prevent saving. Rejected candidates return isError: true and written: false.",
    schema: {
      type: "object",
      properties: {
        ...FILE_PROP,
        layer: { type: "string", description: "Path of the .muro file to write (relative to the entry, or absolute)" },
        content: { type: "string", description: "The full text of the layer (a whole-file replacement)" },
        allowErrors: { type: "boolean", default: true, description: "Save a composed building even if consistency checks report errors. Drawing checks must always pass." },
      },
      required: ["file", "layer", "content"],
    },
    run: (a) => writeLayer(str(a.file, "file"), str(a.layer, "layer"), str(a.content, "content"), a.allowErrors),
  },
  new_uids: {
    description:
      "Mints fresh identity tokens (uid) to write onto spaces or zones with write_layer. They collide with nothing already composed into this model, and 80 bits of randomness keeps them apart from layers that are not composed here. **Nothing assigns a uid on its own** — call this only when a space has to be pointed at across renames (sensors, registers, long-running operations), and run check afterwards, because UID03 is the only thing that proves uniqueness",
    schema: {
      type: "object",
      properties: {
        ...FILE_PROP,
        count: { type: "integer", description: "How many tokens to mint (default 1)" },
      },
      required: ["file"],
    },
    run: (a) => {
      const count = a.count === undefined ? 1 : Number(a.count);
      if (!Number.isInteger(count) || count < 1 || count > 1000) {
        throw new Error("count is an integer between 1 and 1000");
      }
      return {
        uids: newUids(load(str(a.file, "file")), count),
        note: "Write these as uid: on a space or zone. No other element accepts uid (the ledger rejects it). A uid is carried across renames by hand — that act is the record of the design decision that it is still the same space",
      };
    },
  },
  doors: {
    description: "Circulation query: how many doors lie between space A and space B (the path with the fewest doors)",
    schema: {
      type: "object",
      properties: {
        ...FILE_PROP,
        from: { type: "string", description: "Path of the space to start from (e.g. /L9/A/ldk)" },
        to: { type: "string", description: "Path of the space to reach (e.g. /out/road-s)" },
      },
      required: ["file", "from", "to"],
    },
    run: (a) => {
      const route = doorsBetween(load(str(a.file, "file")), str(a.from, "from"), str(a.to, "to"));
      return route ?? { unreachable: true };
    },
  },
  spaces: {
    description: "List of spaces: path, type, level, area, semi-outdoor flag, and originating layer. Optionally filtered by level",
    schema: {
      type: "object",
      properties: { ...FILE_PROP, level: { type: "string", description: "Filter by level name (optional)" } },
      required: ["file"],
    },
    run: (a) => {
      const m = load(str(a.file, "file"));
      return [...m.spaces.values()]
        .filter((s) => !a.level || s.level === a.level)
        .map((s) => spaceInfo(m, s));
    },
  },
  light: {
    description:
      "Daylight inputs: floor area and effective window area for every space written with daylight:1 (a 0.7 factor applies through a covered semi-outdoor space). **It delivers no verdict** — the 1/7 judgement comes from the validate tool",
    schema: { type: "object", properties: FILE_PROP, required: ["file"] },
    run: (a) => {
      const m = load(str(a.file, "file"));
      return daylightInputs(m).map((d) => ({
        path: d.space.path,
        name: displayName(d.space),
        windowM2: d.window,
        floorM2: d.floor,
        missingH: d.missingH,
      }));
    },
  },
  validate: {
    description:
      "Architectural verdicts under an explicit rule profile: daylight, envelope continuity, stair proportions, slopes, reachability, column/door collisions, and the site. Returns a full AssessmentReport — the profile and rule identities, every rule's outcome, the evidence behind it, and a summary that keeps pass, not-applicable, indeterminate and error apart. **A different surface from the check guarantee**, and not frozen. `profile` is required: no jurisdiction or effective date is inferred",
    schema: {
      type: "object",
      properties: {
        ...FILE_PROP,
        profile: {
          type: "string",
          description: `Rule profile id. koyu ships one: ${SCHEMATIC_PROFILE_ID.id}`,
        },
        asOf: {
          type: "string",
          description: "Effective date as YYYY-MM-DD. Not read from the clock, so the same input judges the same way twice",
        },
      },
      required: ["file", "profile", "asOf"],
    },
    run: (a) => {
      const m = load(str(a.file, "file"));
      const profile = str(a.profile, "profile");
      if (profile !== SCHEMATIC_PROFILE_ID.id) {
        throw new Error(`Unknown profile: ${profile} (koyu ships one: ${SCHEMATIC_PROFILE_ID.id})`);
      }
      return assess(m, {
        registry: createSchematicRegistry(),
        profile: SCHEMATIC_PROFILE_ID,
        context: { schema: "koyu-context/1", asOf: str(a.asOf, "asOf"), values: {} },
      });
    },
  },
  site: {
    description:
      "Site query: site area (declared against derived), road frontage, footprint, and the coverage and floor-area ratios. **Numbers only** — whether the declared and derived areas agree closely enough is a verdict, and comes from the validate tool",
    schema: { type: "object", properties: FILE_PROP, required: ["file"] },
    run: (a) => {
      // The ratios and their rounding belong to core, which is also what the site rules read.
      // Dividing here again is how an adapter and a rule drift apart.
      const r = siteReport(load(str(a.file, "file")));
      return {
        ...(r.siteZone ? { siteZone: r.siteZone.path } : {}),
        ...(r.polygon ? { polygonVertices: r.polygon.points.length } : {}),
        declaredAreaM2: r.declaredArea,
        derivedAreaM2: r.derivedArea,
        footprintM2: r.footprint,
        totalFloorM2: r.totalFloor,
        coverageRatio: r.coveragePercent,
        floorAreaRatio: r.floorAreaRatioPercent,
        roads: r.roads.map((rd) => ({
          path: rd.road.path,
          name: displayName(rd.road),
          widthMm: rd.width,
          frontageMm: rd.frontage,
        })),
      };
    },
  },
  drawings: {
    description: "List the source, resolved sheets, settings, selections and references. Set check to preflight all pages.",
    schema: { type: "object", properties: {...FILE_PROP, check:{type:"boolean"}}, required:["file"] },
    run: a => {
      const file = str(a.file,"file");
      const review = optionalFlag(a,"check");
      const set = loadDrawingSet(file);
      return {...listDrawings(set), frames:Object.fromEntries(set.frames), ...(review && {report:checkDrawings(set)})};
    },
  },
  sheet: {
    description: "Render one numbered sheet as SVG. Page is one-based within this drawing, default 1. Check structuredContent.warnings for omitted opening details.",
    schema: { type:"object", properties:{...FILE_PROP,id:{type:"string"},page:{type:"integer",minimum:1}}, required:["file","id"] },
    run: (a,warn) => {
      const file = str(a.file,"file"), id = str(a.id,"id");
      const page = a.page === undefined ? 1 : a.page;
      if (typeof page !== "number" || !Number.isSafeInteger(page) || page < 1) throw Error("Invalid page");
      const sheets = renderDrawings(file,id,warn);
      const svg = [...sheets.values()][page-1];
      if (!svg) throw Error(id+" has "+sheets.size+" page(s)");
      return svg;
    },
  },
  geometry: {
    description: "Read measured Form geometry by kind, level or reference. A space point queries actual elevations in world mm. Request bodies for one ref to read the per-vertex rings.",
    schema: { type:"object", properties:{...FILE_PROP, kind:{type:"string",enum:geometryKinds},
      level:{type:"string"}, ref:{type:"string"}, includeBodies:{type:"boolean"},
      point:{type:"object",additionalProperties:false,properties:{x:{type:"number"},y:{type:"number"}},required:["x","y"]},
    }, required:["file","kind"] },
    run: a => geometry(load(str(a.file,"file")), {kind:str(a.kind,"kind"), level:optionalString(a,"level"),
      ref:optionalString(a,"ref"),includeBodies:optionalFlag(a,"includeBodies"),point:probe(a.point)}),
  },
  details: {
    description: "Retrieve written detail rows, bound openings, room ceilings, joints, host dimensions and replacement windows. Filter by definition name or placed ref.",
    schema: { type:"object", properties:{...FILE_PROP, name:{type:"string"},ref:{type:"string"}},required:["file"] },
    run: a => details(load(str(a.file,"file")),optionalString(a,"name"),optionalString(a,"ref")),
  },
  diff: {
    description: "Compare two building entries or two drawing sets. Drawing comparisons include the semantic building difference and affected pages.",
    schema: { type:"object", properties:{...FILE_PROP,after:{type:"string",description:"Revised entry path"}},required:["file","after"] },
    run: a => {
      const file = str(a.file,"file"), after = str(a.after,"after");
      const drawing = isDrawingFile(file);
      if (drawing !== isDrawingFile(after)) throw Error("Compare two buildings or two drawing sets");
      if (!drawing) return semanticDiff(load(file),load(after));
      const left = loadDrawingSet(file), right = loadDrawingSet(after);
      return {...diffDrawings(left,right), model: semanticDiff(left.model,right.model)};
    },
  },
  plan_svg: {
    description: "Generates and returns the plan SVG for a level (form is generated, not written — the lowest level doubles as the site plan)",
    schema: {
      type: "object",
      properties: { ...SHEET_PROPS, jointDetails:{type:"boolean"}, level: { type: "string", description: "Level name (e.g. L5)" } },
      required: ["file", "level"],
    },
    run: (a) => {
      const model = load(str(a.file, "file"));
      const level = str(a.level, "level");
      return svgPlan(model, { level, ...svgOptions(model,a), componentSvgs: componentSvgFiles(model, level) });
    },
  },
  section_svg: {
    description:
      "Generates and returns the section SVG cut at a grid reference (form is generated, not written). Use a declared station name with an optional signed offset or an independent axis name.",
    schema: {
      type: "object",
      properties: {
        ...SHEET_PROPS,
        jointDetails:{type:"boolean"},
        at: {
          type: "string",
          description: "Grid reference for the cut — X3, 01+450, Y3′-600. A plane on a grid line usually runs along a wall; offset it to cut through the rooms",
        },
        look: {
          type: "string",
          enum: ["N", "E", "S", "W", "left", "right"],
          description: "Direction of view. Must cross the plane: E or W for an X reference, N or S for a Y reference. Defaults to W and N. Supplementary named axes use left or right",
        },
      },
      required: ["file", "at"],
    },
    run: (a) => {
      const model = load(str(a.file, "file"));
      const at = str(a.at, "at");
      const options = { atRef: at, ...svgOptions(model,a) };
      if (namedAxisGeometry(model, at)) {
        if (a.look !== undefined && a.look !== "left" && a.look !== "right") throw new Error("A named axis is viewed to its left or right");
        return svgSection(model, { ...options, cut: referenceCut(model, at, a.look === "right")! });
      }
      const g = gridRef(model, at);
      if (!g) {
        throw new Error(
          `Undefined grid reference: ${at} (declared: ${model.grid.X.names.join(" ")} ${model.grid.Y.names.join(" ")})`,
        );
      }
      const look = a.look === undefined ? undefined : edge(a.look, "look");
      if (look && axisOf(look) !== g.axis) {
        throw new Error(
          `look ${look} runs along ${at} rather than across it (an X reference is looked at from E or W, a Y reference from N or S)`,
        );
      }
      const cut = referenceCut(model, at, look === "S");
      return svgSection(model, cut ? { ...options, cut } : { ...options, axis: g.axis, at: g.coord, ...(look ? { look } : {}) });
    },
  },
  elevation_svg: {
    description:
      "Generates and returns the elevation SVG of one face (form is generated, not written). An elevation is a section whose plane stands outside the mass, so it cuts nothing",
    schema: {
      type: "object",
      properties: {
        ...SHEET_PROPS,
        frame: { type: "string", description: "Optional rotated grid frame name" },
        face: {
          type: "string",
          enum: ["N", "E", "S", "W"],
          description: "The side the viewer stands on, in world or frame directions",
        },
      },
      required: ["file", "face"],
    },
    run: (a) => {
      const model = load(str(a.file, "file"));
      return svgElevation(model, {face:edge(a.face,"face"),frame:optionalString(a,"frame"),...svgOptions(model,a)});
    },
  },
  canonical_json: {
    description: "The canonical JSON (machine format — one composed model, byte-stable). The ground for diffing and for external connections",
    schema: { type: "object", properties: FILE_PROP, required: ["file"] },
    // Only indentation differs on the wire. Parsing into an object would
    // reorder numeric-looking asset and level names before the reply.
    run: a => toCanonical(load(str(a.file, "file"))).trimEnd()
      .replace(/^(?:  )+/gm, spaces => spaces.slice(spaces.length / 2)),
  },
  search_documentation: {
    description: "Search installed koyu and muro documentation by keyword, glossary name, identifier or diagnostic code. Use a result id and version with get_documentation. No building file is needed.",
    schema: {
      type: "object",
      properties: {
        query: { type: "string", pattern: "\\S", maxLength: 512 },
        area: { type: "string", enum: documentationAreas, description: "Limit the search to one area. Background essays require why." },
        version: versionField,
      },
      required: ["query"],
    },
    read: a => searchDocumentation({ query: str(a.query, "query"), area: optionalString(a, "area"), version: optionalString(a, "version") }),
  },
  get_documentation: {
    description: "Read an installed section including its children, conditions, examples, source lines and related sections. Use the exact id from search_documentation.",
    schema: {
      type: "object",
      properties: {
        id: { type: "string", pattern: "\\S", maxLength: 512 },
        version: versionField,
        exampleType: { type: "string", enum: exampleTypes, description: "Filter the example index by fence tag. The full section text is retained." },
      },
      required: ["id"],
    },
    read: a => getDocumentation({ id: str(a.id, "id"), version: optionalString(a, "version"), exampleType: optionalString(a, "exampleType") }),
  },
};

function documentationText(result: DocumentationResult): string {
  if (result.status === "version_unavailable")
    return `Documentation version ${result.requested} is unavailable. Installed version: ${result.available}.`;
  if (result.status === "section_unavailable")
    return `Unknown section in ${result.version}. Use an exact id from search_documentation.`;
  if (result.status === "no_results")
    return `No matching documentation in ${result.version}. Try another term or omit area. This does not establish lack of support.`;
  const title = `Documentation version: ${result.version}`;
  if ("results" in result)
    return [title, ...result.results.map(r => `${r.headings.join(" / ")} (${r.id})\n${r.excerpt}`)].join("\n\n");
  return `${title}\n${result.file} L${result.line}–${result.end}\n\n${result.text}`;
}

serveStdio(() => {
  const server = new McpServer({ name: "koyu", version: KOYU_VERSION }, {
    instructions: "Use model_summary for a building, geometry for measured bodies, and details for placements. Use drawings and sheet for a drawing set. Read layers before write_layer and inspect written. A drawing entry checks all pages including edits to its building. Use check as the consistency gatekeeper, validate for assessment, and diff for revisions. For syntax or usage without a building, use search_documentation then get_documentation with the returned id and version.",
  });
  // serveStdio checks the opening revision. Check later claims before dispatching a tool.
  for (const method of ["server/discover", "tools/list", "tools/call"]) {
    server.server.use(method, (request, ctx, next) => {
      const envelope: Json | undefined = ctx.mcpReq.envelope;
      const requested = envelope?.[PROTOCOL_VERSION_META_KEY];
      const active = server.server.getNegotiatedProtocolVersion();
      if (typeof requested === "string" && active && requested !== active)
        throw new UnsupportedProtocolVersionError({ requested, supported: [active] });
      return next(request, ctx);
    });
  }
  for (const [name, tool] of Object.entries(TOOLS)) {
    server.registerTool(name, {
      description: tool.description,
      inputSchema: fromJsonSchema<Json>({ ...tool.schema, additionalProperties: false }),
      ...("read" in tool ? { annotations: { readOnlyHint: true, openWorldHint: false } } : {}),
    }, (args: Json) => {
      if ("read" in tool) {
        const result = tool.read(args);
        return {
          content: [
            { type: "text", text: documentationText(result) },
            { type: "text", text: JSON.stringify(result) },
          ],
          structuredContent: result,
          ...(result.status === "version_unavailable" || result.status === "section_unavailable" ? { isError: true } : {}),
        };
      }
      const warnings: string[] = [];
      const out = tool.run(args, message => warnings.push(message));
      const text = typeof out === "string" ? out : JSON.stringify(out, null, 1);
      const rejected = name === "write_layer" && typeof out === "object" && out !== null &&
        "written" in out && out.written === false;
      return {
        content: [{ type: "text", text }],
        ...(rejected ? { isError: true } : {}),
        ...(warnings.length ? { structuredContent: { warnings } } : {}),
      };
    });
  }
  return server;
});
