import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { drawingFile } from "../src/drawing-file.js";
import { deriveBase } from "../src/core/derive.js";
import { parseFile } from "../src/parse-file.js";
import { toCanonical } from "../src/core/model.js";
import { prepareDrawings } from "../src/draw/index.js";

const root = mkdtempSync(join(tmpdir(),"koyu-paper-"));
const building = resolve("conformance/cases/opening-elevation/main.muro");
const archive = resolve("test/fixtures/riverside-archive");
const source = `drawing 1.0.0
source "${building}"
import ./border.muro
drawing A-01 P "One & two"
  plan L1 1/50
drawing A-02 P "Window"
  schedule typed 1/20 columns:1
`;
const entry = join(root,"set.muro");
test("numeric placement names resolve to the same opening on the detail sheet, schedule and CLI", () => {
  const path = join(root,"number.muro");
  const out = join(root,"number.svg");
  const text = readFileSync(building,"utf8").replace("edge:S","edge:S name:0123");
  writeFileSync(path,text);
  const model = parseFile(path);
  assert.equal(model.boundaries[0]!.openings[0]!.attrs.name,123);
  const form = deriveBase(model);
  const opening = form.openings[0]!;
  assert.deepEqual([opening.name,opening.w,opening.z0,opening.z1],["123",1400,770,2320]);
  assert.equal(form.detailInstances![0]!.label,opening.name);
  const drawings = source.replace(building,path).replace("plan L1 1/50","detail Front 1/20 for:123");
  writeFileSync(entry,drawings);
  const pages = drawingFile(entry);
  assert.match(pages.get("A-02")!,/>W \/ 123</);
  writeFileSync(entry,drawings.replace("for:123","for:"+opening.ref));
  assert.equal(drawingFile(entry).get("A-01"),pages.get("A-01"));
  const command = spawnSync(process.execPath,["--import","tsx","src/cli.ts","section",path,
    "--detail","Front","--for","123","-o",out],{ encoding:"utf8" });
  assert.equal(command.status,0,command.stderr);
  assert.match(readFileSync(out,"utf8"),/data-view="elevation"/);
  writeFileSync(path,text.replace("name:0123","name:-2.5"));
  const signed = spawnSync(process.execPath,["--import","tsx","src/cli.ts","section",path,
    "--detail","Front","--for","-2.5","-o",out],{ encoding:"utf8" });
  assert.equal(signed.status,0,signed.stderr);
});
writeFileSync(join(root,"border.muro"),`drawing 1.0.0
frame P 210,297
  viewport 10,10 190,240
  line 10,260 200,260
  field title 10,280 5
  field scale 140,280 5
`);

test("a saved plan keeps its scale, and switching the schedule leaves the companion plan untouched", () => {
  writeFileSync(entry,source);
  const a = drawingFile(entry);
  const plan = a.get("A-01")!;
  assert.match(plan,/width="210mm" height="297mm"/);
  assert.match(plan,/One &amp; two/);
  assert.match(plan,/>1\/50</);
  const expected = prepareDrawings(parseFile(building)).planSheet({ level:"L1", scale:4/50 });
  assert.ok(plan.includes(expected.svg));
  assert.match(plan,/scale\(0\.25\)/);
  assert.match(a.get("A-02")!,/data-front="authored"/);
  assert.match(a.get("A-02")!,/>650 \/ 2200</);
  writeFileSync(entry,source.replace("columns:1","columns:1 details:none"));
  const b = drawingFile(entry);
  assert.equal(b.get("A-01"),plan);
  assert.match(b.get("A-02")!,/data-front="outline"/);
  assert.match(b.get("A-02")!,/>1400</);
  assert.match(b.get("A-02")!,/>1550</);
});

test("a schedule accounts for every archive opening once, keeping the E3 exception separate", () => {
  const set = join(archive,"drawings.muro");
  const pages = drawingFile(set);
  assert.match(pages.get("A-201")!, /data-detail="ReadingBay"/);
  const section = pages.get("A-201")!;
  assert.match(section,/>CentralVoid<\/text>/);
  assert.doesNotMatch(section,/>h 3820<\/text>/);
  assert.match(section,/>h 3790<\/text>/);
  assert.match(pages.get("A-301")!, /data-of="elevation"/);
  assert.match(pages.get("A-302")!, /data-front="ReadingBay"/);
  assert.match(pages.get("A-203")!, /data-front="Entry"/);
  assert.match(pages.get("A-601")!, /data-view="elevation"/);
  const entryDetail = pages.get("A-602")!;
  assert.match(entryDetail, /data-ref="leafHeight"[^>]*>[\s\S]*?>2294<\/text>/);
  assert.equal(entryDetail.match(/>2350<\/text>/g)?.length, 2);
  const typed = pages.get("A-501")!;
  assert.match(typed, />0 \/ 2350</);
  const rest = new Map([...pages].filter(([k]) => k.startsWith("A-502-")));
  assert.deepEqual([...rest.keys()],["A-502-1","A-502-2","A-502-3"]);
  assert.deepEqual([...typed.matchAll(/data-count="(\d+)"/g)].map(m => Number(m[1])),[20,40,1,15]);
  assert.match(typed,/>Pair\.2 \/ E3</);
  const combined = pages.get("A-504")!;
  assert.match(combined,/data-scale="200" data-of="plan"/);
  assert.match(combined,/data-scale="50" data-of="schedule"/);
  assert.match(combined,/data-tag="Pair\.2"/);
  assert.match(combined,/data-code="Pair\.2"/);
  const table = pages.get("A-503")!;
  assert.deepEqual([...table.matchAll(/data-code="([^"]+)"/g)].map(m=>m[1]),["D","Pair","Pair.2","WBay"]);
  const tags = [...pages.get("A-101")!.matchAll(/data-of="opening" data-ref="([^"]+)" data-tag="([^"]+)"/g)];
  const codes = new Map([...table.matchAll(/data-code="([^"]+)"[^>]*>((?:<g data-of="opening"[^]*?<\/g>)+)/g)]
    .flatMap(m=>[...m[2]!.matchAll(/data-ref="([^"]+)"/g)].map(r=>[r[1]!,m[1]!] as const)));
  assert.equal(tags.length,16);
  assert.equal(codes.size,76);
  for (const [,ref,code] of tags) assert.equal(code,codes.get(ref!));
  assert.equal(tags.filter(t=>t[2]==="Pair.2").length,1);
  assert.match(typed,/>Double</);
  assert.match(typed,/>Entry</);
  assert.match(typed,/>180 \/ 260 \/ 280 \/ 300 \/ 340</);
  const refs = [...[typed,...rest.values()].join("").matchAll(/data-of="opening" data-ref="([^"]+)"/g)].map(m => m[1]);
  const form = deriveBase(parseFile(join(archive,"main.muro")));
  assert.deepEqual(refs.sort(),form.openings.map(o => o.ref).sort());
  assert.equal(refs.length,187);
});

test("drawing composition rejects cycles, building edits, invalid selections and paper overflow", () => {
  for (const [bad,pattern] of [
    [source+'import ./set.muro',/Circular/],
    [source+'over asset W w:200',/Invalid/],
    [source.replace("A-02","A-01"),/duplicate/],
    [source.replace("1/50","1/10"),/needs .* mm/],
    [source.replace("1/50","1/50 details:bogus"),/Unknown opening asset/],
    [source.replace("columns:1","columns:1 columns:2"),/repeated/],
    [source.replace("plan L1","section X1").replace("1/50","1/50 look:S"),/Invalid direction/],
    [source.replace("columns:1","columns:9"),/exceeds its cell/],
  ] as const) {
    writeFileSync(entry,bad);
    assert.throws(() => drawingFile(entry),pattern);
  }
});

test("sheet CLI writes only selected drawings and validates all selected views before writing", () => {
  const dir = join(root,"output");
  function run(...args:string[]) {
    return spawnSync(process.execPath,["--import","tsx","src/cli.ts","sheet",entry,"-o",dir,...args],{encoding:"utf8"});
  }
  writeFileSync(entry,source.replace("columns:1","columns:9"));
  assert.equal(run().status,1);
  assert.ok(!existsSync(dir));
  assert.equal(run("--id").status,2);
  assert.equal(run("--id","A-01").status,0);
  assert.match(readFileSync(join(dir,"A-01.svg"),"utf8"),/One &amp; two/);
  assert.ok(!existsSync(join(dir,"A-02.svg")));
});

test("drawing headers are independent from building versions and sheet identifiers", () => {
  writeFileSync(entry,source.replace("drawing 1.0.0","drawings 1"));
  const legacy = drawingFile(entry);
  writeFileSync(entry,source);
  assert.deepEqual(drawingFile(entry),legacy);
  for (const header of ["drawing 1","drawing 1.0.1","muro 2.0.0"]) {
    writeFileSync(entry,source.replace("drawing 1.0.0",header));
    assert.throws(() => drawingFile(entry),/Expected drawing 1.0.0/);
  }
});

test("legacy opening types survive in plan marks and both schedule selections without changing Form", () => {
  const main = join(root,"legacy.muro");
  writeFileSync(main,`muro 1.9
grid X 0 5000
grid Y 0 3500
level L1 120 h:3000 slab:200
space /L1/a room X1..X2 Y1..Y2
space /out outside:1
asset W window w:1400 h:1550
boundary /L1/a /out
  window W edge:S name:W1
  window w:1400 h:1550 edge:N name:W2`);
  const form = deriveBase(parseFile(main));
  assert.ok(form.openings.every(o => !("asset" in o)));
  writeFileSync(entry,source.replace(building,main).replace("plan L1 1/50","plan L1 1/50 tags:typed")
    + 'drawing A-03 P "Other"\n  schedule untyped 1/20 columns:1\n');
  const pages = drawingFile(entry);
  assert.deepEqual([...pages.get("A-01")!.matchAll(/data-tag="([^"]+)"/g)].map(m => m[1]),["W"]);
  assert.match(pages.get("A-02")!,/data-code="W" data-count="1".*W1/s);
  assert.match(pages.get("A-03")!,/data-code="U01" data-count="1".*W2/s);
});

test("selecting one drawing cannot overwrite a paginated schedule or another declared number", () => {
  const main = join(root,"two-types.muro");
  writeFileSync(main,readFileSync(building,"utf8") + "\n  window w:1200 edge:N\n");
  const set = source.replace(building,main).replace("schedule typed","schedule all");
  for (const id of ["A-02-1","a-02-2"]) {
    writeFileSync(entry,set.replace("A-01",id));
    for (const selected of [undefined,id,"A-02"]) assert.throws(() => drawingFile(entry,selected),/Duplicate output number/);
  }
  const output = join(root,"conflict");
  for (const id of ["a-02-2","A-02"]) {
    const cli = spawnSync(process.execPath,["--import","tsx","src/cli.ts","sheet",entry,"--id",id,"-o",output],{encoding:"utf8"});
    assert.equal(cli.status,1);
    assert.match(cli.stderr,/Duplicate output number/);
    assert.ok(!existsSync(output));
  }
  writeFileSync(entry,set.replace("A-01","A-02-3"));
  const all = drawingFile(entry);
  assert.deepEqual([...all.keys()],["A-02-3","A-02-1","A-02-2"]);
  for (const id of ["A-02-3","A-02"]) {
    for (const [key,svg] of drawingFile(entry,id)) assert.equal(svg,all.get(key));
  }
});

test("shared drawings keep independent scales, validate layout and isolate SVG references", () => {
  const multi = source.split("  plan")[0] + `  elevation S 1/100 box:0,0,190,108 caption:South
  elevation S 1/80 box:0,114,190,120 caption:Front
`;
  writeFileSync(entry,multi);
  const svg = drawingFile(entry).get("A-01")!;
  assert.match(svg,/>As shown</);
  for (const i of [0,1]) {
    assert.ok(svg.includes(`id="view-${i}-opening-front-0"`));
    assert.ok(svg.includes(`url(#view-${i}-opening-front-0)`));
  }
  for (const [bad,pattern] of [
    [multi.replace("0,114","0,90"),/overlap/],
    [multi.replace("0,114","0,125"),/outside/],
    [multi.replace(" box:0,114,190,120",""),/needs a box/],
    [multi.replace("190,120","0,120"),/Invalid paper/],
    [multi.replace("1/80","1/20"),/needs .* mm/],
    [source.replace("One & two","W".repeat(30)),/Title text overlap/],
    [source.replace("One & two","W".repeat(48)),/outside paper/],
  ] as const) {
    writeFileSync(entry,bad);
    assert.throws(()=>drawingFile(entry),pattern);
  }
});

test("opening marks and tabular columns follow sheet selection without changing group identity", () => {
  const input=source.replace("1/50","1/50 tags:all details:none")
    .replace("columns:1","fields:qty,front,code,height widths:20,90,40,40");
  writeFileSync(entry,input);
  const output = drawingFile(entry);
  assert.match(output.get("A-01")!,/data-tag="W"/);
  assert.match(output.get("A-02")!,/>QTY<.*>FRONT<.*>CODE<.*>HEIGHT<.*data-code="W".*data-front="authored"/s);
  writeFileSync(entry,input.replace("fields:","details:none fields:"));
  const changed = drawingFile(entry);
  assert.match(changed.get("A-02")!,/data-code="W".*data-front="outline"/s);
  assert.equal(changed.get("A-01"),output.get("A-01"));
  for (const [bad,pattern] of [
    [input.replace("qty,","fire,qty,"),/widths/],
    [input.replace("qty,","code,"),/schedule field/],
    [input.replace("qty,","bad,"),/schedule field/],
    [input.replace("20,90","30,90"),/widths/],
    [input.replace("20,90","20,30"),/exceeds its cell/],
    [input.replace("tags:all","tags:bad"),/Expected tags/],
  ] as const) {
    writeFileSync(entry,bad);
    assert.throws(()=>drawingFile(entry),pattern);
  }
});

test("sheet language localizes generated captions only and preserves written Japanese", () => {
  const label = "\u56f3\u9762\u540d\u79f0", title = "\u5efa\u5177\u8868", room = "\u66f8\u5eab", project = "\u8cc7\u6599\u9928", id="\u610f\u5320-1";
  const lead = "\u4e0a\u67a0", note = "\u5358\u4f4d\u306f\u30df\u30ea\u30e1\u30fc\u30c8\u30eb", literal = "\u8a2d\u8a08 & \u88fd\u56f3";
  const main = join(root,"jp.muro");
  writeFileSync(main,readFileSync(building,"utf8").replace("grid X","name "+project+"\ngrid X")
    .replace(" room X1..X2 Y1..Y2"," room X1..X2 Y1..Y2 name:"+room)
    .replace("  bind opening",`  elevation note N L 0,500 "${lead}"\n  bind opening`));
  const settings = `drawing 1.0.0
language ja
source "${main}"
frame Paper 420,297
  viewport 10,10 400,225
  label title 110,260 3
  field title 110,272 5
  field project 15,272 5
  text "${literal}" 205,272 4
drawing ${id} Paper "${title}"
  schedule typed 1/30 fields:code,front,qty
  note "${lead}" 205,225 222,243 3.5
  text "${note}" 12,245 3
drawing D Paper "Front"
  detail Front 1/20
drawing P Paper "Plan"
  plan L1 1/50`;
  writeFileSync(entry,settings);
  const ja = drawingFile(entry);
  for (const s of [label,title,project,lead,note,"\u8a2d\u8a08 &amp; \u88fd\u56f3","\u5efa\u5177\u7b26\u53f7","\u59ff\u56f3","\u6570\u91cf",'xml:lang="ja"'])
    assert.ok(ja.get(id)!.includes(s),s);
  for (const s of [lead,"\u59ff\u56f3","\u958b\u53e3\u5e45"]) assert.ok(ja.get("D")!.includes(s),s);
  for (const s of [room,"\u5e73\u9762\u56f3"]) assert.ok(ja.get("P")!.includes(s),s);
  writeFileSync(entry,settings.replace("language ja","language en"));
  const en = drawingFile(entry);
  assert.ok(en.get(id)!.includes(">TITLE<"));
  assert.ok(en.get(id)!.includes(`>${title}<`));
  assert.ok(en.get("D")!.includes(lead));
  for (const change of ["language jp","language ja\nlanguage en"]) {
    writeFileSync(entry,settings.replace("language ja",change));
    assert.throws(()=>drawingFile(entry),/Declare language/);
  }
});

test("the same Japanese detail name resolves in the schedule, the drawing and the CLI", () => {
  const id = "\u30ac\u30e9\u30b9\u7a93", ref = id.normalize("NFD");
  assert.notEqual(id,ref);
  const path = join(root,"nfc.muro");
  const buildingText = readFileSync(building,"utf8").replace("detail Front","detail "+ref).replace("detail:Front","detail:"+id);
  writeFileSync(path,buildingText);
  const model = parseFile(path);
  assert.deepEqual(Object.keys(JSON.parse(toCanonical(model)).details),[id]);
  assert.equal(deriveBase(model).openings[0]!.w,1400);
  writeFileSync(entry,source.replace(building,path).replace("source ","language ja\nsource ")
    .replace("plan L1 1/50","detail "+ref+" 1/20"));
  const pages = drawingFile(entry);
  for (const n of ["A-01","A-02"]) assert.ok(pages.get(n)!.includes(">"+id+"<"));
  const command = spawnSync(process.execPath,["--import","tsx","src/cli.ts","section",path,
    "--language","ja","--detail",ref,"-o",join(root,"nfc.svg")],{ encoding:"utf8" });
  assert.equal(command.status,0,command.stderr);
  assert.ok(readFileSync(join(root,"nfc.svg"),"utf8").includes(">"+id+"<"));
  for (const invalid of ["2"+ref,ref+".a",ref+"/a"]) {
    writeFileSync(path,buildingText.replace(ref,invalid));
    assert.throws(()=>parseFile(path),/Expected detail/);
  }
});
