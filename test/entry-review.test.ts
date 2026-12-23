import assert from "node:assert/strict";
import {test} from "node:test";
import {mkdtempSync,readFileSync,writeFileSync,existsSync,mkdirSync,symlinkSync,realpathSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {spawnSync} from "node:child_process";
import fs from "node:fs";
import {syncBuiltinESMExports} from "node:module";
import {parse} from "../src/core/parse.js";
import {writeLayer,isDrawingFile} from "../src/mcp-files.js";
import {geometry,details,designSummary} from "../src/mcp-form.js";
import {loadDrawingSet,checkDrawings,renderDrawings,diffDrawings} from "../src/drawing-file.js";
import {migration} from "../src/migrate.js";

const room=`muro 2.0.0
grid X 0 2000 4000
grid Y 0 4000
level L1 100 h:2900 slab:180
level R 4100 slab:180
space /out outside:1
space /L1/h room X1..X3 Y1..Y2
boundary /L1/h /out edge:S
  window w:1200 h:1300 sill:750
`;
const sheets=`drawing 1.0.0
source ./main.muro
frame A 420,297
  viewport 10,10 395,240
drawing P A "Plan"
  plan L1 1/50
`;
function project(){
  const dir=realpathSync.native(mkdtempSync(join(tmpdir(),"koyu-edit-")));
  const main=join(dir,"main.muro"),file=join(dir,"set.muro");
  writeFileSync(main,room);
  writeFileSync(file,sheets);
  return {dir,main,file};
}

test("candidate writes distinguish new entries, replacements, unrelated layers and aliased files",()=>{
  const {main,dir,file}=project();
  const newFile=join(dir,"new.muro");
  assert.equal(isDrawingFile(newFile),false);
  const create=(s:string)=>writeLayer(newFile,"new.muro",s,undefined);
  assert.ok(!create(sheets.replace("P A","P Missing")).written);
  assert.ok(!existsSync(newFile));
  assert.equal(create(sheets).written,newFile);
  assert.ok(isDrawingFile(newFile));
  const unrelated=join(dir,"other.muro");
  writeFileSync(unrelated,room);
  assert.ok(!writeLayer(file,"other.muro",room,true).written);
  assert.ok(!writeLayer(main,"set.muro",sheets.replace("main.muro","other.muro"),true).written);
  assert.ok(!writeLayer(main,"other.muro",sheets,undefined).written);
  assert.equal(readFileSync(unrelated,"utf8"),room);
  assert.equal(readFileSync(file,"utf8"),sheets);
  assert.throws(()=>writeLayer(main,"main.muro",room,"true"),/boolean/);
  mkdirSync(join(dir,"folder.muro"));
  assert.throws(()=>writeLayer(main,"folder.muro",room,false),/regular/);
  if(process.platform!=="win32"){
    symlinkSync("absent.muro",join(dir,"dangling.muro"));
    assert.throws(()=>writeLayer(file,"dangling.muro",room,false),/Unresolved/);
    symlinkSync("main.muro",join(dir,"alias.muro"));
    const changed=room.replace("w:1200","w:1100");
    assert.equal(writeLayer(file,"alias.muro",changed,false).written,main);
    assert.equal(readFileSync(main,"utf8"),changed);
  }
});

test("drawing-only edits validate type, bounds and options and compare additions and removals",()=>{
  const {file}=project();
  const use=(next:string)=>loadDrawingSet(file,p=>p===file?next:undefined);
  for(const [line,message] of [
    ["index P 1/1",/all/],["site P 1/50",/all/],["interior /L1/h 1/50 face:SW",/face/],
    ["plan L1 1/50 align:east",/alignment/],["section X2 1/50 levels:bad",/level selection/],
    ["plan L1 1/50 crop:0,,1,2",/crop/],["plan L1 1/50 box:0,0,0,10",/dimensions/],
    ["schedule all 1/50 fields:qty columns:2",/columns/],["local L1 1/50",/crop/],
    ["plan L1 1/50 tags:all tags:none",/repeated/],["plan L1 1/9007199254740992",/scale/],
  ] as const) assert.throws(()=>use(sheets.replace("plan L1 1/50",line)),message);
  assert.throws(()=>use(sheets.replace("viewport","field absent 0,0 3\n  viewport")),/Unknown title/);
  assert.throws(()=>use(sheets.replace("source","import absent.muro\nsource")),/ENOENT/);
  assert.throws(()=>renderDrawings(file,"Missing"),/Unknown drawing/);
  const changed=use(sheets.replace("P A","Q A"));
  const diff=diffDrawings(file,changed);
  assert.deepEqual([diff.added,diff.removed,diff.buildingChanged],[["Q"],["P"],false]);
  assert.ok(checkDrawings(changed).ok);
});

test("MCP queries distinguish absent height, sloped floor, fixed drop, boundary and missing host",()=>{
  const input=room.replace("boundary",`  area X1..X2 Y1..Y2 name:ramp floor-z:"X1,L1+100 X2,L1+300"
  area X2..X3 Y1..Y2 name:pit floor-z:L1-150
boundary`);
  const m=parse(input);
  const query=(x:number)=>geometry(m,{kind:"space",ref:"/L1/h",point:{x,y:1000}}).items[0] as {floor:number[]};
  assert.deepEqual(query(1000).floor,[300]);
  assert.deepEqual(query(2000).floor,[-50,400]);
  assert.deepEqual(query(3200).floor,[-50]);
  assert.deepEqual(query(-400).floor,[]);
  assert.throws(()=>geometry(m,{kind:"wall",point:{x:1,y:2}}),/one space/);
  assert.throws(()=>geometry(m,{kind:"space",ref:"/unknown"}),/No matching/);
  assert.throws(()=>details(m,"unknown"),/No matching/);
  assert.equal(designSummary(m).windows,1);
  assert.throws(()=>geometry(m,{kind:"space",ref:"/out"}),/No matching/);
});

test("MCP rejects malformed options before rendering or querying the wrong subject",()=>{
  const {main,file}=project();
  const calls=[
    ["geometry",{file:main,kind:"space",ref:"/L1/h",point:{x:0,y:10,z:12}}],
    ["geometry",{file:main,kind:"space",ref:"/L1/h",point:{x:0}}],
    ["geometry",{file:main,kind:"space",includeBodies:"false"}],
    ["drawings",{file,check:1}],["sheet",{file,id:"P",page:0}],
    ["plan_svg",{file:main,level:"L1",openingDetails:[]}],
    ["plan_svg",{file:main,level:"L1",openingDetails:["Missing"]}],
    ["diff",{file,after:main}],["unavailable",{}],
  ];
  const input=calls.map(([name,args],i)=>JSON.stringify({jsonrpc:"2.0",id:i+1,method:"tools/call",params:{name,arguments:args}})).join("\n");
  const result=spawnSync(process.execPath,["--import","tsx","src/mcp.ts"],{input,encoding:"utf8"});
  assert.equal(result.status,0,result.stderr);
  const replies=result.stdout.trim().split("\n").map(line=>JSON.parse(line));
  assert.equal(replies.length,calls.length);
  for(const [i,r] of replies.entries()){
    assert.equal(r.id,i+1);
    assert.ok(r.result?.isError||r.error,JSON.stringify(calls[i]));
  }
});

test("the human sheet list names each view and a standalone detail retains its own dimension",()=>{
  const {file,main}=project();
  writeFileSync(main,readFileSync("test/muro-detail.muro","utf8"));
  writeFileSync(file,sheets.replace("plan L1 1/50","detail C 1/10 view:section"));
  const r=spawnSync(process.execPath,["--import","tsx","src/cli.ts","sheet",file,"--list"],{encoding:"utf8"});
  assert.equal(r.status,0,r.stderr);
  assert.equal(r.stdout.trim(),"P Plan A detail C");
  const report=checkDrawings(file);
  assert.deepEqual(report.errors,[]);
  assert.equal(report.checks.printedDimensions,1);
  assert.match(renderDrawings(file).get("P")!,/>174<\/text>/);
});

test("MCP resolves room ceilings and filters local opening drawings by the selected type",()=>{
  const {main}=project();
  const fixture=readFileSync("conformance/cases/surfaces/main.muro","utf8")
    .replace("space /out","asset W window detail:Bay\nasset V window detail:Bay\nspace /out")
    .replaceAll("window detail:Bay insert:right","window W insert:right")
    .replace("window detail:Bay insert:left","window V insert:left");
  writeFileSync(main,fixture);
  const selected=details(parse(readFileSync("test/muro-detail.muro","utf8")),"C","/L1/a");
  assert.deepEqual(selected.ceilings,[{ref:"/L1/a",name:"C",level:"L1"}]);
  assert.equal(selected.openings.length,0);
  const input=[["W"],["V"],["V","W"],"none"].map((openingDetails,id)=>
    JSON.stringify({jsonrpc:"2.0",id,method:"tools/call",params:{name:"plan_svg",
      arguments:{file:main,level:"L2",openingDetails}}})).join("\n");
  const r=spawnSync(process.execPath,["--import","tsx","src/mcp.ts"],{input,encoding:"utf8"});
  assert.equal(r.status,0,r.stderr);
  const refs=r.stdout.trim().split("\n").map(row=>{
    const {result}=JSON.parse(row);
    const svg:string=result.content[0].text;
    assert.ok(!result.isError,svg.slice(0,160));
    return Array.from(svg.matchAll(/data-ref="([^"]+)" data-detail="Bay"/g),m=>m[1]);
  });
  assert.deepEqual(refs.map(r=>r.length),[2,1,3,0]);
  assert.ok(refs[0]!.some(s=>s?.startsWith("/L2/w")));
  assert.match(refs[1]![0]!,/\/L2\/e/);
  assert.equal(new Set([...refs[0]!,...refs[1]!]).size,3);
  assert.deepEqual(refs[2]!.sort(),[...refs[0]!,...refs[1]!].sort());
});

test("a failed final rename leaves the previous layer intact and removes only its temporary file",t=>{
  const {main,dir}=project();
  const entries=fs.readdirSync(dir);
  const failed=t.mock.method(fs,"renameSync",()=>{throw Object.assign(Error("rename failed"),{code:"EIO"});});
  syncBuiltinESMExports();
  try{
    assert.throws(()=>writeLayer(main,"main.muro",room.replace("750","740"),false),/rename failed/);
  }finally{
    failed.mock.restore();
    syncBuiltinESMExports();
  }
  assert.equal(readFileSync(main,"utf8"),room);
  assert.deepEqual(fs.readdirSync(dir),entries);
});

test("the human migration report identifies the moved type, its room and affected drawings",()=>{
  const {main,file}=project();
  writeFileSync(main,room.replace("2.0.0","1.9").replace("boundary","asset W window w:1200 h:1300 sill:750\nboundary")
    .replace("  window w:1200 h:1300 sill:750","  window W name:Here"));
  for(const keep of [false,true]){
    const r=spawnSync(process.execPath,["--import","tsx","src/cli.ts","migrate",main,
      ...(keep?["--keep-positions"]:[]),"--drawings",file],{encoding:"utf8"});
    assert.equal(r.status,0,r.stderr);
    assert.ok(r.stdout.includes("W "+(keep?0:1)+"/1 changed"),r.stdout);
    assert.match(r.stdout,/Affected pages/);
    if(!keep)assert.match(r.stdout,/\/L1\/h \/out/);
    assert.equal(r.stdout.includes("window W Here line"),!keep);
  }
});
test("migration refuses unrelated drawing sets and conflicting modes without rewriting files",()=>{
  const {main,file,dir}=project();
  const old=room.replace("2.0.0","1.9").replace("sill:750",'sill:750 name:"sill:literal" # sill:note');
  writeFileSync(main,old);
  writeFileSync(join(dir,"other.muro"),old);
  const patch=migration(main,true,file);
  assert.equal(patch.report.changed,0);
  assert.match(patch.edits[0]!.next,/legacy\.sill:750 name:"sill:literal" # sill:note/);
  assert.throws(()=>migration(join(dir,"other.muro"),true,file),/drawing source/);
  for(const args of [["--patch","--json"],["--drawings"],["--unknown"],["--patch",main],["--keep-positions","--keep-positions"]]){
    const r=spawnSync(process.execPath,["--import","tsx","src/cli.ts","migrate",main,...args],{encoding:"utf8"});
    assert.equal(r.status,2,r.stderr);
    assert.match(r.stderr,/Usage/);
  }
  assert.equal(readFileSync(main,"utf8"),old);
});

test("the CLI checks a drawing set and distinguishes a sheet rename from a building revision",()=>{
  const {file,dir}=project(), next=join(dir,"renamed.muro");
  writeFileSync(next,sheets.replace("P A","Q A"));
  const run=(...args:string[])=>spawnSync(process.execPath,["--import","tsx","src/cli.ts","sheet",file,...args],{encoding:"utf8"});
  const check=run("--check");
  assert.equal(check.status,0,check.stderr);
  assert.match(check.stdout,/1 pages, 0 errors, 0 warnings/);
  for(const format of [[],["--json"]]){
    const r=run("--diff",next,...format);
    assert.equal(r.status,0,r.stderr);
    const diff=JSON.parse(r.stdout);
    assert.deepEqual([diff.added,diff.removed,diff.buildingChanged],[["Q"],["P"],false]);
  }
  for(const args of [["--diff"],["--diff","--check"],["--check",next],["--list","--unknown"]]){
    const r=run(...args);
    assert.equal(r.status,2);
    assert.match(r.stderr,/Usage: koyu sheet/);
    assert.equal(r.stdout,"");
  }
});

test("migration emits no patch for a rejected opening or a path outside the working directory",()=>{
  const {main,dir}=project();
  const run=()=>spawnSync(process.execPath,["--import","tsx","src/cli.ts","migrate",main,"--patch"],{encoding:"utf8"});
  const before=room.replace("2.0.0","1.9");
  for(const [src,error] of [[before.replace("sill:750","sill:3900"),/Resolve diagnostics/],
    [before,/common project root/]] as const){
    writeFileSync(main,src);
    const r=run();
    assert.equal(r.status,1,r.stderr);
    assert.match(r.stderr,error);
    assert.equal(r.stdout,"");
    assert.equal(readFileSync(join(dir,"main.muro"),"utf8"),src);
  }
});

test("MCP requires a readable shared header before writing the newer drawing edition",t=>{
  const {dir,file}=project();
  const target=join(dir,"frame.muro");
  const frame=sheets.slice(sheets.indexOf("frame A"),sheets.indexOf("drawing P"));
  const old="drawing 1.0.0\n"+frame;
  const current="drawing 1.1.0\n"+frame;
  const entry=sheets.replace(frame,"import ./frame.muro\n");
  writeFileSync(file,entry.replace("1.0.0","1.1.0"));
  const read=fs.readFileSync;
  const denied=t.mock.method(fs,"readFileSync",(path:unknown,...rest:unknown[])=>{
    if(path===target) throw Object.assign(Error("access denied"),{code:"EACCES"});
    return Reflect.apply(read,fs,[path,...rest]);
  });
  syncBuiltinESMExports();
  try{
    for(const original of [old,current]){
      writeFileSync(target,original);
      const refused=writeLayer(file,"frame.muro",current+"# change\n",true);
      assert.equal(refused.written,false);
      assert.ok("parseError" in refused);
      assert.match(refused.parseError,/EACCES.*verify.*header.*read access/);
      assert.equal(read(target,"utf8"),original);
    }
    const compatible=old.replace("395,240","390,240");
    assert.equal(writeLayer(file,"frame.muro",compatible,false).written,target);
    assert.equal(read(target,"utf8"),compatible);
  }finally{
    denied.mock.restore();
    syncBuiltinESMExports();
  }
  assert.ok(checkDrawings(file).ok);
  writeFileSync(file,entry);
  assert.ok(checkDrawings(file).ok);
});
