import { SourceError, type Space } from "./model.js";
import { readAttachment, readFields, type Fields } from "./row-fields.js";

type Flight = { kind:"flight"; name:string; path:string; width:number|{riser:number;mm:number}[]; risers:number };
type Landing = { kind:"landing"; name:string; path:string; z?:string };
export type StairAttachment = Fields<"stair.attach"> & {
  label: string; detail: string; line: number;
};
export type StairBuild = Fields<"construction">;
export type StairSpec = {
  parts:((Flight|Landing)&{line:number})[];
  build?:StairBuild;
  buildLine?:number;
  attachments:StairAttachment[];
};

export function stairRow(space:Space,head:string,args:string[],line:number) {
  const fail=(msg:string):never=>{throw new SourceError(line,msg+" at "+space.path,space.file);};
  if(space.attrs.stair==null) fail(head+" requires a stair");
  const spec:StairSpec=space.stair??={parts:[],attachments:[]};
  if (head === "attach") {
    const { label, detail, fields } = readAttachment("stair.attach", args, line, fail);
    const { at, on, side, scope } = fields;
    if (!!side !== ["rail", "post", "side"].includes(at) ||
        spec.attachments.some(a => a.label === label)) return fail("Invalid stair attachment " + label);
    spec.attachments.push({ line, label, detail, at, ...(scope ? { scope } : {}),
      ...(on ? { on } : {}), ...(side ? { side } : {}) });
    return;
  }
  if (head === "construction") {
    if (spec.build || !args.length) fail("Expected one nonempty construction row");
    const b = readFields("construction", args, fail);
    if (b.side && !(b.rail || b.wall || b.curb)) fail("Invalid construction side");
    if(b.wall && b.curb) fail("Choose one of wall and curb on the same side");
    if(b.rail && b.rail<=40) fail("Rail height must exceed its section");
    if(b.post && !b.rail) fail("post spacing requires rail");
    spec.build=b;
    spec.buildLine=line;
  } else {
    const [name, path, ...tokens] = args;
    if (!name || !path || !/^[\p{L}\p{N}_-]+$/u.test(name)) return fail("Invalid stair label " + name);
    if (space.attrs.stair !== "path" || !path.startsWith("/") || spec.parts.some(p => p.name === name) ||
        (spec.parts.length % 2 === 0) !== (head === "flight"))
      fail("Alternate named flights and landings under stair:path");
    if (head === "flight") {
      const {width: profile, risers} = readFields("flight", tokens, fail);
      const width=profile.includes("=") ? profile.split(",").map(pair=>{
        const match=/^([1-9]\d*)=(\d+(?:\.\d+)?)$/.exec(pair)??fail("Expected riser=width in mm");
        const riser=Number(match[1]),mm=Number(match[2]);
        if(!Number.isFinite(mm) || mm<=0 || riser>risers) fail("Invalid width station "+pair);
        return {riser,mm};
      }) : /^\d+(\.\d+)?$/.test(profile) && Number.isFinite(+profile) && +profile > 0
        ? +profile : fail("Expected a positive width");
      if(Array.isArray(width) && (width[0]!.riser!==1 || width.at(-1)!.riser!==risers ||
        width.some((q,i)=>i>0 && q.riser<=width[i-1]!.riser)))
        fail("Width stations must increase from 1 to "+risers);
      spec.parts.push({kind:"flight",line,name,path,width,risers});
    } else {
      const { z } = readFields("landing", tokens, fail);
      spec.parts.push({ kind: "landing", line, name, path, ...(z ? { z } : {}) });
    }
  }
}

export function canonicalStair(spec:StairSpec) {
  return {
    parts:spec.parts.map(({line,...p})=>p),
    ...(spec.build?{build:spec.build}:{}),
    attachments:spec.attachments.map(({line,...a})=>a)
  };
}
