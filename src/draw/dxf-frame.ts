import { textBox, type Box } from "./paper.js";
import { esc } from "./sheet.js";

interface Pair { code: number; value: string }
interface Entity { kind: string; data: Pair[] }
type XY = [number,number];

function sections(bytes: Uint8Array) {
  const encoding = /ANSI_932/i.test(new TextDecoder().decode(bytes.subarray(0,8192))) ? "shift_jis" : "utf-8";
  const lines = new TextDecoder(encoding,{fatal:true}).decode(bytes).trimEnd().split(/\r\n|\n|\r/);
  const parts = new Map<string,Pair[]>();
  let current: Pair[] | undefined;
  for (let i=0; i<lines.length; i+=2) {
    const key = lines[i]!.trim(), raw = lines[i+1];
    if (!/^\d+$/.test(key) || raw === undefined) throw new Error(`Invalid text DXF at line ${i+1}`);
    const code = Number(key), value = raw.trim();
    if (code === 999) continue;
    if (code === 0 && value === "SECTION" && !current && lines[i+2]?.trim() === "2") {
      const name = lines[i+3]?.trim();
      if (!name || parts.has(name)) throw new Error("Invalid DXF section");
      current = [];
      parts.set(name,current);
      i+=2;
    } else if (code === 0 && value === "ENDSEC" && current) current = undefined;
    else if (code === 0 && value === "EOF" && !current && i+2 === lines.length) return parts;
    else if (current) current.push({code,value});
    else throw new Error("Invalid DXF section boundary");
  }
  throw new Error("DXF missing EOF");
}

function entities(pairs: Pair[]) {
  const records: Entity[] = [];
  for (const pair of pairs) {
    if (pair.code === 0) records.push({ kind:pair.value, data:[] });
    else if (records.length) records.at(-1)!.data.push(pair);
    else throw new Error("Expected a DXF entity");
  }
  return records;
}

const value = (e:Entity, key:number) => e.data.find(p => p.code === key)?.value;
function num(e:Entity, key:number, fallback?:number) {
  const raw = value(e,key);
  if (raw === undefined && fallback !== undefined) return fallback;
  if (!raw || !Number.isFinite(+raw)) throw new Error(`DXF ${e.kind} requires numeric group ${key}`);
  return Number(raw);
}
function xy(e:Entity, key=10): XY {
  if (num(e,key+20,0) !== 0) throw new Error("DXF frame coordinates must be in the XY plane");
  return [num(e,key),num(e,key+10)];
}

function polyline(e:Entity, records:Entity[], index:number) {
  const points: XY[] = [];
  const flags = num(e,70,0);
  if (flags & ~129) throw new Error("Unsupported DXF polyline flags");
  if (e.kind === "POLYLINE") {
    while (records[index+1]?.kind === "VERTEX") {
      const vertex = records[++index]!;
      if (num(vertex,42,0)) throw new Error("DXF polyline bulges are unsupported");
      points.push(xy(vertex));
    }
    if (records[++index]?.kind !== "SEQEND") throw new Error("Missing DXF SEQEND");
  } else {
    if (e.data.some(p => p.code === 42 && +p.value !== 0)) throw new Error("DXF polyline bulges are unsupported");
    const coords = e.data.filter(p => p.code === 10 || p.code === 20);
    for (let j=0; j<coords.length; j+=2) {
      if (coords[j]?.code !== 10 || coords[j+1]?.code !== 20) throw new Error("Invalid DXF vertex");
      points.push(xy({ kind:e.kind, data:coords.slice(j,j+2) }));
    }
    if (points.length !== num(e,90)) throw new Error("DXF vertex count mismatch");
  }
  if (points.length<2) throw new Error("Missing DXF polyline vertices");
  if (flags & 1) points.push(points[0]!);
  return {points,index};
}

/** Text DXF model space, one unit per paper millimetre, origin at the lower left. */
export function dxfFrame(bytes:Uint8Array, width:number, height:number, labels?:Box[]): string {
  const parts = sections(bytes);
  const header = parts.get("HEADER") ?? [];
  const units = header.findIndex(p => p.code===9 && p.value==="$INSUNITS");
  if (units>=0 && !["0","4"].includes(header[units+1]?.value ?? "")) throw new Error("Expected a millimetre DXF");
  const blocks = new Map<string,{ base:XY; content:Entity[] }>();
  let block: Entity[] | undefined;
  for (const e of entities(parts.get("BLOCKS") ?? [])) {
    if (e.kind === "BLOCK") {
      const name = value(e,2);
      if (!name || block || blocks.has(name)) throw new Error("Invalid DXF block");
      block = [];
      blocks.set(name, {base:xy(e),content:block});
    } else if (e.kind === "ENDBLK") block = undefined;
    else if (block) block.push(e);
    else throw new Error("DXF entity outside block");
  }
  if (block) throw new Error("Unclosed DXF block");
  const out: string[] = [];
  let expanded = 0;
  function render(records:Entity[], stack:string[], transform:(p:XY)=>XY) {
    function at(p: XY): string {
      const [x,y] = transform(p);
      if (!(x>=-1e-6 && x<=width+1e-6 && y>=-1e-6 && y<=height+1e-6))
        throw new Error(`DXF point ${x},${y} outside ${width} × ${height} mm paper`);
      return `${x},${height-y}`;
    }
    for (let i=0; i<records.length; i++) {
      const e = records[i]!;
      if (++expanded>100000 || stack.length>32) throw new Error("DXF block expansion limit");
      if (num(e,67,0) || num(e,38,0) || num(e,210,0) || num(e,220,0) || num(e,230,1)!==1)
        throw new Error("Expected XY model space in DXF frame");
      if (num(e,60,0) === 1) {
        // A classic polyline owns separate VERTEX records up to SEQEND.
        if (e.kind === "POLYLINE") i = polyline(e,records,i).index;
        continue;
      }
      const weight = num(e,370,-1);
      const stroke = weight>0 ? ` stroke-width="${weight/100}"` : "";
      if (e.kind === "LINE") {
        out.push(`<path d="M${at(xy(e))}L${at(xy(e,11))}"${stroke}/>`);
      } else if (e.kind === "LWPOLYLINE" || e.kind === "POLYLINE") {
        const poly = polyline(e,records,i);
        i = poly.index;
        out.push(`<polyline points="${poly.points.map(at).join(" ")}"${stroke}/>`);
      } else if (e.kind === "CIRCLE" || e.kind === "ARC") {
        const [x,y] = xy(e), radius = num(e,40);
        if (radius<=0) throw new Error("Invalid DXF radius");
        const pos = (a:number) => at([x+radius*Math.cos(a*Math.PI/180),y+radius*Math.sin(a*Math.PI/180)]);
        const start = num(e,50,0), sweep = e.kind==="CIRCLE" ? 360 : ((num(e,51)-start)%360+360)%360;
        if (!sweep) throw new Error("Invalid DXF arc");
        for (const a of [0,90,180,270]) if (((a-start)%360+360)%360 <= sweep) pos(a);
        const arc = `A${radius} ${radius} 0 0 0 `;
        out.push(`<path d="M${pos(start)}${arc}${pos(start+sweep/2)}${arc}${pos(start+sweep)}"${stroke}/>`);
      } else if (e.kind === "TEXT") {
        const size = num(e,40), text = value(e,1);
        if (!text || size<=0 || num(e,72,0) || num(e,73,0) || num(e,71,0) || num(e,51,0) || num(e,41,1)!==1)
          throw new Error("Expected simple left-baseline DXF TEXT");
        const [tx,ty] = transform(xy(e));
        labels?.push(textBox(tx,height-ty,text,size*1.35,-num(e,50,0)));
        out.push(`<text transform="translate(${at(xy(e))}) rotate(${-num(e,50,0)})" stroke="none" fill="#162b34" font-size="${size*1.35}">${esc(text)}</text>`);
      } else if (e.kind === "INSERT") {
        const name = value(e,2) ?? "", def = blocks.get(name);
        if (!def || stack.includes(name)) throw new Error(`Unknown or recursive DXF block ${name}`);
        if ([41,42,43,70,71].some(k => num(e,k,1)!==1) || num(e,50,0) || num(e,66,0))
          throw new Error("Expected a single translated DXF block without attributes");
        const [x,y] = xy(e);
        render(def.content,[...stack,name], ([a,b]) => transform([x+a-def.base[0],y+b-def.base[1]]));
      } else throw new Error(`Unsupported DXF entity ${e.kind}`);
    }
  }
  render(entities(parts.get("ENTITIES") ?? []),[],p=>p);
  if (!out.length) throw new Error("No visible DXF frame geometry");
  return `<g data-background="dxf" fill="none" stroke="#162b34" stroke-width=".25">${out.join("\n")}</g>`;
}
