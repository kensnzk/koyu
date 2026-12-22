import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { formBodies } from "../src/core/bodies.js";
import { derive, type Form } from "../src/core/derive.js";
import { checkDiagnostics } from "../src/core/diagnose.js";
import { parse } from "../src/core/parse.js";
import { areaOf, pointIn, signedArea } from "../src/core/poly.js";
import { sectionForm } from "../src/core/section.js";
import { sceneOf, svgPlan, svgSection } from "../src/draw/index.js";
import { referenceCut } from "../src/draw/section.js";

const source = readFileSync(new URL("../conformance/cases/grid-surfaces/main.muro", import.meta.url), "utf8");
const near = (a: number, b: number, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, a + " != " + b);

function checked(text: string) {
  const m = parse(text);
  assert.deepEqual(checkDiagnostics(m), []);
  return m;
}

const planArea = (f: Form, ref: string) => areaOf(f.plans[0]!.entities
  .filter(e => e.of === "space" && e.class === "cut" && e.ref === ref).map(e => e.polygon!));

test("a shared cubic transfers equal area between a range and its neighbour at every rotation and storey", () => {
  let reference: number[] | undefined;
  for (const angle of [0, 10, 30, 45, 60, 80, 90, 105, 120, 135, 150, 180, 270, -30]) {
    const text = source.replace("X3+4000", "X3+14000").replace("angle:30", "angle:" + angle);
    const f = derive(checked(text), { cut: 150 });
    const bodies = formBodies(f);
    for (const level of ["/L1", "/L2"]) {
      // The 6 m chord has constant dx/dt and a transverse displacement of 2.4 t(1-t) m.
      near(f.spaces.find(s => s.path === level + "/hall")!.areaM2!, 24 + 2.4);
      near(f.spaces.find(s => s.path === level + "/back")!.areaM2!, 24 - 2.4);
    }
    const hall = bodies.filter(b => b.of === "space" && b.ref === "/L1/hall");
    const areas = [areaOf(hall.map(b => b.poly)), areaOf(hall.map(b => b.cap!)), planArea(f, "/L1/hall")];
    assert.ok(areas[2]! > 12e6 && areas[2]! < 13e6);
    reference ??= areas;
    areas.forEach((v, i) => near(v, reference![i]!, 0.1));
    for (const b of bodies) {
      assert.ok(signedArea(b.poly) > 0 && signedArea(b.cap ?? b.poly) > 0, b.ref);
      assert.ok(b.top.every((v, i) => Number.isFinite(v) && v >= b.bottom[i]!));
    }
  }
});

test("the inclined wall moves at its head while the B2 ceiling fold and the ramp keep their grid positions", () => {
  const m = checked(source);
  const f = derive(m);
  const cut = referenceCut(m, "A2")!;
  const points = sectionForm(f, { cut }).entities
    .filter(e => e.class === "cut" && e.of === "slab" && e.ref === "/L1/hall")
    .flatMap(e => e.polygon);
  const has = (u: number, z: number) => points.some(p => Math.hypot(p.u - u, p.z - z) < 1e-5);
  assert.ok(has(2000, 2700) && has(2000, 2730));
  assert.ok(has(4600 - 300 * 300 / 4200, 300));
  assert.ok(has(4600 - 300 * 3000 / 4200, 3000));
  const cross = sectionForm(f, { cut: referenceCut(m, "B1+1000")! }).entities
    .filter(e => e.class === "cut" && e.kind === "floor" && e.ref === "/L1/hall").flatMap(e => e.polygon);
  for (const [u, z] of [[500, 100], [2500, 200], [3000, 300]] as const)
    assert.ok(cross.some(p => Math.hypot(p.u - u, p.z - z) < 1e-5));
  const scene = sceneOf(f);
  assert.ok(scene.nodes.some(n => n.ref === "/L2/hall" && n.solid?.bottom.some(v => v === 6500)));
  for (const svg of [svgPlan(m, { level: "L1" }), svgSection(m, { cut })]) {
    assert.match(svg, /<svg/);
    assert.doesNotMatch(svg, /NaN|Infinity/);
  }
});

const skew = `muro 2.0.0
grid X 1000 5000
grid Y 2000 4000 6000 slope:1/5
level L1 0 slab:200 h:2700
level R 4000 slab:200
space /L1/a room X1..X2 Y1..Y3
  floor Y1,L1 Y2,L1+400 Y3,L1
space /out outside:1
boundary /L1/a /out`;

test("horizontal cuts use the true gradient on skew grids with a shifted origin and on rotated frames", () => {
  const wing = skew.replace("level L1", "frame AB at:X1,Y1 angle:33 A:0,4000 B:0,2000,4000\nlevel L1")
    .replace("X1..X2 Y1..Y3", "A1..A2 B1..B3").replaceAll(/Y([123]),L/g, "B$1,L");
  for (const text of [skew, wing]) {
    const m = checked(text);
    const f = derive(m, { cut: 200 });
    assert.equal(f.storeys, undefined);
    near(planArea(f, "/L1/a"), 8e6, 0.01);
    const soffit = text.replace("floor ", "ceiling ").replaceAll(/,L1(?:\+400)?/g,
      p => p.endsWith("400") ? ",L1+2800" : ",L1+2400");
    near(planArea(derive(checked(soffit), { cut: 2600 }), "/L1/a"), 8e6, 0.01);
  }
});

test("an area crossing a range seam is clipped to the skew room and cannot cross its recess", () => {
  const text = `muro 2.0.0
grid X 1500 4500 7500 10500
grid Y 2000 4000 6000 8000 slope:1/5
level L1 0 slab:200 h:2800
level R 4000 slab:200
space /out outside:1
space /L1/a room X1..X3 Y1..Y3 + X1..X2 Y3..Y4
  floor Y1,L1 Y2,L1+200 Y4,L1
  ceiling X1,L1+2800 X2,L1+3000 X3,L1+2600
  area X1+1000..X1+2000 Y2+500..Y3+1000 name:step floor-z:L1+500
boundary /L1/a /out edge:S
  line X1,Y1 arc X2,Y1-600 X3,Y1
  window w:1200 h:1300 sill:800
boundary /L1/a /out edge:N
boundary /L1/a /out edge:W
boundary /L1/a /out edge:E`;
  const f = derive(checked(text));
  const platforms = formBodies(f).filter(b => b.kind === "platform");
  near(areaOf(platforms.map(b => b.poly)), 1000 * 2500, 0.01);
  const outside = text.replace("X1+1000..X1+2000", "X1+1000..X3");
  assert.ok(checkDiagnostics(parse(outside)).some(d => d.code === "GEO03"));
});

test("a curved cell on independent axes preserves its hole in measurements, plans and floor bodies", () => {
  const text = `muro 2.0.0
grid X 0 2000 4000 6000 8000
grid Y 0 2000 4000 6000
axis D1 X1,Y1 X1+1500,Y4
axis D2 X4,Y1 X4+1500,Y4
level L1 0 slab:200 h:2700
level R 4000 slab:200
space /L1/a room cell:D1,Y1;D2,Y1;D2,Y4;D1,Y4
  hole X2,Y2 X3,Y2 X3,Y3 X2,Y3
  floor Y1,L1 Y3,L1+400 Y4,L1
space /out outside:1
boundary /L1/a /out edge:E
  line D2,Y1 cubic 1800,-800 4000,-800 D2,Y4
space /L1/core room X2..X3 Y2..Y3
boundary /L1/a /L1/core
boundary /L1/a /out edge:N
boundary /L1/a /out edge:W
boundary /L1/a /out edge:S`;
  const f = derive(checked(text));
  const room = f.storeys!.rooms.find(r => r.ref === "/L1/a")!;
  assert.equal(room.rings!.length, 2);
  const floors = formBodies(f).filter(b => b.kind === "floor" && b.ref === room.ref);
  assert.ok(floors.length > 0);
  for (const b of floors) assert.ok(!pointIn({ x: 3000, y: 3000 }, b.poly));
  near(areaOf(floors.map(b => b.poly)), planArea(f, room.ref), 0.01);
  // Net straight area is 6 x 6 - 2 x 2. Integrate 2.4 t(1-t) du
  // with u(t) = 5.4t + 1.2t^2 + (chord - 6.6)t^3, in metres.
  near(room.area, 32 + 0.264 + 0.36 * Math.hypot(6, 1.5));
  const crossing = text.replace("  floor ", "  area X2..X3 Y2..Y3 name:bad floor-z:L1+100\n  floor ");
  assert.ok(checkDiagnostics(parse(crossing)).some(d => d.code === "GEO03"));
});

test("numeric station names remain grid endpoints, and a profile must span one family", () => {
  const named = source.replace("A:0,3000,6000", "A:0:01,3000:02,6000:03").replaceAll(/A([123])/g, "0$1");
  near(derive(checked(named)).spaces.find(s => s.path === "/L1/hall")!.areaM2!, 26.4);
  for (const text of [source.replace("A1,L1", "A1+10,L1"), source.replace("A2,L1", "B2,L1"),
      source.replace("A2,L1", "X2,L1"), source.replace("A2-500,L1+200", "A2-600,L1+200")]) {
    assert.ok(checkDiagnostics(parse(text)).some(d => d.code === "GEO03"));
  }
});

test("the example for fitted storeys places the profile and shared curve on the rotated grid", () => {
  const page = readFileSync(new URL("../docs/reference/muro/paths.md", import.meta.url), "utf8");
  const example = [...page.matchAll(/```muro\n([\s\S]*?)\n```/g)].find(hit => hit[1]!.includes("name:strip"));
  assert.ok(example);
  const f = derive(checked(example[1]!));
  near(f.spaces.find(s => s.path === "/L1/hall")!.areaM2!, 26.4);
  near(f.spaces.find(s => s.path === "/L1/back")!.areaM2!, 21.6);
});
