import { signedArea, overlaps } from "./poly.js";
import { polygonSelfIntersection, SourceError, type Model, type Pt } from "./model.js";
import { arc, readChain, type Step } from "./chain.js";
import { projectParts, type Sweep } from "./detail-projection.js";
import { CUT_HEIGHT } from "./run-spec.js";
import { EPS } from "./tolerance.js";

import { partCells, projectStroke } from "./placements.js";
import { readFields, type JointScope } from "./row-fields.js";
import { readable, writable, replaceable, type JointField, type JointTarget } from "./joint-fields.js";
export type { JointField, JointTarget } from "./joint-fields.js";

export function jointScope(detail: FormDetail, scope: JointScope | undefined, fail: (reason: string) => never): JointScope {
  const has = (view: string) => detail.shapes.some(s => s.view === view);
  if (scope === "local" && (detail.windows?.length || detail.decisions))
    fail("A local detail cannot replace a cut or bind a dimension");
  if ((scope === "plan" || scope === "section") && !has(scope)) fail("has no " + scope + " projection");
  return scope ?? (has("section") ? (has("plan") ? "both" : "section") : "plan");
}

export const openingProjection = {
  version: "2.1.0", dimensions: ["w","h","sill"],
  reads: ["host.width","host.height","host.sill","host.head"],
  extension: ["local","start..end"], defaults: {section:"width",plan:"height"},
  placement: { source: "section", anchors: ["left","right","sill","head"], extent: "local" },
} as const;

export const standaloneDetail = {version: openingProjection.version, requires: "part", host: false} as const;

type View = "plan" | "section" | "elevation";
export type DetailPoint = Pt;
export type DetailSegment = Exclude<Step<Pt>, { kind: "arc" }> | ReturnType<typeof arc>;
export type DetailShape = { view: View; id: string } & (
  | { kind: "part" | "line"; material: string; start: Pt; segments: DetailSegment[] }
  | { kind: "dim"; a: Pt; b: Pt; offset: number }
  | { kind: "note"; a: Pt; b: Pt; text: string }
);
interface Bindings {
  decisions?: Partial<Record<JointField,number>>;
  opening?: { width: number; sill: number; head: number };
  ceiling?: number;
}
export interface DetailHost {
  input?: {width?: number; height:number; sill:number; head:number};
  cut?: number;
  values?: Partial<Record<JointField,number>>;
  /** A decision sets a level-relative height even when this profile starts at the host surface. */
  datumOffset?: number;
  thickness: number;
  ceiling?: number;
  scope: "opening" | "both";
}

export interface DetailInstance extends FormDetail {
  source?:string;
  ref: string;
  boundaryRef: string;
  room: string;
  label?: string;
  host: DetailHost;
  insert?: "left" | "right";
}

export interface FormDetail extends Bindings {
  sweeps?: Sweep[];
  windows?: {target:JointTarget;view:"plan"|"section";a:Pt;b:Pt}[];
  matches?: Partial<Record<JointField,number>>;
  /** Explicit target seams remove host geometry only. The complete detail remains visible. */
  targets?: Partial<Record<"plan" | "section", true>>;
  /** Left opening station in the local elevation. The vertical datum is the host floor. */
  elevationOrigin?: number;
  joins?: Partial<Record<"floor" | "ceiling", [Pt, Pt]>>;
  wall?: [Pt, Pt];
  planSeams?: [Pt, Pt, Pt, Pt];
  planOrigin?: number;
  replace?: [Pt, Pt, Pt, Pt];
  name: string;
  points: { view: View; id: string; at: Pt }[];
  shapes: DetailShape[];
}

/** Keep authored expressions and their order. Moving a point preserves its dependants. */
export interface DetailDecl {
  projectOpenings?: true;
  readsOpening?: true;
  joint?:true;
  uses?:Map<string,DetailDecl>;
  path: string;
  line: number;
  file?: string;
  rows: { tokens: string[]; line: number }[];
  bindings: Bindings;
  needsHost?: boolean;
  mixed?: boolean;
}

export function declareDetail(model: Model, args: string[], line: number, file?: string): DetailDecl {
  const path = args[0];
  const joint=args.length===2 && args[1]==="joint";
  if ((!joint && args.length !== 1) || !path || !/^[\p{L}_][\p{L}\p{M}\p{Nd}_]*$/u.test(path)) throw new SourceError(line, "Expected detail <identifier>");
  if (model.details?.has(path)) throw new SourceError(line, "Duplicate detail: " + path);
  const decl:DetailDecl = { path, line, file, rows: [], bindings: {}, ...(joint ? {joint:true} : {}) };
  (model.details ??= new Map()).set(path, decl);
  return decl;
}

type Stroke = Extract<DetailShape, { segments: unknown }>;

// A component seen along two axes shares its transverse extent. Include internal
// extrema of curved edges, but never treat a Bezier handle as a point on the path.
export function strokeExtent(s: Stroke, k: "x" | "y"): [number, number] {
  let a = s.start[k],
    lo = a,
    hi = a;
  const see = (x: number) => {
    lo = Math.min(lo, x);
    hi = Math.max(hi, x);
  };
  let from = s.start;
  for (const seg of s.segments) {
    const d = seg.end[k];
    see(d);
    if (seg.kind === "arc") {
      if (Number.isNaN(seg.radius)) return [NaN, NaN];
      const c = seg.center;
      const angle = (p: Pt) => Math.atan2(p.y - c.y, p.x - c.x);
      const turn = (t: number) => ((t - angle(from)) * (seg.ccw ? 1 : -1) + 2 * Math.PI) % (2 * Math.PI);
      const max = k === "x" ? 0 : Math.PI / 2;
      for (const t of [max, max - Math.PI])
        if (turn(t) <= turn(angle(seg.end))) see(c[k] + (t === max ? seg.radius : -seg.radius));
    } else if (seg.kind === "cubic") {
      const b = seg.c1[k],
        c = seg.c2[k],
        A = d - 3 * c + 3 * b - a,
        B = 2 * (a - 2 * b + c),
        C = b - a;
      const delta = Math.sqrt(B * B - 4 * A * C);
      for (const t of Math.abs(A) < 1e-10 ? [-C / B] : [(-B + delta) / (2 * A), (-B - delta) / (2 * A)])
        if (t > 0 && t < 1) see(a * (1 - t) ** 3 + 3 * b * (1 - t) ** 2 * t + 3 * c * (1 - t) * t * t + d * t ** 3);
    }
    from = seg.end;
    a = d;
  }
  return [lo, hi];
}

const sharedAxes = [
  ["plan", "y", "section", "x", "transverse"],
  ["plan", "x", "elevation", "x", "width"],
  ["section", "y", "elevation", "y", "height"],
] as const;

const identifier = /^[a-zA-Z_][a-zA-Z_0-9]*$/;

function openingPoints(fields: string[], line: number): [string, string, string, string] {
  const invalid = (): never => {
    throw new SourceError(line, "Expected bind opening width:Right.x-Left.x bottom:Sill.y top:Head.y");
  };
  const {width, bottom, top} = readFields("bind opening", fields, invalid);
  const [right, left] = width.split(".x-");
  return [left!.slice(0, -2), right!, bottom.slice(0, -2), top.slice(0, -2)];
}

// Reflect the source coordinate first, then rotate about its local origin.
// Keep quarter turns exact so a shared vertex remains a usable seam.
type Edge = typeof openingProjection.placement.anchors[number];
function placeProfile(part: Stroke, view: View, angle: number, mirror: "x"|"y"|undefined, at: Pt, fail: (msg:string)=>never): Stroke {
  const radians = angle*Math.PI/180;
  const cos = angle%90===0 ? Math.round(Math.cos(radians)) : Math.cos(radians);
  const sin = angle%90===0 ? Math.round(Math.sin(radians)) : Math.sin(radians);
  const reflected = !!mirror;
  function move(p: Pt): Pt {
    const dx = mirror==="x" ? -p.x : p.x, dy = mirror==="y" ? -p.y : p.y;
    const x = at.x + (cos*dx - sin*dy);
    const y = at.y + (sin*dx + cos*dy);
    if (Math.abs(x) === Infinity || Math.abs(y) === Infinity) fail("Non-finite profile position");
    return {x,y};
  }
  return {...part,view,start:move(part.start),
    segments:part.segments.map(s => {
      const end = move(s.end);
      if (s.kind === "arc") return {...s,end,via:move(s.via),center:move(s.center),ccw:reflected ? !s.ccw : s.ccw};
      if (s.kind === "cubic") return {...s,end,c1:move(s.c1),c2:move(s.c2)};
      return {...s,end};
    })};
}

// The definition pass resolves exported dimensions before placement. An unknown
// host ordinate propagates only inside this pass. A drawing always requires
// concrete coordinates, and none of these placeholders enter Model or Form.
type Import = { part: string } | { length:string } | { vertex: string; view: View; axis: "x"|"y" };
function evaluate(decl: DetailDecl, host?: DetailHost, selected?: Import):{
  result:FormDetail; needsHost:boolean; readsOpening:boolean; value?:number;
} {
  let needsHost = false,
    readsOpening = false,
    ceilingGroup = false,
    readsCeiling = false;
  const ranges = new Map<string,[number,number] | "local">();
  const pendingMarks: Array<{mark: () => void; index:number}> = [];
  const ceilingPoints = new Set<string>();
  const edgeKey = (a: string, b: string) => (a < b ? a + "|" + b : b + "|" + a);
  const values = new Map<string, number>();
  const points = new Map<string, { view: View; at: Pt }>();
  const pointViews = new Map<string,View>();
  const ids = new Set<string>();
  const vertices = new Set<string>();
  const views = new Map<string, Stroke>();
  const onPart = new Set<string>();
  const partEdges = new Set<string>();
  const origin = new Map<string, string>();
  let block: { id: string; material: string; projected: boolean; line: number } | undefined;
  const joinRows = new Map<string, number>();
  const seams: DetailDecl["rows"] = [];
  const anchors = new Map<string, number>();
  const result: FormDetail = { name: decl.path, points: [], shapes: [] };
  let frontBinding = false, openingOrigin = 0;
  let openingAnchors: ReturnType<typeof openingPoints> | undefined;
  let line = decl.line;
  function fail(reason: string): never {
    throw new SourceError(line, reason, decl.file);
  }
  function define(id: string) {
    if (id === "arc" || id === "cubic" || id === "host" || !identifier.test(id) || ids.has(id))
      fail("Invalid or duplicate detail identifier: " + id);
    ids.add(id);
  }
  // The definition already checked all rows and forward references. On
  // another host, resolve coordinates only when the selected part uses
  // them. Even two vertices of a guide can read different host fields.
  const deferred = new Map<string, () => number>();
  function defer(id: string, read: () => number) {
    const source = line, group = ceilingGroup;
    deferred.set(id, () => {
      const caller = line, current = ceilingGroup;
      line = source;
      ceilingGroup = group;
      const n = read();
      line = caller;
      ceilingGroup = current;
      values.set(id,n);
      return n;
    });
  }
  function ordinate(token: string, view: View, axis: "x"|"y"): number {
    if (token.includes(",")) return number(token.split(",")[axis === "x" ? 0 : 1]!);
    const id = (token.includes(".") ? view + ":" : "") + token + "." + axis;
    const n = values.get(id) ?? deferred.get(id)?.();
    if (n != null) return n;
    const [alias,index] = token.split(".");
    const use = decl.rows.find(r => r.tokens[0] === "use" && r.tokens[1] === alias);
    if (!use || !index) fail("Unknown " + view + " point: " + token);
    const shared = evaluate(decl.uses!.get(use.tokens[2]!)!, host,
      {vertex:use.tokens[3]+"."+index, view, axis});
    needsHost ||= shared.needsHost;
    readsOpening ||= shared.readsOpening;
    values.set(id, shared.value!);
    return shared.value!;
  }
  function named(id: string, view: View): Pt {
    if (selected) return {x:ordinate(id,view,"x"),y:ordinate(id,view,"y")};
    const point = points.get(id.includes(".") ? view + ":" + id : id);
    if (!point || point.view !== view) fail("Unknown " + view + " point: " + id);
    return point.at;
  }
  function number(expr: string): number {
    // Lengths are signed sums of decimal literals, parameters and point ordinates.
    const term = /([+-]?)(\d+(?:\.\d+)?|[a-zA-Z_]\w*(?:\.\w+)?)/y;
    let value = 0,
      pos = 0;
    while (pos < expr.length) {
      const match = term.exec(expr);
      if (!match || (pos && !match[1])) fail("Invalid detail expression: " + expr);
      const token = match[2]!;
      let n = /^\d/.test(token) ? Number(token) : values.get(token) ?? deferred.get(token)?.();
      if (decl.projectOpenings && openingProjection.reads.some(field=>field===token)) {
        needsHost = true;
        readsOpening = true;
        const key = token.slice(5) as keyof NonNullable<DetailHost["input"]>;
        n = host ? host.input?.[key] : NaN;
        if (n === undefined) fail("Missing opening input " + token);
      } else if ((decl.joint || (selected && host?.values)) && token.startsWith("host.")) {
        const key=token.slice(5) as JointField;
        if(!readable.has(key)) fail("Unknown host dimension "+key);
        needsHost=true;
        // The receiver supplies the dimensions. An opening provides wall
        // faces. A stair has a width but no wall thickness.
        n = !host ? NaN : host.values ? host.values[key] :
          key === "t" ? host.thickness : key === "half" ? host.thickness / 2 :
          key === "ceiling" ? host.ceiling : undefined;
        if(n==null) fail("Missing host dimension "+key);
      } else if (token === "host.half" || token === "host.t" || token === "host.ceiling") {
        needsHost = true;
        if (token === "host.ceiling") readsCeiling = true;
        if (token === "host.ceiling" && !ceilingGroup) fail("Read host.ceiling in group ceiling");
        n = !host
          ? NaN
          : token === "host.ceiling"
            ? host.ceiling
            : token === "host.t"
              ? host.thickness
              : host.thickness / 2;
        if (n === undefined) fail("The host has no ceiling");
      }
      if (n === undefined) fail("Unknown detail length: " + token);
      if (Math.abs(n) === Infinity) fail("Non-finite detail length");
      value += match[1] === "-" ? -n : n;
      pos = term.lastIndex;
    }
    if (!pos || (!Number.isFinite(value) && (host || !Number.isNaN(value)))) fail("Invalid detail length: " + expr);
    return value;
  }
  function point(token: string, view: View): Pt {
    if (!token.includes(",")) return named(token, view);
    const xy = token.split(",");
    if (xy.length !== 2) fail("Expected a coordinate pair: " + token);
    return { x: number(xy[0]!), y: number(xy[1]!) };
  }

  const key = (view: View, token: string) => origin.get(view + ":" + token) ?? token;
  const finishBlock = () => {
    if (block && !block.projected) throw new SourceError(block.line, "A part requires a projection", decl.file);
    block = undefined;
  };
  let lastProfile: string | undefined;
  for (const row of decl.rows) {
    line = row.line;
    if (row.tokens[0] === "extend") {
      if (selected) continue;
      const range = row.tokens[1];
      if (!decl.projectOpenings || !lastProfile || ceilingGroup || row.tokens.length !== 2 || !range)
        fail("Expected extend after an opening profile");
      if (range === "local") ranges.set(lastProfile,"local");
      else {
        const pair = range.split("..");
        if (pair.length !== 2) fail("Expected extend start..end or extend local");
        const a = number(pair[0]!), b = number(pair[1]!);
        if (a >= b) fail("An extent must increase");
        ranges.set(lastProfile,[a,b]);
      }
      finishBlock();
      lastProfile = undefined;
      continue;
    }
    lastProfile = undefined;
    let [op, ...args] = row.tokens;
    const projection =
      block &&
      (op === "plan" || op === "section" || op === "elevation") &&
      !["part", "line", "point", "dim", "note", "replace"].includes(args[0]!)
        ? block
        : undefined;
    if (projection) {
      if (views.has(op + ":" + projection.id)) fail("Duplicate " + op + " projection of " + projection.id);
      projection.projected = true;
      args = ["part", projection.id, projection.material, ...args];
    } else finishBlock();
    if (op === "bind" && args[0] === "opening" && !decl.joint)
      openingAnchors = openingPoints(args.slice(1), line);
    if ((op === "section" || op === "plan" || op === "elevation") && args[0] === "point")
      pointViews.set(args[1]!,op);
    if (selected) {
      const wanted = "part" in selected ? selected.part : undefined;
      if (op === "let") {
        defer(args[0]!, () => number(args[1]!));
        continue;
      }
      if (op === "group") ceilingGroup = true;
      if (op === "plan" || op === "section" || op === "elevation") {
        const [kind,id,,...chain] = args;
        const view = op;
        if (kind === "point" || kind === "line" || (kind === "part" && id !== wanted)) {
          const path = kind === "point" ? undefined : readChain(chain, line, t => t);
          const tokens = path ? [path.start,...path.steps.map(s => s.end)] : [args[2]!];
          tokens.forEach((token,i) => {
            const name = path ? view + ":" + id + ".p" + (i+1) : id;
            for (const axis of ["x","y"] as const)
              defer(name + "." + axis, () => ordinate(token,view,axis));
          });
          continue;
        }
        if (kind !== "part") continue;
      } else if (op !== "part" && op !== "use") continue;
    }
    if(op==="use"){
      const [alias,source,id]=args;
      const definition=source && decl.uses?.get(source);
      if(!definition || !alias || !id) fail("Expected use <id> <earlier detail> <part or length>");
      const {at,angle,mirror} = readFields("detail.use", args.slice(3), fail);
      define(alias);
      if (!at && (angle !== undefined || mirror)) fail("A placement angle or mirror requires at");
      const view = at ? pointViews.get(at) : undefined;
      if (at) {
        if (!view) fail("Unknown placement anchor: " + at);
        if (ceilingGroup && view!=="section") fail("Only section marks belong to group ceiling");
        if (definition.joint || definition.needsHost || definition.bindings.opening || definition.bindings.ceiling !== undefined)
          fail("use at requires a standalone detail in muro " + openingProjection.version + ": " + source);
      }
      // Import only an explicitly declared scalar. A point coordinate or
      // a placement-dependent expression cannot become an implicit input.
      if (definition.rows.some(r => r.tokens[0] === "let" && r.tokens[1] === id)) {
        if (at) fail("use at requires a section part, not a length");
        const length = () => {
          const value = evaluate(definition, undefined, {length:id}).value;
          if (value === undefined || !Number.isFinite(value)) fail("A shared length cannot read its host");
          return value;
        };
        if (selected) defer(alias,length);
        else values.set(alias,length());
        continue;
      }
      const wanted = !selected || ("part" in selected && alias === selected.part);
      if (!wanted && !at) continue;
      const shared = evaluate(definition, at ? undefined : host, {part:id});
      needsHost ||= shared.needsHost;
      readsOpening ||= shared.readsOpening;
      let parts = shared.result.shapes.filter((s):s is Stroke=>s.id===id && s.kind==="part");
      if(!parts.length) fail("No shared part "+source+"."+id);
      if (view && at) {
        const profile = parts.find(p => p.view === openingProjection.placement.source);
        if (!profile) fail("Missing section part " + source + "." + id);
        // The old opening shorthand supplies defaults only without an explicit transform.
        const edge: Edge | undefined = angle === undefined && !mirror && view!=="elevation" && openingAnchors
          ? openingProjection.placement.anchors[openingAnchors.indexOf(at)] : undefined;
        const turn = angle !== undefined ? Number(angle)%360 : edge==="left" || edge==="right" ? 90 : 0;
        const flip = mirror ?? (edge==="left" || edge==="head" ? "y" : undefined);
        if (!wanted) {
          // Another selected part may refer to just one ordinate of this placement.
          const local = placeProfile(profile,view,turn,flip,{x:0,y:0},fail);
          [local.start,...local.segments.map(s=>s.end)].forEach((p,i) => {
            for (const axis of ["x","y"] as const)
              defer(view+":"+alias+".p"+(i+1)+"."+axis, () => ordinate(at,view,axis)+p[axis]);
          });
          continue;
        }
        parts = [placeProfile(profile,view,turn,flip,named(at,view),fail)];
        ranges.set(alias,openingProjection.placement.extent);
      }
      for (const item of parts) {
        result.shapes.push({...item,id:alias});
        const pts=[item.start,...item.segments.map(p=>p.end)];
        pts.forEach((at,i)=>{
          const name=alias+".p"+(i+1);
          points.set(item.view+":"+name,{view:item.view,at});
          onPart.add(item.view+":"+name);
          if(item.segments[i]?.kind==="line" || i===pts.length-1)
            partEdges.add(item.view+":"+edgeKey(name,alias+".p"+((i+1)%pts.length+1)));
        });
      }
      continue;
    }
    if(decl.joint && (op==="bind" || op==="match")){
      const [key,value]=args as [JointField,string];
      const fields=op==="bind" ? result.decisions??={} : result.matches??={};
      if(args.length!==2 || !readable.has(key) || fields[key]!=null)
        fail("Expected one "+op+" <dimension> <expression>");
      if(op==="bind" && !writable.has(key))
        fail("Read-only joint dimension "+key);
      const n=number(value);
      if(op==="bind" && !Number.isFinite(n)) fail("A decision cannot read its host");
      fields[key]=n;
      needsHost=true;
      if(host) {
        let actual=host.values?.[key];
        if(op==="bind" && actual!=null && (key==="floor" || key==="ceiling" || key==="roof"))
          actual+=host.datumOffset??0;
        if(actual==null) fail("Missing host dimension "+key);
        if(Math.abs(actual-n)>EPS) fail("Host "+key+" is "+actual+" mm, expected "+n+" mm");
      }
      continue;
    }
    if(decl.joint && (op==="section" || op==="plan") && args[0]==="replace"){
      const target=args[1] as JointTarget;
      if(args.length!==4 || !replaceable(target, op))
        fail("Expected replace <target> <corner> <opposite>");
      const a=point(args[2]!,op), b=point(args[3]!,op);
      if(a.x===b.x || a.y===b.y) fail("A replacement needs positive area");
      (result.windows??=[]).push({target,view:op,a,b});
      continue;
    }
    if (op === "part") {
      if (args.length !== 2) fail("Expected part <id> <material> followed by plan, section or elevation");
      define(args[0]!);
      block = { id: args[0]!, material: args[1]!, projected: false, line };
      continue;
    }
    if ((op === "section" || op === "plan") && args[0] === "replace") {
      const target = args[1];
      if (target === "wall") {
        (result.targets ??= {})[op] = true;
        args.splice(1, 1);
      } else if (target === "floor" || target === "ceiling") {
        if (op !== "section" || args.length !== 4 || result.joins?.[target] || (target === "ceiling") !== ceilingGroup)
          fail("Expected a single section replace " + target + " <start> <end> in its group");
        const pts = [args[2]!, args[3]!].map((t) => {
          const p = named(t, "section");
          if (!onPart.has("section:" + t)) fail("Join must reference a drawn part vertex: " + t);
          return p;
        });
        (result.joins ??= {})[target] = [pts[0]!, pts[1]!];
        joinRows.set(target, line);
        continue;
      }
      if (op === "section") {
        op = "replace";
        args.shift();
      }
    }
    if (op === "group") {
      if (
        ceilingGroup ||
        args.length !== 1 ||
        args[0] !== "ceiling" ||
        !result.opening ||
        result.ceiling !== undefined
      ) {
        fail("Use one final group ceiling after the opening and before its ceiling binding");
      }
      if (host?.scope === "opening") break;
      ceilingGroup = true;
    } else if (op === "match") {
      if (args.shift() !== "wall.faces") fail("Expected match wall.faces");
      if (ceilingGroup || args.length !== 2 || result.wall)
        fail("Expected match wall.faces <negative-face> <positive-face>");
      result.wall = [named(args[0]!, "plan"), named(args[1]!, "plan")];
      for (const name of args) if (!name.includes(".")) anchors.set(name, line);
    } else if (op === "plan" && args[0] === "replace") {
      if (ceilingGroup || args.length !== 5 || result.planSeams)
        fail("Expected plan replace <start-negative> <start-positive> <end-negative> <end-positive>");
      result.planSeams = [
        named(args[1]!, "plan"),
        named(args[2]!, "plan"),
        named(args[3]!, "plan"),
        named(args[4]!, "plan"),
      ];
      for (const id of args.slice(1)) if (!id.includes(".")) anchors.set(id, line);
    } else if (op === "replace") {
      seams.push(row);
      const next = args.map((id) => named(id, "section"));
      if (args.length !== 4 || (ceilingGroup && !result.targets?.section))
        fail("Expected replace <lower-left> <lower-right> <upper-left> <upper-right>");
      if (result.replace) {
        if (
          !ceilingGroup ||
          !row.tokens.includes("wall") ||
          next.slice(0, 2).some((p, i) => p !== result.replace![i + 2])
        )
          fail("A wall continuation must start on the previous upper edge");
        result.replace = [result.replace[0], result.replace[1], next[2]!, next[3]!];
      } else result.replace = [next[0]!, next[1]!, next[2]!, next[3]!];
      for (const name of args) if (!name.includes(".")) anchors.set(name, line);
    } else if (op === "let") {
      if (args.length !== 2) fail("Expected let <name> <length>");
      define(args[0]!);
      values.set(args[0]!, number(args[1]!));
    } else if (op === "bind" && args[0] === "opening") {
      if (result.opening) fail("Duplicate opening binding");
      const [left, right, bottom, top] = openingAnchors!;
      frontBinding = [left, right, bottom, top].every(id => points.get(id!)?.view === "elevation");
      const widthView = frontBinding ? "elevation" : "plan";
      const heightView = frontBinding ? "elevation" : "section";
      openingOrigin = named(left!, widthView).x;
      const width = named(right!, widthView).x - openingOrigin;
      const sill = named(bottom!, heightView).y,
        head = named(top!, heightView).y;
      const unresolved = [width, sill, head].some(Number.isNaN);
      if (unresolved && !(decl.projectOpenings && readsOpening && !host))
        fail("An opening dimension cannot depend on its own host");
      if (!unresolved && !(width > 0 && head > sill && Number.isFinite(width) && Number.isFinite(head - sill))) {
        fail("Opening width and height must be positive and finite");
      }
      for (const name of [left, right, bottom, top]) anchors.set(name, line);
      result.opening = { width, sill, head };
    } else if (op === "bind" && args[0] === "ceiling") {
      const invalid = () => fail("Expected bind ceiling height:Point.y");
      const id = readFields("bind ceiling", args.slice(1), invalid).height.slice(0, -2);
      if (result.ceiling !== undefined) invalid();
      if (ceilingGroup && !ceilingPoints.has(id)) fail("Declare the ceiling point inside its group");
      anchors.set(id, line);
      result.ceiling = named(id, "section").y;
      if (Number.isNaN(result.ceiling)) fail("A ceiling detail cannot depend on its host ceiling");
      if (result.ceiling <= 0) fail("Ceiling height must be positive");
    } else {
      if (ceilingGroup && op !== "section") fail("Only section marks belong to group ceiling");
      if (op !== "plan" && op !== "section" && op !== "elevation") fail("Unknown detail instruction: " + op);
      const [kind, id, ...rest] = args;
      if (!id) fail("Expected a detail instruction and identifier");
      if (!projection) define(id);
      const at = (token: string) => point(token, op);
      if (kind === "point" && rest.length === 1) {
        const p = at(rest[0]!);
        points.set(id, { view: op, at: p });
        if (ceilingGroup) ceilingPoints.add(id);
        values.set(id + ".x", p.x);
        values.set(id + ".y", p.y);
        result.points.push({ view: op, id, at: p });
      } else if ((kind === "note" || kind === "dim") && rest.length === 3) {
        // Read input expressions now, even when the wall or a generated
        // vertex is unavailable. Only named endpoints need the projection.
        const markLine = line;
        const endpoint = (token:string) => {
          const literal = token.includes(",") ? at(token) : undefined;
          return () => literal ?? at(token);
        };
        const start = endpoint(rest[0]!), end = endpoint(rest[1]!);
        const content = kind === "note"
          ? rest[2]!.replace(/\{([^{}]+)\}/g,(_,v:string)=>String(Number(number(v).toFixed(4))))
          : number(rest[2]!);
        const mark = () => {
          line = markLine;
          const a = start(), b = end();
          if (a.x === b.x && a.y === b.y) fail("Coincident dimension or leader endpoints");
          result.shapes.push(typeof content === "string"
            ? { view: op, kind: "note", id, a, b, text: content }
            : { view: op, kind: "dim", id, a, b, offset: content });
        };
        if (decl.projectOpenings && result.opening && !ceilingGroup) pendingMarks.push({mark, index:result.shapes.length});
        else mark();
      } else if ((kind === "part" || kind === "line") && rest.length >= 3) {
        const vertex = (token: string) => {
          if (points.has(token)) vertices.add(token);
          return at(token);
        };
        const path = readChain(rest.slice(1), line, (token) => token);
        const start = vertex(path.start);
        const segments: DetailSegment[] = [];
        const register = (token: string, p: Pt, index: number) => {
          const alias = id + ".p" + index;
          points.set(op + ":" + alias, { view: op as View, at: p });
          if (kind === "part") {
            onPart.add(op + ":" + alias);
            if (points.has(token)) onPart.add(op + ":" + token);
          }
          const node = points.has(token) ? token : alias;
          origin.set(op + ":" + alias, node);
          return node;
        };
        const first = register(path.start, start, 1);
        let last = first,
          index = 1;
        let prev = start;
        for (const step of path.steps) {
          const end = vertex(step.end);
          const next = register(step.end, end, ++index);
          if (step.kind === "arc") {
            const via = at(step.via);
            // Preserve segment and vertex numbers in the declaration pass.
            // The host determines the circle and its extent at placement.
            const pending = [prev, via, end].some((p) => Number.isNaN(p.x) || Number.isNaN(p.y));
            segments.push(pending
              ? { kind: "arc", via, end, center: { x: NaN, y: NaN }, radius: NaN, large: false, ccw: false }
              : arc(prev, via, end, line, decl.file));
          } else if (step.kind === "cubic") {
            segments.push({ kind: "cubic", c1: at(step.c1), c2: at(step.c2), end });
          } else {
            if (end.x === prev.x && end.y === prev.y) fail("Zero-length line in " + id);
            if (kind === "part") partEdges.add(op + ":" + edgeKey(last, next));
            segments.push({ kind: "line", end });
          }
          prev = end;
          last = next;
        }
        if (kind === "part") partEdges.add(op + ":" + edgeKey(last, first));
        if (kind === "part" && path.steps.length === 1 && path.steps[0]!.kind === "line")
          fail("A single line cannot enclose a part");
        if (kind === "part" && path.steps.every((s) => s.kind === "line")) {
          const ring = [start, ...segments.map((s) => s.end)];
          if (
            ring.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y)) &&
            (Math.abs(signedArea(ring)) < 1e-8 || polygonSelfIntersection(ring, 1e-6))
          )
            fail("A part requires a simple, nonzero ring: " + id);
        }
        const shape: Stroke = { view: op, kind, id, start, material: rest[0]!, segments };
        views.set(op + ":" + id, shape);
        for (const [firstView, firstAxis, secondView, secondAxis, extent] of sharedAxes) {
          if (op !== firstView && op !== secondView) continue;
          const first = views.get(firstView + ":" + id), second = views.get(secondView + ":" + id);
          if (!first || !second) continue;
          const a = strokeExtent(first, firstAxis), b = strokeExtent(second, secondAxis);
          if ([...a, ...b].every(Number.isFinite) && a.some((v, i) => Math.abs(v - b[i]!) > EPS))
            fail(`Part ${id} has different ${extent} extents in ${firstView} and ${secondView} (${a.join("..")} and ${b.join("..")} mm)`);
        }
        result.shapes.push(shape);
        if (kind === "part" && op === "elevation" && projection &&
          (views.has("plan:"+id) || views.has("section:"+id))) lastProfile = id;
        if (kind === "part" && op !== "elevation") {
          lastProfile = projection ? id : undefined;
          if (ceilingGroup || !projection) ranges.set(id,"local");
        }
      } else fail("Invalid " + op + " detail instruction: " + args.join(" "));
    }
  }
  finishBlock();
  if (selected) {
    const value = "vertex" in selected ? ordinate(selected.vertex,selected.view,selected.axis) :
      "length" in selected ? number(selected.length) : undefined;
    return {result,needsHost,readsOpening,value};
  }
  if(decl.joint && host) {
    const conflicts=partConflicts(result,fail);
    if(conflicts.length) fail(conflicts[0]!);
  }
  if(decl.joint) {
    if(!result.shapes.some(s=>"segments" in s) || result.opening || result.ceiling!==undefined || result.replace)
      fail("A joint requires a drawn path and joint dimensions");
    for(const w of result.windows??[]) {
      if(!result.shapes.some(s=>s.view===w.view && s.kind==="part")) fail("No replacement part in "+w.view);
    }
    return {result,needsHost:true,readsOpening};
  }
  if (decl.projectOpenings && (!result.opening || frontBinding) && decl.rows.some(r=>r.tokens[0]==="extend")) fail("An extent requires an opening");
  if (decl.projectOpenings && result.opening && !frontBinding) {
    if (host || !needsHost) {
      const source = result.shapes;
      const {sill, head} = result.opening;
      const intersects = (z:number) => z >= sill && z < head;
      // A plan outside this opening omits the insertion. Its local drawing
      // still needs a section through the opening for vertex references.
      const cut = host?.cut ?? CUT_HEIGHT;
      const localCut = intersects(cut) ? cut : intersects(CUT_HEIGHT) ? CUT_HEIGHT : (sill+head)/2;
      const finish = projectParts(result,openingOrigin,localCut,ranges,strokeExtent,fail);
      const repeats = new Set<string>();
      for (const p of result.shapes) if (p.kind === "part") {
        const key = p.view + ":" + p.id;
        if (repeats.has(key)) {
          for (let i=1; i<=4; i++) points.delete(key+".p"+i);
          continue;
        }
        repeats.add(key);
        [p.start,...p.segments.map(s=>s.end)].forEach((at,i)=>
          points.set(key+".p"+(i+1),{view:p.view,at}));
      }
      // Preserve declaration order even when a mark needs a generated vertex.
      for (const {mark,index} of pendingMarks) {
        mark();
        const shape = result.shapes.pop()!;
        const next = source[index];
        const position = next ? result.shapes.findIndex(s=>s.id===next.id) : result.shapes.length;
        result.shapes.splice(position,0,shape);
      }
      finish();
    }
  } else for (const {mark} of pendingMarks) mark();
  if (frontBinding && (result.replace || result.planSeams || result.wall || result.ceiling !== undefined))
    fail("Wall and ceiling connections need plan and section opening anchors");
  const standalone = decl.projectOpenings && !result.opening && result.ceiling === undefined &&
    result.shapes.some(s => s.kind === standaloneDetail.requires);
  if (result.shapes.some(s => s.view === "elevation") || result.points.some(p => p.view === "elevation")) {
    if (!result.opening && !standalone) fail("An elevation requires an opening or a standalone part");
    if (!result.shapes.some(s => s.view === "elevation" && "segments" in s)) fail("Missing path in detail elevation");
    if (result.opening) result.elevationOrigin = openingOrigin;
  }
  const seamEdge = (v: View, a: string, b: string) => partEdges.has(v + ":" + edgeKey(key(v, a), key(v, b)));
  for (const [id, source] of anchors) {
    if (!vertices.has(id))
      throw new SourceError(source, "Detail anchor must occur on a part or line: " + id, decl.file);
  }
  if (result.planSeams) {
    const row = decl.rows.find((r) => r.tokens[0] === "plan" && r.tokens[1] === "replace")!;
    line = row.line;
    const [a, b, c, d] = row.tokens.slice(-4);
    if (!seamEdge("plan", a!, b!) || !seamEdge("plan", c!, d!))
      fail("Plan seams must be straight edges of drawn parts");
    const bind = decl.rows.find((r) => r.tokens[0] === "bind" && r.tokens[1] === "opening");
    if (!bind) fail("Plan replacement requires an opening");
    result.planOrigin = named(openingPoints(bind.tokens.slice(2), bind.line)[0], "plan").x;
  }
  for (const seam of seams) {
    line = seam.line;
    const [a, b, c, d] = seam.tokens.slice(-4);
    if (!seamEdge("section", a!, b!) || !seamEdge("section", c!, d!))
      fail("Both replacement seams must be straight edges of drawn parts");
    if (host && seam.tokens[2] === "wall") {
      const [p, q, u, v] = seam.tokens.slice(-4).map((t) => named(t, "section"));
      for (const [l, r] of [
        [p!, q!],
        [u!, v!],
      ] as const) {
        if (Math.abs(l.x + host.thickness / 2) > EPS || Math.abs(r.x - host.thickness / 2) > EPS || l.y !== r.y)
          fail("A wall seam must span the host faces at the same height");
      }
      if (p!.y >= u!.y) fail("Wall seams must advance upward");
    }
  }
  line = decl.line;
  if (readsCeiling && result.ceiling === undefined) result.ceiling = host?.ceiling ?? NaN;
  for (const [target, n] of joinRows) {
    line = n;
    if (!result.targets?.section) fail("A slab join requires section replace wall");
    const [a, b] = result.joins![target as "floor" | "ceiling"]!;
    const z = target === "floor" ? 0 : result.ceiling;
    if (z == null || Math.abs(a.y - z) > EPS || Math.abs(b.y - z) > EPS || Math.abs(b.x - a.x) <= EPS)
      fail("The " + target + " connection must span two distinct vertices at its finish height");
  }
  line = decl.line;
  if (ceilingGroup && result.ceiling === undefined) fail("A ceiling group needs a ceiling point");
  if ((needsHost || result.wall || result.replace) && !result.opening) fail("A host or wall requires an opening");
  if (!result.opening && result.ceiling === undefined && !standalone)
    fail(decl.projectOpenings ? "A standalone detail requires a part" : "A detail must declare an opening or a ceiling");
  // Every binding anchor above must occur on a path in its own view.
  return { result, needsHost, readsOpening };
}

export function resolveDetail(decl: DetailDecl, host?: DetailHost): FormDetail {
  if (!host && decl.needsHost) throw new SourceError(decl.line, "Select a host for " + decl.path, decl.file);
  return evaluate(decl, host).result;
}

/** Retain only scalar bindings on the source model. Drawing geometry belongs to Form. */
export function finishDetail(decl: DetailDecl, model?:Model): void {
  for(const {tokens,line} of decl.rows) if(tokens[0]==="use"){
    if(tokens.length>4 && model?.version!==openingProjection.version)
      throw new SourceError(line,"use at requires muro " + openingProjection.version,decl.file);
    const other=model?.details?.get(tokens[2]!);
    if(!other || other===decl) throw new SourceError(line,"Use a previously defined part or length",decl.file);
    (decl.uses??=new Map()).set(other.path,other);
  }
  const {
    result: { opening, ceiling, decisions },
    needsHost, readsOpening,
  } = evaluate(decl);
  if (readsOpening) decl.readsOpening = true;
  // Opening inputs are unknown on the declaration. Only publish a complete
  // interval here. Each placement resolves its own dimensions.
  const fixed = opening && Object.values(opening).every(Number.isFinite) ? opening : undefined;
  decl.bindings = { opening:fixed, ...(decisions?{decisions}:{}), ceiling: Number.isNaN(ceiling) ? undefined : ceiling };
  if (needsHost) decl.needsHost = true;
  if (opening && ceiling !== undefined) decl.mixed = true;
}

/** Check declared correspondences in local millimetres, before projection. */
export function resolveInstance(decl: DetailDecl, host: DetailHost, pitch: number, insert: boolean): FormDetail {
  function conflict(message: string, instruction?: string): never {
    const source = decl.rows.find((row) =>
      row.tokens[0] === "bind" ? row.tokens[1] === instruction : row.tokens[0] === instruction,
    );
    throw new SourceError(source?.line ?? decl.line, message, decl.file);
  }
  if (host.scope === "both" && !decl.mixed) conflict("scope:both requires a ceiling binding");
  if (host.scope === "opening" && decl.mixed && !decl.rows.some((r) => r.tokens[0] === "group")) {
    conflict("Put the ceiling marks and binding in group ceiling before excluding them");
  }
  const d = resolveDetail(decl, host);
  const same = (a: number, b: number) => Math.abs(a - b) <= EPS;
  if (host.scope === "both") {
    if (host.ceiling === undefined) conflict("The room has no ceiling");
    if (!same(d.ceiling!, host.ceiling!)) {
      conflict(
        `Ceiling ${d.ceiling} mm disagrees with room ceiling ${host.ceiling} mm (difference ${Math.abs(d.ceiling! - host.ceiling!)} mm)`,
        "ceiling",
      );
    }
  }
  const half = host.thickness / 2;
  if (d.wall) {
    const [a, b] = d.wall;
    if (!same(a.y, -half) || !same(b.y, half) || !same(a.x, b.x)) {
      conflict(
        `Plan wall faces at (${a.x},${a.y}) and (${b.x},${b.y}) span ${b.y - a.y} mm. Expected opposite faces at ±${half} mm on the same station (wall ${host.thickness} mm)`,
        "match",
      );
    }
  }
  if (d.planSeams) {
    const [a, b, c, e] = d.planSeams;
    for (const [p, q] of [
      [a, b],
      [c, e],
    ] as const)
      if (!same(p.x, q.x) || !same(p.y, -half) || !same(q.y, half))
        conflict("Each plan seam must span opposite wall faces at one station");
    if (a.x > d.planOrigin! || c.x < d.planOrigin! + d.opening!.width) conflict("Plan seams must enclose both jambs");
  }
  if (insert && !d.replace && !d.planSeams) conflict("insert needs two seams declared with replace");
  if (d.replace) {
    const [a, b, c, e] = d.replace;
    for (const [left, right] of [
      [a, b],
      [c, e],
    ] as const) {
      if (!same(left.x, -half) || !same(right.x, half) || left.y !== right.y) {
        conflict(
          `Section seam (${left.x},${left.y}) to (${right.x},${right.y}) must meet both wall faces at ±${half} mm at the same height`,
          "replace",
        );
      }
    }
    const opening = decl.rows.find((r) => r.tokens[0] === "bind" && r.tokens[1] === "opening")!;
    for (const name of openingPoints(opening.tokens.slice(2), opening.line).slice(2)) {
      const x = d.points.find((p) => p.id === name)!.at.x;
      if (Math.abs(x) > half + EPS) conflict(`Section anchor ${name} at ${x} mm lies outside ±${half} mm`, "opening");
    }
    const { sill, head } = d.opening!;
    if (a.y < 0 || a.y > sill || c.y < head || c.y > pitch) {
      conflict(`Seams ${a.y}..${c.y} must enclose opening ${sill}..${head} within wall 0..${pitch} mm`, "replace");
    }
  }
  return d;
}


/** In legacy openings two projected parts may represent different depths.
 * A joint section specifies material in the cut itself. */
export function partConflicts(result:FormDetail, fail:(msg:string)=>never=msg=>{throw Error(msg)}) {
  const conflicts:string[]=[];
  const parts=result.shapes.filter((s):s is Stroke=>s.kind==="part");
  const cells=parts.map(s=>{
    const curved=s.segments.some(v=>v.kind!=="line");
    const ring=curved ? projectStroke(s,p=>p).points : [s.start,...s.segments.map(v=>v.end)];
    return {s,pieces:partCells(s.id,ring,fail)};
  });
  for(const [i,a] of cells.entries()) for(const b of cells.slice(0,i)) {
    if(a.s.view===b.s.view && overlaps(a.pieces,b.pieces))
      conflicts.push("Intersecting parts "+a.s.id+" and "+b.s.id+" in "+a.s.view);
  }
  return conflicts;
}
