import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { mkdtempSync, realpathSync, readFileSync, writeFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { checkDrawings, listDrawings, loadDrawingSet, renderDrawings, diffDrawings } from "../src/parse-file.js";
import { check } from "../src/core/diagnose.js";
import { parse } from "../src/core/parse.js";
import { deriveBase } from "../src/core/derive.js";
import { auditDrawings,reviewProjections } from "../src/drawing-audit.js";

const body=readFileSync("conformance/cases/coordinated-parts/main.muro","utf8")
  .replace("window detail:Bay","window name:Bay1 detail:Bay");
const source=`drawing 1.0.0
source "./parts.muro"
info office Koyu
revision R1 2026-12-20 "First issue"
frame A3 420,297
  viewport 10,10 400,248
  field office 10,277 3
  field title 80,277 4
  field change 180,277 3
  field revision 284,277 3
  field number 360,277 4
drawing A0 A3 "Index"
  index all 1/1
drawing A1 A3 "Level one"
  plan L1 1/50 refs:A2,A3,A4 tags:all
drawing A2 A3 "Section"
  section X1+3000 1/50 refs:A3 dims:both levels:all
drawing A3 A3 "Bay"
  detail Bay 1/20 for:Bay1
drawing A4 A3 "Schedule"
  schedule all 1/30 refs:A3 columns:1
drawing A5 A3 "Elevation"
  elevation S 1/50`;

function inputs(text=source,building=body) {
  const dir=realpathSync.native(mkdtempSync(join(tmpdir(),"muro-preflight-")));
  const entry=join(dir,"set.muro"), file=join(dir,"parts.muro");
  writeFileSync(file,building);
  writeFileSync(entry,text);
  return {dir,entry,file};
}

test("preflight finds a cut-only mismatch and a second problem on a different sheet",()=>{
  const raised=body.replace("detail Bay\n","  area X1..X2 Y1..Y1+1000 name:step floor-z:L1+150\ndetail Bay\n");
  assert.deepEqual(check(parse(raised)).errors,[]);
  const {entry,dir}=inputs(source.replace("elevation S","elevation X"),raised);
  const result=checkDrawings(entry);
  assert.equal(result.ok,false);
  assert.ok(result.errors.some(s=>/A2.*floor/.test(s)),result.errors.join("\n"));
  assert.ok(result.errors.some(s=>/A5.*Invalid face/.test(s)));
  const cli=spawnSync(process.execPath,["--import","tsx","src/cli.ts","sheet",entry,"--check","--json"],{encoding:"utf8"});
  assert.equal(cli.status,1);
  assert.deepEqual(JSON.parse(cli.stdout),result);
  assert.deepEqual(readdirSync(dir).sort(),["parts.muro","set.muro"]);
});

test("a set lists its resolved fields, references the same station and detail, and limits page impact",()=>{
  const {entry,file}=inputs();
  const set=loadDrawingSet(entry);
  assert.equal(listDrawings(set).drawings[1]!.views[0]!.options.refs,"A2,A3,A4");
  const out=renderDrawings(set);
  assert.match(out.get("A1")!,/data-of="reference" data-ref="A2"/);
  assert.match(out.get("A2")!,/data-of="reference" data-ref="A3"/);
  assert.match(out.get("A0")!,/First issue/);
  const report=checkDrawings(set);
  assert.deepEqual(report.errors,[]);
  assert.deepEqual(report.warnings,[]);
  assert.equal(report.checks.references,5);
  assert.equal(report.checks.printedGroups,1);
  const change=loadDrawingSet(entry,p=>p===entry ? source.replace('  detail Bay','  revision R2 2026-12-21 Updated\n  detail Bay'):undefined);
  assert.deepEqual(diffDrawings(set,change).settings,["A3"]);
  assert.deepEqual(diffDrawings(set,change).affected,["A0","A3"]);
  const changed=loadDrawingSet(entry,p=>p===file ? body.replace('"Pane"','"Panel"'):undefined);
  assert.deepEqual(diffDrawings(set,changed).affected,["A3"]);
  assert.deepEqual(diffDrawings(set,changed).settings,[]);
  assert.deepEqual(diffDrawings(set,entry).affected,[]);
});

test("broken reference, missing detail placement and incompatible schedule selection fail preflight",()=>{
  for(const [from,to,match] of [["A2,A3","A2,BAD",/invalid reference/],["for:Bay1","for:Bay2",/Bay/],
      ["schedule all 1/30 refs:A3 columns:1","schedule door 1/30 columns:1",/absent from linked/],
      ["refs:A2,A3,A4","refs:A5",/Invalid target/],["plan L1 1/50","plan L1 1/50 crop:0,0,-1,30",/crop/]] as const){
    const r=checkDrawings(inputs(source.replace(from,to)).entry);
    assert.equal(r.ok,false);
    assert.match(r.errors.join(" "),match);
  }
});

test("the audit compares the printed tag and quantity with placements, and catches lost plan matter",()=>{
  const set=loadDrawingSet(inputs().entry);
  const pages=renderDrawings(set);
  pages.set("A4",pages.get("A4")!.replace('data-count="1"','data-count="2"'));
  pages.set("A1",pages.get("A1")!.replace('data-tag="U01"','data-tag="Wrong"'));
  const form=deriveBase(set.model);
  form.slabs=form.slabs.filter(s=>s.kind!=="floor");
  const errors:string[]=[];
  reviewProjections(set.model,form,{errors,warnings:[],checks:{}});
  auditDrawings(set.model,form,set.drawings,pages,{errors,warnings:[],checks:{}});
  for(const re of [/A4 printed count/,/A1 missing tag/,/Missing floor/]) assert.match(errors.join(" "),re);
});

test("printed detail dimensions and grid labels must still agree with their measurements",()=>{
  const set=loadDrawingSet(inputs(source.replace("plan L1 1/50","plan L1 1/50 dims:both")).entry);
  const pages=renderDrawings(set);
  const verify=()=>{
    const errors:string[]=[];
    auditDrawings(set.model,deriveBase(set.model),set.drawings,pages,{errors,warnings:[],checks:{}});
    return errors;
  };
  assert.deepEqual(verify(),[]);
  pages.set("A3",pages.get("A3")!.replace(/(data-of="dim" data-ref="height".*?<text[^>]*>)1400</s,"$1wrong<"));
  pages.set("A1",pages.get("A1")!.replace(/(data-mm="6000"[^>]*>)6000</,"$1wrong<"));
  const errors=verify().join("\n");
  assert.match(errors,/A3 printed dimension Bay section height/);
  assert.match(errors,/A1 printed grid dimension 6000/);
  const good=renderDrawings(set).get("A1")!;
  pages.set("A1",good.replace(/data-mm="6000"([^>]*)>6000</,'data-mm="5000"$1>5000<'));
  assert.match(verify().join("\n"),/A1 printed grid dimension 5000/);
  pages.set("A1",good.replace(/<text [^>]*data-mm="6000"[^>]*>6000<\/text>/,""));
  assert.match(verify().join("\n"),/A1 missing grid dimension/);
});

test("imported information has one definition and the entry can replace a value once",()=>{
  const text=source.replace("info office Koyu","import ./info.muro\ninfo office Koyu");
  const {entry,dir}=inputs(text);
  writeFileSync(join(dir,"info.muro"),"drawing 1.0.0\ninfo office Shared\ninfo client Example");
  assert.equal(listDrawings(entry).drawings[0]!.info.office,"Koyu");
  assert.equal(listDrawings(entry).drawings[0]!.info.client,"Example");
  writeFileSync(entry,text+"\ninfo office Again");
  assert.throws(()=>loadDrawingSet(entry),/Duplicate info/);
});

test("drawing diagnostics use the entry and the reported location of imported definitions",()=>{
  const helper=createRequire(import.meta.url)("../editors/vscode/drawing.js");
  assert.ok(helper.isDrawing("# Name\n\n"+source));
  assert.ok(!helper.isDrawing(body));
  const diag=helper.messages({errors:["frame.muro:9: Wrong","A2: Missing subject"],warnings:[]},source);
  assert.equal(diag[0].file,"frame.muro");
  assert.equal(diag[0].line,9);
  assert.equal(source.split("\n")[diag[1].line-1]!.split(" ")[1],"A2");
});

test("paper dimensions, cut styles, level marks and optional specification fields are rendered",()=>{
  const cfg=source.replace("plan L1 1/50","plan L1 1/50 dims:both grid-line:dash cut-width:0.35 hatch:diagonal")
    .replace("elevation S 1/50","elevation S 1/50 levels:none")
    .replace("columns:1","fields:code,rooms,placements,shop.glass");
  const pages=renderDrawings(inputs(cfg,body.replace("name:Bay1","name:Bay1 shop.glass:Clear")).entry);
  for(const x of ['data-dims="chain"','data-dims="overall"','stroke-dasharray="4 3"','stroke-width="1.4"',
      'fill="url(#cut-hatch)"','data-mm="6000"','data-mm="5000"']) assert.ok(pages.get("A1")!.includes(x),x);
  assert.match(pages.get("A2")!,/data-level="FL \+0"/);
  assert.match(pages.get("A2")!,/data-mm="4000"/);
  assert.doesNotMatch(pages.get("A5")!,/>L1<|>z 0</);
  assert.match(pages.get("A4")!,/>Clear</);
  assert.match(pages.get("A4")!,/\/L1\/a, \/out/);
  for(const option of ["grid-line:broken","hatch:cross","cut-width:-1","levels:bad","dims:no"])
    assert.equal(checkDrawings(inputs(source.replace("dims:both",option)).entry).ok,false);
});

test("detail labels separate at a common elbow and a paper leader cannot run through lettering",()=>{
  const notes=body.replace("  section dim", '  plan note second Glass.p1 1240,80 "Another pane"\n  section dim');
  const out=renderDrawings(inputs(source,notes).entry).get("A3")!;
  assert.match(out,/data-shift="-?[1-9]\d*"/);
  const bad=inputs(source.replace('  index all','  note "Across" 5,276 60,276 3\n  index all'));
  assert.match(checkDrawings(bad.entry).errors.join(" "),/leader crosses text/);
});
