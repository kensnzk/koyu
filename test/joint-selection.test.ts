import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { derive } from "../src/core/derive.js";
import { checkDiagnostics } from "../src/core/diagnose.js";
import { SourceError, toCanonical } from "../src/core/model.js";
import { parse, parseFiles } from "../src/core/parse.js";
import { sectionForm } from "../src/core/section.js";

const source = (id: string) => readFileSync("conformance/cases/" + id + "/main.muro", "utf8");

const stair = source("shared-joint-length")
  .replace(/detail Base[^]*?space \/L1/, `detail Stock joint
  let thickness 20
  section point Zero 0,0
  let deep Zero.x+thickness
  section line Guide guide 0,0 deep,0
  section point Start Guide.p2
  let unused host.t
  part Trim stone
    plan 0,0 40,0 40,deep 0,deep
    section Zero Start deep,90 0,90
  section part Spare metal unused,0 unused+10,0 unused+10,20 unused,20
  section note Call Spare.p1 100,100 "wall {host.t}"
detail Base joint
  use Tile Stock Trim
  section part Stop metal host.half,0 host.t,0 host.t,90 host.half,90
detail Tread joint
  use Facing Base Tile
  section dim Height Facing.p2 Facing.p3 50
space /L1`);

test("D33 nested aliases retain selected projections and their transitive vertices on a new host", () => {
  const m = parse(stair);
  const before = toCanonical(m);
  const f = derive(m);
  const shapes = f.joints!.find(j => j.label === "tread")!.shapes;
  assert.deepEqual(shapes.map(s => [s.view,s.id]), [["plan","Facing"],["section","Facing"],["section","Height"]]);
  const [plan,section,dimension] = shapes;
  assert.ok(plan?.kind === "part" && section?.kind === "part");
  assert.deepEqual([plan.material,section.material], ["stone","stone"]);
  assert.deepEqual([plan.start,...plan.segments.map(s => s.end)], [{x:0,y:0},{x:40,y:0},{x:40,y:20},{x:0,y:20}]);
  assert.deepEqual([section.start,...section.segments.map(s => s.end)], [{x:0,y:0},{x:20,y:0},{x:20,y:90},{x:0,y:90}]);
  assert.deepEqual(dimension,{kind:"dim",view:"section",id:"Height",a:{x:20,y:0},b:{x:20,y:90},offset:50});
  assert.deepEqual(f.joints!.find(j => j.label === "base")!.shapes.map(s => s.id), ["Tile","Tile","Stop"]);
  assert.equal(toCanonical(m),before);
  const nested = stair.replace("detail Stock joint\n  let thickness 20",
    "detail Length joint\n  let width 15\n  section line Guide metal 0,0 host.t,0\n"+
    "detail Stock joint\n  use layer Length width\n  let thickness layer+5");
  assert.deepEqual(derive(parse(nested)).joints!.find(j=>j.label==="tread")!.shapes,shapes);
});

test("D34 a selected host expression reads its placement and failures name the required definition", () => {
  const field = stair.replace("let deep Zero.x+thickness","let deep Zero.x+host.slab-180")
    .replace("slab:200","slab:210");
  const shapes = derive(parse(field)).joints!.find(j=>j.label==="tread")!.shapes;
  assert.equal(shapes[2]?.kind === "dim" && shapes[2].a.x, 30);
  const wallOnly = stair.replace("let deep Zero.x+thickness","let deep Zero.x+host.t")
    .replace("  attach base Base scope:local\n","");
  assert.throws(() => derive(parse(wallOnly)), (e:unknown) =>
    e instanceof SourceError && e.raw.includes("Missing host dimension t") && e.line === 9);
  assert.throws(() => parse(stair.replace("let unused host.t","let unused host.notDeclared")),/Unknown host dimension/);
  // On a stair, its width is not the thickness of a hosting wall.
  const opening = source("detail-hosts").split("detail Bay")[1]!.split("boundary")[0]!;
  const rehosted = stair.replace("detail Tread joint", "detail Bay"+opening+"detail Tread joint")
    .replace("use Facing Base Tile","use Facing Bay Lower");
  assert.throws(()=>derive(parse(rehosted)),/Missing host dimension half/);
  // An opening does supply these same dimensions to a joint part.
  const imported = source("detail-hosts").replace("detail Bay",
    "detail Stock joint\n  section part Pan metal -host.half,10 host.half,10 host.half,30 -host.half,30\ndetail Bay\n  use Plate Stock Pan");
  const plates = derive(parse(imported)).detailInstances!.map(d=>{
    const p = d.shapes[0]!;
    assert.ok(p.kind==="part");
    return [d.host.thickness,p.start.x,p.segments[0]!.end.x];
  });
  assert.deepEqual(plates.sort((a,b)=>a[0]!-b[0]!),[[220,-110,110],[300,-150,150]]);
  const atCeiling = imported.replace("  use Plate Stock Pan\n","")
    .replace("group ceiling","group ceiling\n  use Plate Stock Pan")
    .replace("10 host.half,10 host.half,30 -host.half,30",
      "host.ceiling host.half,host.ceiling host.half,host.ceiling+20 -host.half,host.ceiling+20");
  const faces = derive(parse(atCeiling)).detailInstances!.flatMap(d=>d.shapes.filter(p=>p.id==="Plate"));
  assert.equal(faces.length,1);
  assert.ok(faces[0]?.kind==="part");
  assert.deepEqual(faces[0].start,{x:-150,y:2570});
});

test("D34 an unavailable dimension names the imported expression and its receiving opening", () => {
  const parts = `detail Stock joint
  section part Pan metal -host.half,host.ceiling host.half,host.ceiling host.half,host.ceiling+20 -host.half,host.ceiling+20`;
  const main = source("detail-hosts").replace("detail Bay","import parts\ndetail Bay\n  use Plate Stock Pan");
  const combined = parseFiles({main:main.replace("scope:opening","scope:both"),parts},"main");
  const pans = derive(combined).detailInstances!.map(d=>d.shapes[0]!);
  assert.deepEqual(pans.map(p=>p.kind==="part" && [p.start.y,p.segments[1]!.end.y]),[[2570,2590],[2570,2590]]);
  const report = (input:string) => checkDiagnostics(parseFiles({main,parts:input},"main"));
  const missing = report(parts);
  assert.deepEqual(missing.map(d=>[d.code,d.file,d.line,d.path]),[["OPN12","main",37,["/L1/a","/out"]]]);
  assert.match(missing[0]!.message,/parts, line 2.*Two.*Missing host dimension ceiling/);
  const forbidden = report(parts.replaceAll("host.ceiling","host.tread"));
  assert.deepEqual(forbidden.map(d=>[d.code,d.file,d.line]),[["OPN12","main",35],["OPN12","main",37]]);
  for(const diagnostic of forbidden) assert.match(diagnostic.message,/parts, line 2.*Missing host dimension tread/);
  const collinear = report("detail Stock joint\n  section part Pan metal -20,0 arc 0,host.half-110 20,0 20,-10 -20,-10");
  assert.deepEqual(collinear.map(d=>[d.code,d.file,d.line]),[["OPN12","main",37]]);
  assert.match(collinear[0]!.message,/parts, line 2.*Two.*non-collinear/);
  const rows = source("detail-hosts").split("\n");
  const detail = rows.splice(rows.indexOf("detail Bay"),rows.findIndex(s=>s.startsWith("boundary "))-rows.indexOf("detail Bay"));
  rows.splice(rows.findIndex(s=>s.startsWith("boundary ")),0,"import details");
  const sloped = rows.join("\n").replace(" h:2600","\n  ceiling X1,L1+2600 X2,L1+2700");
  const errors = checkDiagnostics(parseFiles({main:sloped,details:detail.join("\n")},"main"));
  const failed = errors.find(d=>d.code==="OPN12")!;
  assert.equal(failed.file,"main");
  assert.match(failed.message,new RegExp("main, line "+failed.line+".*constant ceiling"));
});

test("D35 only the referenced ordinate and guide vertex can require a dimension", () => {
  const a = stair.replace("section point Zero 0,0","section point Datum 0,host.t\n  section point Zero Datum.x,0")
    .replace("Guide guide 0,0 deep,0","Guide guide host.t,0 deep,0");
  const tread = (s:string) => derive(parse(s)).joints!.find(j=>j.label==="tread")!.shapes;
  assert.deepEqual(tread(a),tread(stair));
  const nested = a.replace("detail Stock joint", "detail Datum joint\n  section part Pad steel host.t,0 20,0 20,20 host.t,20\ndetail Stock joint")
    .replace("section line Guide guide host.t,0 deep,0","use Guide Datum Pad");
  assert.deepEqual(tread(nested),tread(stair));
  assert.throws(() => tread(a.replace("  attach base Base scope:local\n","").replace("Start Guide.p2","Start Guide.p1")),/Missing host dimension t/);
});

const arc = `muro 2.0.0
grid X 0 6000
grid Y 0 6000
level L1 0 h:2900 slab:200
level R 3300 slab:200
path /west X1,Y1 arc X1-1000,Y1+3000 X1,Y2
detail Joint joint
  section part Plate steel 0,50 10,50 10,200 0,200
  section replace wall Plate.p1 Plate.p3
space /L1/hall room X1..X2 Y1..Y2
space /out outside:1
boundary /L1/hall /out edge:W t:200
  line /west
  attach trim Joint at:0.25 span:400 scope:section
boundary /L1/hall /out edge:E
boundary /L1/hall /out edge:N
boundary /L1/hall /out edge:S`;
const cut = {axis:"X",at:-740,look:"W"} as const;
// For each chord of the trace, radially scale both endpoints to the
// specified radius. Only the ordinate on the requested half of the arc
// can be used. Its physical radius is within the 0.45 mm flatness limit.
function onArc(f:ReturnType<typeof derive>, x:number, y:number, radius:number, upper=false) {
  const trace = f.storeys!.traces.find(t=>t.ref===f.joints![0]!.boundaryRef)!;
  const p = trace.line.map(q=>({x:4000+(q.x-4000)*radius/5000, y:3000+(q.y-3000)*radius/5000}));
  assert.ok(Math.abs(Math.hypot(4000-x,3000-y)-radius)<=0.45);
  assert.equal(y>3000,upper);
  const i = p.findIndex((q,j)=>{
    if(!j || (q.y>3000)!==upper) return false;
    return (p[j-1]!.x-x)*(q.x-x)<=0;
  });
  assert.ok(i>0);
  const a=p[i-1]!,b=p[i]!;
  const expected=(a.y*(b.x-x)+b.y*(x-a.x))/(b.x-a.x);
  assert.ok(Math.abs(expected-y)<1e-6, y+" vs "+expected);
}

test("D36 mirrored sections preserve the selected crossing of each concentric offset at both stations", () => {
  for(const at of [0.25,0.75]){
    const f = derive(parse(arc.replace("at:0.25","at:"+at)));
    const before = JSON.stringify(f);
    for(const look of ["W","E"] as const){
      const sign = look==="W"?1:-1;
      const hits = sectionForm(f,{...cut,look}).replacements!;
      assert.equal(hits.length,1);
      const hit = hits[0]!;
      onArc(f,-740,sign*hit.centre,5000,at===0.75);
      const points = hit.projected![0]!.points;
      onArc(f,-740,sign*points[0]!.x,5000,at===0.75);
      onArc(f,-740,sign*points[1]!.x,4990,at===0.75);
      assert.deepEqual([hit.clip.bottom,hit.clip.top],[50,200]);
      assert.deepEqual([Math.sign(hit.across),hit.detail],[sign*(at===0.25?1:-1),"Joint"]);
    }
    assert.equal(JSON.stringify(f),before);
  }
});

test("D37 a narrow span selects at the datum and follows the crossing as the offset moves", () => {
  // Left wall centre (4000,3000), arc from arctan(3/4) below the centre line.
  // Crossing at 1/4 of its length. A 10 mm offset moves outside the 4 mm selection.
  const x = 4000-5000*Math.cos(Math.atan(3/4)/2);
  const f = derive(parse(arc.replace("span:400","span:4")));
  const hit = sectionForm(f,{...cut,at:x}).replacements![0]!;
  onArc(f,x,hit.centre,5000);
  onArc(f,x,hit.projected![0]!.points[1]!.x,4990);
  assert.equal(sectionForm(f,{...cut,at:x+10}).replacements,undefined);
  assert.equal(sectionForm(f,{...cut,at:-1100}).replacements,undefined);
  const moving = derive(parse(arc.replace("  line /west",
    "  line /west z:L1\n  line X1+80,Y1 X1+80,Y2 z:L1+120\n  line X1,Y1 X1,Y2 z:R")));
  const trace=sectionForm(moving,cut).replacements![0]!.projected![0]!.points;
  const mid=trace.filter(p=>p.y===120);
  assert.equal(mid.length,2);
  onArc(moving,-820,mid[0]!.x,4990);
  onArc(moving,-820,mid[1]!.x,5000);
  onArc(moving,-740-80*(3300-200)/(3300-120),trace.find(p=>p.y===200)!.x,4990);
});

test("D38 coincident traces in range are ambiguous and missing offsets never borrow a different crossing", () => {
  const straight = arc.replace("  line /west","  line X1,Y1 X1,Y2 z:L1\n  line X1+100,Y1 X1+100,Y2 z:R");
  assert.throws(()=>sectionForm(derive(parse(straight)),{...cut,at:0}),/Ambiguous section through .*#trim at line/);
  const inward = arc.replace("10,50 10,200","300,50 300,200");
  assert.throws(()=>sectionForm(derive(parse(inward)),cut),/Missing section crossing for .*#trim at line/);
});

const bay = source("coordinated-parts");
test("D39 plan seams can meet a neighbour but cannot leave the host or enter its opening", () => {
  const range = (input:string) => derive(parse(input)).plans[0]!.replacements![0]!.clip.flat().map(p=>p.x);
  const front = bay.replace("window detail:Bay","window detail:Bay from-start:200");
  assert.deepEqual([Math.min(...range(front)),Math.max(...range(front))],[0,1600]);
  assert.throws(()=>range(front.replace("from-start:200","from-start:199")),/Plan seams exceed available wall/);
  const pair = bay.replace("  window","  window w:500 h:1400 sill:700 from-start:1700\n  window");
  assert.deepEqual([Math.min(...range(pair)),Math.max(...range(pair))],[2200,3800]);
  assert.throws(()=>range(pair.replace("from-start:1700","from-start:1701")),/plan seam crosses another opening/i);
});

test("D40 wall faces, replacement groups and actual path anchors are required at their own declarations", () => {
  const faces = source("detail-hosts").replace("plan dim Thickness P Q 40","plan dim Thickness P Q host.t");
  const offsets=derive(parse(faces)).detailInstances!.flatMap(d=>d.shapes.filter(s=>s.kind==="dim").map(s=>s.offset));
  assert.deepEqual(offsets.sort((a,b)=>a-b),[220,300]);
  for(const [text,error] of [
    [bay.replace("width:R.x-L.x","width:R.y-L.x"),/Expected bind opening/],
    [bay.replace("Left base -200,-100 -18,-100 -18,100 -200,100","Left base -200,-100 -110,-100 -18,-100"),/simple, nonzero ring/],
    [bay.replace("section replace floor","section replace ceiling"),/single section replace ceiling/],
    [bay.replace("  group ceiling","  group ceiling\n  group ceiling"),/one final group ceiling/],
    [faces.replace("match wall.faces P Q","match wall.faces P"),/match wall.faces <negative-face>/],
    [bay.replace("Right.p2 Right.p3","Right.p2"),/Expected plan replace/],
    [bay.replace("Upper.p4 Upper.p3","Upper.p4"),/Expected replace <lower-left>/],
    [bay.replace("Left base -200,-100 -18,-100 -18,100 -200,100","Left base -200,-100 -18,-100"),/single line cannot enclose/],
    [source("opening-elevation").replace("asset W", "  plan point A 0,-100\n  plan point B 0,100\n  match wall.faces A B\nasset W"),/need plan and section opening anchors/],
    [faces.replace("section line Edge glass S H","section dim Edge S H 40")
      .replace("B.x,S.y S A.x","B.x,S.y A.x").replace("D.x,H.y H C.x","D.x,H.y C.x"),/Detail anchor must occur/],
  ] as const) assert.throws(()=>parse(text),error);
  assert.throws(()=>derive(parse(bay.replace("Left base -200,-100","Left base -200,-90"))),/plan seam must span/);
  assert.throws(()=>derive(parse(bay.replace("Lower base -100,0 100,0","Lower base -100,0 90,0"))),/wall seam must span/);
});

test("D41 internal evaluation errors retain their identity instead of being reported as building errors", () => {
  const m = parse(arc);
  const fault = new TypeError("unreadable row");
  const row = m.details!.get("Joint")!.rows[0]!;
  Object.defineProperty(row,"tokens",{get(){ throw fault; }});
  assert.throws(()=>checkDiagnostics(m), e=>e===fault);
});
