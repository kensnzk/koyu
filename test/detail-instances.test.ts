import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { checkDiagnostics } from "../src/core/diagnose.js";
import { derive, type Form } from "../src/core/derive.js";
import { semanticDiff } from "../src/core/diff.js";
import { parse, parseFiles } from "../src/core/parse.js";
import { toCanonical } from "../src/core/model.js";
import { elevationForm, sectionArea, sectionForm, type FormSection } from "../src/core/section.js";
import { referenceCut, svgSection } from "../src/draw/section.js";
import { svgDetail } from "../src/draw/detail.js";
import { detailSheet, sceneOf, svgPlan, svgElevation, svgAxo } from "../src/draw/index.js";

const input = (name: string) => readFileSync(new URL("./muro-" + name + ".muro", import.meta.url), "utf8");
const a = input("hosts"), b = input("scopes");
const ordinary = a.replace(/ insert:(left|right)/g, "");
const readRoom = b.replace("  bind ceiling height:Datum.y", "").replace("Crown.y+gap", "host.ceiling").replace("detail:Aperture daylight", "h:2795 daylight")
  .replace("scope:opening", "scope:both");
const instance = (form: Form, name: string) => form.detailInstances!.find(i => i.label === name)!;
const slice = (form: Form, at = 3000, look: "W" | "E" = "W") => sectionForm(form, {axis:"X", at, look});
const near = (a: number, b: number) => assert.ok(Math.abs(a-b) < 1e-7, a + " vs " + b);
const error = (source: string, count = 1) => {
  const errors = checkDiagnostics(parse(source));
  assert.deepEqual(errors.map(d => d.code), Array(count).fill("OPN12"));
  assert.equal(errors[0]!.severity, "error");
  assert.throws(() => derive(parse(source)), /Detail/);
  return errors[0]!.message;
};
const distance = (form: Form, label: string, id: string) => {
  const d = instance(form, label).shapes.find(s => s.id === id);
  assert.ok(d?.kind === "dim");
  return Math.hypot(d.b.y - d.a.y, d.b.x - d.a.x);
};

test("the same detail reads the two real wall depths in plan, section and both dimension strings", () => {
  for (const t of [220, 300, 267.5]) {
    const m = parse(a.replace("t:300","t:"+t));
    assert.deepEqual(checkDiagnostics(m), []);
    const f = derive(m);
    for (const [key, depth] of [["W1",t],["W2",220]] as const) {
      const d = instance(f,key);
      assert.equal(d.host.thickness, depth);
      assert.equal(distance(f,key,"wall_dim"),depth);
      assert.equal(distance(f,key,"substrate_width"),depth);
      assert.deepEqual(d.wall!.map(p=>p.y),[-depth/2,depth/2]);
      const svg = detailSheet(f, { name: "J", opening: key }).svg;
      assert.ok(svg.includes(">" + depth + "</text>"));
      assert.doesNotMatch(svg,/NaN|undefined|Infinity/);
    }
    assert.ok(toCanonical(m).includes("host.half"));
    assert.ok(!f.details!.some(d => d.name === "J"));
  }
  assert.match(error(a.replace("let half host.half", "let half 110")), /W1.*220 mm.*300 mm/);
  assert.match(error(a.replace("A -half,", "A -half+9,"),2), /seam/);
});

test("an opening application can omit the ceiling without leaving its paths, labels, points or dimensions", () => {
  const m = parse(b), f = derive(m);
  assert.deepEqual(checkDiagnostics(m), []);
  const full = instance(f,"Beta"), partial = instance(f,"Delta");
  assert.equal(full.ceiling,2765);
  assert.equal(partial.ceiling,undefined);
  assert.equal(partial.host.scope, "opening");
  assert.ok(!partial.points.some(p => p.id === "Datum"));
  assert.doesNotMatch(svgDetail(partial),/Datum|Board|Bracket|Ceiling datum|Separation|2765/);
  assert.match(svgDetail(full), /Ceiling datum/);
  assert.deepEqual(full.opening,partial.opening);
  assert.equal(distance(f,"Beta","Separation"),470);
  for (const value of [" scope:both",""]) {
    assert.match(error(b.replace(" scope:opening",value)), /Delta.*archive.*2765.*2460.*305/);
  }
  const legacy = input("independent").replace("archive /yard t:224","archive /yard t:224\n  window detail:Aperture name:Delta edge:W at:0.5");
  assert.match(error(legacy),/Delta.*305 mm/);
  assert.match(error(legacy.replace("name:Delta","name:Delta scope:opening")),/group ceiling/);
});

test("a room can drive the ceiling marks or be driven by a static binding, without cycles", () => {
  const f = derive(parse(readRoom));
  assert.equal(instance(f,"Delta").ceiling,2460);
  assert.equal(distance(f,"Delta","Separation"),165);
  assert.equal(distance(f,"Beta","Separation"),470);
  assert.equal(distance(derive(parse(readRoom.replace("h:2490","h:2520"))),"Delta","Separation"),195);
  assert.deepEqual(sceneOf(f),sceneOf(derive(parse(b))));
  assert.throws(()=>parse(b.replace("Crown.y+gap","host.ceiling")),/ceiling detail/);
  assert.throws(()=>parse(a.replace("let span 1640","let span host.t")),/cannot depend/);
  assert.throws(()=>parse(b.replace("let gap 470","let gap host.ceiling")),/group ceiling/);
  assert.throws(()=>parse(a.replace("host.half","host.unknown")),/Unknown detail length/);
  assert.match(error(a.replace("name:W1","name:W1 scope:both")),/ceiling binding/);
  assert.match(error(readRoom.replace("h:2490","h:2490 ceiling:0")),/no ceiling/);
});

test("a top-storey ceiling moves its own roof and only a new maximum raises all wall tops", () => {
  const form = (source: string) => {
    const model = parse(source);
    assert.deepEqual(checkDiagnostics(model), []);
    return derive(model);
  };
  const before = form(readRoom);
  const lower = form(readRoom.replace("h:2490", "h:2520"));
  const higher = form(readRoom.replace("h:2795", "h:2895"));
  const fromDetail = form(b.replace("let gap 470", "let gap 570"));
  const roof = (f: Form, room: string) =>
    f.slabs.find(s => s.kind === "roof" && s.space === "/N7/survey/" + room)!.z1;
  const walls = (f: Form) => f.boundaries.filter(w => w.kind === "wall").map(w => w.material!.z1);
  assert.equal(walls(before).length, 10);
  assert.deepEqual(walls(before), Array(10).fill(3430));
  assert.deepEqual(walls(lower), walls(before));
  assert.deepEqual(walls(higher), Array(10).fill(3530));
  assert.deepEqual([before, lower, higher].map(f => roof(f, "archive")), [3125, 3155, 3125]);
  assert.deepEqual([before, lower, higher].map(f => roof(f, "workroom")), [3430, 3430, 3530]);
  assert.deepEqual([before, lower, higher].map(f => roof(f, "access")), [3245, 3245, 3245]);
  assert.equal(distance(lower, "Delta", "Separation"), 195);
  assert.equal(distance(higher, "Beta", "Separation"), 570);
  assert.deepEqual(sceneOf(higher), sceneOf(fromDetail));
  assert.deepEqual(higher.openings, before.openings);
  assert.deepEqual(lower.openings, before.openings);
});

test("a full crossing cuts actual holes only in the selected foreground wall and leaf", () => {
  const m = parse(a), f = derive(m), base = derive(parse(ordinary));
  const sum = (s:FormSection) => s.entities.filter(e=>e.class==="cut").reduce((n,e)=>n+sectionArea(e.polygon),0);
  const other = (s:FormSection, ref:string, wall:string) => s.entities.filter(
    e=>e.class!=="cut" || (e.ref!==ref && e.ref!==wall));
  for (const [at,label,depth,centre,sign] of [[3000,"W1",300,750,1],[8200,"W2",220,6050,-1]] as const) {
    for(const look of ["W","E"] as const) {
      const raw = slice(base,at,look), cut = slice(f,at,look);
      assert.equal(cut.replacements!.length,1);
      const r = cut.replacements![0]!;
      assert.equal(r.ref,instance(f,label).ref);
      const k = Math.hypot(1,0.25);
      near(r.across,sign*(look==="W"?1:-1)*k);
      near(r.centre,(look==="W"?1:-1)*centre);
      near(r.clip.right-r.clip.left,depth*k);
      assert.deepEqual([r.clip.bottom,r.clip.top],[540,2655]);
      near(sum(raw)-sum(cut),depth*k*(2655-540));
      assert.deepEqual(other(cut,r.ref,r.boundaryRef),other(raw,r.ref,r.boundaryRef));
      assert.equal(cut.entities.filter(e=>e.ref===r.ref && e.class==="cut").length,0);
      assert.ok(r.paths.length>10 && r.paths.every(p=>p.view==="section"));
      const svg=svgSection(m,{axis:"X",at,look,scale:1});
      assert.match(svg,/data-detail="J" clip-path/);
      assert.doesNotMatch(svg,/data-ref="(wall_dim|jambL|label_a)"|NaN/);
      const gasket = r.paths.find(p=>p.id==="gasket")!;
      const arc = gasket.segments.find(s=>s.kind==="arc")!;
      const sweep = arc.ccw === (r.across>0)?0:1;
      assert.ok(svg.includes("A"+(5*Math.abs(r.across))+" 5 0 0 "+sweep+" "));
    }
  }
  const normal = sectionForm(f,{cut:referenceCut(m,"Normal")!}).replacements![0]!;
  near(normal.clip.right-normal.clip.left,300);
  near(Math.abs(normal.across),1);
});

test("partial jambs, parallel views, misses, other projections and all 3D stay on the body path", () => {
  const m = parse(a), plain = parse(ordinary), f = derive(m), base = derive(plain);
  for (const at of [1000,3800,3820,3920]) {
    assert.deepEqual(slice(f,at),slice(base,at));
    assert.equal(svgSection(m,{axis:"X",at}),svgSection(plain,{axis:"X",at}));
  }
  const along = {cut:{x1:0,y1:0,x2:6000,y2:1500}};
  assert.deepEqual(sectionForm(f,along),sectionForm(base,along));
  assert.deepEqual(sceneOf(f),sceneOf(base));
  assert.deepEqual(elevationForm(f,"S"),elevationForm(base,"S"));
  assert.equal(svgElevation(m,{face:"S"}),svgElevation(plain,{face:"S"}));
  assert.equal(svgPlan(m),svgPlan(plain));
  assert.equal(svgAxo(m),svgAxo(plain));
  assert.equal(slice(derive(parse(a.replace("span 1640","span 2140"))),3920).replacements?.length,1);
  assert.equal(slice(derive(parse(a.replace("base 720","base 890")))).replacements![0]!.clip.bottom,710);
});

test("a local arc edit reaches the inserted detail and its sheet, independent of solids", () => {
  const m = parse(a), n = parse(a.replace("base+20 -glass","base+23 -glass"));
  const f = derive(m), g = derive(n);
  assert.notDeepEqual(slice(f).replacements,slice(g).replacements);
  assert.deepEqual(slice(f).entities,slice(g).entities);
  assert.notEqual(svgSection(m,{axis:"X",at:3000}),svgSection(n,{axis:"X",at:3000}));
  assert.deepEqual(sceneOf(f),sceneOf(g));
  assert.equal(svgPlan(m),svgPlan(n));
});

test("a second building maps 224 mm to 280 mm in the oblique cut and 224 mm on the normal",()=>{
  const m=parse(b), f=derive(m);
  const normal=sectionForm(f,{cut:referenceCut(m,"Probe")!}).replacements![0]!;
  const oblique=slice(f,3150).replacements![0]!;
  near(normal.clip.right-normal.clip.left,224);
  near(oblique.clip.right-oblique.clip.left,280);
  assert.equal(normal.ref,instance(f,"Beta").ref);
  assert.equal(slice(f,270).replacements,undefined);
  assert.match(svgSection(m,{axis:"X",at:3150,scale:1}),/data-ref="Lip"[^>]*A30 24/);
});

test("bad geometry, wrong scope and missing seam references fail with provenance", () => {
  assert.throws(()=>parse(a.replace(" D C\n"," half,C.y C\n")),/anchor|seams/);
  assert.throws(()=>parse(a.replace("replace A B C D","replace A D C B")),/straight edges/);
  assert.match(error(a.replace("A -half,base-330","A -half,base+1"),2),/enclose/);
  assert.match(error(b.replace("replace LL LR UL UR","").replace("name:Delta insert:right","name:Delta")),/seams/);
  assert.throws(()=>parse(a.replace("door w:900","door scope:opening w:900")),/require a detail/);
  assert.throws(()=>parse(a.replace("insert:left","insert:side")),/insert:left/);
  const main=b.replace("scope:opening","scope:both");
  const d=checkDiagnostics(parseFiles({"main":"muro 2.0\nimport building","building":main.replace("muro 2.0","")},"main"));
  assert.equal(d[0]!.file,"building");
  assert.deepEqual(d[0]!.path,["/N7/survey/archive","/yard"]);
  assert.notEqual(toCanonical(parse(b)),toCanonical(parse(main)));
  assert.match(JSON.stringify(semanticDiff(parse(b),parse(main))),/scope/);
});

test("a single cut can replace two openings independently without changing the bodies", () => {
  const source = readFileSync(new URL("../conformance/cases/detail-hosts/main.muro", import.meta.url), "utf8");
  const one = derive(parse(source)), two = derive(parse(source.replace("name:Two", "name:Two insert:right")));
  const first = slice(one,2100), both = slice(two,2100);
  assert.equal(first.replacements!.length,1);
  assert.equal(both.replacements!.length,2);
  assert.deepEqual(both.replacements!.map(d=>[d.centre,d.clip.right-d.clip.left,d.across]),[[3600,220,-1],[0,300,1]]);
  assert.deepEqual(first.replacements![0],both.replacements![1]);
  assert.deepEqual(sceneOf(one),sceneOf(two));
});

test("host-dependent section anchors outside a replacement cannot remove the opening", () => {
  assert.match(error(a.replace("point S 0,base","point S 125,base")),/W2.*anchor S/);
  assert.throws(()=>parse(b.replace("ceiling height:Datum.y","ceiling height:Crown.y")),/inside its group/);
  const moved = a.replace("name:W1", "name:W1 at:0.25");
  const f = derive(parse(moved));
  assert.equal(slice(f,3000).replacements,undefined);
  near(slice(f,1500).replacements![0]!.centre,375);
});
