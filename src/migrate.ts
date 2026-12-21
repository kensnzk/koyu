import { readFileSync, realpathSync } from "node:fs";
import { relative, sep, isAbsolute } from "node:path";
import { type Model, type Opening } from "./core/model.js";
import { tokenize } from "./core/parse.js";
import { openingInterval } from "./core/derive.js";
import { checkDiagnostics } from "./core/diagnose.js";
import { parseFileWith } from "./file-source.js";
import { diffDrawings, loadDrawingSet } from "./drawing-file.js";

// Keep token boundaries (including quoted labels), comments and line endings.
function revise(raw:string, keep:boolean, old:Model) {
  return raw.split("\n").map((line,i)=>{
    const [first,second,third]=tokenize(line,i+1);
    if(first==="muro" && second==="1.9") return line.replace(/^(\s*muro\s+)1\.9(?=[\s#]|$)/,"$12.0.0");
    if(!keep) return line;
    const op=first==="+"||first==="=" ? second:first;
    if(!(op==="window"||op==="door"||op==="opening"||
      (first==="asset" && third!=="component")||
      (first==="over" && second==="asset" && old.assets.get(third!)?.kind!=="component"))) return line;
    if(tokenize(line,i+1).some(w=>w.startsWith("legacy.sill:")))
      throw Error("The migration key legacy.sill is already in use at line "+(i+1));
    return line.replace(/#[^\n]*|(?:"[^"]*"|[^\s"#])+/g,word=>word.replace(/^sill:/,"legacy.sill:"));
  }).join("\n");
}

function dimensions(m:Model,o:Opening) {
  const [bottom,head]=openingInterval(m,o);
  return {width:o.w,bottom,head,edge:o.edge,at:o.atRef??(o.gap?{...o.gap}:o.at)};
}

// Check the entire host population, including hosts that started empty.
export function compareOpenings(before:Model,after:Model) {
  if(before.boundaries.length!==after.boundaries.length) throw Error("Changed boundary count");
  const types=[...before.assets.values()].filter(a=>a.kind!=="component").map(a=>({
    type:a.name,kind:a.kind,file:a.file,line:a.line,before:a.attrs,after:after.assets.get(a.name)?.attrs,
    placements:0,changed:0,
  }));
  // Source order is stable across the token edits. Canonical indices can
  // change when one resolved opening changes its position in a sorted list.
  const placements=before.boundaries.flatMap((b,i)=>{
    const dest=after.boundaries[i];
    if(!dest || b.file!==dest.file || b.a!==dest.a || b.b!==dest.b || dest.openings.length!==b.openings.length)
      throw Error("Changed opening host "+b.a+" "+b.b);
    return b.openings.map((o,j)=>{
      const q=dest.openings[j]!;
      if(q.kind!==o.kind||q.ref!==o.ref||q.line!==o.line) throw Error("Changed opening identity at "+b.a);
      const left=dimensions(before,o),right=dimensions(after,q);
      const changed=JSON.stringify(left)!==JSON.stringify(right);
      const type=types.find(a=>a.type===o.ref);
      if(type){type.placements++;if(changed)type.changed++;}
      return {boundary:[b.a,b.b],boundaryFile:b.file,line:o.line,kind:o.kind,type:o.ref,
        name:o.attrs.name,sill:o.attrs.sill,before:left,after:right,changed};
    });
  });
  return {types,placements};
}

export function migration(entry:string,keep=false,drawing?:string) {
  const file=realpathSync.native(entry);
  const original=new Map<string,string>();
  const before=parseFileWith(file,p=>{
    const key=realpathSync.native(p);
    if(!original.has(key)) original.set(key,readFileSync(key,"utf8"));
    return original.get(key);
  });
  if(before.version!=="1.9") throw Error("Expected a muro 1.9 entry");
  const edits=[...original].flatMap(([path,src])=>{
    const next=revise(src,keep,before);
    return next===src ? [] : [{path,src,next}];
  });
  const overlay=new Map(edits.map(e=>[e.path,e.next]));
  const after=parseFileWith(file,p=>overlay.get(realpathSync.native(p)));
  if(after.version!=="2.0.0") throw Error("Expected a literal muro 1.9 header");
  const {types,placements}=compareOpenings(before,after);
  const changes=placements.filter(p=>p.changed);
  const diagnostics=checkDiagnostics(after);
  const errors=diagnostics.filter(d=>d.severity==="error").length;
  let pages:ReturnType<typeof diffDrawings>|undefined;
  if(drawing){
    const set=loadDrawingSet(drawing);
    if(realpathSync.native(set.source)!==file) throw Error("The drawing source is not "+entry);
    pages=diffDrawings(set,{...set,model:after});
  }
  const report={entry,mode:keep?"keep-positions":"adopt",files:edits.map(e=>e.path),
    ok:errors===0 && (!keep||!changes.length),errors,diagnostics,types,
    total:placements.length,changed:changes.length,placements,pages};
  return {report,edits};
}

// Supply a reviewable patch. No file on disk is changed, even on success.
function patch(edits:ReturnType<typeof migration>["edits"]) {
  return edits.map(({path,src,next})=>{
    const name=relative(process.cwd(),path).split(sep).join("/");
    if(!name||isAbsolute(name)||name.startsWith("../")||/[\t\n\r"\\]/.test(name))
      throw Error("Run --patch from a common project root with plain paths");
    const lines=(s:string)=>s.replace(/\n$/,"").split("\n");
    const a=lines(src),b=lines(next);
    const rows=[`--- a/${name}\t`,`+++ b/${name}\t`,`@@ -1,${a.length} +1,${b.length} @@`];
    for(const [i,line] of a.entries()){
      const push=(s:string)=>{
        rows.push(s);
        if(i===a.length-1&&!src.endsWith("\n")) rows.push("\\ No newline at end of file");
      };
      if(line===b[i]) push(" "+line);
      else {push("-"+line);push("+"+b[i]);}
    }
    return rows.join("\n")+"\n";
  }).join("");
}

export function migrateCommand(args:string[]) {
  const files:string[]=[];
  let drawing:string|undefined,keep=false,json=false,print=false;
  const usage="Usage: koyu migrate <entry> [more entries] [--drawings <set>] [--keep-positions] [--json | --patch]";
  for(let i=0;i<args.length;i++){
    const arg=args[i]!;
    if(arg==="--drawings"&&!drawing&&args[i+1]&&!args[i+1]!.startsWith("-")) drawing=args[++i];
    else if(arg==="--keep-positions"&&!keep) keep=true;
    else if(arg==="--json"&&!json) json=true;
    else if(arg==="--patch"&&!print) print=true;
    else if(arg.startsWith("-")) {console.error(usage);return 2;}
    else files.push(arg);
  }
  if(!files.length||((drawing||print)&&files.length!==1)||(print&&json)){console.error(usage);return 2;}
  const reports=files.map(entry=>{
    try {
      const {report,edits}=migration(entry,keep,drawing);
      if(print){
        if(!report.ok) throw Error("Resolve diagnostics or changed placements before creating a patch");
        process.stdout.write(patch(edits));
      }
      return report;
    } catch(e){return {entry,ok:false,error:(e as Error).message};}
  });
  if(json) console.log(JSON.stringify(reports));
  else for(const r of reports){
    if("error" in r) {console.error(r.entry,r.error);continue;}
    if(print) continue;
    console.log(r.entry,r.mode,r.changed+" of "+r.total+" placements changed,",r.errors+" errors");
    for(const a of r.types) console.log(a.type,a.changed+"/"+a.placements,"changed");
    for(const p of r.placements) if(p.changed)
      console.log(p.boundary.join(" "),p.kind,p.type??"-",p.name??"-","line",p.line,JSON.stringify(p.before),"->",JSON.stringify(p.after));
    for(const d of r.diagnostics) console.log(d.severity,d.code,d.file??r.entry,d.line??"-",d.message);
    if(r.pages) console.log("Affected pages",r.pages.affected.join(", ")||"none");
  }
  return reports.every(r=>r.ok)?0:1;
}
