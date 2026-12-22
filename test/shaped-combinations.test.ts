import assert from "node:assert/strict";
import { test } from "node:test";
import { derive } from "../src/core/derive.js";
import { formBodies } from "../src/core/bodies.js";
import { checkDiagnostics } from "../src/core/diagnose.js";
import { parse } from "../src/core/parse.js";
import { areaOf, bounds, pointIn } from "../src/core/poly.js";
import { sectionForm } from "../src/core/section.js";
import { areaSchedule } from "../src/core/area-schedule.js";
import { planMarks } from "../src/draw/marks.js";
import { sceneOf } from "../src/draw/scene.js";

const header = `muro 2.0.0
grid X 0:X1 2300:C 6000:X3 12000:X4
grid Y 0 6000
level L1 0 h:2800 slab:200
level L2 3300 h:2800 slab:250
level R 6800 slab:200
space /out outside:1
`;
const arc = "  line X1,Y1 cubic 2000,-800 4000,-800 X3,Y1\n";
const hall = header + `space /L1/h room X1..X3 Y1..Y2
boundary /L1/h /out edge:S
` + arc + `boundary /L1/h /out edge:N
boundary /L1/h /out edge:E
boundary /L1/h /out edge:W
`;
function shape(input: string) {
  const m = parse(input);
  assert.deepEqual(checkDiagnostics(m).filter((d) => d.severity === "error"), []);
  return derive(m);
}

test("structural members retain plan, section, scene and quantity geometry across a change of room shape", () => {
  const building = hall + `frame AB at:X1,Y1 angle:30 A:0,1000 B:0,1000
beam /b level:L1 from:X1,Y1 to:X3,Y2 w:400 d:700 top:1500
foundation /p level:L1 type:pad at:A2,B2 w:1600 d:1200 t:200
foundation /s level:L1 type:strip from:X1,Y2 to:C,Y2 w:500 t:300
foundation /m level:L1 type:mat t:200 top:-500
  outline X1,Y1 X3,Y1 X3,Y2 C,Y2 C,Y1+2300 X1,Y1+2300
`;
  const f = shape(building), flat = shape(building.replace(arc, "").replace("2.0.0", "1.9"));
  const members = (view: typeof f) => {
    const fixed = (e: { of: string }) => e.of === "beam" || e.of === "foundation";
    const { beams, foundations } = areaSchedule(view);
    return {
      plan: view.plans[0]!.entities.filter(fixed),
      section: sectionForm(view, { axis: "X", at: 400, look: "E" }).entities.filter(fixed),
      scene: sceneOf(view).nodes.filter(fixed),
      beams, foundations,
    };
  };
  const checked = members(f);
  assert.deepEqual(checked, members(flat));
  assert.equal(checked.plan.length, 4);
  assert.ok(checked.section.some((e) => e.ref === "/b" && e.class === "cut"));
  assert.equal(checked.plan.find((e) => e.ref === "/m")!.polygon!.length, 6);
  assert.ok(checked.scene.filter((n) => n.ref === "/m").length > 1);
  assert.equal(checked.foundations.find((v) => v.ref === "/p")!.volumeM3.toFixed(3), "0.384");
});

test("a path retains 1.9 end placement and uncounted bands on other walls", () => {
  const input = hall.replace(arc, arc + "  door w:900 at:1\n").replace("edge:N",
    "edge:N\n  door w:900 at:0\n  window w:800 from-end:200\n  seg w:900 from-start:300");
  const f = shape(input);
  const north = f.openings.filter((o) => o.cy === 6000);
  assert.deepEqual(north.map((o) => o.cx).sort((a,b) => a-b), [450, 5400]);
  const curve = f.storeys!.traces.find((t) => t.curve)!;
  assert.equal(curve.openings[0]!.to, curve.len);
  assert.equal(f.segs[0]!.cx, 750);
  assert.equal(planMarks(f, "L1").filter((k) => k.role === "seg").length, 1);
  assert.throws(() => parse(input.replace("at:0", "at:C")), /centre ratio/);
  const annotated = shape(input.replace(arc, arc + "  seg w:900 at:0.5\n"));
  const g = annotated.segs.find(s=>s.footprint)!;
  assert.equal(g.cy,-600);
  assert.equal(g.stations![1]-g.stations![0],900);
  assert.ok(g.footprint!.length>4);
  assert.deepEqual(planMarks(annotated,"L1").find(k=>k.ref===g.ref)!.polygon,g.footprint);
  assert.deepEqual(formBodies(f),formBodies(annotated));
});

test("open relations, semi-outdoor rooms and exposed ceilings survive storey fitting", () => {
  for (const input of [
    hall.replace("room X1..X3 Y1..Y2", "room X1..X3 Y1..Y2 ceiling:0"),
    hall.replace("edge:S", "edge:S type:open"),
  ]) {
    const f = shape(input);
    assert.ok(!formBodies(f).some((b) => b.kind === "ceiling"));
    if (input.includes("type:open")) {
      assert.ok(f.spaces[0]!.semiOutdoor);
      const lines = planMarks(f, "L1").find((e) => e.role === "open")!.lines!;
      assert.equal(Math.min(...lines.map((p) => p.y1)), -600);
    }
  }
});

test("void openings on upper and lower plans use a single shaped perimeter", () => {
  const f = shape(hall + `space /L2/h void X1..X3 Y1..Y2 void:1
boundary /L2/h /out edge:S
` + arc + `boundary /L2/h /out edge:N
boundary /L2/h /out edge:E
boundary /L2/h /out edge:W
boundary /L1/h /L2/h type:void
`);
  const above = planMarks(f,"L1").filter((k) => k.role === "void-above");
  const cut = planMarks(f,"L2").filter((k) => k.role === "space-void");
  assert.equal(above.length, 1);
  assert.equal(cut.length, 1);
  assert.deepEqual(above[0]!.polygon, cut[0]!.polygon);
  assert.equal(Math.min(...above[0]!.polygon!.map((p) => p.y)), -600);
  assert.ok(!formBodies(f).some((b) => b.ref === "/L2/h" && b.kind === "floor"));
});

test("multi-room scene plates use floor elevations and space facts from the same volume cells", () => {
  const f = shape(hall.replace("boundary /L1/h /out edge:S", "  floor X1,L1 C,L1+250 X3,L1\nboundary /L1/h /out edge:S")
    + "space /L2/h room X1..X3 Y1..Y2\n");
  const nodes = sceneOf(f).nodes.filter((n) => n.of === "space" && n.solid);
  const volumes = nodes.filter((n) => n.role === "volume"), plates = nodes.filter((n) => n.role === "plate");
  assert.equal(plates.length, volumes.length);
  assert.equal(new Set(plates.map((n) => n.ref)).size, 2);
  assert.ok(plates.some((n) => n.solid!.top.includes(250)));
  for (const [i,p] of plates.entries()) {
    const v = volumes[i]!;
    assert.deepEqual(p.facts, v.facts);
    assert.deepEqual(p.solid!.ring, v.solid!.ring);
    assert.deepEqual(p.solid!.top, v.solid!.bottom);
    assert.deepEqual(p.solid!.bottom, p.solid!.top);
  }
});

const circulation = (spec: string) => hall + `space /L1/s run X3..X4 Y1..Y2 ${spec}
space /L2/s run X3..X4 Y1..Y2
stack s L1..L2 type:stair
`;

test("an exposed room beside a stair has no ceiling return", () => {
  const entry = circulation("stair:E form:return entry:900")
    .replace("boundary /L1/h /out edge:E", "boundary /L1/h /L1/s type:open");
  const returns = (text: string) => formBodies(shape(text))
    .filter((b) => b.ref === "/L1/h" && b.kind === "ceiling" && b.top[0] === 3050);
  assert.equal(returns(entry).length, 1);
  assert.equal(returns(entry.replace("Y1..Y2", "Y1..Y2 ceiling:0")).length, 0);
});

test("arrival floors preserve stair direction, turn and landing depth in shaped buildings", () => {
  for (const up of ["N","S","E","W"]) for (const turn of ["L","R"]) {
    const f = shape(circulation(`stair:${up} form:return turn:${turn} entry:900`));
    const floor = formBodies(f).filter((b) => b.ref === "/L2/s" && b.kind === "floor").map((b) => b.poly);
    assert.equal(areaOf(floor), 900 * 6000);
    const entry = { N:[9000,450], S:[9000,5550], E:[6450,3000], W:[11550,3000] }[up]!;
    assert.ok(floor.some((p) => pointIn({x:entry[0]!,y:entry[1]!},p)));
    const guard = bounds(formBodies(f).find((b) => b.ref === "/L1/s" && b.kind === "rail")!.poly);
    const departure = f.runs[0]!.parts[0]!.rect;
    const across = up === "N" || up === "S" ? "x" : "y";
    assert.equal(guard[`${across}1`], departure[`${across}1`]);
    assert.equal(guard[`${across}2`], departure[`${across}2`]);
  }
  const offset = shape(circulation("stair:E form:return entry:900 arrival-at:X3+1400"));
  const floor = formBodies(offset).filter((b) => b.ref === "/L2/s" && b.kind === "floor").map((b) => b.poly);
  assert.equal(areaOf(floor), 3000 * (900 + 1400));
});
test("straight stairs, ramps and escalators retain both boarding bands", () => {
  for (const device of ["stair", "ramp", "escalator"]) {
    const f = shape(circulation(device + ":W entry:1000"));
    const floor = formBodies(f).filter((b) => b.ref === "/L2/s" && b.kind === "floor").map((b) => b.poly);
    assert.equal(areaOf(floor), 2 * 1000 * 6000);
    for (const x of [6200,11800]) assert.ok(floor.some((p) => pointIn({x, y: 3000}, p)));
    assert.ok(!floor.some((p) => pointIn({x: 9000, y: 3000}, p)));
  }
});

test("the fitted roof lining limits the opening head only where a ceiling is present", () => {
  const roof = `muro 2.0.0
grid X 0 6000
grid Y 0 4000
level L1 0 h:2700 slab:200
level R 3300 slab:200
space /L1/h room X1..X2 Y1..Y2
space /out outside:1
boundary /L1/h /out
  window edge:S w:1200 h:2300 sill:600
roof /r level:L1 t:200
  face X1-200,Y1-200,R X2+200,Y1-200,R X2+200,Y2+200,R X1-200,Y2+200,R
  lining 300 50`;
  const [error] = checkDiagnostics(parse(roof)).filter((d) => d.severity === "error");
  assert.equal(error?.code, "OPN13");
  assert.match(error.message, /ceiling of \/L1\/h by 150 mm/);
  assert.equal(error.line, 9);
  const flush = shape(roof.replace("2300", "2150"));
  assert.ok(formBodies(flush).some((b) => b.kind === "ceiling" && b.bottom.every((z) => z === 2750)));
  const omitted = shape(roof.replace("Y1..Y2", "Y1..Y2 ceiling:0"));
  assert.ok(!formBodies(omitted).some((b) => b.kind === "ceiling"));
});

test("a roof on another level preserves the exposed lower room's implicit slab", () => {
  const f = shape(hall + `space /L2/u room X3..X4 Y1..Y2
boundary /L2/u /out
roof /r level:L2 t:200
  face X3-200,Y1-200,R X4+200,Y1-200,R X4+200,Y2+200,R X3-200,Y2+200,R
`);
  const roofs = areaSchedule(f).implicitRoofSlabs;
  assert.equal(roofs.length, 1);
  assert.equal(roofs[0]!.space, "/L1/h");
  assert.equal(roofs[0]!.areaM2.toFixed(2), "38.40");
});

test("only horizontal prisms with coincident XY rings use the scene extrusion flag", () => {
  const f = shape(hall.replace("edge:N", `edge:N
  line X1,Y2 X3,Y2 z:L1
  line X1,Y2-600 X3,Y2-600 z:L2`));
  const solids = sceneOf(f).nodes.filter((n) => n.of === "boundary" && n.solid?.cap).map((n) => n.solid!);
  assert.ok(solids.some((s) => s.level));
  assert.ok(solids.some((s) => !s.level));
  for (const s of solids) {
    const aligned = s.cap!.every((p, i) => p.x === s.ring[i]!.x && p.y === s.ring[i]!.y);
    assert.equal(s.level, aligned && new Set(s.top).size === 1 && new Set(s.bottom).size === 1);
  }
});

test("mixed circular, straight and cubic spans share a measured station across a joint",()=>{
  const mixed = "  line X1,Y1 X1+1000,Y1 arc X1+2000,Y1-500 X1+3000,Y1 cubic 1000,250 2000,0 X3,Y1\n";
  const base = shape(hall.replace(arc,mixed));
  const f = shape(hall.replace(arc,mixed+"  seg w:3000 from-start:750 spec:belt\n"));
  const g = f.segs[0]!;
  assert.deepEqual(g.stations,[750,3750]);
  assert.ok(g.footprint!.length>25 && g.cy < -450);
  assert.deepEqual(formBodies(f),formBodies(base));
  const run=f.storeys!.traces.find(r=>r.curve)!;
  const end=run.line.findIndex(q=>Math.hypot(q.x-3000,q.y)<1e-4);
  assert.ok(Math.abs(run.distances[end]!-1000-2500*Math.asin(0.8))<0.001);
  const localized=shape(hall.replace(arc,mixed.replace("X1+1000,Y1 arc X1+2000,Y1-500","1000,0 arc 2000,-500")));
  assert.equal(localized.spaces[0]!.areaM2,f.spaces[0]!.areaM2);
});

const stepped = hall.replace(arc,`  line X1,Y1 cubic 2000,-800 4000,-800 X3,Y1 z:L1
  line X1,Y1-100 arc C+700,Y1-900 X3,Y1-100 z:L1+1500
  line X1,Y1+300 cubic 2000,-400 4000,-400 X3,Y1+300 z:L2
  seg w:1400 from-start:800 spec:band
  window w:1500 h:1500 sill:600
`);
test("the plan, centre cut and scene share three different wall sections and the same opening",()=>{
  const m=parse(stepped);
  assert.deepEqual(checkDiagnostics(m),[]);
  for (const [cut,y] of [[750,-750],[1500,-900],[2400,-450]] as const) {
    const f=derive(m,{cut});
    const trace=f.storeys!.traces.find(r=>r.rows)!;
    assert.deepEqual(trace.rows!.map(q=>q.z),[0,1500,3300]);
    const g=f.segs[0]!;
    assert.ok(g.footprint!.length>6);
    assert.equal(g.stations![0],800);
    const o=f.openings[0]!;
    assert.ok(Math.abs(o.cy+870)<0.005);
    const all=formBodies(f);
    const cells=all.filter(b=>b.of==="opening" && b.ref===o.ref);
    assert.equal(Math.min(...cells.flatMap(b=>b.bottom)),600);
    assert.equal(Math.max(...cells.flatMap(b=>b.top)),2100);
    assert.ok(cells.some(b=>b.top.every(v=>v===1500)));
    assert.ok(cells.some(b=>b.bottom.every(v=>v===1500)));
    const nodes=sceneOf(f).nodes.filter(n=>n.of==="opening" && n.ref===o.ref && n.role==="body");
    assert.equal(nodes.length,cells.length);
    for (const [i,b] of cells.entries()) {
      const {kind,solid}=nodes[i]!;
      assert.ok(solid && solid.ring.length>=3);
      assert.deepEqual([kind,solid.ring,solid.cap,solid.bottom,solid.top],[b.kind,b.poly,b.cap,b.bottom,b.top]);
    }
    const hit=f.plans[0]!.entities.filter(e=>e.class==="cut" && e.of==="space" && e.ref==="/L1/h");
    assert.ok(hit.length>1);
    const min=Math.min(...hit.flatMap(e=>e.polygon!.map(p=>p.y)));
    assert.ok(Math.abs(min-y)<0.1,min+" != "+y);
    const section=sectionForm(f,{axis:"X",at:3000,look:"W"});
    assert.ok(section.entities.some(e=>e.ref===o.ref && e.class==="cut" &&
      e.polygon.some(p=>Math.abs(p.z-1500)<0.01 && Math.abs(Math.abs(p.u)-900)<20)));
  }
  const bad=stepped.replace("z:L1+1500","z:L2+100");
  assert.ok(checkDiagnostics(parse(bad)).some(d=>d.code==="GEO03"&&d.message.includes("increase")));
});

test("a straight baseline takes a referenced upper curve and tilted segment under a roof",()=>{
  const input=hall.replace("space /out","path /crown X1,Y1 cubic 2000,-800 4000,-800 X3,Y1\nspace /out")
    .replace(arc,"  line X1,Y1 X3,Y1 z:L1\n  line /crown z:L2\n  seg w:1200 at:0.5\n")+
    "roof /lid level:L1 type:flat t:200 eave-z:3400\n  outline X1-400,Y1-1200 X3+400,Y1-1200 X3+400,Y2+400 X1-400,Y2+400\n  lining 100 50";
  const f=derive(parse(input),{cut:1650});
  const centres=f.segs.filter(g=>g.footprint);
  assert.equal(centres.length,1);
  assert.ok(Math.abs(centres[0]!.cy+300)<1e-5);
  const lining=formBodies(f).filter(b=>b.kind==="ceiling");
  assert.ok(Math.abs(Math.min(...lining.flatMap(b=>b.poly.map(p=>p.y)))+600*3050/3300)<0.1);
  for (const b of lining) {
    assert.deepEqual(b.bottom,b.poly.map(()=>3050));
    assert.deepEqual(b.top,b.poly.map(()=>3100));
  }
});

test("a wall joint follows the middle station in both its cut and projected part",()=>{
  const source=stepped.replace("space /out",`detail Lining joint
  section part Panel finish -host.half,900 host.half,900 host.half,2100 -host.half,2100
  section replace wall Panel.p1 Panel.p3
space /out`).replace("  window w:1500 h:1500 sill:600","  attach panel Lining span:700");
  const f=derive(parse(source));
  const cut=sectionForm(f,{axis:"X",at:3000,look:"W"});
  const pts=cut.replacements![0]!.projected![0]!.points.filter(p=>p.y===1500);
  assert.equal(pts.length,2);
  assert.ok(Math.abs(Math.abs(pts[0]!.x+pts[1]!.x)/2-900)<0.1);
  assert.ok(!sectionForm(f,{axis:"X",at:1900,look:"W"}).replacements);
});
