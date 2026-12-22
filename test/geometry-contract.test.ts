import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { formBodies, type FormBody } from "../src/core/bodies.js";
import { derive, type Form } from "../src/core/derive.js";
import { areaSchedule } from "../src/core/area-schedule.js";
import { checkDiagnostics } from "../src/core/diagnose.js";
import { semanticDiff } from "../src/core/diff.js";
import { areaM2, toCanonical, type Pt } from "../src/core/model.js";
import { parse } from "../src/core/parse.js";
import { signedArea } from "../src/core/poly.js";
import { sectionForm } from "../src/core/section.js";
import { runDrawsForLevel } from "../src/core/vertical.js";
import { stairDetail } from "../src/draw/developed.js";
import { planMarks, sceneOf } from "../src/draw/index.js";
import { svgPlan } from "../src/draw/plan.js";
import { referenceCut } from "../src/draw/section.js";

function fixture(name: string) {
  return readFileSync("conformance/cases/" + name + "/main.muro", "utf8");
}

function checked(source: string) {
  const m = parse(source);
  assert.deepEqual(checkDiagnostics(m).filter(d => d.severity === "error"), []);
  return m;
}

function near(value: number, target: number, eps = 1e-6) {
  assert.ok(Math.abs(value - target) <= eps, value + " differs from " + target);
}

// Sum piece areas so a duplicated slab counts twice. Translate before summing.
function projection(ring: Pt[]) {
  const o = ring[0]!;
  return Math.abs(ring.reduce((sum, p, i) => {
    const q = ring[(i + 1) % ring.length]!;
    return sum + (p.x - o.x) * (q.y - o.y) - (p.y - o.y) * (q.x - o.x);
  }, 0)) / 2;
}

function surface(f: Form, ref: string, kind: string) {
  const pieces = formBodies(f).filter(b => b.ref === ref && b.kind === kind);
  assert.ok(pieces.length > 0, ref + " " + kind);
  return pieces;
}

function footprint(pieces: FormBody[]) {
  return pieces.reduce((sum, b) => sum + projection(b.poly), 0);
}

test("G01 G03 G05 G09 A nonuniform cubic transfers the signed integral on both levels", () => {
  const source = fixture("grid-surfaces");
  const control = "A1,B3 cubic 2000,800 4000,800 A3,B3";
  const old = checked(source);
  for (const line of ["A1,B3 cubic 1000,800 5000,800 A3,B3",
    "A3,B3 cubic 1000,-800 5000,-800 A1,B3"]) {
    const rows = line.startsWith("A3") ? source.replace("A1,B3-300 A3,B3-300", "A3,B3-300 A1,B3-300") : source;
    const model = checked(rows.replace(control, line));
    const f = derive(model);
    // x'(t) = 3000 + 18000t(1-t), y(t) = 2400t(1-t). Integrals are 1/6 and 1/30.
    const transfer = 2400 * (3000 / 6 + 18000 / 30) / 1e6;
    for (const level of ["L1", "L2"]) {
      for (const [name, sign] of [["hall", 1], ["back", -1]] as const) {
        const path = "/" + level + "/" + name;
        const expected = 24 + sign * transfer;
        near(areaM2(model.spaces.get(path)!)!, expected);
        near(f.spaces.find(s => s.path === path)!.areaM2!, expected);
        near(areaM2(old.spaces.get(path)!)!, 24 + sign * 2.4);
      }
    }
    // At mid-chord y=4000+600, and at height 300 the wall has moved 300 * 300 / 4200.
    const cut = sectionForm(f, { cut: referenceCut(model, "A2")! });
    const floor = cut.entities.filter(e => e.class === "cut" && e.kind === "floor" &&
      e.ref === "/L1/hall").flatMap(e => e.polygon);
    near(Math.max(...floor.filter(v => v.z === 300).map(v => v.u)), 4600 - 300 * 300 / 4200);
  }
});

const slope = `muro 2.0.0
grid X 0 3000
grid Y 0 4000
level L1 0 h:3100 slab:150
level R 4000 slab:180
space /L1/a room X1..X2 Y1..Y2
  floor X1,Y1,L1 X2,Y1,L1+300 X1,Y2,L1+80
  ceiling X1,Y1,L1+2650 X2,Y1,L1+2850 X1,Y2,L1+2550
  area X1..X2 Y1..Y2 name:drop ceiling-z:"Y1,L1+2450 Y2,L1+2300"
space /out outside:1
boundary /L1/a /out`;

test("G16 G17 G19 G30 The same affine floor limits the plan, section and scene", () => {
  for (const dy of [80, 120]) {
    const m = checked(slope.replace("Y2,L1+80", "Y2,L1+" + dy));
    const f = derive(m, { cut: 200 });
    // x/10 + dy*y/4000 <= 200 gives a trapezoid of widths 2000 and 2000-10*dy.
    const cuts = f.plans[0]!.entities.filter(e => e.of === "space" && e.class === "cut");
    near(cuts.reduce((s, e) => s + projection(e.polygon!), 0), (2000 - 5 * dy) * 4000);
    const slabs = sceneOf(f).nodes.filter(n => n.role === "body" && n.kind === "floor" && n.ref === "/L1/a");
    near(slabs.reduce((s, n) => s + projection(n.solid!.ring), 0), 12e6);
    for (const { solid } of slabs) {
      solid!.ring.forEach(({ x, y }, i) => {
        near(solid!.top[i]!, x / 10 + dy * y / 4000);
        near(solid!.bottom[i]!, -150);
      });
    }
    const section = sectionForm(f, { axis: "Y", at: 2000, look: "N" });
    const at = (kind: string) => section.entities.filter(e => e.class === "cut" && e.kind === kind)
      .flatMap(e => e.polygon).filter(v => Math.abs(v.u - 3000) < 1e-6).map(v => v.z);
    const floor = at("floor"), ceiling = at("ceiling");
    near(Math.max(...floor), 300 + dy / 2);
    near(Math.min(...ceiling), 2375);
    near(Math.max(...ceiling), 2830);
  }
});

const split = `muro 2.0.0
grid X 0 2000 4000
grid Y 0 3000
level L1 800 h:2900 slab:170
level L2 4600 h:2600 slab:170
space /L1/store room X1..X3 Y1..Y2
  area X2..X3 Y1..Y2 name:soffit ceiling-z:L1+2000
space /L2/hall hall X1..X3 Y1..Y2
  area X2..X3 Y1..Y2 name:front floor-z:L2-1600
space /out outside:1
boundary /L1/store /out
boundary /L2/hall /out`;

test("G20 G21 A lowered slab touches the ceiling board only on the east half", () => {
  const f = derive(checked(split));
  for (const [ref, kind, bottom, top] of [
    ["/L2/hall", "floor", 2830, 3000], ["/L2/hall", "floor", 4430, 4600],
    ["/L1/store", "ceiling", 2800, 2830], ["/L1/store", "ceiling", 3670, 3700],
  ] as const) {
    const pieces = surface(f, ref, kind).filter(b => b.bottom.every(z => z === bottom));
    near(footprint(pieces), 6e6);
    assert.ok(pieces.every(b => b.top.every(z => z === top)));
    assert.ok(pieces.every(b => b.poly.every(p => (top === 3000 || top === 2830) ? p.x >= 2000 : p.x <= 2000)));
  }
  const conflict = parse(split.replace("L2-1600", "L2-1601"));
  const errors = checkDiagnostics(conflict).filter(d => d.severity === "error");
  assert.deepEqual(errors.map(d => d.code), ["HGT01"]);
  assert.match(errors[0]!.message, /\b1 mm\b/);
});

test("G22 G23 Separate outdoor and semi-outdoor floors retain their different supports", () => {
  const f = derive(checked(`muro 2.0.0
grid X 0 3000 6000 9000
grid Y 0 4000
level L1 55300 slab:150
space /L1/yard terrace X1..X2 Y1..Y2 outside:1
  area X1..X1+1500 Y1..Y2 name:deck floor-z:L1+1100
space /L1/bay terrace X3..X4 Y1..Y2
  area X3..X3+1000 Y1..Y2 name:step floor-z:L1+200
space /out outside:1
boundary /L1/bay /out type:open`));
  for (const [ref, z, base, raised] of [["/L1/yard", 56400, 0, 6e6], ["/L1/bay", 55500, 8e6, 4e6]] as const) {
    const pieces = formBodies(f).filter(b => b.ref === ref);
    assert.ok(!pieces.some(b => b.kind === "ceiling" || b.of === "space"));
    near(footprint(pieces.filter(b => b.top.every(h => h === 55300))), base);
    near(footprint(pieces.filter(b => b.top.every(h => h === z))), raised);
    near(footprint(pieces), base + raised);
  }
});

test("G02 G18 A triangular slope and a circular ceiling segment overlap on different faces", () => {
  const src = fixture("axis-areas");
  const f = derive(checked(src));
  const cells = f.spaces.find(s => s.path === "/L1/a")!.heightRegions!;
  const area = (part: typeof cells) => part.reduce((sum, c) => sum + projection(c.poly), 0);
  near(area(cells.filter(c => c.floorArea)), 8e6);
  // Circular cap of depth 500 with a 3000 mm chord gives R=2500. Allow 0.5 mm along the arc.
  const theta = 2 * Math.asin(1500 / 2500);
  near(area(cells.filter(c => c.ceilingArea)), 2500 ** 2 * (theta - Math.sin(theta)) / 2, 0.5 * 2500 * theta);
  const both = cells.filter(c => c.floorArea && c.ceilingArea);
  assert.ok(area(both) > 0);
  for (const c of both) {
    assert.equal(c.ceiling, 2300);
    c.poly.forEach(({ x, y }, i) =>
      near(typeof c.floor === "number" ? c.floor : c.floor[i]!, Math.min(x + y, 8000 - x - y) / 20));
  }
  assert.throws(() => derive(parse(src.replace("ceiling-z:L1+2300", "floor-z:L1+200"))), /same face overlap/);
});

// 6 m chord, 1.8 m sagitta. Room area equals the rectangle plus a circular segment.
const radius = (3000 ** 2 + 1800 ** 2) / 3600;
const angle = 2 * Math.asin(3000 / radius);
const bayArea = 24 + radius ** 2 * (angle - Math.sin(angle)) / 2e6;
const arcBay = fixture("path-openings").replace("cubic 2000,-2400 4000,-2400", "arc X1+3000,Y1-1800");

test("G04 G06 G08 G12 An opening wider than its chord fits the measured arc", () => {
  const r = radius, a = angle;
  for (const gap of [0, 500]) {
    const m = checked(arcBay.replace("w:6500", "w:6500 from-start:" + gap));
    const f = derive(m);
    near(m.spaces.get("/L1/a")!.curvedRegion!.areaM2, bayArea);
    near(areaM2(m.spaces.get("/L1/a")!)!, 31.69);
    near(f.spaces.find(s => s.path === "/L1/a")!.areaM2!, bayArea);
    const trace = f.storeys!.traces.find(t => t.curve)!;
    near(trace.len, r * a);
    const hole = trace.openings[0]!;
    near(hole.from, gap);
    near(hole.to, gap + 6500);
    const centre = (gap + 3250) / r - a / 2;
    near(f.openings[0]!.cx, 3000 + r * Math.sin(centre));
    near(f.openings[0]!.cy, r - 1800 - r * Math.cos(centre));
    // The wall faces are concentric. Each offset differs from the centre radius by 100 mm.
    const strip = surface(f, f.boundaries.find(b => b.segment.edgeOfA === "S")!.ref, "wall");
    for (const b of strip) for (const p of b.poly.filter(p => p.x > 150 && p.x < 5850))
      near(Math.abs(Math.hypot(p.x - 3000, p.y - (r - 1800)) - r), 100);
  }
  const tooWide = parse(arcBay.replace("w:6500", "w:6500 from-start:852"));
  assert.ok(checkDiagnostics(tooWide).some(d => d.code === "OPN08"));
});

test("G07 Unresolved curves stop all dependent quantities", () => {
  const m = parse(fixture("paths").replace("2000,-800", "-2000,-800"));
  assert.equal(checkDiagnostics(m)[0]!.code, "GEO03");
  assert.ok(JSON.parse(toCanonical(m)).paths["/front"]);
  for (const path of ["/L1/a", "/L2/b"]) assert.throws(() => areaM2(m.spaces.get(path)!), /front/);
  assert.throws(() => derive(m), /front/);
});

const bent = arcBay.replace(/  line .+\n  window .+/, `  line X1,Y1 X2,Y1 z:L1
  line X1,Y1-300 X2,Y1-300 z:L1+1500
  line X1,Y1+60 X2,Y1+60 z:R
  bottom L1+100
  top L1+3000
  window w:1500 h:1400 sill:700`);

test("G10 G11 G13 G14 G15 A wall bend, its two returns and its window share the same stations", () => {
  const m = checked(bent);
  const f = derive(m);
  const ref = f.boundaries.find(b => b.segment.edgeOfA === "S")!.ref;
  const walls = surface(f, ref, "wall");
  near(Math.min(...walls.flatMap(b => b.bottom)), 100);
  near(Math.max(...walls.flatMap(b => b.top)), 3000);
  // The two slopes are -1/5 and +1/5. Each 200 mm strip meets both neighbours.
  const centre = (z: number) => Math.abs(z - 1500) / 5 - 300;
  const corners = (b: FormBody) => [b.poly, b.cap ?? b.poly].flatMap((ring, i) =>
    ring.map(({ x, y }, j) => ({ x, y, z: (i ? b.top : b.bottom)[j]! })));
  for (const p of walls.flatMap(corners)) near(Math.abs(p.y - centre(p.z)), 100);
  for (const edge of ["E", "W"]) {
    const side = f.boundaries.find(b => b.segment.edgeOfA === edge)!.ref;
    const joins = surface(f, side, "wall").flatMap(corners).filter(p => p.z === 1500);
    assert.ok(joins.length > 0);
    for (const y of [-400, -200]) {
      assert.ok(joins.some(p => p.y === y && walls.flatMap(corners).some(q =>
        q.z === p.z && q.x === p.x && q.y === p.y)));
    }
  }
  const cut = sectionForm(f, { axis: "X", at: 3000, look: "W" });
  const glass = cut.entities.filter(e => e.class === "cut" && e.kind === "window").flatMap(e => e.polygon);
  assert.ok(glass.some(p => p.z === 1500));
  for (const { u, z } of glass) near(Math.abs(u - centre(z)), 16);
  const frame = cut.entities.filter(e => e.class === "cut" && e.kind === "frame").flatMap(e => e.polygon);
  near(Math.min(...frame.map(p => p.z)), 700);
  near(Math.max(...frame.map(p => p.z)), 2100);
});

test("G24 A bounded slope changes the floor below two independent roofs", () => {
  const src = fixture("local-slope");
  const m = checked(src);
  const f = derive(m, { cut: 205 });
  assert.deepEqual(f.roofs, derive(checked(src.replace(/  area .+\n/, ""))).roofs);
  const east = f.roofs!.find(r => r.ref === "/east")!, west = f.roofs!.find(r => r.ref === "/west")!;
  near(east.surfaceAreaM2!, 24);
  near(west.surfaceAreaM2!, 4 * Math.hypot(2, .3));
  const plan = f.plans[0]!.entities.filter(e => e.class === "cut" && e.of === "space");
  // The floor is above the cut in the first half of a 4 by 2 m rectangle.
  near(plan.reduce((s, e) => s + projection(e.polygon!), 0), 28e6);
  const section = sectionForm(f, { axis: "X", at: 4000, look: "E" });
  const slices = section.entities.filter(e => e.class === "cut" && e.kind === "floor");
  const strip = slices.find(e => e.polygon.some(p => p.z === 13005))!;
  near(Math.max(...strip.polygon.map(p => p.u)) - Math.min(...strip.polygon.map(p => p.u)), 2000);
});

test("G25 G26 A rotated wing shares two seams with its link and one curved void across plans", () => {
  const m = checked(readFileSync("examples/joined-library/main.muro", "utf8"));
  const f = derive(m);
  const a = 24 * Math.PI / 180;
  const area = 12 * (1 + Math.cos(a)) - 8 * Math.sin(a);
  for (const l of ["L1", "L2", "L3"]) {
    const link = "/" + l + "/link";
    near(f.spaces.find(s => s.path === link)!.areaM2!, area);
    for (const end of ["hall", "east"]) {
      const adjacent = "/" + l + "/" + end;
      const edges = f.boundaries.filter(b => [b.a, b.b].includes(link) && [b.a, b.b].includes(adjacent));
      assert.equal(edges.length, 1);
      const { x1, x2, y1, y2 } = edges[0]!.segment;
      near(Math.hypot(x1 - x2, y1 - y2), 4000);
    }
  }
  // Integral of the two transverse cubic controls times the along-chord derivative.
  // With the written controls (2.1,2.3), (5.8,1.4), the extra area is 7.68 square metres.
  near(f.spaces.find(s => s.path === "/L2/east")!.areaM2!, 64 + 7.68);
  assert.equal(f.spaces.find(s => s.path === "/L2/void")!.areaM2, 0);
  const lower = planMarks(f, "L1").find(k => k.role === "void-above")!.polygon!;
  const upper = planMarks(f, "L2").find(k => k.role === "space-void")!.polygon!;
  assert.deepEqual(lower, upper);
  near(projection(upper), (32 - 7.68) * 1e6, 0.5 * 10000);
  assert.ok(!formBodies(f).some(b => b.ref === "/L2/void" && b.kind === "floor"));
});

test("G27 G28 G29 An unoccupied upper void keeps its roof while fixed members keep their own axes", () => {
  const input = arcBay.replace("  window w:6500", "") + `
space /R/v void X1+1500..X2-1500 Y1+1000..Y2-1000 void:1
boundary /L1/a /R/v type:void
boundary /R/v /out
frame AB at:X1,Y1 angle:30 A:0,1000 B:0,1000
beam /b level:L1 from:X1,Y1+500 to:X2,Y1+500 w:400 d:700 top:1500
foundation /p level:L1 type:pad at:A2,B2 w:1600 d:1200 t:200`;
  const f = derive(checked(input));
  const bodies = formBodies(f).filter(b => b.ref === "/R/v");
  near(footprint(bodies), 6e6);
  assert.ok(bodies.every(b => b.kind === "roof" && b.bottom.every(z => z === 3300) && b.top.every(z => z === 3500)));
  near(footprint(surface(f, "/L1/a", "ceiling")), (bayArea - 6) * 1e6, 0.5 * radius * angle);
  const fixed = formBodies(f).filter(b => b.of === "foundation" || b.of === "beam");
  const pad = fixed.find(b => b.ref === "/p")!.poly;
  near(pad.reduce((s, p) => s + p.x, 0) / pad.length, 500 * (Math.sqrt(3) - 1));
  near(pad.reduce((s, p) => s + p.y, 0) / pad.length, 500 * (Math.sqrt(3) + 1));
  near(areaSchedule(f).foundations.find(p => p.ref === "/p")!.volumeM3, 0.384);
  const beam = fixed.find(b => b.ref === "/b")!;
  near(projection(beam.poly), 400 * 6000);
  near(Math.min(...beam.bottom), 800);
});

test("G31 G32 G33 Bicubic heights, thickness and sampled residual follow the authored net", () => {
  // Uniform XY controls. Interior columns rise by 400, interior rows by 200.
  const height = (x: number, y: number) => {
    const u = x / 3000, v = y / 3000;
    return 3400 + 1200 * u * (1 - u) + 600 * v * (1 - v);
  };
  for (const [tolerance, divisions] of [[undefined, 24], [4, 12], [1, 24]] as const) {
    const net = fixture("contract-geometry-bicubic");
    const m = checked(tolerance ? net.replace("  lining", "  tolerance " + tolerance + "\n  lining") : net);
    const f = derive(m), r = f.roofs![0]!;
    near(r.projectedAreaM2, 9);
    assert.equal(r.faces.length, 2 * divisions ** 2);
    if (tolerance) {
      assert.equal(r.sampling!.divisions, divisions);
      assert.equal(r.sampling!.tolerance, tolerance);
      // On each square, both coordinate interpolation errors peak at its centre.
      near(r.sampling!.bound, (1200 + 600) / (4 * divisions ** 2));
      assert.ok(r.sampling!.bound <= tolerance);
    }
    for (const face of r.faces) {
      assert.equal(face.vertices.length, 3);
      for (const v of face.vertices) near(v.z, height(v.x, v.y));
    }
    const panels = surface(f, "/hall", "roof");
    near(footprint(panels), 9e6);
    for (const panel of panels) panel.poly.forEach(({ x, y }, i) => {
      near(panel.top[i]!, height(x, y));
      near(panel.bottom[i]!, height(x, y) - 180);
    });
    const lining = surface(f, "/L1/hall", "ceiling");
    near(footprint(lining), 2600 ** 2, .01);
    near(Math.max(...lining.flatMap(b => b.top)), 3570);
    near(Math.max(...lining.flatMap(b => b.bottom)), 3540);
    const cut = sectionForm(f, { axis: "X", at: 1500, look: "W" });
    const peak = (kind: string) => Math.max(...cut.entities.filter(e => e.class === "cut" && e.kind === kind)
      .flatMap(e => e.polygon).map(p => p.z));
    near(peak("roof"), 3850);
    near(peak("ceiling"), 3570);
  }
});

const hall = fixture("contract-geometry-bicubic").split("roof /hall")[0]!;
const roof = `roof /low level:L1 type:flat t:200 eave-z:R
  outline X1,Y1 X4,Y1 X4,Y4 X1,Y4
  lining 100 30
`;

test("G34 G35 The eave trim preserves the aperture through both the roof and lining", () => {
  for (const path of ["X1,Y1 X1,Y4", "X1,Y4 X1,Y1"]) {
    const src = hall + "path /rim " + path + "\n" + roof +
      "  trim W /rim 100\n  hole X2,Y2 X3,Y2 X3,Y3 X2,Y3\n";
    const model = checked(src);
    const f = derive(model);
    near(f.roofs![0]!.projectedAreaM2, 2.9 * 3 - 1);
    const svg = svgPlan(model, {level: "L1", scale: 0.1});
    const paths = [...svg.matchAll(/<g data-of="roof" data-ref="\/low" data-class="above">\s*<path d="([^"]+)"/g)];
    assert.equal(paths.length, 1);
    const rings = paths[0]![1]!.split("M ").slice(1).map(ring =>
      signedArea([...ring.matchAll(/([\d.]+) ([\d.]+)/g)].map(m => ({x: Number(m[1]), y: Number(m[2])}))));
    assert.equal(rings.length, 2);
    assert.deepEqual(rings.map(Math.abs).sort((a, b) => b - a), [290 * 300, 100 * 100]);
    assert.ok(rings[0]! * rings[1]! < 0, "The aperture winds against the roof perimeter");
    near(footprint(surface(f, "/low", "roof")), 2900 * 3000 - 1e6);
    near(footprint(surface(f, "/L1/hall", "ceiling")), 2600 ** 2 - 1e6);
    assert.ok(!formBodies(f).some(b => b.kind === "roof" && b.of === "slab"));
  }
});

test("G36 G37 A partial roof leaves the other half exposed and the lower of two roofs controls the wall", () => {
  const partial = roof.replace("eave-z:R", "eave-z:R cover:partial")
    .replace("X4,Y1 X4,Y4", "X2+500,Y1 X2+500,Y4");
  const half = derive(checked(hall + partial));
  near(half.roofs![0]!.projectedAreaM2, 4.5);
  near(footprint(surface(half, "/L1/hall", "roof")), 1300 * 2600);
  const upper = roof.replace("/low", "/high").replace("eave-z:R", "eave-z:R+200");
  for (const src of [hall + roof + upper, hall + upper + roof]) {
    const f = derive(checked(src));
    near(f.roofs!.reduce((s, r) => s + r.projectedAreaM2, 0), 18);
    const walls = formBodies(f).filter(b => b.kind === "wall");
    assert.ok(walls.length > 0 && walls.every(b => b.top.every(z => z === 3200)));
    assert.ok(surface(f, "/L1/hall", "ceiling").every(b => b.bottom.every(z => z === 3070)));
    const clash = parse(src.replace("eave-z:R+200", "eave-z:R+199"));
    assert.ok(checkDiagnostics(clash).some(d => d.code === "GEO03" && d.message.includes("intersect in height")));
  }
});

test("G38 G39 A folded roof has one footprint and two thickness intervals outside the bend", () => {
  const source = fixture("folded-surface");
  for (const thickness of [120, 200]) {
    const f = derive(checked(source.replace("t:200", "t:" + thickness)));
    const r = f.roofs![0]!;
    assert.equal(r.folded, true);
    near(r.projectedAreaM2, 9 * 9);
    near(r.surfaceAreaM2!, 9 * 9 + 9 * Math.hypot(3, 3));
    for (const x of [6000, 8000 - thickness / 2]) {
      const cut = sectionForm(f, { axis: "X", at: x, look: "E" });
      const material = cut.entities.filter(e => e.of === "roof" && e.class === "cut");
      const area = material.reduce((sum, e) =>
        sum + projection(e.polygon.map(({ u, z }) => ({ x: u, y: z }))), 0);
      near(area, 9000 * (thickness + Math.min(8000 - x, thickness)), .01);
    }
  }
});

test("G40 G41 G42 A compact return needs no construction rows and cuts only the incoming flights and landing", () => {
  const simple = `muro 2.0.0
grid X 0 4000
grid Y 0 5700
level L1 0 h:2800 slab:180
level L2 3400 h:2800 slab:180
space /L1/s stair X1..X2 Y1..Y2 stair:N form:return entry:1500 landing:1500
space /L2/s stair X1..X2 Y1..Y2
stack s L1..L2 type:stair
space /out outside:1
boundary /L1..L2/s /out`;
  for (const arrival of [1500, 1800]) {
    const f = derive(checked(arrival === 1500 ? simple : simple.replace("entry:1500", "$& arrival-at:Y1+1800")));
    const run = f.runs[0]!;
    assert.equal(run.risers, 19);
    assert.ok(run.solids.every(b => !b.component));
    assert.deepEqual(run.parts.map(p => [p.kind, p.rect.y1, p.rect.y2]), [
      ["flight", 1500, 4200], ["landing", 4200, 5700], ["flight", arrival, 4200],
    ]);
    near(run.parts[0]!.tread!, 300);
    near(run.parts[2]!.tread!, (4200 - arrival) / 8);
    near(footprint(surface(f, "/L2/s", "floor")), 2000 * (1500 + arrival));
    const rails = surface(f, "/L1/s", "rail");
    assert.ok(rails.every(b => b.level === "L2" && b.bottom.every(z => z === 3400) && b.top.every(z => z === 4500)));
    near(footprint(rails), 2000 * 70);
  }
});

test("G43 G44 G45 Landing elevation sets both flight rises, waist elevations and exact beam clearance", () => {
  const input = fixture("stair-path");
  for (const z of [1670, 1700]) {
    const src = z === 1670 ? input : input.replace(" z:L1+1670", "");
    const first = z / 10, last = (3400 - z) / 10;
    const beam = "\nbeam /beam level:L1 from:X1,Y1+1150 to:X2,Y1+1150 w:120 d:250 top:";
    const f = derive(checked(src + beam + (first + 2100 + 250)));
    const run = f.runs[0]!;
    assert.deepEqual(run.parts.map(p => [p.name, p.z0, p.z1]), [["F", 0, z], ["M", z, z], ["G", z, 3400]]);
    near(run.riser!, Math.max(first, last));
    assert.deepEqual(run.solids[0]!.bottom, [-200, -200, first - 200, first - 200]);
    for (const [kind, height] of [["curb", 60], ["handrail", 900]] as const) {
      const firstEdge = run.solids.find(s => s.part === "F" && s.step === 1 && s.component === kind)!;
      near(Math.min(...firstEdge.top!), first + height);
      near(Math.max(...firstEdge.top!), 2 * first + height);
    }
    const post = run.solids.find(s => s.part === "F" && s.step === 1 && s.component === "post")!;
    near(projection(post.outline!), 30 ** 2);
    near(post.z0, first);
    near(footprint(surface(f, "/L2/s", "floor")), 36e6 - 2 * 1200 * 2700 - 1200 ** 2);
    const treads = surface(f, "/L1/s", "stair");
    near(Math.max(...treads.flatMap(b => b.top)), 3400 - last);
    const errors = checkDiagnostics(parse(src + beam + (first + 2099 + 250))).filter(d => d.severity === "error");
    assert.deepEqual(errors.map(d => d.code), ["GEO03"]);
    assert.match(errors[0]!.message, /2099.*2100.*under \/beam/);
  }
});

test("G46 G50 G51 A tapered flight changes its slab opening, station widths, canonical definition and both differences", () => {
  const src = fixture("contract-geometry-taper").replace("space /L1", `detail Size joint
  section line axis steel 0,0 host.width,0
space /L1`).replace("risers:13", `risers:13
  attach size Size at:step on:F scope:local
  attach exit Size at:end on:F scope:local`);
  const variants = [1600, 1300].map(width => {
    const m = checked(src.replace("13=1600", "13=" + width));
    const canonical = toCanonical(m);
    const stair = JSON.parse(canonical).spaces["/L1/s"].stair;
    assert.deepEqual(stair.parts[0].width, [{ riser: 1, mm: 1000 }, { riser: 13, mm: width }]);
    const f = derive(m);
    near(footprint(surface(f, "/L2/s", "floor")), 24e6 - 3600 * (1000 + width) / 2, .01);
    const joints = f.joints!;
    assert.equal(joints.length, 13);
    for (const [i, j] of joints.entries()) {
      near(j.origin.x, 1000 + 300 * i);
      near(j.values.width!, 1000 + (width - 1000) * i / 12);
      near(j.datum, (i + 1) * 200);
    }
    assert.equal(toCanonical(m), canonical);
    return { m, stair };
  });
  for (const i of [0, 1]) {
    const a = variants[i]!, b = variants[1 - i]!;
    const [change] = semanticDiff(a.m, b.m).spaces.changed;
    assert.equal(change!.path, "/L1/s");
    const field = change!.fields.find(d => d.field === "stair")!;
    assert.deepEqual(JSON.parse(field.from!), a.stair);
    assert.deepEqual(JSON.parse(field.to!), b.stair);
  }
});

test("G47 A cubic flight divides the measured walk into equal goings", () => {
  const source = fixture("contract-geometry-taper").replace("X1+4600,Y1+2000", "cubic 1200,600 2400,600 $&");
  const r = derive(checked(source)).runs[0]!;
  // x=1000+3600t, y=2000+1800t(1-t). Integrate the speed analytically.
  const length = 1800 * (Math.sqrt(1.25) + 2 * Math.asinh(.5));
  near(r.going, length);
  near(r.tread!, length / 12);
  const mid = r.parts[0]!.stations!.find(s => Math.abs(s.d - length / 2) < 1e-5)!;
  near((mid.left.x + mid.right.x) / 2, 2800);
  near(mid.left.y, 2450 + 650);
  near(mid.right.y, 2450 - 650);
});

test("G48 G49 Spiral widths follow radial sections and a one millimetre clearance change moves the opening", () => {
  for (const clearance of [2020, 2021]) {
    const src = fixture("stair-spiral").replace("clearance:2100", "clearance:" + clearance);
    const r = derive(checked(src)).runs[0]!;
    near(r.tread!, 900 * (5 * Math.PI / 2) / 24);
    assert.equal(r.width, 950);
    const flight = r.parts[0]!;
    // Underside 3780 mm, step 11 at 1760 mm. Equality allows cover.
    assert.equal(flight.openFrom, clearance === 2020 ? 12 : 11);
    const station = flight.stations!.find(s => Math.abs(s.d - r.tread! * 3) < 1e-5)!;
    const a = 3 * 18.75 * Math.PI / 180;
    for (const [p, distance] of [[station.left, 350], [station.right, 1450]] as const) {
      near(p.x, 8000 + distance * Math.cos(a));
      near(p.y, 8000 + distance * Math.sin(a));
    }
  }
});

test("G01 G29 A secondary frame carries the upper column section independently of the skew primary grid", () => {
  const m = checked(fixture("grid-surfaces") + `
column 400 L1..L2 at:A2,B2 d:500 frame:AB name:Core spec:RC
  section L2 w:300 d:350`);
  const f = derive(m);
  const grid = JSON.parse(toCanonical(m)).grid;
  assert.deepEqual(grid, { X: [1000, 4000, 7000, 10000], Y: [0, 2000, 4000, 6000], slopeY: .2 });
  // At X3 the primary Y3 is 4000 + (7000-1000)/5.
  const main = f.spaces.find(s => s.path === "/L1/main")!;
  assert.ok(main.outline.flat().some(p => p.x === 7000 && p.y === 5200));
  assert.deepEqual(f.columns.map(c => [c.level, c.w, c.d]), [["L1", 400, 500], ["L2", 300, 350]]);
  for (const c of f.columns) {
    near(c.x, 11000 + 1500 * Math.sqrt(3) - 1000);
    near(c.y, 2000 + 1500 + 1000 * Math.sqrt(3));
    near(footprint(surface(f, c.ref, "column")), c.w * c.d);
  }
});

test("G09 G12 A specification interval on the arc is independent of a window in that same interval", () => {
  const source = arcBay.replace("t:200", "t:200 spec:Panel fire:60 sound:45 name:A");
  const plain = derive(checked(source));
  for (const [placement, from] of [["from-start:1000", 1000], ["from-end:1000", radius * angle - 1700],
    ["at:0.5", radius * angle / 2 - 350]] as const) {
    const m = checked(source.replace("  window", "  seg w:700 " + placement +
      " spec:Belt name:Recess fire:30 sound:40\n  window"));
    const canonical = JSON.parse(toCanonical(m));
    const wall = canonical.boundaries.find((b: { edge: string }) => b.edge === "S");
    assert.deepEqual(wall.attrs, { spec: "Panel", fire: 60, sound: 45, name: "A" });
    assert.deepEqual(wall.segs[0].attrs, { spec: "Belt", name: "Recess", fire: 30, sound: 40 });
    const f = derive(m), seg = f.segs[0]!;
    near(seg.stations![0], from);
    near(seg.stations![1], from + 700);
    assert.deepEqual(formBodies(f), formBodies(plain));
  }
});

test("G17 G20 G23 An absolute ceiling datum, omitted ceiling and open guard have distinct effects", () => {
  const underground = hall.replace("level L1 0", "level L1..L2 -6800 pitch:3400 underground:1");
  const fixed = checked(underground.replace("Y1+200..Y4-200", "$& ceiling-z:L1+2500"));
  const levels = JSON.parse(toCanonical(fixed)).levels;
  assert.deepEqual(levels.L2, { z: -3400, h: 2600, slab: 180, underground: 1 });
  const board = surface(derive(fixed), "/L1/hall", "ceiling");
  assert.ok(board.every(b => b.bottom.every(z => z === -4300) && b.top.every(z => z === -4270)));
  const open = derive(checked(underground.replace("Y1+200..Y4-200", "$& ceiling:0")));
  assert.ok(!formBodies(open).some(b => b.kind === "ceiling"));
  assert.ok(formBodies(open).some(b => b.kind === "roof"));
  const guarded = derive(checked(hall.replace("boundary /L1/hall /out", "$& air:1 h:850")));
  assert.equal(guarded.spaces[0]!.semiOutdoor, true);
  const guards = formBodies(guarded).filter(b => b.of === "boundary");
  assert.ok(guards.length > 0 && guards.every(b => b.top.every(z => z === 850)));
  assert.ok(!formBodies(guarded).some(b => b.kind === "ceiling" || b.kind === "roof"));
});

test("G31 A surveyed face and a shed give the same slope and true surface area", () => {
  const outline = "  outline X1,Y1 X4,Y1 X4,Y4 X1,Y4";
  for (const panel of [
    "roof /r level:L1 t:180\n  face X1,Y1,R X4,Y1,R+300 X4,Y4,R+300 X1,Y4,R",
    "roof /r level:L1 t:180 type:shed eave-z:R rise:+X slope:1/10\n" + outline,
    "roof /r level:L1 t:180 type:shed high-z:R+300 rise:+X slope:1/10\n" + outline,
    "roof /r level:L1 t:180 type:gable eave-z:R ridge-axis:Y slope:1/10\n" + outline,
  ]) {
    const f = derive(checked(hall + panel));
    const r = f.roofs![0]!;
    near(r.projectedAreaM2, 9);
    near(r.surfaceAreaM2!, 9 * Math.hypot(1, .1));
    const vertices = r.faces.flatMap(face => face.vertices);
    near(Math.max(...vertices.map(p => p.z)), panel.includes("gable") ? 3550 : 3700);
    for (const { x, z } of vertices)
      near(z, 3400 + (panel.includes("gable") ? Math.min(x, 3000 - x) : x) / 10);
  }
});

test("G40 A directional run preserves two boarding bands in the flight geometry and a lift uses its shaft", () => {
  const src = fixture("contract-geometry-taper").replace(/ stair:path\n  flight .+/, " DEVICE");
  for (const device of ["stair:E", "ramp:E slope:8", "escalator:E lane:1200"]) {
    const f = derive(checked(src.replace("DEVICE", device + " entry:800")));
    const run = f.runs[0]!;
    near(run.going, 4400);
    near(run.slope!, 2600 / 4400);
    assert.equal(run.lanes, device.startsWith("escalator") ? 3 : 1);
    assert.ok(run.parts.length > 0 && run.parts.every(p => p.rect.x1 === 800 && p.rect.x2 === 5200));
  }
  const lift = derive(checked(src.replace("DEVICE", "lift:1").replace("type:stair", "type:shaft")));
  assert.equal(lift.runs[0]!.device, "lift");
  assert.equal(lift.runs[0]!.going, 0);
  assert.ok(lift.runs[0]!.solids.length > 0);
});

test("G42 G43 The middle plan shows only the incoming steps and landing left visible by the upper flight", () => {
  const m = checked(fixture("stair-path")
    .replace("path /one", "level L3 6800 h:2900 slab:200\npath /one")
    .replace("space /L1/s", "space /L1..L2/s")
    .replace(" z:L1+1670", "")
    .replace("space /L2/s", "space /L3/s")
    .replace("stack s L1..L2", "stack s L1..L3")
    .replace("boundary /L1..L2", "boundary /L1..L3"));
  for (const cut of [850, 1700]) {
    const draws = runDrawsForLevel(m, "L2", cut);
    const up = draws.find(d => d.dir === "up")!, down = draws.find(d => d.dir === "down")!;
    // Five 170 rises cover five 300 goings. At the tenth rise the landing is covered too.
    near(up.arrows[0]!.y2, cut === 850 ? 2500 : 3700);
    assert.equal(down.arrows.length, cut === 850 ? 2 : 1);
    if (cut === 850) {
      near(down.arrows[0]!.y1, 3700);
      near(down.arrows[0]!.y2, 2500);
    }
    const last = down.arrows.at(-1)!;
    assert.deepEqual([last.x1, last.y1, last.x2, last.y2], [4500, 4300, 1800, 4300]);
    const landing = (draw: typeof down) => draw.outline.some(e => e.y1 === 4900 && e.y2 === 4900 && Math.min(e.x1, e.x2) === 600);
    assert.equal(landing(up), cut === 1700);
    assert.equal(landing(down), cut === 850);
  }
});

function stairPaths(svg: string, kind: string) {
  return [...svg.matchAll(/<path [^>]*>/g)].filter(([tag]) => tag.includes('data-of="' + kind + '"'))
    .map(([tag]) => [...tag.match(/ d="([^"]+)"/)![1]!.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)]
      .map(([, x, y]) => ({ x: Number(x), y: Number(y) })));
}

test("G43 The landing break joins the two developed flights at the authored landing elevation", () => {
  const f = derive(checked(fixture("stair-path")));
  const scale = .04;
  const { svg } = stairDetail(f, "/L1/s", scale, "en");
  const flights = stairPaths(svg, "stair-development");
  const breaks = stairPaths(svg, "stair-landing-break");
  assert.equal(flights.length, 2);
  assert.deepEqual(breaks, [[flights[0]!.at(-1), flights[1]![0]]]);
  const [a, b] = breaks[0]!;
  near(a!.y, b!.y);
  assert.ok(b!.x > a!.x);
  near(flights[0]![0]!.y - a!.y, 1670 * scale);
  near(b!.y - flights[1]!.at(-1)!.y, 1730 * scale);
});

test("G40 G44 Direction and frame rotation preserve the developed going, riser and sloping waist", () => {
  for (const up of ["N", "S", "E", "W"]) for (const local of [false, true]) {
    const src = fixture("contract-geometry-taper")
      .replace(/path \/walk .+\n/, "")
      .replace("level L1", "frame AB at:X2,Y1 angle:30 A:0,6000 B:0,4000\nlevel L1")
      .replace(/ stair:path\n  flight .+/, " stair:" + up + " entry:800 riser:200\n  construction waist:180");
    const f = derive(checked(local ? src.replaceAll("X1..X2 Y1..Y2", "A1..A2 B1..B2") : src));
    const scale = .04;
    const rows = stairPaths(stairDetail(f, "/L1/s", scale, "en").svg, "tread-profile");
    const span = (up === "N" || up === "S" ? 4000 : 6000) - 2 * 800;
    assert.equal(rows.length, 12);
    for (const [i, row] of rows.entries()) {
      const [a, b, c, d] = row;
      // Sheet coordinates round to a hundredth. The plotted vertical axis points down.
      near(b!.x - a!.x, span / 12 * scale, .011);
      near(a!.y - b!.y, 200 * scale, .011);
      near(b!.y - c!.y, 180 * scale, .011);
      near(c!.y, d!.y);
      near(rows[0]![2]!.y - c!.y, i * 200 * scale, .011);
    }
  }
});
