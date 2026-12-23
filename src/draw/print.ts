import { choices, projectionKind } from "./view-fields.js";
import { deriveBase, type Form, type FormOpening } from "../core/derive.js";
import { gridRef, namedAxisGeometry, type Edge, type Model } from "../core/model.js";
import { componentSvgFiles } from "./component-files.js";
import { japaneseFont, languageAttributes, wording, type Language } from "./language.js";
import { crosses, inside, overlaps, textBox, textWidth, type Box } from "./paper.js";
import { frameBackground } from "./frame-file.js";
import { detailSheet } from "./detail.js";
import { drawingsForForm, type InspectProjection } from "./prepare.js";
import { referenceCut } from "./section.js";
import { renderPlan, type PlanOptions } from "./plan.js";
import { openingGroups, prepareSchedule, schedulePages } from "./schedule.js";
import { interior,stairDetail } from "./developed.js";
import { horizontal } from "./horizontal.js";
import type { Measurements } from "./drafting.js";
import { indexPages,schedules,tablePageCount } from "./tables.js";
import { calls, links } from "./references.js";
import { esc, subjectAttrs, type DrawingSheet, type DraftOptions } from "./sheet.js";

export type Point = [number, number];
interface Label {
  kind:"text"|"field"|"label"|"note";
  value:string;
  at:Point;
  size:number;
  tip?:Point;
}
export interface Frame {
  size: Point;
  background?: { file: string; page?: number };
  viewport?: Box;
  lines: Point[][];
  labels: Label[];
}
export interface Drawing { info:Record<string,string>; id:string; frame:string; title:string; views:View[]; labels:Label[] }
export interface View { kind:string; target:string; scale:number; box?:Box; opts:Map<string,string> }

export function detailSelection(model: Model, value = "all") {
  if (value === "all" || value === "none") return () => value === "all";
  const names = new Set(value.split(","));
  for (const name of names) {
    const asset = model.assets.get(name);
    if ((!asset || asset.kind === "component") && !model.details?.get(name)?.joint && !model.placements?.some(p=>p.detail===name)) throw new Error(`Unknown opening asset ${name}`);
  }
  return (o: Readonly<FormOpening>) => !!o.asset && names.has(o.asset);
}

export function sectionPosition(model: Model, at: string, look?: string) {
  if (namedAxisGeometry(model,at)) {
    if (look && !["left","right"].includes(look)) throw new Error("A named axis needs left or right");
    return { cut:referenceCut(model,at,look === "right")! };
  }
  const grid = gridRef(model,at);
  if (!grid) throw new Error(`Unknown grid reference ${at}`);
  if (look && !(grid.axis === "X" ? ["E","W"] : ["N","S"]).includes(look))
    throw new Error(`Invalid direction ${look} across ${at}`);
  const cut = referenceCut(model,at,look === "S");
  return cut ? {cut} : { axis:grid.axis, at:grid.coord, look:look as Edge | undefined };
}

// The existing view renderers size labels and margins in SVG units.
export const units = 4;
type Renderer=ReturnType<typeof drawingsForForm> & {
  inspect?:InspectProjection;
  measurements?:Map<View,Measurements>;
  onWarning?:(message:string)=>void;
};
function views(model: Model, form: Form, render: Renderer,
  drawings:Drawing[], view:View, { width, height }: NonNullable<Frame["viewport"]>, language:Language,
  schedule: ReturnType<typeof prepareSchedule> | undefined) {
  const {target,scale:n,opts}=view;
  const kind = projectionKind(view.kind);
  if(kind==="index") return indexPages(drawings,width,height,view,language);
  if(kind==="finishes"||kind==="parts") return schedules(model,form,width,height,view,language);
  const scale = units/n;
  const openingDetails = detailSelection(model,opts.get("details"));
  const names=opts.get("details")?.split(",");
  const jointDetails=(joint:{name:string})=>!names || names[0]==="all" || names.includes(joint.name);
  if (kind === "schedule") {
    const refs=links(view,drawings);
    const ids=refs.map(({id,view:v})=>{
      if(v.kind!=="detail" || !schedule!.batches.flat().some(g=>g.members.some(o=>o.detail===v.target &&
          (!v.opts.has("for") || [o.ref,o.name].includes(v.opts.get("for")))))) throw Error("No scheduled placement for "+id);
      return id;
    });
    const pages=schedulePages(form,width,height-(ids.length?8:0),n,schedule!,openingDetails,language);
    if(!ids.length) return pages;
    const notes=refs.map(({id,view:v})=>v.target+" / "+id).join("     ");
    if(textWidth(notes,3)>width) throw Error("Schedule references exceed paper");
    return pages.map(p=>p+`<text y="${height-2}" font-size="3" data-references="${ids.join(" ")}">${esc(notes)}</text>`);
  }
  const style:DraftOptions & {measure?:Measurements; gridCrop?:string}={
    gridCrop:opts.get("crop"),
    dims:opts.get("dims") as DraftOptions["dims"], levels:opts.get("levels") as DraftOptions["levels"],
    cutWidth:opts.has("cut-width") ? Number(opts.get("cut-width")) : undefined,
    hatch:opts.get("hatch") as DraftOptions["hatch"], gridLine:opts.get("grid-line") as DraftOptions["gridLine"],
  };
  if(render.measurements){
    style.measure={contours:[],axes:[]};
    render.measurements.set(view,style.measure);
  }
  const crop=opts.get("crop")?.split(",").map(Number) as [number,number,number,number]|undefined;
  let sheet: { svg:string; width:number; height:number };
  if(["roof","ceiling","areas","site"].includes(kind)) {
    sheet=horizontal(model,form,kind,target,scale,language,jointDetails);
  } else if(kind==="stair") {
    sheet=stairDetail(form,target,scale,language,opts,style.measure,render.inspect);
  } else if(kind==="interior") {
    sheet=interior(model,form,target,opts.get("face"),scale,language,openingDetails,jointDetails);
  } else if (kind === "plan") {
    sheet = renderPlan(model,form,{ ...style, language, level:target, scale, openingDetails, jointDetails, openingTags:opts.get("tags") as PlanOptions["openingTags"], componentSvgs:componentSvgFiles(model,target) },opts.get("crop"));
  } else if (kind === "section") {
    sheet = render.sectionSheet({ ...style, language, scale, openingDetails, jointDetails,
      atRef:target, ...sectionPosition(model,target,opts.get("look")),
      onWarning(message, clip) {
        if (crop && (clip.right<=crop[0] || clip.top<=crop[1] || clip.left>=crop[2] || clip.bottom>=crop[3])) return;
        render.onWarning?.(message);
      },
    });
  } else if (kind === "elevation") {
    if (!choices.face.includes(target)) throw new Error(`Invalid face ${target}`);
    sheet = render.elevationSheet({ ...style, language, scale, openingDetails, jointDetails, face:target as Edge, frame:opts.get("frame") });
  } else {
    const selected = opts.get("view");
    const view = choices.detailView.find(v => v === selected);
    if (selected !== undefined && !view) throw new Error(`Invalid view ${selected}`);
    sheet = detailSheet(form, {name:target,opening:opts.get("for"),scale,view,language});
  }
  let box={x:0,y:0,width:sheet.width,height:sheet.height};
  if(crop){
    const [l,b,r,t]=crop;
    const [a,,,d,x,y]=(sheet as DrawingSheet).modelToSheet;
    box={x:a*l+x,y:d*t+y,width:(r-l)*a,height:(b-t)*d};
    if(box.x>=sheet.width || box.y>=sheet.height || box.x+box.width<=0 || box.y+box.height<=0)
      throw Error("Crop misses view");
  }
  const annotations=opts.has("refs") ? calls(model,form,view,drawings,sheet as DrawingSheet,box,sectionPosition) : "";
  const w=box.width/units,h=box.height/units;
  if (w>width || h>height)
    throw new Error(`${kind} ${target} at 1/${n} needs ${w.toFixed(2)} × ${h.toFixed(2)} mm in a ${width} × ${height} mm viewport`);
  const dx=(width-w)*(opts.get("align")==="left" ? 0 : opts.get("align")==="right" ? 1 : .5);
  const ink=sheet.svg+annotations;
  const body=!crop ? ink :
    `<svg width="${box.width}" height="${box.height}" viewBox="${box.x} ${box.y} ${box.width} ${box.height}" overflow="hidden">${ink}</svg>`;
  return [`<g transform="translate(${dx} ${(height-h)/2}) scale(${1/units})">${body}</g>`];
}

function titleBlock(f: Frame, fields: Record<string,string>, imported: Box[], drawing:Drawing, language:Language) {
  const occupied = imported.slice();
  const leaders:{x:number,y:number}[][]=[];
  const t = wording(language);
  return [...f.labels,...drawing.labels].map(l => {
    const value = l.kind==="field" ? fields[l.value]! : l.kind==="label" ? t(l.value==="number" ? "SHEET" : l.value.toUpperCase()) : l.value;
    if (!value) return "";
    const [x,y] = l.at;
    const left = l.tip && x<l.tip[0];
    const tx = x + (l.tip ? (left ? -2 : 2) : 0);
    const r = textBox(tx-(left ? textWidth(value,l.size) : 0),y,value,l.size);
    let leader = "";
    if (l.tip) {
      const [u,v]=l.tip;
      const path=[{x:u,y:v},{x,y},{x:left?r.x:r.x+r.width,y}];
      if(occupied.some(b=>crosses(path[0]!,path[1]!,b)||crosses(path[1]!,path[2]!,b)))
        throw Error("Note leader crosses text at "+l.value);
      leaders.push(path);
      if (u>f.size[0] || v>f.size[1] || (x===u && y===v)) throw new Error("Invalid note leader");
      leader=`<circle cx="${u}" cy="${v}" r=".5"/><path d="M${u} ${v} L${x} ${y} H${left ? r.x : r.x+r.width}" stroke="#162b34" stroke-width=".18" fill="none"/>`;
      r.y-=.8;
    }
    if(leaders.slice(0,l.tip?-1:undefined).some(path=>crosses(path[0]!,path[1]!,r)||crosses(path[1]!,path[2]!,r)))
      throw Error("Text crosses a note leader at "+l.value);
    if (!inside(r,...f.size)) throw new Error(`Title text outside paper: ${l.value}`);
    if (occupied.some(b => overlaps(r,b))) throw new Error(`Title text overlap at ${l.value}`);
    for (const line of f.lines) for (let i=1; i<line.length; i++) {
      const [x,y] = line[i-1]!, [u,v] = line[i]!;
      if ((x===u || y===v) && overlaps(r,{x:Math.min(x,u),y:Math.min(y,v),width:Math.abs(x-u),height:Math.abs(y-v)}))
        throw new Error(`Title text crosses a frame line: ${l.value}`);
    }
    occupied.push(r);
    return leader + `<text x="${tx}" y="${l.tip ? y-.8 : y}"${left ? ' text-anchor="end"' : ""} font-size="${l.size}" font-weight="${l.kind==="field" ? 600 : 400}">${esc(value)}</text>`;
  });
}

function scopedIds(svg:string, prefix:string) {
  return svg.replace(/(\sid="|url\(#|(?:xlink:)?href="#)([\w.-]+)/g,
    (_,start,id) => start+prefix+id);
}

function layout(model:Model, form:Form, render:Renderer, drawings:Drawing[], drawing:Drawing, area:Box, language:Language,
  schedules: ReadonlyMap<View,ReturnType<typeof prepareSchedule>>) {
  const multi = drawing.views.length>1;
  const used:Box[] = [];
  const cells = drawing.views.map((view,i) => {
    if (multi && !view.box) throw new Error("Each view on a shared sheet needs a box");
    const box = view.box ?? {x:0,y:0,width:area.width,height:area.height};
    if (!inside(box,area.width,area.height)) throw new Error("View box outside viewport");
    if (used.some(other => overlaps(other,box))) throw new Error("View boxes overlap");
    used.push(box);
    const caption = view.opts.get("caption") ?? (multi ? view.target : "");
    const header = caption ? 8 : 0;
    const label = caption ? `${caption}    /    1/${view.scale}` : "";
    if (textWidth(label,3.4)>box.width || header>=box.height) throw new Error("View caption exceeds its box");
    const pages = views(model,form,render,drawings,view,{...box,height:box.height-header},language,schedules.get(view));
    if (multi && pages.length!==1) throw new Error("A paginated schedule needs its own drawing");
    return pages.map(svg =>
      `<g transform="translate(${area.x+box.x} ${area.y+box.y})" data-scale="${view.scale}" ${subjectAttrs(view.kind,view.target)}>`
      + (caption ? `<text y="4" font-size="3.4" font-weight="600">${esc(label)}</text><g transform="translate(0 ${header})">` : "")
      + (multi ? scopedIds(svg,`view-${i}-`) : svg) + (caption ? "</g>" : "") + "</g>");
  });
  return multi ? [cells.flat().join("\n")] : cells[0]!;
}

const pageNumber = (id:string, index:number, count:number) => count === 1 ? id : id + "-" + (index+1);

// Reserve every output name before --id selection. This needs the group
// counts, but no frame imports or rendering of unselected views.
function prepareSchedules(model:Model, form:Form, drawings:Drawing[],frames:Map<string,Frame>,language:Language,selected?:string) {
  const schedules = new Map<View,ReturnType<typeof prepareSchedule>>();
  const numbers = new Set<string>();
  let groups: ReturnType<typeof openingGroups> | undefined;
  function reserve(id:string) {
    const key = id.normalize().toLowerCase();
    if (numbers.has(key)) throw new Error(`Duplicate output number ${id}`);
    numbers.add(key);
  }
  for (const d of drawings) {
    reserve(d.id);
    // Rendered tables reserve their continuation numbers in printDrawings.
    // With --id, count the unselected tables without loading frame files.
    const first=d.views[0]!;
    if(selected!==undefined && d.id!==selected && d.views.length===1 && ["index","finishes","parts"].includes(first.kind)) {
      const count=tablePageCount(model,form,drawings,first,frames.get(d.frame)!.viewport!,language);
      for(let i=0;i<count && count>1;i++) reserve(pageNumber(d.id,i,count));
    }
    for (const view of d.views) if (view.kind === "schedule") {
      const schedule = prepareSchedule(groups ??= openingGroups(model,form),view.target,view.opts);
      schedules.set(view,schedule);
      const count = schedule.batches.length;
      if (d.views.length === 1 && count > 1) {
        for (let i=0; i<count; i++) reserve(pageNumber(d.id,i,count));
      }
    }
  }
  return schedules;
}

export function printDrawings(model: Model, frames: Map<string,Frame>, drawings: Drawing[], language:Language="en",
    {selected,onWarning}:{selected?:string;onWarning?:(message:string)=>void}={},
    form:Form=deriveBase(model), errors?:string[],inspect?:InspectProjection,measurements?:Map<View,Measurements>) {
  const render = {...drawingsForForm(model,form,inspect),measurements,inspect};
  const schedules = prepareSchedules(model,form,drawings,frames,language,selected);
  const pages = new Map<string,string>();
  const reserved=new Set(drawings.map(d=>d.id.normalize().toLowerCase()));
  const emitted=new Set<string>();
  const backgrounds = new Map<Frame,{svg:string; labels:Box[]}>();
  for (const d of drawings) {
    if (selected !== undefined && d.id !== selected) continue;
    const f = frames.get(d.frame)!;
    const [w,h] = f.size;
    try {
      if (f.background && !backgrounds.has(f)) {
        const labels:Box[]=[];
        const svg=frameBackground(f.background.file,f.background.page,w,h,labels);
        backgrounds.set(f,{svg,labels});
      }
      const background = backgrounds.get(f);
      const warn = (message:string) => onWarning?.(d.id + ": " + message);
      const content = layout(model,form,{...render,onWarning:warn},drawings,d,f.viewport!,language,schedules);
      const scales = new Set(d.views.map(v=>v.scale));
      for (const [index,body] of content.entries()) {
        const id = pageNumber(d.id,index,content.length);
        const key=id.normalize().toLowerCase();
        if((id!==d.id && reserved.has(key)) || emitted.has(key)) throw Error("Duplicate output number "+id);
        emitted.add(key);
        const fields = { number:id, title:d.title, project:model.name ?? "", ...d.info,
          scale:scales.size===1 ? "1/"+d.views[0]!.scale : wording(language)("As shown"), page:`${index+1}/${content.length}` };
        const svg = [
          `<svg xmlns="http://www.w3.org/2000/svg" width="${w}mm" height="${h}mm" viewBox="0 0 ${w} ${h}" font-family="${language==="ja" ? japaneseFont : "Arial, sans-serif"}"${languageAttributes(language)} fill="#162b34" ${subjectAttrs("drawing",id)}>`,
          `<title>${esc(id)} / ${esc(d.title)}</title><rect width="${w}" height="${h}" fill="white"/>`,
          background?.svg ?? "", body,
          ...f.lines.map(line => `<polyline points="${line.join(" ")}" stroke="#162b34" stroke-width=".3" fill="none"/>`),
          ...titleBlock(f,fields,background?.labels ?? [],d,language),
          "</svg>",
        ].join("\n");
        pages.set(id,svg);
      }
    } catch (err) {
      const message=d.id + ": " + (err as Error).message;
      if(!errors) throw Error(message);
      errors.push(message);
    }
  }
  return pages;
}
