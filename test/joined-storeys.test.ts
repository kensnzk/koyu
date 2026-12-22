import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { formBodies } from "../src/core/bodies.js";
import { derive } from "../src/core/derive.js";
import { checkDiagnostics } from "../src/core/diagnose.js";
import { doorsBetween } from "../src/core/graph.js";
import { parse } from "../src/core/parse.js";
import { area, areaOf, pointIn, signedArea } from "../src/core/poly.js";
import { sectionForm } from "../src/core/section.js";
import { sceneOf, svgPlan, svgSection } from "../src/draw/index.js";
import { planMarks } from "../src/draw/marks.js";
import { referenceCut } from "../src/draw/section.js";

const source = readFileSync(new URL("../examples/joined-library/main.muro", import.meta.url), "utf8");
const near = (a: number, b: number, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, a + " != " + b);
const m = parse(source);
const f = derive(m);
const bodies = formBodies(f);

test("the two grid systems share real door and open boundaries at all three levels", () => {
  assert.deepEqual(checkDiagnostics(m), []);
  for (const l of ["L1", "L2", "L3"]) {
    const path = ["/" + l + "/hall", "/" + l + "/link", "/" + l + "/east"];
    assert.deepEqual(doorsBetween(m, path[0]!, path[2]!), { path, doors: 1 });
    const seams = f.boundaries.filter(b => b.level === l && [b.a, b.b].every(id => path.includes(id)));
    assert.equal(seams.length, 2);
    for (const { segment: g } of seams) near(Math.hypot(g.x2 - g.x1, g.y2 - g.y1), 4000);
    assert.ok(f.openings.some(o => o.a === path[0] && o.b === path[1] && o.w === 2500));
  }
  assert.deepEqual(doorsBetween(m, "/L3/forum", "/out")?.path,
    ["/L3/forum", "/L3/east", "/L3/link", "/L3/hall", "/L3/stair", "/L2/stair", "/L1/stair", "/L1/hall", "/out"]);
  for (const b of bodies) {
    assert.ok(signedArea(b.poly) > 0 && signedArea(b.cap ?? b.poly) > 0, b.ref);
    assert.ok(b.top.every((z, i) => Number.isFinite(z) && z > b.bottom[i]!), b.ref);
  }
});

test("the diagonal fold and both curved patches survive sectioning and scene assembly", () => {
  const cross = sectionForm(f, { axis: "Y", at: 2000, look: "N" });
  // D2 is x+y=9000. The floor and ceiling have separate level references.
  for (const [ref, kind, z] of [["/L1/hall", "floor", 300], ["/L2/hall", "ceiling", 6850]] as const)
    assert.ok(cross.entities.some(e => e.class === "cut" && e.ref === ref && e.kind === kind &&
      e.polygon.some(p => Math.hypot(p.u - 7000, p.z - z) < 1e-5)));
  const scene = sceneOf(f);
  const cut = referenceCut(m, "B2")!;
  const east = sectionForm(f, { cut }).entities.filter(e => e.class === "cut");
  for (const [ref, kind, z] of [["/L1/east", "ceiling", 2550], ["/L2/east", "platform", 4350]] as const) {
    const vertices = east.filter(e => e.kind === kind && e.ref === ref)
      .flatMap(e => e.polygon).filter(p => p.z === z);
    near(Math.min(...vertices.map(p => p.u)), 900);
    near(Math.max(...vertices.map(p => p.u)), 6600);
    const pieces = scene.nodes.filter(n => n.role === "body" && n.ref === ref && n.kind === kind &&
      (kind === "ceiling" ? n.solid!.bottom : n.solid!.top).every(h => h === z));
    const ring = m.spaces.get(ref)!.areas[0]!.outline!;
    near(areaOf(pieces.map(n => n.solid!.ring)), area(ring), 0.01);
    assert.ok(area(ring) > 28e6 && area(ring) < 29e6);
  }
  for (const svg of [svgPlan(m, { level: "L2" }), svgSection(m, { cut })]) {
    assert.match(svg, /<svg/);
    assert.doesNotMatch(svg, /NaN|Infinity/);
  }
});

test("the turned void clips the lower volume to the upper floor and the plan hatch to the opening", () => {
  const reversed = source.replace("A3,B1 cubic 2100,-2300 5800,-1400 A3,B3",
    "A3,B3 cubic 2200,1400 5900,2300 A3,B1");
  for (const input of [source, reversed, ...[0, -15, 36].map(a => source.replace("angle:24", "angle:" + a))]) {
    const building = derive(parse(input));
    const all = formBodies(building);
    const voidId = "/L2/void";
    const marks = planMarks(building, "L2");
    const outline = marks.find(k => k.role === "space-void")!.polygon!;
    assert.deepEqual(planMarks(building, "L1").find(k => k.role === "void-above")!.polygon, outline);
    const hatch = marks.find(k => k.role === "void-hatch")!.lines!;
    assert.equal(hatch.length, 2);
    for (const g of hatch) for (const t of [0, 0.5, 1])
      assert.ok(pointIn({ x: g.x1 * (1 - t) + g.x2 * t, y: g.y1 * (1 - t) + g.y2 * t }, outline));
    assert.ok(marks.some(k => k.role === "wall" && k.class === "below" && k.ref.includes(voidId)));
    assert.ok(!all.some(b => b.ref === voidId && b.kind === "floor"));
    const forum = all.filter(b => b.ref === "/L1/forum" && b.of === "space");
    const at = (z: number) => areaOf(forum.filter(b => b.top.every(h => h === z)).map(b => b.poly));
    near(at(4000), area(outline), 0.01);
    near(at(3780) + at(4000), 32e6, 0.01);
    near(areaOf(all.filter(b => b.ref === "/L2/east" && b.kind === "floor").map(b => b.poly)),
      64e6 + at(3780), 0.01);
    // The integral of the cubic displacement over the chord is 7.68 m².
    near(building.storeys!.rooms.find(r => r.ref === voidId)!.area, 24.32);
    near(building.spaces.find(r => r.path === "/L2/east")!.areaM2!, 71.68);
  }
});

test("a single cut crosses all roof declarations, each roof controls its own lining and wall heads", () => {
  const through = sectionForm(f, { cut: referenceCut(m, "B1+3000")! });
  const roofRefs = ["/bridge", "/east", "/west"];
  const cut = through.entities.filter(e => e.class === "cut" && e.of === "roof");
  assert.deepEqual([...new Set(cut.map(e => e.ref))].sort(), roofRefs);
  const scene = sceneOf(f);
  for (const roof of f.roofs!) {
    const parts = scene.nodes.filter(n => n.of === "roof" && n.ref === roof.ref && n.role === "body");
    near(areaOf(parts.map(n => n.solid!.ring)), roof.projectedAreaM2 * 1e6);
    assert.ok(parts.every(n => n.solid!.top.every((z, i) => Math.abs(z - n.solid!.bottom[i]! - 200) < 1e-6)));
  }
  const link = bodies.filter(b => b.ref === "/L3/link" && b.of === "space");
  near(areaOf(link.map(b => b.poly)), f.spaces.find(s => s.path === "/L3/link")!.areaM2! * 1e6, 0.01);
  assert.ok(link.every(b => b.top.every(z => z >= 11510 - 1e-6)));
  const east = bodies.filter(b => b.ref === "/L3/east" && b.kind === "ceiling");
  near(Math.max(...east.flatMap(b => b.bottom)), 13310);
  const walls = bodies.filter(b => b.level === "L3" && b.of === "boundary" && b.ref.includes("/L3/link|/out"));
  assert.ok(walls.some(b => b.top.every(z => z === 11700)));
  assert.ok(walls.some(b => b.top.some(z => z > 11700)));
  const explicit = source.replace("boundary /L3/east /L3/forum\n", "boundary /L3/east /L3/forum\n  top /east\n");
  assert.deepEqual(checkDiagnostics(parse(explicit)), []);
  assert.throws(() => derive(parse(explicit.replace("top /east", "top /west"))), /cover the full projected area/);
});

test("gaps, overlapping roofs and a void projecting beyond the room fail before drawing", () => {
  const seam = (x: string) => source.replace("X4+400,Y2-800", x + ",Y2-800").replace("X4+400,Y3+800", x + ",Y3+800");
  assert.throws(() => derive(parse(seam("X4+900"))), /cover the full projected area/);
  assert.throws(() => derive(parse(seam("X4"))), /Overlapping roofs/);
  assert.throws(() => derive(parse(source.replace("2100,-2300 5800,-1400", "2100,2300 5800,1400"))),
    /Void extends outside/);
});

test("different jambs on one reused curve do not split the common face of a void", () => {
  const input = [
    "muro 2.0.0", "grid X 0 6000", "grid Y 0 4000",
    "level L1 0 h:2800 slab:200", "level L2 3500 h:2800 slab:220", "level R 7000 slab:180",
    "space /out outside:1", "path /wall X1,Y1 cubic 2000,-950 4000,-500 X2,Y1",
    "space /L1/h room X1..X2 Y1..Y2", "space /L2/h void X1..X2 Y1..Y2 void:1",
    "boundary /L1/h /L2/h type:void",
    "boundary /L1/h /out edge:S", "  line /wall", "  door w:1550 h:2200 at:0.3",
    "boundary /L2/h /out edge:S", "  line /wall", "  window w:2100 h:1400 sill:850 at:0.7",
    ...["W", "N", "E"].map(edge => "boundary /L1..L2/h /out edge:" + edge),
  ].join("\n");
  const building = derive(parse(input));
  const [a, b] = building.storeys!.traces.filter(t => t.curve === "/wall");
  assert.deepEqual(a!.line, b!.line);
  assert.notDeepEqual(a!.openings, b!.openings);
  assert.ok(formBodies(building).filter(b => b.of === "space" && b.ref === "/L1/h")
    .every(b => b.top.every(v => v === 3500)));
});

test("the curved void edge can carry one continuous rail below the plan cut", () => {
  const rail = source.replace("/L2/void\n  line /rim\n  top L2+1100", "/L2/void air:1 h:1100\n  line /rim");
  const form = derive(parse(rail));
  const marks = planMarks(form, "L2").filter(k => k.role === "rail" && k.ref.includes("/L2/void"));
  assert.equal(marks.length, 1);
  assert.equal(marks[0]!.class, "below");
  assert.equal(marks[0]!.lines!.length, form.storeys!.traces.find(t => t.curve === "/rim")!.line.length - 1);
});

const partial = `muro 2.0.0
grid X 0 2000 4000 6000 8000 10000
grid Y 0 3000 6000
level L1 0 h:3000 slab:180
level L2 4000 h:3000 slab:220
level R 8000 slab:200
space /out outside:1
space /L1/a room X1..X3 Y1..Y3
space /L1/b room X3..X6 Y1..Y3
space /L2/atrium void X2..X4 Y1..Y2 void:1
space /L2/studio room X2..X5 Y2..Y3
space /L2/well void X4..X5 Y1..Y2 void:1
boundary /L1/a /L1/b type:open
boundary /L1/a /L2/atrium type:void
boundary /L1/b /L2/atrium type:void
boundary /L1/b /L2/well type:void
boundary /L1/a /out
boundary /L1/b /out
boundary /L2/atrium /L2/studio air:1 h:1100
boundary /L2/atrium /L2/well type:open
boundary /L2/studio /L2/well air:1 h:1100
boundary /L2/atrium /out
boundary /L2/well /out
boundary /L2/studio /out`;

test("two neighbouring voids share a lower room and one crosses the allocation below", () => {
  for (const input of [partial, partial.replace("air:1 h:1100","air:1 h:1100\n  line X2,Y2 cubic 1000,300 3000,300 X4,Y2")]) {
    const m = parse(input);
    assert.deepEqual(checkDiagnostics(m),[]);
    const f = derive(m), all = formBodies(f);
    const surface = (ref: string,kind: string) => areaOf(all.filter(b=>b.ref===ref&&b.kind===kind).map(b=>b.poly));
    const above = f.plans[0]!.entities.filter(e=>e.of==="space"&&e.class==="above");
    const openings = areaOf(above.map(e=>e.polygon!));
    assert.equal(above.length,2);
    near(openings + surface("/L2/studio","floor"),36e6,0.01);
    const tall = (ref: string) => areaOf(all.filter(b=>b.of==="space" && b.ref===ref &&
      b.top.every(v=>v===4000)).map(b=>b.poly));
    const a = "/L1/a", b = "/L1/b";
    near(tall(a) + tall(b), openings, 0.01);
    near(surface(a,"ceiling")+tall(a),24e6,0.01);
    near(surface(b,"ceiling")+tall(b),36e6,0.01);
    for (const ref of [a,b]) near(surface(ref,"roof"),12e6,0.01);
    assert.equal(surface("/L2/atrium","floor"),0);
    const section = sectionForm(f,{axis:"Y",at:1450,look:"N"});
    const below = section.entities.filter(e=>e.kind==="ceiling" && e.class==="cut" && e.ref.startsWith("/L1/"));
    near(below.reduce((n,e)=> n + Math.max(...e.polygon.map(p=>p.u))-Math.min(...e.polygon.map(p=>p.u)),0),4000,0.01);
    if (f.storeys) assert.ok(openings>18e6);
    else near(openings,18e6);
  }
});

test("the ordinary partial void removes only the shared lower ceiling", () => {
  const f = derive(parse(partial));
  const all = formBodies(f);
  const a = all.filter(b=>b.ref==="/L1/a");
  near(areaOf(a.filter(b=>b.kind==="floor").map(b=>b.poly)),24e6);
  near(areaOf(a.filter(b=>b.kind==="ceiling").map(b=>b.poly)),18e6);
  const invalid = partial.replace("space /L1/b", "  area X2..X3 Y1..Y2 name:bad ceiling-z:L1+2000\nspace /L1/b");
  assert.ok(checkDiagnostics(parse(invalid)).some(d=>d.code==="GEO03" && d.message.includes("void")));
});

const cover = `muro 2.0.0
grid X 0 3000 6000
grid Y 0 2000 4000
level L1 0 h:3000 slab:180
level R 4000 slab:200
space /out outside:1
space /L1/a room X1..X3 Y1..Y3
boundary /L1/a /out
`;
const perimeter = "  outline X1-500,Y1-500 X3+500,Y1-500 X3+500,Y3+500 X1-500,Y3+500\n";
const lower = "roof /lower level:L1 type:flat t:200 eave-z:3700\n" + perimeter + "  lining 100 50\n";
const hole = "  hole X2-500,Y2-500 X2+500,Y2-500 X2+500,Y2+500 X2-500,Y2+500\n";

test("a lower roof covers just the setback, with independently fitted walls and no invented roof through a hole", () => {
  const roof = "\nroof /low level:L1 type:flat t:180 eave-z:3600 cover:partial\n" +
    "  outline X1-400,Y1-400 X2,Y1-400 X2,Y3+400 X1-400,Y3+400\n" +
    "  hole X1+500,Y1+500 X1+1500,Y1+500 X1+1500,Y1+1500 X1+500,Y1+1500";
  const m = parse(partial+roof);
  assert.deepEqual(checkDiagnostics(m),[]);
  const form = derive(m), all = formBodies(form);
  near(form.roofs![0]!.projectedAreaM2,15.32);
  near(areaOf(all.filter(b=>b.ref==="/L1/b" && b.kind==="roof").map(b=>b.poly)),12e6);
  assert.ok(!all.some(b=>b.ref==="/L1/a" && b.kind==="roof"));
  for (const z of [3420,4000]) assert.ok(all.some(b=>b.kind==="wall" && b.ref.includes("/L1/a") && b.top.includes(z)));
  const clipped = derive(parse(partial+roof.replaceAll("X2,Y","X2-1000,Y").split("  hole")[0]));
  near(areaOf(formBodies(clipped).filter(b=>b.ref==="/L1/a" && b.kind==="roof").map(b=>b.poly)),6e6);
});

test("overlapping projections preserve both roofs but use the first underside in either order", () => {
  const upper = "roof /upper level:L1 type:flat t:150 eave-z:4200\n"+perimeter+"  lining 100 50\n";
  for (const input of [cover+lower+upper,cover+upper+lower]) {
    const model = parse(input), f = derive(model);
    assert.deepEqual(checkDiagnostics(model), []);
    near(f.roofs!.reduce((s,r)=>s+r.projectedAreaM2,0),70);
    for (const b of formBodies(f)) {
      if (b.of==="boundary") near(Math.max(...b.top),3500);
      if (b.kind==="ceiling") near(Math.min(...b.bottom),3350);
    }
    const cut = sectionForm(f,{axis:"Y",at:2000,look:"N"});
    assert.equal(new Set(cut.entities.filter(e=>e.of==="roof"&&e.class==="cut").map(e=>e.ref)).size,2);
    assert.equal(sceneOf(f).nodes.filter(n=>n.of==="roof"&&n.role==="body").length,2);
  }
  assert.throws(()=>derive(parse(cover+lower+upper.replace("4200","3810"))),/intersect in height/);
});

test("a hole through a ridge removes both slopes and the fitted lining", () => {
  const gable = lower.replace("type:flat","type:gable high-z:4200 ridge-axis:X");
  const f = derive(parse(cover+gable+hole));
  const r = f.roofs![0]!;
  near(r.projectedAreaM2,34);
  near(r.surfaceAreaM2!,34*Math.hypot(1,0.2));
  near(areaOf(formBodies(f).filter(b=>b.kind==="ceiling").map(b=>b.poly)),23e6);
  for (const n of sceneOf(f).nodes.filter(n=>n.role==="body" && (n.of==="roof" || n.kind==="ceiling")))
    assert.ok(!pointIn({x:3001,y:2002}, n.solid!.ring));
});

test("surface panels accept a projected hole without filling the cut with an inferred roof", () => {
  const input = readFileSync("conformance/cases/surfaces/main.muro","utf8");
  const f = derive(parse(input + "\n"+hole));
  near(f.roofs![0]!.projectedAreaM2,134,1e-4);
  near(areaOf(formBodies(f).filter(b=>b.of==="roof").map(b=>b.poly)),134e6,1);
});

test("the four eave directions are independent of endpoint order and of the ridge axis", () => {
  for (const [edge,a,b,d] of [["W","X1,Y1","X1,Y3",-200],["E","X3,Y1","X3,Y3",200],
    ["S","X1,Y1","X3,Y1",-200],["N","X1,Y3","X3,Y3",200]] as const) {
    for (const line of [a+" "+b,b+" "+a]) {
      const f = derive(parse(cover+"path /rim "+line+"\n"+lower+"  trim "+edge+" /rim "+d));
      const net = edge==="S"||edge==="N" ? 32.9 : 33.5;
      near(f.roofs![0]!.projectedAreaM2,net);
      near(areaOf(formBodies(f).filter(b=>b.of==="roof").map(b=>b.poly)),net*1e6,1);
    }
  }
});

test("fully specified roofs also reject a clash with no lining or other fitted feature",()=>{
  const full = lower.split("  lining")[0]!;
  const invalid = cover+full+full.replace("/lower","/above").replace("3700","3870");
  assert.ok(checkDiagnostics(parse(invalid)).some(d=>d.message.includes("intersect in height")));
});

test("a clockwise surface net keeps the same diagonals under transposition and a curved west trim",()=>{
  const input = readFileSync("conformance/cases/surfaces/main.muro","utf8");
  const rows = input.match(/^  surface .+$/gm)!.map(r=>r.slice(10).split(" "));
  const transposed = rows.map((_,i)=>"  surface "+rows.map(row=>row[i]).join(" "));
  const rim = "path /rim X1,Y3 cubic 1800,-120 4600,-240 X1,Y1\n";
  const net = input.replace("roof /r",rim+"roof /r") + "\n  trim W /rim -1150";
  let i=0;
  const a=derive(parse(net)), b=derive(parse(net.replace(/^  surface .+$/gm,()=>transposed[i++]!)));
  near(a.roofs![0]!.surfaceAreaM2!,b.roofs![0]!.surfaceAreaM2!,1e-5);
  assert.ok(a.roofs![0]!.projectedAreaM2<135);
  assert.ok(formBodies(b).every(body=>signedArea(body.poly)>0));
});
