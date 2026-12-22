import { svgAxo } from "../src/draw/axo.js";
import { compareOpenings } from "../src/migrate.js";
import { requireProjectedArea, SourceError } from "../src/core/model.js";
import { sectionForm } from "../src/core/section.js";
import assert from "node:assert/strict";
import { test } from "node:test";
import { spawnSync } from "node:child_process";
import { readFileSync, mkdtempSync, writeFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { localPair } from "../src/core/curve-frame.js";
import { derive, deriveBase, type Form } from "../src/core/derive.js";
import { checkDiagnostics } from "../src/core/diagnose.js";
import { parse, parseFiles } from "../src/core/parse.js";
import { heff, toCanonical, type Model } from "../src/core/model.js";
import { known } from "../src/core/vocabulary.js";
import { roofFit } from "../src/core/roof-fit.js";
import { auditGeometry, type Audit } from "../src/geometry-audit.js";
import { isDrawingFile, writeLayer } from "../src/mcp-files.js";

const example = (name: string) => readFileSync("conformance/cases/" + name + "/main.muro", "utf8");
const levels = `muro 2.0.0
grid X 0 4000
grid Y 0 6000
level L1 100 h:3000 slab:200
level L2 3900 h:3000 slab:200`;
const room = levels + "\nspace /L1/r room X1..X2 Y1..Y2";
const base = room + "\nspace /out outside:1\nboundary /L1/r /out";
function checked(text: string) {
  const m = parse(text);
  assert.deepEqual(checkDiagnostics(m).filter(d => d.severity === "error"), []);
  return m;
}
function audit(m: Model, f: Form) {
  const a: Audit = { errors: [], warnings: [], checks: {} };
  auditGeometry(m, f, a);
  return a;
}
test("K36 A 100 mm datum plus a 2700 underside gives a 2730 room height with board", () => {
  const fixed = checked(base.replace("Y1..Y2", "Y1..Y2 ceiling-z:L1+2700"));
  assert.equal(heff(fixed, fixed.spaces.get("/L1/r")!), 2730);
  const profile = checked(base.replace("Y1..Y2", "Y1..Y2\n  ceiling X1,L1+2400 X2,L1+2700"));
  assert.equal(heff(profile, profile.spaces.get("/L1/r")!), 2730);
  for (const key of ["h:2600", "ceiling:0", "detail:Other"]) {
    assert.throws(() => parse(room + " " + key + " ceiling-z:L1+2700"), /Incompatible ceiling/);
    assert.throws(() => parse(room + " " + key + "\n  ceiling X1,L2 X2,L2"), /no competing ceiling/);
  }
  assert.throws(() => parse(room + " detail:Missing"), /Unknown ceiling detail/);
  const bay = example("detail-hosts").replace(" h:2600", "");
  assert.throws(() => parse(bay.replace("Y1..Y2", "Y1..Y2 detail:Bay")), /host-dependent ceiling/);
  assert.throws(() => derive(parse(bay.replace("Y1..Y2", "Y1..Y2\n  ceiling X1,L1+2600 X2,L1+2700"))),
    /constant ceiling/);
});

test("K37 Exterior areas have a floor only and the room underside limits a local ceiling inclusively", () => {
  const split = "\n  area X1..X2 Y1..Y1+2000 name:South ";
  const limit = base.replace("Y1..Y2", "Y1..Y2" + split + "ceiling-z:L1+2970");
  const f = derive(checked(limit));
  const south = f.spaces.find(s => s.path === "/L1/r")!.heightRegions!.find(r => r.ceilingArea === "South")!;
  assert.equal(south.ceiling, 3070);
  assert.throws(() => derive(parse(limit.replace("+2970", "+2971"))), /cannot exceed/);
  assert.throws(() => derive(parse(limit.replace(" h:3000", ""))), /Missing base room elevations/);
  const terrace = room + " outside:1";
  assert.throws(() => derive(parse(terrace + "\n  floor X1,L1 X2,L1+100")), /named floor area/);
  assert.throws(() => derive(parse(terrace + " ceiling-z:L1+2700")), /cannot set a ceiling/);
  const pad = derive(parse(terrace + split + "floor-z:L1+150"));
  const raised = pad.spaces[0]!.heightRegions!.filter(r => r.floorArea === "South");
  assert.equal(raised.length, 1);
  assert.equal(raised[0]!.floor, 250);
  assert.equal(raised[0]!.ceiling, undefined);
});

test("K38 Numeric chord controls, surface pairs, limits and footprints obey their own domains", () => {
  assert.deepEqual(localPair("-.5,+0.75", 4), { x: -0.5, y: 0.75 });
  for (const token of ["10,", "3,4,5", "0,Infinity", "0," + "9".repeat(310)])
    assert.throws(() => localPair(token, 4), /local coordinates/);
  assert.equal(known("area", "floor-z"), true);
  assert.equal(known("area", "constructor"), false);
  assert.equal(known("constructor", "floor-z"), false);
  assert.throws(() => parse(room + "\n  floor Z1,L1 X2,L1"), /grid,level pair/);
  assert.throws(() => parse(room + "\n  floor X1,L1"), /two or more/);
  assert.throws(() => parse(base + "\n  top L1 L2"), /level reference/);
  assert.throws(() => parse(base.replace("2.0.0", "1.9") + "\n  line X1,Y1 X2,Y1 z:L1"), /Paths and heights/);
  assert.throws(() => parse(base + "\ncolumn 500 L1 x:X1,X2\n  section L1 w:100 d:200"), /explicit centre/);
  assert.throws(() => parse(base + "\nfoundation /a level:L1 type:other at:X1,Y1 w:600 d:900 t:400"), /foundation type/);
  assert.throws(() => parse(base.replace("boundary", "asset W window w:1200 h:800\nboundary") +
    "\n  door W name:D edge:S"), /cannot be used as a door/);
});

test("K39 A named area override raises only South and keeps the original 1500 by 1000 window", () => {
  const model = base.replace("Y1..Y2", "Y1..Y2\n  area X1..X2 Y1..Y1+2000 name:South floor-z:L1+50") +
    "\n  window w:1500 h:1000 sill:700 name:W edge:S";
  const edit = (text: string) => parseFiles({ main: model+"\nimport edit", edit:text },"main");
  const revised = edit("over /L1/r\n  = area South floor-z:L1+250");
  assert.equal(toCanonical(revised), toCanonical(checked(model.replace("+50", "+250"))));
  const f = derive(revised);
  assert.equal(f.spaces[0]!.heightRegions!.find(r => r.floorArea === "South")!.floor, 350);
  assert.deepEqual(f.openings.map(o => [o.w, o.z0, o.z1]), [[1500, 800, 1800]]);
  const over = "over /L1/r /out";
  assert.throws(() => edit(over + " type:wrong"), /boundary type/);
  assert.throws(() => edit(over + "\n  window w:800"), /under over/);
  assert.throws(() => edit(over + "\n  = window W sill:-1"), /nonnegative sill/);
  for (const key of ["detail:A", "insert:right", "scope:both"])
    assert.throws(() => edit(over + "\n  = window W " + key), /change its binding/);
});

const source = example("contract-geometry-bicubic");
const hall = source.split("roof /hall")[0]!;
test("K40 Adjacent panels share every joint elevation and cover 9 square metres at the stated level", () => {
  const m = checked(hall + `roof /p level:L1 t:180
  face X1,Y1,R X4,Y1,R X4,Y4,R
  face X1,Y1,R X4,Y4,R X1,Y4,R`);
  const roof = derive(m).roofs![0]!, decl = m.roofs![0]!;
  assert.equal(roof.projectedAreaM2, 9);
  assert.equal(roof.faces.length, 2);
  const fit = () => roofFit(roof, decl, "L1");
  assert.doesNotThrow(fit);
  assert.throws(() => roofFit(roof, decl, "R"), /room level/);
  assert.throws(() => roofFit({ ...roof, projectedAreaM2: 8.99 }, decl, "L1"), /perimeter/);
  for(const p of roof.faces[1]!.vertices) p.z += 1;
  assert.throws(fit, /discontinuity/);
  assert.throws(() => parse(source.replace("lining 100", "lining -1")), /lining gap thickness/);
  assert.throws(() => derive(parse(source.replace(" t:180", ""))), /requires t/);
});
test("K41 Independent plan, space, opening and roof checks retain the declared geometry", () => {
  const trimmed = checked(hall + `path /rim X1,Y1 X1,Y4
roof /low level:L1 type:flat t:200 eave-z:R
  outline X1,Y1 X4,Y1 X4,Y4 X1,Y4
  lining 100 30
  trim W /rim 100
  hole X2,Y2 X3,Y2 X3,Y3 X2,Y3`);
  const roofForm = derive(trimmed);
  assert.deepEqual(audit(trimmed,roofForm).errors, []);
  assert.ok(Math.abs(roofForm.roofs![0]!.projectedAreaM2 - 7.7) < 1e-7);
  const plain = checked(base + "\n  window w:1500 h:1000 sill:700 name:W edge:S");
  const f = derive(plain);
  assert.deepEqual(audit(plain, f).errors, []);
  f.openings[0]!.boundary = 100;
  assert.ok(audit(plain, f).errors.some(e=>e.startsWith("Unknown opening host ")));
  const incomplete = derive(plain);
  incomplete.spaces = [];
  assert.ok(audit(plain,incomplete).errors.includes("Missing space /L1/r"));
  const plan = derive(plain);
  plan.plans[0]!.entities.find(e => e.class === "cut" && e.polygon)!.polygon![0]!.x = NaN;
  assert.ok(audit(plain,plan).errors.some(e => e.startsWith("Invalid plan cut ")));
  const shaped = checked(example("surfaces"));
  const form = deriveBase(shaped);
  assert.deepEqual(audit(shaped, form).errors, []);
  for (const t of form.storeys!.traces) t.openings = [];
  assert.ok(audit(shaped, form).errors.some(e => e.startsWith("Missing opening trace ")));
});
test("K42 Entry classification ignores comments and layer writes stay under the entry directory", t => {
  const directory = mkdtempSync(join(tmpdir(),"koyu-layer-"));
  t.after(()=>rmSync(directory,{recursive:true,force:true}));
  const file = join(directory,"model.muro");
  writeFileSync(file, "# commentary\n \n");
  assert.equal(isDrawingFile(file), false);
  writeFileSync(file, "# commentary\n drawing 1.0.0\n");
  assert.equal(isDrawingFile(file), true);
  writeFileSync(file, base);
  assert.equal(isDrawingFile(file), false);
  assert.throws(() => isDrawingFile(file + "/child"), {code:"ENOTDIR"});
  const other = "../" + directory.split("/").at(-1) + "-other/model.muro";
  assert.throws(() => writeLayer(file,other,base,false), /outside the entry/);
  assert.equal(existsSync(resolve(directory,other)),false);
  assert.equal(readFileSync(file,"utf8"),base);
});
test("K43 SVG tools declare closed input records and reject zero scale and ignored axonometric options", () => {
  const file=resolve("examples/two-rooms.muro");
  const input = [{id:1,method:"tools/list"},{id:2,method:"tools/call",params:{name:"plan_svg",arguments:{file,level:"L1",scale:0}}}]
    .map(row=>JSON.stringify({...row,jsonrpc:"2.0"})).join("\n")+"\n{";
  const result=spawnSync(process.execPath,["--import","tsx","src/mcp.ts"],{encoding:"utf8",input});
  assert.equal(result.status,0,result.stderr);
  const replies=result.stdout.trim().split("\n").map(line=>JSON.parse(line));
  assert.deepEqual(replies.map(r=>r.id),[1,2]);
  const tools=replies[0].result.tools;
  assert.ok(tools.some((t:{name:string})=>t.name==="plan_svg"));
  for (const t of tools) assert.equal(t.inputSchema.additionalProperties,false);
  assert.match(JSON.stringify(replies[1]),/scale must be a positive/);
  const run=spawnSync(process.execPath,["--import","tsx","src/cli.ts","axo",file,"--opening-details","none"],{encoding:"utf8"});
  assert.notEqual(run.status,0);
  assert.match(run.stderr,/applies to a plan, section or elevation/);
});

test("K44 Component corners stay inside a triangular cell or the actual outline of a curved bay", () => {
  const fixture = example("axis-areas").replace("space /out", "asset Box component w:600 d:200 plan-svg:./box.svg\nspace /out");
  function box(area:string, options:string) {
    return parseFiles({main:fixture.replace("boundary /L1","  area "+area+" name:Item asset:Box "+options+"\nboundary /L1"),
      "box.svg":'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 200"/>'},"main");
  }
  const triangle="cell:X1,Y1;X2,Y1;X2,Y2";
  const a=box(triangle,"align-x:max align-y:min");
  assert.deepEqual(checkDiagnostics(a).filter(d=>d.severity==="error"),[]);
  assert.deepEqual(derive(a).components![0]!.footprint,[{x:3400,y:0},{x:4000,y:0},{x:4000,y:200},{x:3400,y:200}]);
  assert.deepEqual(checkDiagnostics(box(triangle,"align-x:min align-y:max")).filter(d=>d.code==="CMP02").length,1);
  const b=box("path:/bay","align-x:center align-y:max");
  assert.deepEqual(checkDiagnostics(b).filter(d=>d.severity==="error"),[]);
  assert.deepEqual(derive(b).components![0]!.centre,{x:2000,y:900});
  assert.equal(checkDiagnostics(box("path:/bay","align-x:min align-y:max")).filter(d=>d.code==="CMP02").length,1);
});

test("K50 A translated 3 by 3 bicubic roof keeps 9 square metres and a 3850 high centre in section", () => {
  for (const d of [0,100_000_000,-100_000_000]) {
    const translated = source.replaceAll("0 1000 2000 3000", [0,1000,2000,3000].map(x=>x+d).join(" "));
    const m = checked(translated), f = derive(m);
    const roof = f.roofs![0]!;
    assert.ok(Math.abs(roof.projectedAreaM2 - 9) < 1e-6);
    assert.ok(Math.abs(roof.modeledProjectionM2 - 9) < 1e-6);
    const cut = sectionForm(f,{axis:"X",at:d+1500,look:"E"});
    const points = cut.entities.filter(e=>e.of==="roof" && e.class==="cut").flatMap(e=>e.polygon);
    assert.ok(Math.abs(Math.max(...points.map(p=>p.z))-3850)<1e-5);
    assert.deepEqual(audit(m,f).errors,[]);
  }
});

test("K51 Detail output survives a later sheet layout failure without an overwrite", () => {
  const dir = mkdtempSync(join(tmpdir(),"muro-detail-"));
  try {
    const path = join(dir,"main.muro"), out = join(dir,"bay.svg");
    const run = () => spawnSync(process.execPath,["--import","tsx","src/cli.ts","section",path,
      "--detail","Bay","-o",out],{encoding:"utf8"});
    const src = example("contract-detail-projections");
    writeFileSync(path,src);
    const usage = spawnSync(process.execPath,["--import","tsx","src/cli.ts","section",path],{encoding:"utf8"});
    assert.equal(usage.status,2);
    assert.ok(usage.stdout.includes("koyu section <file.muro> --detail <name> [--for <opening>] [--view <view>]"));
    const first = run();
    assert.equal(first.status,0,first.stderr);
    const good = readFileSync(out,"utf8");
    assert.match(good,/<svg/);
    assert.match(good,/Glass/);
    writeFileSync(path,src.replace(/  section note Label .*/,line=>
      Array.from({length:40},(_,i)=>line.replace("Label","Label"+i)).join("\n")));
    const second = run();
    assert.equal(second.status,1);
    assert.match(second.stderr,/No clear space for note Label\d+/);
    assert.equal(readFileSync(out,"utf8"),good);
  } finally {
    rmSync(dir,{recursive:true,force:true});
  }
});

test("K52 Roof face elevations must stay finite after resolving the level difference", () => {
  const large = "1"+"0".repeat(308);
  const roof = (value:string) => `muro 2.0.0
grid X 0 1000
grid Y 0 1000
level L -${value}
level R ${value}
roof /r level:L t:100
  face X1,Y1,R X2,Y1,R X1,Y2,R`;
  assert.equal(derive(parse(roof("500"))).roofs![0]!.projectedAreaM2,0.5);
  assert.throws(()=>parse(roof(large)),/A roof face elevation must be finite/);
});

test("K53 Migration compares even empty hosts, every opening identity and both population sizes", () => {
  const opening = "\n  window edge:S at:0.5 w:1200 h:1300 sill:600";
  const blank = parse(base), full = parse(base+opening);
  assert.deepEqual(compareOpenings(blank,blank),{types:[],placements:[]});
  const {placements} = compareOpenings(full,parse(base+opening));
  assert.equal(placements.length,1);
  assert.equal(placements[0]!.changed,false);
  assert.deepEqual(placements[0]!.boundary,["/L1/r","/out"]);
  assert.equal(placements[0]!.after.width,1200);
  for (const [other,message] of [
    [parse(levels),/Changed boundary count/],
    [blank,/Changed opening host/],
    [parse((base+opening).replaceAll("/L1/r","/L1/other")),/Changed opening host/],
    [parse(base+"\n"+opening),/Changed opening identity/],
    [parseFiles({"other":base+opening},"other"),/Changed opening host/],
  ] as const) {
    assert.throws(()=>compareOpenings(full,other),message);
    assert.throws(()=>compareOpenings(other,full),message);
  }
});

test("K54 Projected cells allow one square millimetre of rounding and retain the source of larger errors", () => {
  const origin = {file:"rooms.muro",line:17};
  for (const area of [9_000_000,24_000_000]) {
    for (const delta of [-1,0,1]) requireProjectedArea(origin,area,area+delta,"coverage");
    for (const delta of [-1.01,1.01,NaN,Infinity]) {
      assert.throws(()=>requireProjectedArea(origin,area,area+delta,"coverage"),error=>
        error instanceof SourceError && error.file===origin.file && error.line===17 && error.raw==="coverage");
    }
  }
});

test("K60 A bound ceiling on a level at 100 reports a 2630 effective height", () => {
  const file = "conformance/cases/contract-detail-projections/main.muro";
  const result = spawnSync(process.execPath,["--import","tsx","src/cli.ts","levels",file],{encoding:"utf8"});
  assert.equal(result.status,0,result.stderr);
  assert.deepEqual(result.stdout.trim().split("\n"),[
    "L1\tz:100\th:3000\tslab:200","Per-space ceiling height: /L1/r h:2630",
  ]);
});

test("K61 The axonometric top ring and vertical edges project the same 4000 by 6000 room", () => {
  const src = room.replace("L1 100","L1 0").replace(/level L2.*\n/,"");
  const sheet = svgAxo(parse(src),{dir:"NE",scale:0.01});
  const rings = [...sheet.matchAll(/<g data-of="boundary"[^>]*>([\s\S]*?)<\/g>/g)].map(group =>
    [...group[1]!.matchAll(/<path d="([^"]+)"/g)].map(d =>
      [...d[1]!.matchAll(/[ML] ([\d.]+) ([\d.]+)/g)].map(p=>[Number(p[1]),Number(p[2])] as const)));
  assert.equal(rings.length,4);
  const near = (a:number,b:number) => assert.ok(Math.abs(a-b)<0.011,a+" vs "+b);
  const spans = new Set<number>();
  for (const faces of rings) {
    const bottom = faces.at(0)!, top = faces.at(-1)!;
    assert.equal(top.length,4);
    for (const [i,[x,y]] of top.entries()) {
      const [bx,by] = bottom.find(([u,v])=>Math.abs(u-x)<0.011 && v>y+31)!;
      near(bx,x);
      near(by-y,32);
      const [u,v] = top[(i+1)%4]!;
      if (Math.abs(v-y)>10) spans.add(Math.abs(v-y));
      near(Math.abs(u-x),Math.sqrt(3)*Math.abs(v-y));
    }
  }
  // The two returns on the 100 mm walls offset the opposite edges by -100 and +100.
  assert.deepEqual(spans,new Set([4000,6000-100,6000+100].map(mm=>mm*0.01/2)));
});
