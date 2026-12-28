import assert from "node:assert/strict";
import { test } from "node:test";
import { derive } from "../src/core/derive.js";
import { checkDiagnostics } from "../src/core/diagnose.js";
import { semanticDiff, renderDiff } from "../src/core/diff.js";
import { parse, parseFiles } from "../src/core/parse.js";

const entry = `muro 1.9
grid X 0 9600
grid Y 0 4800
level L1 150 h:2700 slab:200
level R 3050 slab:200
space /L1/a room X1..X2 Y1..Y2
space /out outside:1
asset W window w:1300 h:1400 sill:700
boundary /L1/a /out edge:S
  window W at:0.25 name:Moved
  window w:1300 h:1400 at:0.75 name:Fixed
boundary /L1/a /out edge:N
  door w:900 h:1900 sill:40`;
const next = entry.replace("1.9", "2.0.0");

test("diff exposes head and bottom changes when identical declarations change meaning", () => {
  const a = parse(entry), b = parse(next);
  const ranges = (model: typeof a) => derive(model).openings.map(o => [o.z0, o.z1]);
  assert.deepEqual(ranges(a), [[150,2050],[750,2150],[750,2150]]);
  assert.deepEqual(ranges(b), [[190,2090],[850,2250],[750,2150]]);
  const fields = semanticDiff(a,b).boundaries.changed.flatMap(d => d.fields);
  assert.deepEqual(fields.map(f => [f.from,f.to]), [["0..1900","40..1940"],["600..2000","700..2100"]]);
  assert.match(fields[1]!.field,/Moved/);
  assert.match(renderDiff(semanticDiff(b,a)).join("\n"),/700\.\.2100.*600\.\.2000/);
  assert.equal(semanticDiff(b, parse(next.replace("2.0.0","2.0"))).boundaries.changed.length,0);
});

test("a late type change, explicit exception and invalid head remain visible during migration", () => {
  const revise = "over asset W w:1600 sill:1700";
  const read = (base:string) => parseFiles({ main:base.replace("window W at:", "window W w:1300 at:") + "\nimport change", change:revise }, "main");
  const a = read(entry), b = read(next);
  assert.equal(derive(b).openings.find(o => o.name === "Moved")!.w, 1300);
  assert.ok(checkDiagnostics(b).some(d => d.code === "OPN11"));
  assert.ok(!checkDiagnostics(a).some(d => d.code === "OPN11"));
  assert.match(renderDiff(semanticDiff(a,b)).join("\n"), /1700\.\.3100/);
});

import { migration } from "../src/migrate.js";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { join,resolve } from "node:path";
import { tmpdir } from "node:os";
import { parseFile } from "../src/parse-file.js";

test("a dry run reports types, positions and changed paper, and an explicit patch retains legacy openings",()=>{
  const root=mkdtempSync(join(tmpdir(),"koyu-migrate-"));
  const file=join(root,"house.muro"),set=join(root,"set.muro");
  const src=entry.replace("name:Fixed",'name:"Fixed sill:label #sill:word"').replaceAll("\n","\r\n")+" # sill:200";
  writeFileSync(file,src);
  writeFileSync(set,`drawing 1.0.0
source house.muro
frame P 420,297
  viewport 10,10 400,277
drawing A P "South"
  elevation S 1/100
drawing B P "Measured areas"
  areas L1 1/100
drawing C P "Schedule"
  schedule all 1/100 rows:2
`);
  const r=migration(file,false,set).report;
  assert.deepEqual(r.pages!.affected,["A","C"]);
  assert.equal(r.changed,2);
  assert.equal(r.types[0]!.changed,1);
  assert.equal(r.placements[0]!.before.bottom,600);
  assert.equal(r.placements[0]!.after.bottom,700);
  assert.equal(migration(file,true,set).report.changed,0);
  const cli=(...args:string[])=>spawnSync(process.execPath,["--import",resolve("node_modules/tsx/dist/loader.mjs"),
    resolve("src/cli.ts"),"migrate",...args],{cwd:root,encoding:"utf8"});
  const batch=cli("missing.muro","house.muro","--json");
  assert.equal(batch.status,1);
  assert.deepEqual(JSON.parse(batch.stdout).map((a:{ok:boolean})=>a.ok),[false,true]);
  const out=cli("house.muro","--keep-positions","--patch");
  assert.equal(out.status,0,out.stderr);
  assert.equal(readFileSync(file,"utf8"),src);
  const apply=spawnSync("git",["apply","-"],{cwd:root,input:out.stdout,encoding:"utf8"});
  assert.equal(apply.status,0,apply.stderr);
  assert.equal(readFileSync(file,"utf8"),src.replace("1.9","2.0.0").replace("sill:700","legacy.sill:700").replace("sill:40","legacy.sill:40"));
  assert.deepEqual(derive(parseFile(file)).openings.map(o=>[o.z0,o.z1]),[[150,2050],[750,2150],[750,2150]]);
});

test("a rejected patch and a comparison without movement preserve entry and layer bytes", t => {
  const root = mkdtempSync(join(tmpdir(),"koyu-migrate-read-"));
  t.after(() => rmSync(root,{recursive:true,force:true}));
  const files = ["main.muro","late"].map(f => join(root,f));
  const bytes = () => files.map(f => readFileSync(f));
  writeFileSync(files[0]!,entry.split("boundary /L1/a /out edge:N")[0]!.replaceAll("\n","\r\n")+"import late\r\n");
  for (const reject of [true,false]) {
    writeFileSync(files[1]!,reject ? "over asset W w:1800 sill:1700\r\n" : "# No change\r\n");
    const original = bytes();
    const result = spawnSync(process.execPath,["--import",resolve("node_modules/tsx/dist/loader.mjs"),
      resolve("src/cli.ts"),"migrate","main.muro","--keep-positions",reject ? "--patch" : "--json"],
      {cwd:root,encoding:"utf8"});
    assert.deepEqual(bytes(),original);
    assert.equal(result.status,reject ? 1 : 0,result.stderr);
    if (reject) {
      assert.equal(result.stdout,"");
      assert.match(result.stderr,/changed placements/);
    } else assert.equal(JSON.parse(result.stdout)[0].changed,0);
  }
});

test("preservation detects a late asset width, layer patches and legacy key conflicts",()=>{
  const root=mkdtempSync(join(tmpdir(),"koyu-asset-"));
  const file=join(root,"entry"),lib=join(root,"late");
  writeFileSync(file,entry.split("boundary /L1/a /out edge:N")[0]+"\nimport late");
  writeFileSync(lib,"over asset W w:1800 sill:1700");
  const result=migration(file,true).report;
  assert.equal(result.ok,false);
  assert.equal(result.changed,1);
  assert.equal(result.placements.find(o=>o.changed)!.after.width,1800);
  assert.ok(migration(file).report.diagnostics.some(d=>d.code==="OPN11"));
  writeFileSync(lib,"over /L1/a /out\n  = window Moved sill:1350");
  assert.equal(migration(file,true).report.changed,0);
  writeFileSync(lib,"over asset W legacy.sill:1700");
  assert.throws(()=>migration(file,true),/already in use/);
});
