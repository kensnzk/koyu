import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { formBodies } from "../src/core/bodies.js";
import { derive, deriveBase } from "../src/core/derive.js";
import { partConflicts, strokeExtent } from "../src/core/detail.js";
import { checkDiagnostics } from "../src/core/diagnose.js";
import { toCanonical } from "../src/core/model.js";
import { parse, parseFiles } from "../src/core/parse.js";
import { areaOf, pointIn } from "../src/core/poly.js";
import { sectionForm } from "../src/core/section.js";

const room = `muro 2.0.0
grid X 0 3000 6000
grid Y 0 4500
level L1 100 h:3000 slab:200
level R 4100 slab:200
space /out outside:1
space /L1/room room X1..X3 Y1..Y2
`;
const walls = `boundary /L1/room /out edge:N
boundary /L1/room /out edge:W
boundary /L1/room /out edge:E
boundary /L1/room /out edge:S
`;
const arc = "  line X1,Y1 arc X2,Y1-600 X3,Y1\n";
const base = `detail Foot joint
  bind floor 200
  section part Base concrete -50,0 50,0 50,500 -50,500
  section replace wall -50,0 50,500
`;
const north = "  attach Q Foot at:0.5 span:600\n";
const atNorth = walls.replace("edge:N\n", "edge:N\n" + north);
const cut = {axis:"X", at:3000, look:"W"} as const;

test("a bound room floor covers both sides of the chord, including strips split at jambs", () => {
  for (const h of [200,-120]) for (const [host, edge] of [
    [atNorth, arc],
    [walls, arc + north],
    [atNorth, arc + "  window w:1400 h:1200 sill:850\n"],
    [atNorth, "  line X1,Y1 cubic 1500,-800 4500,-800 X3,Y1\n"],
    [atNorth, arc.replace("Y1-600","Y1+600")],
    [atNorth, ""],
  ] as const) {
    const model = parse(room + base.replace("floor 200","floor " + h) + host + edge);
    const before = toCanonical(model);
    assert.deepEqual(checkDiagnostics(model), []);
    const form = derive(model);
    const solids = formBodies(form);
    const cells = solids.filter(b => b.of === "space");
    assert.ok(cells.length);
    if (edge.includes("-600") || edge.includes("-800"))
      assert.ok(cells.some(b => pointIn({x:3000,y:-300}, b.poly)));
    assert.deepEqual([...new Set(cells.flatMap(b => b.bottom))], [100+h]);
    const floors = solids.filter(b => b.of==="slab" && b.kind==="floor");
    assert.deepEqual([...new Set(floors.flatMap(b=>b.bottom))], [100+Math.min(0,h)-200]);
    assert.ok(Math.abs(areaOf(floors.map(b=>b.poly))-areaOf(cells.map(b=>b.poly))) < 1);
    assert.equal(form.joints![0]!.values.floor,h);
    if(form.profile) assert.deepEqual(form.profile.floor.map(s=>s.z),[100+h,100+h]);
    assert.equal(toCanonical(model),before);
    assert.equal(model.spaces.get("/L1/room")!.areas.length,0);
  }
});

test("a joint lowers an entire composite floor once and checks it against the storey below", () => {
  const model = parse(room.replace("level L1","level L0 -3900 h:3000 slab:200\nlevel L1")
    .replace("room X1..X3 Y1..Y2", "room X1..X2 Y1..Y2 + X2..X3 Y1..Y2") +
    "space /L0/room room X1..X3 Y1..Y2\nboundary /L0/room /out\n" +
    base.replace("floor 200","floor -1000") + atNorth);
  const diagnostics = checkDiagnostics(model);
  assert.deepEqual(diagnostics.map(d=>d.code), ["HGT01"]);
  assert.match(diagnostics[0]!.message,/\/L0\/room.*\/L1\/room.*200 mm/);
});

test("a whole floor decision and a competing local assignment identify both declarations", () => {
  const model = parseFiles({
    "model.muro": room + "  area X1..X2 Y1..Y2 name:bay floor-z:L1+40\n" +
      'import "base.muro"\n' + atNorth,
    "base.muro": base,
  }, "model.muro");
  assert.throws(()=>derive(model), /Competing floor.*base.muro.*model.muro.*model.muro/);
});

const pairs = `detail Foot joint
  match t 100
  section part Base concrete -50,0 50,0 50,500 -50,500
  section replace wall -50,0 50,500
detail Other joint
  match t 100
  section part Tile metal -50,0 50,0 50,500 -50,500
`;
const both = north + "  attach R Other at:0.5 span:600\n";

test("a cut detects conflicting placed parts even if only one removes wall material", () => {
  for (const host of ["", arc]) {
    const model = parse(room + pairs + walls + host + both);
    const form = derive(model);
    assert.throws(()=>sectionForm(form,cut), /Intersecting parts.*Q.*Base.*line.*R.*Tile.*line/);
    assert.throws(()=>sectionForm(form,{...cut,look:"E"}), /Intersecting parts/);
    assert.equal(sectionForm(form,{...cut,at:2000}).replacements,undefined);
    assert.equal(sectionForm({...form,joints:form.joints!.slice(1)},cut).replacements!.length,1);
  }
});

test("touching materials, linework and non-overlapping stations remain independent", () => {
  for (const source of [
    pairs.replace("Tile metal -50,0 50,0 50,500 -50,500","Tile metal 50,0 75,0 75,500 50,500") + walls + both,
    pairs.replace("part Tile","line Tile") + walls + both,
    pairs + walls + both.replace("R Other at:0.5","R Other at:0.25"),
    pairs + walls.replace("edge:N\n","edge:N\n  attach R Other span:600\n") + north,
  ]) {
    const f=derive(parse(room+source));
    assert.ok(sectionForm(f,cut).replacements?.length);
  }
});

test("plan material clashes follow the selected joints at cut height", () => {
  const defs = pairs.replaceAll("section","plan");
  const model = parse(room + defs + walls + both);
  assert.equal(deriveBase(model).joints!.length,2);
  assert.throws(()=>derive(model), /Intersecting parts.*Q.*Base.*R.*Tile/);
  assert.equal(checkDiagnostics(model)[0]?.code, "GEO03");
  const separate=derive(parse(room+defs+walls+both.replace("R Other at:0.5","R Other at:0.3")));
  assert.equal(separate.plans[0]!.replacements!.length,2);
});

const joint = (rows:string) => "detail Trim joint\n  "+rows.replaceAll("\n","\n  ")+"\n";
const line = "section line mark finish 0,0 20,10";
const attach = "  attach Z Trim";
const profile = "  line X1,Y1 X3,Y1 z:L1\n  line X1,Y1+300 X3,Y1+300 z:L1+1500\n  line X1,Y1+800 X3,Y1+800 z:R\n";

test("wall and ceiling host readings follow the same station through every change in height",()=>{
  for(const path of [profile,profile.replace(/.*z:L1\+1500\n/,""),profile.replaceAll("Y1+","Y1-")]){
    const text=room + joint(line) + walls + path + attach;
    const j=derive(parse(text)).joints![0]!;
    assert.equal(j.values.top,4000);
    assert.equal(j.values.ceiling,2970);
    assert.equal(j.values.ceilingTop,3000);
    const raised=derive(parse(text.replace(line,"bind floor -120\n  "+line))).joints![0]!;
    assert.equal(raised.values.floor,-120);
    assert.equal(raised.values.floorBase,-320);
  }
});

test("joint syntax rejects incomplete parts, unavailable references and invalid decisions",()=>{
  for(const [body,expected] of [
    ["match t 100", /drawn path/],
    ["match t 100\nmatch t 100\n"+line, /Expected one match/],
    ["bind floor 10\nbind floor 50\n"+line, /Expected one bind/],
    ["match t host.unknown\n"+line, /Unknown host dimension/],
    ["bind half 50\n"+line, /Read-only/],
    ["bind bottom host.t\n"+line, /cannot read its host/],
    ["use Lip Trim Base", /previously defined/],
    ["use Lip Later Base", /previously defined/],
    ["section replace wall 0,0 10,10\n"+line, /No replacement part/],
    ["section replace wall 0,0 0,10\n"+line, /positive area/],
    ["plan replace floor 0,0 10,10\n"+line, /Expected replace/],
    ["section replace unknown 0,0 10,10\n"+line, /Expected replace/],
  ] as const) assert.throws(()=>parse(room+joint(body)+walls),expected);
  for (const [use,expected] of [
    ["use Lip Foot",/Expected use/], ["use Lip Foot Unknown",/No shared part/],
  ] as const) assert.throws(()=>parse(room+base+joint(use)+walls),expected);
});

test("host checks preserve source positions for missing faces, invalid placement and competing dimensions",()=>{
  const source=room+joint("match t 100\n"+line)+walls+attach+"\n";
  for(const [input,expected] of [
    [source.replace(attach,"  attach Z Unknown"),/Unknown joint/],
    [source.replace(attach,attach+" room:/out"),/adjacent room/],
    [source.replace(attach,attach+" roof:/missing"),/No roof/],
    [source.replace(attach,attach+" edge:N"),/single wall segment/],
    [source.replace(attach,attach+" scope:plan"),/no plan projection/],
    [source.replace("4500","0.7"),/misses the adjacent room/],
    [source.replace(" slab:200","").replace("match t 100","match floor 0"),/Missing host dimension floor/],
    [source+attach,/duplicated/],
    [source.replace("match t 100","match t host.memberWidth"),/Missing host dimension/],
    [source.replace("match t 100","bind roof 4200"),/requires roof/],
    [source.replace("match t 100","bind t 0"),/Expected positive t/],
    [source.replace("match t 100","bind ceiling -1"),/Expected positive ceiling/],
    [source.replace("match t 100","bind floor 3100"),/Ceiling must be above floor/],
    [source.replace("match t 100","bind slab 250"),/Competing slab/],
    [source.replace("match t 100","bind floor 150").replace("Y1..Y2\n", "Y1..Y2\n  floor X1,L1 X3,L1\n"),/Competing floor/],
    [source.replace("match t 100","bind ceiling 2400").replace("Y1..Y2\n", "Y1..Y2 h:2800\n"),/Competing ceiling/],
    [source.replace("match t 100","bind top 3700").replace(attach,"  top L1+3650\n"+attach),/Competing top/],
    [source.replace("match t 100","bind floor 150")+attach.replace("Z Trim","B Trim"),/Competing floor/],
    [source.replace("Y1..Y2\n","Y1..Y2\n  area X1..X3 Y2-1000..Y2 name:corner\n").replace(attach,attach+" area:corner"),/misses area/],
    [source.replace(line,"section part Lip fill 0,0 30,0 30,30 0,30\n  section replace member 0,0 30,30"),/no member/],
  ] as const) {
    const fault=checkDiagnostics(parse(input)).find(d=>d.code==="GEO03");
    assert.ok(fault?.line,input);
    assert.match(fault.message,expected);
  }
});

test("scope, selection, host values and both origins of a conflict are resolved at the placement",()=>{
  const source=room.replace("3000 slab:200","3000")+joint("bind slab 250\nbind bottom 0\n"+line)+walls+attach;
  const f=derive(parse(source));
  assert.equal(f.joints![0]!.values.slab,250);
  assert.equal(f.joints![0]!.values.floorBase,-250);
  assert.equal(f.joints![0]!.values.bottom,0);
  const door=derive(parse(room+joint("match bottom 0\n"+line)+walls+"  door w:1000 h:2200\n"+attach));
  assert.equal(door.joints![0]!.values.bottom,0);
  const areaRoom=room+"  area X1..X3 Y1..Y1+600 name:strip\n";
  const named=joint("bind floor 25\n"+line);
  for(const pair of [[attach+" area:strip",north],[north,attach+" area:strip"]]){
    const input=areaRoom+named+base+walls+pair.join("\n");
    assert.throws(()=>derive(parse(input)),/Competing floor.*via [QZ].*via [QZ]/);
  }
  const over=areaRoom+named+walls+attach+" area:strip";
  const placed=derive(parse(over));
  assert.deepEqual([...new Set(formBodies(placed).filter(b=>b.of==="space").flatMap(b=>b.bottom))].sort(),[100,125]);
});

test("roof decisions cannot replace explicit values on other owners",()=>{
  for(const [binding,row,expected] of [
    ["bind roof 3600","type:shed slope:0.1 t:200",/flat roof/],
    ["bind roof 3600","type:flat eave-z:3500 t:200",/Competing roof/],
    ["bind roofT 50","type:flat t:200",/Competing roofT/],
  ] as const) {
    const text=room+joint(binding+"\n"+line)+walls+attach+" roof:/cover\n"+
      "roof /cover level:L1 "+row+"\n  outline X1,Y1 X3,Y1 X3,Y2 X1,Y2";
    assert.throws(()=>derive(parse(text)),expected);
  }
});

test("cut windows and paths are tested against the named target in each view",()=>{
  const south = "  attach Q Foot at:1 span:200";
  const def = base.replace("bind floor 200","match t 100");
  const sample = (view:string) => room+def.replaceAll("section",view)
    .replace("wall -50,0 50,500","wall 700,800 850,900")+walls+south;
  assert.throws(()=>derive(parse(sample("plan"))),/misses wall in plan/);
  assert.throws(()=>sectionForm(derive(parse(sample("section"))),{...cut,at:6000}),/misses wall in section/);
  const f=derive(parse(room+joint(line)+walls+attach));
  assert.equal(sectionForm(f,{axis:"Y",at:100,look:"S"}).replacements,undefined);
});

test("a moving station intersects the sloping ceiling on both faces",()=>{
  const text=room+"  ceiling X1,L1+2400 X3,L1+3000\n"+joint(line)+walls+profile+attach;
  const {ceiling,ceilingTop}=derive(parse(text)).joints![0]!.values;
  assert.ok(Math.abs(ceiling!-2700)<1e-6);
  assert.ok(Math.abs(ceilingTop!-2730)<1e-6);
});

test("a floor bound from a different wall also checks the doorway at the curved edge",()=>{
  const ds=checkDiagnostics(parse(room+base+atNorth+arc+"  door w:1000 h:2200\n"));
  assert.ok(ds.some(d=>d.code==="OPN13" && d.message.includes("200 mm")),JSON.stringify(ds));
});

test("a shared host-dependent arc keeps all local references and only the importing joint's decisions",()=>{
  const source="detail Foot joint\n  bind t 160\n  section part Lip steel -host.half,0 arc 0,50 host.half,0 host.half,-25 -host.half,-25\n";
  const imported=joint('use Shared Foot Lip\nsection note H Shared.p4 120,-25 "t {host.t}"');
  const instance=derive(parse(room+source+imported+walls+attach)).joints![0]!;
  assert.equal(instance.values.t,100);
  const [lip,mark]=instance.shapes;
  assert.ok(lip?.kind==="part" && lip.id==="Shared" && lip.material==="steel");
  assert.equal(lip.segments[0]!.kind,"arc");
  assert.deepEqual(strokeExtent(lip,"y"),[-25,50]);
  assert.ok(mark?.kind==="note" && mark.text==="t 100");
  assert.deepEqual(mark.a,{x:-50,y:-25});
  assert.throws(()=>derive(parse(room+source+imported.replace("use Shared","match t 160\n  use Shared")+walls+attach)),/Host t is 100/);
});

test("material ring validation reports the part on a crossing before comparisons",()=>{
  assert.throws(()=>partConflicts({name:"Cross",points:[],shapes:[{
    view:"section",kind:"part",id:"Fold",material:"steel",start:{x:0,y:0},
    segments:[{kind:"line",end:{x:20,y:20}},{kind:"line",end:{x:0,y:20}},{kind:"line",end:{x:20,y:0}}],
  }]}),/Self-intersection in Fold/);
  assert.throws(()=>partConflicts({name:"Zero",points:[],shapes:[{
    view:"plan",kind:"part",id:"Strip",material:"steel",start:{x:0,y:0},
    segments:[{kind:"line",end:{x:20,y:0}},{kind:"line",end:{x:0,y:0}}],
  }]}),/Strip.*positive projected area/);
});

test("a round part intersects a placed base but its closed stroke remains intact",()=>{
  const def=pairs.replace("Tile metal -50,0 50,0 50,500 -50,500","Tile metal -20,80 arc 0,100 20,80 arc 0,60 -20,80");
  const f=derive(parse(room+def+walls+both));
  const before=JSON.stringify(f.joints);
  assert.throws(()=>sectionForm(f,cut),/Intersecting parts/);
  assert.equal(JSON.stringify(f.joints),before);
});

test("shared stock is independent at separate cuts and competes where both aliases occupy material",()=>{
  const defs=pairs.replace("section part Tile metal -50,0 50,0 50,500 -50,500","use Tile Foot Base");
  const placed=derive(parse(room+defs+walls+both));
  assert.throws(()=>sectionForm(placed,cut),/Intersecting parts.*Base.*Tile/);
  const shifted=derive(parse(room+defs+walls+both.replace("R Other at:0.5","R Other at:0.25")));
  assert.deepEqual(sectionForm(shifted,cut).replacements!.map(r=>r.detail),["Foot"]);
  assert.deepEqual(sectionForm(shifted,{...cut,at:1500}).replacements!.map(r=>r.detail),["Other"]);
});

test("a joint and an opening may draw overlapping projections but cannot claim the same window",()=>{
  const bay=readFileSync(new URL("../conformance/cases/coordinated-parts/main.muro",import.meta.url),"utf8");
  const data=bay.replace("detail Bay",joint("plan part Leaf trim -100,-10 100,-10 100,20 -100,20")+"detail Bay")
    .replace("  window detail",attach+"\n  window detail");
  const f=derive(parse(data));
  assert.equal(f.plans[0]!.replacements!.length,2);
  assert.equal(sectionForm(f,cut).replacements!.length,1);
  assert.throws(()=>derive(parse(data.replace("detail Bay","  plan replace wall Leaf.p1 Leaf.p3\ndetail Bay"))),
    /Overlapping replacements.*line.*line/);
});

test("a section that crosses the same curved station twice or misses its offset is reported",()=>{
  const source=room+joint(line)+walls+arc+attach;
  const f=derive(parse(source+" span:6000"));
  assert.throws(()=>sectionForm(f,{axis:"Y",at:-300,look:"S"}),/Ambiguous section/);
  const end=derive(parse(source.replace("20,10","-100,10")+" at:0"));
  assert.throws(()=>sectionForm(end,{...cut,at:0}),/Missing section crossing/);
});

test("a plan part folding over a centre of curvature fails with or without another placement",()=>{
  // A 600 mm chord and 60 mm sagitta give a radius of 780 mm.
  const narrow=room.replace("3000 6000","300 600");
  const defs=joint("plan part Lip steel -130,740 130,740 130,810 -130,810")+
    "detail Other joint\n  plan part Trim steel -100,730 100,730 100,750 -100,750\n";
  const source=narrow+defs+walls+arc.replace("Y1-600","Y1-60")+attach+"\n";
  for(const extra of ["","  attach R Other\n"]) {
    const model=parse(source+extra);
    assert.equal(deriveBase(model).joints!.length,extra ? 2 : 1);
    assert.throws(()=>derive(model),/Self-intersection in .*#Z.Lip at line/);
    assert.equal(checkDiagnostics(model)[0]?.code,"GEO03");
  }
  assert.equal(derive(parse(narrow+defs+walls+attach)).plans[0]!.replacements!.length,1);
  const inside=source.replaceAll(",810",",770");
  assert.equal(derive(parse(inside)).plans[0]!.replacements!.length,1);
  assert.throws(()=>derive(parse(inside+"  attach R Other")),/Intersecting parts/);
});

test("an attachment requires a 2.0 material wall, an identifier and a valid station interval",()=>{
  const host=room+walls;
  assert.throws(()=>parse(room+north),/below a muro 2.0.0 wall/);
  assert.throws(()=>parse(host.replace("2.0.0","1.9")+north),/below a muro 2.0.0 wall/);
  assert.throws(()=>parse(host.trimEnd()+" air:1\n"+north),/material wall/);
  for(const label of ["",".","A!","a/b"])
    assert.throws(()=>parse(host+"  attach "+label+" Foot\n"),/Expected attach/);
  for(const arg of ["at:-0.01","at:1.01","span:0","span:-5","edge:SW","corner:2","scope:roof","room:1","unknown:x"])
    assert.throws(()=>parse(host+"  attach Q Foot "+arg+"\n"),/Invalid attachment option on Q/);
  for(const a of [0,1]){
    const model=parse(host+"  attach Q Foot at:"+a+" span:1 scope:plan\n");
    assert.equal(model.boundaries.at(-1)!.attachments![0]!.at,a);
  }
});

test("a second wall trace or roof trim cannot silently supersede the first",()=>{
  const flat="  line X1,Y1 X3,Y1\n";
  for(const pair of [flat+flat,arc+flat,flat+arc,flat.replace("Y1\n","Y1 z:L1\n")+arc])
    assert.throws(()=>parse(room+walls+pair),/One boundary carries one line/);
  const roof=room+"roof /upper level:L1 type:flat eave-z:3900 t:200\n";
  const trim="  trim W /edge 100\n";
  for(const line of [trim+trim,"  trim SW /edge 100\n","  trim W /edge\n","  trim W /edge invalid\n"])
    assert.throws(()=>parse(roof+line),/Expected trim/);
});
