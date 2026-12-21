import { crosses, overlaps, textWidth, type Box } from "./paper.js";
import { wording } from "./language.js";
import type { DetailInstance, DetailPoint, DetailShape, FormDetail } from "../core/detail.js";
import type { Form, FormOpening } from "../core/derive.js";
import { esc, Extent, openSheet, r2, sheetPalette, subjectAttrs, type SheetOptions, type SheetPalette } from "./sheet.js";

export interface OpeningDetailOptions {
  jointDetails?: boolean | ((joint: Readonly<NonNullable<Form["joints"]>[number]>) => boolean);
  /** Select authored insertions for this sheet. Omit to show all eligible details. */
  openingDetails?: boolean | ((opening: Readonly<FormOpening>) => boolean);
}

export function sheetJoints(form: Form, { jointDetails }: OpeningDetailOptions) {
  if (jointDetails === false) return [];
  return typeof jointDetails === "function" ? form.joints?.filter(jointDetails) : form.joints;
}

export function sheetInstances(form: Form, { openingDetails }: OpeningDetailOptions, level?: string): DetailInstance[] {
  if (!form.detailInstances || openingDetails === false) return [];
  if (level === undefined && typeof openingDetails !== "function") return form.detailInstances;
  const openings = new Map(form.openings.map(o => [o.ref, o]));
  return form.detailInstances.filter(d => {
    if (!d.insert) return false;
    const opening = openings.get(d.ref)!;
    return (level === undefined || opening.level === level)
      && (typeof openingDetails !== "function" || openingDetails(opening));
  });
}

// The projections share a scale. A large arc can reach past every control point.
// Only the cardinal directions within its sweep contribute extra extrema.
function bounds(shapes: DetailShape[]): Extent {
  const box = new Extent();
  for (const shape of shapes) {
    if (shape.kind === "note" || shape.kind === "dim") {
      const { a, b } = shape;
      box.see(a.x, a.y);
      box.see(b.x, b.y);
      if (shape.kind === "dim") {
        const dx = b.x - a.x, dy = b.y - a.y;
        const t = shape.offset / Math.hypot(dx, dy);
        box.see(a.x - t * dy, a.y + t * dx);
        box.see(b.x - t * dy, b.y + t * dx);
      }
      continue;
    }
    let from = shape.start;
    box.see(from.x, from.y);
    for (const seg of shape.segments) {
      if (seg.kind === "cubic") {
        box.see(seg.c1.x,seg.c1.y);
        box.see(seg.c2.x,seg.c2.y);
      } else if (seg.kind === "arc") {
        const { center: c, radius } = seg;
        const tau = 2 * Math.PI;
        const start = Math.atan2(from.y - c.y, from.x - c.x);
        const angle = (theta: number) => ((theta - start) * (seg.ccw ? 1 : -1) + tau) % tau;
        const sweep = angle(Math.atan2(seg.end.y - c.y, seg.end.x - c.x));
        for (const theta of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
          if (angle(theta) <= sweep) box.see(c.x + radius * Math.cos(theta), c.y + radius * Math.sin(theta));
        }
      }
      from = seg.end;
      box.see(from.x, from.y);
    }
  }
  return box;
}

/** Projection across an oblique wall changes the horizontal radius. Both
 * views use a downward SVG y axis. A mirror reverses the sweep again. */
export function detailPath(shape: Extract<DetailShape, { segments: unknown }>,
  xy: (p: DetailPoint) => string, scale: number, across = 1): string {
  const commands = [`M${xy(shape.start)}`];
  for (const seg of shape.segments) {
    if (seg.kind === "line") commands.push(`L${xy(seg.end)}`);
    else if (seg.kind === "cubic") commands.push(`C${xy(seg.c1)} ${xy(seg.c2)} ${xy(seg.end)}`);
    else {
      const r = seg.radius * scale;
      const sweep = seg.ccw === (across > 0) ? 0 : 1;
      commands.push(`A${r * Math.abs(across)} ${r} 0 ${seg.large ? 1 : 0} ${sweep} ${xy(seg.end)}`);
    }
  }
  if (shape.kind === "part") commands.push("Z");
  return commands.join(" ");
}

function panel(shapes: DetailShape[], box: Extent, scale: number, fills: Map<string, string>, p: SheetPalette) {
  const x = (q: DetailPoint) => (q.x - box.min0) * scale;
  const y = (q: DetailPoint) => (box.max1 - q.y) * scale;
  const xy = (q: DetailPoint) => `${x(q)} ${y(q)}`;
  const paper = new Extent();
  paper.see(0, 0);
  paper.see((box.max0 - box.min0) * scale, (box.max1 - box.min1) * scale);
  const ink: string[] = [], annotations: string[] = [];
  const halo = `paint-order="stroke" stroke="${p.paper}" stroke-width="4" stroke-linejoin="round"`;
  const taken:Box[]=[],lines:[DetailPoint,DetailPoint][]=[];
  function place(b:Box,runs:[DetailPoint,DetailPoint][]) {
    if(taken.some(t=>overlaps(t,b)||runs.some(([p,q])=>crosses(p,q,t))) || lines.some(([p,q])=>crosses(p,q,b))) return false;
    paper.see(b.x,b.y);
    paper.see(b.x+b.width,b.y+b.height);
    lines.push(...runs);
    taken.push(b);
    return true;
  }
  const shifts=[0,...Array.from({length:12},(_,i)=>(i%2===0?1:-1)*Math.ceil((i+1)/2)*20)];
  // Establish dimension lines first. A displaced note still points to the written feature.
  for (const s of [...shapes].sort((a,b)=>Number(a.kind==="note")-Number(b.kind==="note"))) {
    const attrs = subjectAttrs(s.kind, s.id);
    if (s.kind === "note") {
      let left = s.b.x < s.a.x;
      const w=textWidth(s.text,12)+4;
      let edge=0,baseline=0;
      const moved=[0,24,48,72,-1,-25,-49].flatMap(d=>shifts.map(delta=>({d,delta}))).find(({d,delta})=>{
        left=(s.b.x < s.a.x)!==(d<0);
        edge=x(s.b)+(left?-1:1)*(10+Math.abs(d));
        baseline=y(s.b)+delta;
        const elbow={x:x(s.b),y:baseline};
        return place({x:edge+(left?-w-3:3),y:baseline-10,width:w,height:19},
          [[{x:x(s.a),y:y(s.a)},elbow],[elbow,{x:edge,y:baseline}]]);
      });
      if(moved===undefined) throw Error("No clear space for note "+s.id);
      annotations.push(
        `<g ${attrs} data-shift="${moved.delta}" fill="${p.ink}"><circle cx="${x(s.a)}" cy="${y(s.a)}" r="2"/>`,
        `<path d="M${xy(s.a)} L${x(s.b)} ${baseline} H${edge}" stroke="${p.ink}" stroke-width="0.8" fill="none"/>`,
        `<text x="${edge + (left ? -5 : 5)}" y="${baseline + 4}" text-anchor="${left ? "end" : "start"}" ${halo}>${esc(s.text)}</text></g>`,
      );
    } else if (s.kind === "dim") {
      const dx = s.b.x - s.a.x, dy = s.b.y - s.a.y;
      const mm = Math.hypot(dx, dy);
      const length = r2(mm * scale);
      const label = String(Number(mm.toFixed(3)));
      const rotate = dx < 0 || (dx === 0 && dy < 0) ? 180 : 0;
      const c=dx/mm, t=-dy/mm, w=textWidth(label,12)+6;
      const at=(u:number,v:number)=>({x:x(s.a)+u*c-v*t,y:y(s.a)+u*t+v*c});
      let off=0;
      const moved=shifts.find(delta=>{
        off=-s.offset*scale+delta;
        if(s.offset*off>0) return false;
        const centre=at(length/2,off+(rotate?10:-10));
        const width=w*Math.abs(c)+17*Math.abs(t),height=w*Math.abs(t)+17*Math.abs(c);
        return place({x:centre.x-width/2,y:centre.y-height/2,width,height},
          [[at(-5,off),at(length+5,off)]]);
      });
      if(moved===undefined) throw Error("No clear space for dimension "+s.id);
      const end=off+Math.sign(off)*5;
      const start=at(0,end),finish=at(length,end);
      paper.see(start.x,start.y);
      paper.see(finish.x,finish.y);
      annotations.push(
        `<g ${attrs} data-shift="${moved}" transform="translate(${xy(s.a)}) rotate(${Math.atan2(-dy, dx) * 180 / Math.PI})">`,
        `<path d="M0 0 V${end} M${length} 0 V${end} M-5 ${off} H${length + 5}" stroke="${p.label}" stroke-width="0.7" fill="none"/>`,
        `<path d="M-3 ${off + 3} l6 -6 M${length - 3} ${off + 3} l6 -6" stroke="${p.ink}" stroke-width="1.5"/>`,
        `<text transform="translate(${length / 2} ${off}) rotate(${rotate})" y="-5" fill="${p.ink}" text-anchor="middle" ${halo}>${label}</text></g>`,
      );
    } else {
      const part = s.kind === "part";
      const fill = s.view === "elevation" ? (s.material === "glass" ? p.room : p.paper) : fills.get(s.material);
      ink.push(
        `<path ${attrs} data-material="${esc(s.material).replace(/"/g, "&quot;")}" d="${detailPath(s, xy, scale)}"` +
        ` fill="${part ? fill : "none"}" stroke="${p.ink}" stroke-width="${part ? 1.6 : 0.9}">` +
        `<title>${esc(s.id)} · ${esc(s.material)}</title></path>`,
      );
    }
  }
  return {
    view: shapes[0]!.view,
    width: Math.ceil(paper.max0 - paper.min0) + 64,
    height: Math.ceil(paper.max1 - paper.min1) + 88,
    body: `<g transform="translate(${32 - paper.min0} ${56 - paper.min1})">${ink.join("\n")}${annotations.join("\n")}</g>`,
  };
}

type DetailOptions = SheetOptions & { scale?: number; view?: DetailShape["view"] };

/** Resolve the requested local views from one Form. A repeated opening label needs its full reference. */
export function detailSheet(form: Form, { name, opening, ...options }: DetailOptions & { name: string; opening?: string }) {
  const key = name.normalize("NFC");
  const target = opening?.normalize("NFC");
  const hosts = [...form.detailInstances??[], ...form.joints??[]].filter(d=>d.name===key);
  const matches = target ? hosts.filter(d => d.label === target || d.ref === target) : [];
  const detail = target ? (matches.length === 1 ? matches[0] : undefined) : form.details?.find(d => d.name === key);
  if (!detail) {
    if (!hosts.length) throw new RangeError(`No matching detail: ${key}`);
    const choices = (matches.length ? matches : hosts).map(d => d.label ? `${d.label} (${d.ref})` : d.ref);
    throw new RangeError(`Choose one opening for detail ${key}: ${choices.join(", ")}`);
  }
  if (options.view && !detail.shapes.some(s => s.view === options.view)) {
    throw new RangeError(`Detail ${key} has no ${options.view} drawing`);
  }
  return renderDetail(detail, options);
}

/** Draw the local views stored on the derived detail. No extra wall or opening is inferred here. */
function renderDetail(detail: FormDetail | DetailInstance, options: DetailOptions) {
  const p = sheetPalette(options.drawingStyle);
  const views = (["section", "plan", "elevation"] as const)
    .filter(view => !options.view || options.view === view)
    .map(view => detail.shapes.filter(s => s.view === view))
    .filter(shapes => shapes.length)
    .map(shapes => ({ shapes, box: bounds(shapes) }));
  if (!views.length) throw new Error(`No drawing in detail ${detail.name}`);
  const size = Math.max(...views.map(({ box }) => Math.max(box.max0 - box.min0, box.max1 - box.min1)));
  const scale = options.scale ?? 720 / (size || 1);
  const fills = new Map<string, string>();
  const patterns: string[] = [];
  for (const shape of detail.shapes) {
    if (shape.kind !== "part" || fills.has(shape.material)) continue;
    const n = fills.size;
    const step = 5 + 2 * (Math.floor(n / 4) % 3);
    const angle = [45, -45, 0, 90][n % 4];
    fills.set(shape.material, `url(#hatch-${n})`);
    patterns.push(
      `<pattern id="hatch-${n}" width="${step}" height="${step}" patternUnits="userSpaceOnUse" patternTransform="rotate(${angle})">`,
      `<rect width="${step}" height="${step}" fill="${p.room}"/><path d="M1 0 V${step}" stroke="${p.grid}" stroke-width="0.6"/></pattern>`,
    );
  }
  const panels = views.map(({ shapes, box }) => panel(shapes, box, scale, fills, p));
  const rowWidth = panels.reduce((sum, v) => sum + v.width, 0);
  const maxHeight = Math.max(...panels.map(v => v.height));
  const stack = panels.length === 2 && rowWidth > 2 * maxHeight;
  const t = wording(options.language);
  const meta = [];
  if (detail.opening) {
    const { width, sill, head } = detail.opening;
    meta.push(`${t("WIDTH")} ${width}`, `${t("SILL")} ${sill}`, `${t("HEAD")} ${head}`);
  }
  if (detail.ceiling !== undefined) meta.push(`${t("CEILING")} ${detail.ceiling}`);
  meta.push("mm");
  const title = "ref" in detail ? detail.name + " / " + (detail.label ?? detail.ref) : detail.name;
  const titleWidth = 100 + [...title].reduce((w,c)=>w+(c.charCodeAt(0)>127 ? 16 : 14),0)
    + [...meta.join("   ")].reduce((w,c)=>w+(c.charCodeAt(0)>127 ? 12 : 9),0);
  const width = Math.max(440, titleWidth, stack ? Math.max(...panels.map(v => v.width)) : rowWidth);
  const height = 60 + (stack ? panels.reduce((sum, v) => sum + v.height, 0) : maxHeight);
  const out = openSheet(width, height, p,options.language);
  out.push(
    `<defs>${patterns.join("")}</defs>`,
    `<g ${subjectAttrs("detail", detail.name)} font-size="12">`,
    `<text x="46" y="28" font-size="16" font-weight="bold" fill="${p.ink}">${esc(title)}</text>`,
    `<text x="${width - 18}" y="27" text-anchor="end" fill="${p.label}">${meta.join("&#160;&#160;&#160;")}</text>`,
    `<path d="M14 45 H${width - 14}" stroke="${p.ink}"/>`,
  );
  let x = stack ? 0 : (width - rowWidth) / 2, y = 46;
  for (const v of panels) {
    const left = stack ? (width - v.width) / 2 : x;
    const top = stack ? y : y + (maxHeight - v.height) / 2;
    out.push(
      `<g data-view="${v.view}" transform="translate(${left} ${top})">`,
      `<text x="${v.width / 2}" y="24" text-anchor="middle" fill="${p.label}" font-size="11" letter-spacing="2">${t(v.view.toUpperCase())}</text>`,
      v.body, "</g>",
    );
    if (stack) y += v.height;
    else x += v.width;
  }
  out.push("</g></svg>");
  return { svg: out.join("\n"), width, height };
}

export function svgDetail(detail: FormDetail | DetailInstance, options: DetailOptions = {}): string {
  return renderDetail(detail, options).svg;
}
