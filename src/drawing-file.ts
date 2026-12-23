import {
  backgroundPage, choices, cropRules, drawingAdditions, drawingVersion, previousDrawingVersion, frameFields, languages, legacyDrawingVersion,
  projectionKind, sharedOptions, titles, viewOptions,
} from "./draw/view-fields.js";
import type { Measurements } from "./draw/drafting.js";
import { readFileSync, realpathSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { check } from "./core/diagnose.js";
import { tokenize } from "./core/parse.js";
import { parseFileWith } from "./file-source.js";
import { deriveBase } from "./core/derive.js";
import { auditDrawings,reviewProjections } from "./drawing-audit.js";
import { toCanonical, type Model } from "./core/model.js";
import type { Language } from "./draw/language.js";
import { printDrawings, type Drawing, type Frame, type Point, type View } from "./draw/print.js";

function point(token: string, positive = false): Point {
  const coords = token.split(",");
  if (coords.length !== 2 || coords.some(c => !/^\d+(?:\.\d+)?$/.test(c) || !Number.isFinite(+c) || (positive && +c===0)))
    throw new Error(`Invalid paper dimensions or position ${token}`);
  return [+coords[0]!, +coords[1]!];
}

function view(tokens: string[], version: string): View {
  const [kind, target, scale, ...args] = tokens;
  const opts = new Map<string,string>();
  const primary = projectionKind(kind ?? "");
  const alias = primary !== kind;
  if (!kind || !Object.hasOwn(viewOptions, primary) || !target || !scale || !/^1\/[1-9]\d*$/.test(scale)
      || !Number.isSafeInteger(+scale.slice(2))) throw new Error("Expected a view, target and 1/N scale");
  for (const arg of args) {
    const sep = arg.indexOf(":"), key = arg.slice(0,sep);
    if ((!sharedOptions.includes(key) && !viewOptions[primary]!.includes(key)) ||
        (alias && key === cropRules.exclude) || sep < 1 || sep === arg.length-1 || opts.has(key))
      throw new Error(`Invalid or repeated ${kind} option ${arg}`);
    opts.set(key, arg.slice(sep+1));
  }
  if (version === previousDrawingVersion) {
    const projection = kind === "stair" ? "stair." + opts.get("view") : kind;
    const added = drawingAdditions[projection]?.find(key => opts.has(key));
    if (added) throw Error(`${projection} option ${added} requires drawing ${drawingVersion}`);
  }
  if(kind==="stair"){
    const projection=opts.get("view");
    if(!projection && opts.has("crop") || projection && !choices.stairView.includes(projection) ||
       opts.has("flight") && !["longitudinal","cross"].includes(projection??"") || (opts.has("details") && !projection) ||
       opts.has("side") && (projection!=="longitudinal" || !choices.stairSide.includes(opts.get("side")!)) ||
       opts.has("step") && (projection!=="cross" || !/^[1-9]\d*$/.test(opts.get("step")!)))
      throw Error("Invalid stair projection or selector");
  }
  if (kind === "schedule" && !choices.schedule.includes(target))
    throw new Error(`Unknown schedule selection ${target}`);
  for (const k of ["columns","rows"]) if (opts.has(k) && !/^[1-9]\d?$/.test(opts.get(k)!))
    throw new Error(`Expected a positive integer below 100 for ${k}`);
  if (opts.has("tags") && !choices.tags.includes(opts.get("tags")!)) throw new Error("Expected tags:typed, all or none");
  if (opts.has("fields") && opts.has("columns")) throw new Error("Use fields for a table or columns for cards");
  if (opts.has("widths") && !opts.has("fields")) throw new Error("Schedule widths require fields");
  if(["index","site"].includes(kind)&&target!=="all") throw Error("Expected "+kind+" all");
  if(["index","parts","finishes"].includes(kind)&&scale!=="1/1") throw Error("Tables require 1/1");
  if(alias && !opts.has(cropRules.require)) throw Error(kind+" requires a crop");
  if(opts.has("face")&&!choices.face.includes(opts.get("face")!)) throw Error("Expected face:N, S, E or W");
  if(opts.has("grid-line") && !choices["grid-line"].includes(opts.get("grid-line")!)) throw Error("Invalid grid line style");
  if(opts.has("hatch") && !choices.hatch.includes(opts.get("hatch")!)) throw Error("Invalid cut hatch");
  if(opts.has("cut-width") && !(Number(opts.get("cut-width"))>0 && Number(opts.get("cut-width"))<=2)) throw Error("Invalid width in mm");
  if (opts.has("align") && !choices.align.includes(opts.get("align")!)) throw Error("Invalid view alignment");
  if (opts.has("dims") && !choices.dims.includes(opts.get("dims")!)) throw Error("Invalid dimension rows");
  if (opts.has("levels") && !choices.levels.includes(opts.get("levels")!)) throw Error("Invalid level selection");
  if (opts.has("crop")) {
    const rect=opts.get("crop")!.split(",").map(Number);
    if(rect.length!==4 || !rect.every(Number.isFinite) || rect[0]!>=rect[2]! || rect[1]!>=rect[3]! ||
        opts.get("crop")!.split(",").some(v=>!v.trim())) throw Error("Expected crop:x1,y1,x2,y2 in model units");
  }
  const coords = opts.get("box")?.split(",");
  if (!coords) return { kind,target,scale:+scale.slice(2),opts };
  if (coords.length !== 4) throw new Error("Expected box:x,y,width,height");
  const [x,y] = point(coords.slice(0,2).join(","));
  const [width,height] = point(coords.slice(2).join(","),true);
  return { kind,target,scale:+scale.slice(2),opts,box:{x,y,width,height} };
}

export interface DrawingSet {
  source:string;
  files:string[];
  language:Language;
  model:Model;
  frames:Map<string,Frame>;
  drawings:Drawing[];
}

type Overlay=(path:string)=>string|undefined;

/** The drawing reader and proposed layer edits recognize the same headers. */
export function headerVersion(tokens: string[]) {
  if (tokens.length !== 2) return;
  const [command, version] = tokens;
  if (command === "drawings" && version === legacyDrawingVersion) return previousDrawingVersion;
  if (command === "drawing" && (version === drawingVersion || version === previousDrawingVersion)) return version;
}

/** Resolve drawing and building imports independently. An overlay never writes to disk. */
export function loadDrawingSet(entry:string, overlay?:Overlay):DrawingSet {
  const info:Record<string,string>={};
  const common:Record<string,string>={};
  const frames = new Map<string, Frame>(), drawings = new Map<string, Drawing>();
  const active = new Set<string>(), done = new Map<string,string>();
  let source: string | undefined, language:Language|undefined;
  function read(file: string, parentVersion?: string) {
    const imported = parentVersion !== undefined;
    const spelled=resolve(file);
    let path:string;
    try { path=realpathSync.native(spelled); }
    catch(e){ if(overlay?.(spelled)==null) throw e; path=spelled; }
    if (active.has(path)) throw new Error(`Circular drawing import ${path}`);
    function checkImport(version: string) {
      if (parentVersion === previousDrawingVersion && version === drawingVersion)
        throw Error(`Importing ${path} requires drawing ${drawingVersion}`);
    }
    const prior = done.get(path);
    if (prior) return checkImport(prior);
    active.add(path);
    const relative = (target: string) => resolve(dirname(path), target);
    let header: string | undefined, frame: Frame | undefined, drawing: Drawing | undefined;
    for (const [i,raw] of (overlay?.(path)??overlay?.(spelled)??readFileSync(path,"utf8")).split(/\r?\n/).entries()) {
      try {
        const tokens = tokenize(raw,i+1);
        if (!tokens.length) continue;
        const [command, a, b, c] = tokens as [string,string,string,string];
        const count = tokens.length;
        if (!header) {
          header = headerVersion(tokens);
          if (!header) throw new Error(`Expected drawing ${previousDrawingVersion} or drawing ${drawingVersion}`);
          checkImport(header);
          continue;
        }
        if (!/^\s/.test(raw)) {
          frame = undefined;
          drawing = undefined;
          if (command === "import" && count === 2) read(relative(a),header);
          else if (command==="info" && titles.includes(a) && count===3 && b) {
            const dest = imported ? common : info;
            if(Object.hasOwn(dest,a)) throw Error("Duplicate info "+a);
            dest[a]=b;
          }
          else if (command==="revision" && !imported && count===4 && !info.revision) {
            Object.assign(info,{revision:a,issued:b,change:c});
          }
          else if (command === "language") {
            if (imported || language || count!==2 || !languages.some(key => key === a))
              throw new Error("Declare language en or ja once in the entry");
            language=a as Language;
          }
          else if (command === "source" && count === 2 && !imported && !source) source = relative(a);
          else if (command === "frame" && count === 3 && !frames.has(a)) {
            frame = { size: point(b,true), lines: [], labels: [] };
            frames.set(a,frame);
          } else if (command === "drawing" && !imported && count === 4 && !drawings.has(a)
              && /^[\p{L}\p{N}][\p{L}\p{N}\p{M}_.-]*$/u.test(a)) {
            drawing = { id:a, frame:b, title:c, views:[], labels:[], info:{} };
            drawings.set(a,drawing);
          } else throw new Error(`Invalid or duplicate declaration ${command} ${a ?? ""}`);
        } else if (drawing && command==="revision" && count===4 && !drawing.info.revision) {
          Object.assign(drawing.info,{revision:a,issued:b,change:c});
        } else if (drawing && (command==="text" || command==="note")) {
          const leader = command==="note";
          const size=Number(tokens.at(-1));
          if (count!==(leader ? 5 : 4) || !a || !(size>0 && Number.isFinite(size)))
            throw new Error("Expected text, paper coordinates and positive size");
          drawing.labels.push({kind:command,value:a,size,at:point(leader?c:b),tip:leader?point(b):undefined});
        } else if (drawing) drawing.views.push(view(tokens,header));
        else if (frame) {
          const [w,h] = frame.size;
          const location = (s: string): Point => {
            const p = point(s);
            if (p[0]>w || p[1]>h) throw new Error(`Position outside paper ${s}`);
            return p;
          };
          if (command === "viewport" && count === 3 && !frame.viewport) {
            const [x,y] = location(a), [width,height] = point(b,true);
            if (x+width>w || y+height>h) throw new Error("Viewport outside paper");
            frame.viewport = {x,y,width,height};
          } else if (command === "background" && !frame.background && (count === 2 || count === 3)) {
            const page = b?.slice(backgroundPage.length + 1);
            if (b && (!b.startsWith(backgroundPage + ":") || !page || !/^[1-9]\d*$/.test(page) || !Number.isSafeInteger(+page)))
              throw new Error("Expected page:<positive integer>");
            frame.background = { file:relative(a), page:page ? +page : undefined };
          } else if (command === "line" && count >= 3) frame.lines.push(tokens.slice(1).map(location));
          else if ((command === "text" || command === "field" || command === "label") && count === 4) {
            if (command !== "text" && !frameFields.includes(a))
              throw new Error(`Unknown title block field ${a}`);
            if (!(+c > 0 && +c <= h)) throw new Error("Invalid text height");
            frame.labels.push({ kind:command, value:a, at:location(b), size:+c });
          } else throw new Error(`Invalid frame row ${command}`);
        } else throw new Error(`Unexpected drawing row ${command}`);
      } catch (err) {
        throw new Error(`${path}:${i+1}: ${(err as Error).message}`);
      }
    }
    if (!header) throw new Error(`${path}: expected drawing ${drawingVersion}`);
    active.delete(path);
    done.set(path,header);
  }
  read(entry);
  if (!source || !drawings.size) throw new Error("A drawing set needs a source and drawings");
  for (const [name,f] of frames) if (!f.viewport) throw new Error(`Missing viewport for ${name}`);
  for (const d of drawings.values()) {
    if (!frames.has(d.frame)) throw new Error(`Unknown frame ${d.frame}`);
    if (!d.views.length) throw new Error(`Missing view for ${d.id}`);
  }
  for(const d of drawings.values()){
    d.info={...common,...info,...d.info};
    for(const v of d.views) {
      const seen=new Set<string>();
      for(const id of v.opts.get("refs")?.split(",")??[]) {
        if(!drawings.has(id) || d.id===id || seen.has(id)) throw Error(d.id+" invalid reference to "+id);
        seen.add(id);
      }
    }
  }
  const model=parseFileWith(source,overlay);
  const {errors}=check(model);
  if(errors.length) throw Error(errors.join("\n"));
  return {source,files:[...done.keys()],language:language??"en",model,frames,drawings:[...drawings.values()]};
}

type Input=DrawingSet|string;
const readSet=(input:Input)=>typeof input==="string" ? loadDrawingSet(input) : input;

export function listDrawings(input:Input) {
  const set=readSet(input);
  return {source:set.source,language:set.language,files:set.files,drawings:set.drawings.map(d=>({
    id:d.id,title:d.title,frame:d.frame,paper:set.frames.get(d.frame)!.size,info:d.info,
    views:d.views.map(({opts,...v})=>({...v,options:Object.fromEntries(opts)})),
  }))};
}

export function renderDrawings(input:Input, selected?:string, onWarning?:(message:string)=>void) {
  const {model,frames,drawings,language}=readSet(input);
  if(selected!==undefined && !drawings.some(d=>d.id===selected)) throw Error("Unknown drawing "+selected);
  return printDrawings(model,frames,drawings,language,{selected,onWarning});
}
export { renderDrawings as drawingFile };

export function checkDrawings(input:Input) {
  const errors:string[]=[], warnings:string[]=[];
  const pages:string[]=[];
  const checks:Record<string,number>={};
  try{
    const {model,frames,drawings,language}=readSet(input);
    const form=deriveBase(model);
    const inspect=reviewProjections(model,form,{errors,warnings,checks});
    const measurements=new Map<View,Measurements>();
    const printed=printDrawings(model,frames,drawings,language,{onWarning:message=>warnings.push(message)},
      form,errors,inspect,measurements);
    pages.push(...printed.keys());
    auditDrawings(model,form,drawings,printed,{errors,warnings,checks},{frames,language,measurements});
  }catch(e){errors.push((e as Error).message);}
  return {ok:!errors.length,errors,warnings,pages,checks};
}

/** Compare resolved settings independently of the bytes of each numbered page. */
export function diffDrawings(before:Input,after:Input) {
  const a=readSet(before),b=readSet(after);
  const signature=(s:DrawingSet)=>new Map(s.drawings.map(d=>[d.id,JSON.stringify(
    [s.language,s.frames.get(d.frame),d],(_,v)=>v instanceof Map ? [...v].sort() : v)]));
  function changed<T>(left:Map<string,T>,right:Map<string,T>) {
    return [...new Set([...left.keys(),...right.keys()])].filter(k=>left.get(k)!==right.get(k));
  }
  const left=renderDrawings(a), right=renderDrawings(b);
  return {buildingChanged:toCanonical(a.model)!==toCanonical(b.model),sourceChanged:a.source!==b.source,
    settings:changed(signature(a),signature(b)),affected:changed(left,right),
    added:[...right.keys()].filter(k=>!left.has(k)),removed:[...left.keys()].filter(k=>!right.has(k))};
}
