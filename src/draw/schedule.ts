import { scheduleFields } from "./view-fields.js";
import { textWidth } from "./paper.js";
import { wording, type Language } from "./language.js";
import { strokeExtent, type DetailShape } from "../core/detail.js";
import type { Form, FormOpening } from "../core/derive.js";
import { canonicalBoundaryOrder, canonicalOpeningOrder, type Model } from "../core/model.js";
import { detailPath } from "./detail.js";
import { esc, subjectAttrs } from "./sheet.js";

type Stroke = Extract<DetailShape, { segments: unknown }>;
interface Group {
  code: string;
  sample: FormOpening;
  values: Record<string,string>;
  members: FormOpening[];
  sill: number;
  front: Stroke[];
  origin: number;
}

/** Keep exceptions even when this particular drawing hides the front paths. */
export function openingGroups(model: Model, form: Form, source=canonicalBoundaryOrder(model).map(canonicalOpeningOrder)): Group[] {
  const groups = new Map<string, Group>();
  const details = new Map(form.detailInstances?.map(d => [d.ref, d]));
  for (const placed of form.openings) {
    const { attrs, hinge, swing, ref } = source[placed.boundary]![placed.index]!;
    // Earlier Forms omit the asset. Recover the written type by canonical
    // opening index, keeping this placement's resolved dimensions.
    const o = ref && !placed.asset ? { ...placed, asset:ref } : placed;
    const d = details.get(o.ref);
    const front = d?.shapes.filter((s): s is Stroke => s.view === "elevation" && "segments" in s) ?? [];
    const origin = d?.elevationOrigin ?? 0;
    const sill = o.z0 - (model.levels[o.level ?? ""]?.z ?? 0);
    const metadata=Object.keys(attrs).filter(k=>k.includes(".")).sort().map(k=>[k,String(attrs[k])]);
    const key = JSON.stringify([o.kind, o.asset, o.w, o.z1 - o.z0, sill, o.style, o.panels,
      hinge, swing, attrs.spec, attrs.fire, metadata, o.detail, origin, front]);
    const group:Group = groups.get(key) ?? {
      code:"", sample:o, members:[], front, origin, sill,
      values:{...Object.fromEntries(metadata),spec:String(attrs.spec ?? ""),fire:String(attrs.fire ?? ""),hinge:hinge ?? "",swing:swing ?? ""}
    };
    group.members.push(o);
    groups.set(key, group);
  }
  const code = ({sample: o}: Group) => [o.kind, o.asset ?? "~", o.detail, o.name].join("/");
  const ordered = [...groups.values()].sort((a, b) => code(a) < code(b) ? -1 : code(a) > code(b) ? 1 : 0);
  const used = new Set(model.assets.keys()), counts = new Map<string,number>();
  let untyped = 0;
  for (const g of ordered) {
    const type = g.sample.asset;
    if (type) {
      let i = (counts.get(type) ?? 0) + 1;
      while (i>1 && used.has(type+"."+i)) i++;
      g.code = i===1 ? type : type+"."+i;
      counts.set(type,i);
    } else {
      do { g.code = "U"+String(++untyped).padStart(2,"0"); } while (used.has(g.code));
    }
    used.add(g.code);
  }
  return ordered;
}

const ink = "#162b34", muted = "#43616a";
function text(x: number, y: number, value: string, size: number, max: number,
  anchor = "start", bold = false, color = ink) {
  const fit = textWidth(value,size) > max
    ? ` textLength="${max}" lengthAdjust="spacingAndGlyphs"` : "";
  return `<text xml:space="preserve" x="${x}" y="${y}" font-size="${size}" text-anchor="${anchor}" fill="${color}"${fit} font-weight="${bold ? 600 : 400}">${esc(value)}</text>`;
}

function dimension(length: number, label: string): string {
  return `<path d="M0 0v-7 M${length} 0v-7 M-1 -5H${length+1} M-1 -4l2 -2 M${length-1} -4l2 -2" stroke="${muted}" stroke-width=".18" fill="none"/>`
    + text(length/2, -6.3, label, 2.9, Math.max(11,length), "middle");
}

function groupStart(group:Group, authored:boolean) {
  const code = esc(group.code).replace(/"/g,"&quot;");
  let svg = `<g data-code="${code}" data-count="${group.members.length}" data-front="${authored ? "authored" : "outline"}">`;
  for (const m of group.members) svg += `<g ${subjectAttrs("opening", m.ref)}><title>${esc([m.name,m.a,m.b].filter(Boolean).join(" / "))}</title></g>`;
  return svg;
}

function frontSvg(group:Group, front:Stroke[], n:number, x:number, y:number, w:number, top:number, base:number) {
  const {sample:o,origin,sill} = group;
  const width=o.w/n, height=(o.z1-o.z0)/n;
  const px = (a: number) => x + (a-origin)/n, py = (b: number) => y - (b-sill)/n;
  function overflow():never { throw new Error(`Schedule entry ${group.code} exceeds its cell at 1/${n}`); }
  if (x<1 || x+width>w-1 || y-height<top+1 || y>base-1) overflow();
  let svg = "";
  if (front.length) {
    for (const s of front) {
      const [l,r] = strokeExtent(s,"x"), [b,t] = strokeExtent(s,"y");
      if (px(l) < 1 || px(r) > w-1 || py(t) < top+1 || py(b) > base-1) overflow();
      const path = detailPath(s, p => `${px(p.x)} ${py(p.y)}`, 1/n);
      const symbol = s.material === "symbol";
      const fill = s.kind === "line" ? "none" : s.material === "glass" ? "#eff5f7" : "#fafafa";
      svg += `<path ${subjectAttrs(s.kind,s.id)} d="${path}" stroke="${symbol ? muted : ink}" stroke-width="${symbol ? .2 : .32}" fill="${fill}"/>`;
    }
  } else {
    svg += `<rect x="${x}" y="${y-height}" width="${width}" height="${height}" stroke="${ink}" stroke-width=".32" fill="none" data-role="opening-outline"/>`;
    if (o.style === "curtain-wall" && o.panels) for (let i=1; i<o.panels; i++)
      svg += `<path d="M${x+width*i/o.panels} ${y}v-${height}" stroke="${ink}" stroke-width=".18"/>`;
  }
  return svg;
}

function totals(members:FormOpening[], levels:string[]) {
  const counts = levels.map(l => [l, members.filter(m => (m.level ?? "-") === l).length] as const)
    .filter(([,v]) => v).map(([l,v]) => l+" × "+v).join("    ");
  const thicknesses = [...new Set(members.map(m => m.t))].sort((a,b) => a-b).join(" / ");
  return {counts,thicknesses};
}

function card(group: Group, w: number, h: number, n: number, show: boolean, levels: string[], t:ReturnType<typeof wording>): string {
  const { sample: o, members, sill, values } = group;
  const spec = [values.spec, values.fire && `${t("FIRE")} ${values.fire}`, values.hinge && `${t("HINGE")} ${t(values.hinge)}`,
    values.swing && `${t("SWING")} ${t(values.swing)}`].filter(Boolean).join(" / ");
  const front = show ? group.front : [];
  const width = o.w/n, height = (o.z1-o.z0)/n;
  const top = 13, step = Math.min(12, h/12);
  const base = h - step*5;
  const x = (w-width)/2 + 4, y = top + (base-top+height)/2 + 4;
  function overflow(): never { throw new Error(`Schedule entry ${o.asset ?? o.ref} exceeds its cell at 1/${n}`); }
  if (w < 60 || step < 6 || x < 12 || y-height < top+11 || y > base-3) overflow();
  const code = group.code;
  const name = members.length === 1 && o.name ? " / " + o.name : "";
  let svg = groupStart(group,front.length>0);
  svg += `<rect width="${w}" height="${top}" fill="#e5edef"/>`
    + text(3.5, 8.6, code + name, 4.8, w-27, "start", true)
    + text(w-3.5, 8.4, "× " + members.length, 4.1, 17, "end", true)
    + `<g transform="translate(${x} ${y-height})">${dimension(width,String(o.w))}</g>`
    + `<g transform="translate(${x} ${y}) rotate(-90)">${dimension(height,String(o.z1-o.z0))}</g>`;
  svg += frontSvg(group,front,n,x,y,w,top,base);
  const {counts,thicknesses}=totals(members,levels);
  const rows = [
    [o.kind.toUpperCase(), [o.style && t(o.style), o.panels && `${o.panels} ${t("panels")}`, spec].filter(Boolean).join(" / ") || "—"],
    ["FRONT", front.length ? o.detail! : t("Opening outline")],
    ["SILL / HEAD", `${sill} / ${sill+o.z1-o.z0}`],
    ["WALL", thicknesses],
    ["LEVELS", counts],
  ] as const;
  for (const [i, [k,v]] of rows.entries()) {
    const a = base + step*i, b = a + step/2 + 1;
    svg += `<path d="M0 ${a}h${w}" stroke="${muted}" stroke-width="${i===0?.24:.12}"/>`
      + text(3,b,t(k),2.5,19,"start",false,muted) + text(w-3,b,v,3,w-27,"end",i===1);
  }
  return svg + `<rect width="${w}" height="${h}" fill="none" stroke="${ink}" stroke-width=".22"/></g>`;
}

export function prepareSchedule(all: Group[], selection: string, opts: ReadonlyMap<string,string>) {
  const columns = Number(opts.get("columns") ?? (opts.has("fields") ? 1 : 3));
  const rows = Number(opts.get("rows") ?? 1);
  const groups = all.filter(({ sample: o }) => selection === "all" ||
    (selection === "typed" ? !!o.asset : selection === "untyped" ? !o.asset : o.kind === selection));
  const batches = [];
  for (let i=0; i<groups.length; i+=columns*rows) batches.push(groups.slice(i,i+columns*rows));
  return { selection, opts, columns, rows, batches, total:groups.reduce((sum,g) => sum + g.members.length,0) };
}

/** Paper millimetres. Pagination never alters the selected scale. */
export function schedulePages(form: Form, width: number, height: number, n: number,
  schedule:ReturnType<typeof prepareSchedule>, show: (o: FormOpening) => boolean, language:Language): string[] {
  const t = wording(language);
  const { selection, opts, columns, rows, batches, total } = schedule;
  if (!batches.length) throw new Error(`No openings for schedule ${selection}`);
  const levels = [...form.levels.map(l => l.name), "-"];
  const table = opts.has("fields") ? tableLayout(opts,width,height,rows,levels,n,show,t) : undefined;
  const w = width/columns, h = (height-12)/rows;
  const pages = [];
  for (const batch of batches) {
    const shown = batch.reduce((sum,g) => sum + g.members.length,0);
    let svg = text(0,6,`${t("OPENING SCHEDULE")}    /    ${t(selection.toUpperCase())}`,3.4,width/2,"start",true)
      + text(width,6,`${shown} ${t("ON SHEET")}    /    ${total} ${t("SELECTED")}    /    mm`,3,width/2,"end",false,muted);
    if (table) svg += table(batch);
    else for (const [j,g] of batch.entries()) {
      svg += `<g transform="translate(${j%columns*w} ${12+Math.floor(j/columns)*h})">`
        + card(g,w,h,n,show(g.sample),levels,t) + "</g>";
    }
    pages.push(svg);
  }
  return pages;
}

function tableLayout(opts:ReadonlyMap<string,string>, width:number, height:number, rows:number,
  levels:string[], n:number, show:(o:FormOpening)=>boolean, t:ReturnType<typeof wording>) {
  const keys = opts.get("fields")!.split(",");
  if (keys.some(k=>!scheduleFields.includes(k) && !/^[\w-]+\.[\w.-]+$/.test(k)) || new Set(keys).size!==keys.length)
    throw new Error("Unknown or repeated schedule field");
  const widths = opts.get("widths")?.split(",").map(Number) ?? keys.map(()=>width/keys.length);
  const h = (height-22)/rows;
  if (h<7 || widths.length!==keys.length || widths.some(v=>!(v>=12)) ||
      widths.reduce((a,b)=>a+b,0)>width+1e-6) throw new Error("Invalid schedule column widths or row height");
  return (batch:Group[]) => {
    let svg = "", x = 0;
    const data = batch.map(g => {
      const {sample:o, members,sill} = g;
      const {counts,thicknesses}=totals(members,levels);
      const values:Record<string,string|number|undefined> = {
        rooms:[...new Set(members.flatMap(m=>[m.a,m.b]))].join(", "),
        placements:members.map(m=>m.ref).join(", "),
        ...g.values, code:g.code, type:o.asset, name:[...new Set(members.map(m=>m.name).filter(Boolean))].join(", "),
        kind:t(o.kind), hinge:t(g.values.hinge!), swing:t(g.values.swing!), qty:members.length, width:o.w, height:o.z1-o.z0, sill, head:sill+o.z1-o.z0,
        style:o.style && t(o.style), panels:o.panels, detail:o.detail, wall:thicknesses, levels:counts,
      };
      return values;
    });
    for (const [i,k] of keys.entries()) {
      const w=widths[i]!;
      svg += `<rect x="${x}" y="12" width="${w}" height="10" fill="#e5edef"/>`
        + text(x+w/2,18.5,t(k.toUpperCase()),2.8,w-3,"middle",true);
      x+=w;
    }
    for (const [j,g] of batch.entries()) {
      const o=g.sample, y=22+j*h;
      const front=keys.includes("front") && show(o) ? g.front : [];
      svg += groupStart(g,front.length>0);
      x=0;
      for (const [i,k] of keys.entries()) {
        const w=widths[i]!;
        svg += `<rect x="${x}" y="${y}" width="${w}" height="${h}" stroke="${muted}" stroke-width=".15" fill="none"/>`;
        if (k==="front") {
          svg += `<g transform="translate(${x} ${y})">`
            +frontSvg(g,front,n,(w-o.w/n)/2,(h+(o.z1-o.z0)/n)/2,w,0,h)+"</g>";
        } else svg += text(x+w/2,y+h/2+1,String(data[j]![k] ?? "") || "—",k==="code"?3.5:3,w-3,"middle",k==="code");
        x+=w;
      }
      svg+="</g>";
    }
    return svg;
  };
}
