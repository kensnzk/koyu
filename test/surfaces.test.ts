import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { formBodies } from "../src/core/bodies.js";
import { derive } from "../src/core/derive.js";
import { checkDiagnostics } from "../src/core/diagnose.js";
import { semanticDiff } from "../src/core/diff.js";
import { parse } from "../src/core/parse.js";
import { areaOf, overlaps } from "../src/core/poly.js";
import { sectionForm } from "../src/core/section.js";
import { sceneOf, svgPlan, svgSection } from "../src/draw/index.js";

const source = readFileSync(new URL("../conformance/cases/surfaces/main.muro", import.meta.url), "utf8");
const model = parse(source);
const form = derive(model);
const near = (actual: number, target: number) => assert.ok(Math.abs(actual - target) < 1e-6, actual + " != " + target);

test("one building resolves transverse arcs and cubics, section profiles, translated walls and a bicubic roof", () => {
  assert.deepEqual(checkDiagnostics(model), []);
  for (const s of form.spaces) {
    if (s.path.endsWith("/e")) near(s.areaM2!, 36 + (0.8 * 6) / 2);
    else near(s.areaM2!, 36 + 25 * Math.asin(3 / 5) - 12);
  }
  const roof = form.roofs![0]!;
  near(roof.projectedAreaM2!, 135);
  assert.ok(roof.surfaceAreaM2! > 135);
  const centre = roof.faces.flatMap((f) => f.vertices).find((p) => Math.hypot(p.x - 6000, p.y - 3000) < 1e-6)!;
  // Bernstein weights at 1/2 are (1,3,3,1)/8 on each axis.
  near(centre.z, 8000 + (12 * 500 + 12 * 200 + 36 * 1800) / 64);
  const bodies = formBodies(form);
  for (const [ref, kind, h] of [
    ["/L1/w", "floor", 280],
    ["/L2/e", "ceiling", 7400],
  ] as const)
    assert.ok(
      bodies.some(
        (b) => b.ref === ref && b.kind === kind && [...b.bottom, ...b.top].some((z) => Math.abs(z - h) < 1e-6),
      ),
    );
  const changed = semanticDiff(model, parse(source.replace("R+1800", "R+1900")));
  assert.deepEqual(
    changed.members?.roofs?.changed.map((r) => r.path),
    ["/r"],
  );
});

test("plan replacement clips the host alone at cut height, including the translated north wall", () => {
  const p = form.plans[1]!;
  assert.deepEqual(
    form.plans.map((p) => p.replacements?.length ?? 0),
    [2, 3, 0],
  );
  for (const r of p.replacements!) {
    assert.ok(!p.entities.some((e) => e.of === "opening" && e.ref === r.ref));
    const cut = p.entities
      .filter((e) => e.of === "boundary" && e.ref === r.boundaryRef && e.class === "cut")
      .map((e) => e.polygon!);
    assert.ok(cut.length > 0);
    assert.ok(!overlaps(cut, r.clip));
    assert.deepEqual(
      r.paths.map((q) => q.id),
      ["left", "right", "lite"],
    );
  }
  const north = p.replacements![0]!;
  near(north.clip[0]![0]!.y, 6000 - 0.15 * 1200 - 120);
  const east = p.replacements![1]!.paths[2]!.points;
  assert.ok(Math.max(...east.map((p) => p.x)) - Math.min(...east.map((p) => p.x)) > 25);
  assert.ok(derive(model, { cut: 400 }).plans.every((p) => !p.replacements));
  assert.match(svgPlan(model, { level: "L2" }), /id="jamb-2"/);
  const plain = derive(parse(source.replaceAll(/ insert:(left|right)/g, "")));
  assert.ok(plain.plans.every((p) => !p.replacements));
  assert.deepEqual(formBodies(plain), formBodies(form));
});

test("full cuts insert projected details on both curves and on the translated wall", () => {
  for (const look of ["N", "S"] as const) {
    const v = sectionForm(form, { axis: "Y", at: 3000, look });
    assert.equal(v.replacements?.length, 4);
    for (const r of v.replacements!) {
      assert.equal(r.projected?.length, 3);
      const host = v.entities
        .filter((e) => e.class === "cut" && e.ref === r.boundaryRef)
        .map((e) => e.polygon.map((p) => ({ x: p.u, y: p.z })));
      assert.ok(!overlaps(host, [r.outline!]));
      near(r.clip.right - r.clip.left, r.ref.includes("/w|") ? 240 : 260);
      near(Math.abs((r.clip.left + r.clip.right) / 2), r.ref.includes("/w|") ? 1000 : 12600);
    }
    assert.ok(!sectionForm(form, { axis: "Y", at: 1200, look }).replacements);
  }
  const s = sectionForm(form, { axis: "X", at: 9000, look: "W" });
  const strip = s.replacements![0]!.outline!;
  near(strip[3]!.x - strip[0]!.x, (-(2400 - 450) * 600) / 4000);
  near(strip[2]!.x - strip[3]!.x, 240);
  assert.match(svgSection(model, { axis: "X", at: 9000 }), /id="profile-0"/);
});

test("local coordinates on a diagonal chord work in either direction", () => {
  const diagonal = `muro 2.0
grid X 0 6000
grid Y 0 6000
level L1 0 h:3000 slab:200
level R 3800 slab:200
space /out outside:1
space /L1/a room X1..X2 Y1..Y2
boundary /L1/a /out t:200
  line X1,Y1+3000 cubic 1000,-480 2100,-520 X1+4000,Y1
  window w:1200 h:1100
`;
  const reversed = diagonal.replace(
    "X1,Y1+3000 cubic 1000,-480 2100,-520 X1+4000,Y1",
    "X1+4000,Y1 cubic 2900,520 4000,480 X1,Y1+3000",
  );
  const a = derive(parse(diagonal)),
    b = derive(parse(reversed));
  near(a.spaces[0]!.areaM2!, b.spaces[0]!.areaM2!);
  near(a.openings[0]!.cx, b.openings[0]!.cx);
  near(a.openings[0]!.cy, b.openings[0]!.cy);
  assert.ok(a.spaces[0]!.areaM2! > 30);
});

test("reject malformed surface nets, inverted cells and seams away from the wall", () => {
  for (const bad of [
    source.replace(" X5+1500,Y1-1500,R", ""),
    source.replaceAll("X1-1500,Y", "X5+5000,Y"),
    source.replace("plan point B -240,a", "plan point B -240,a+10"),
    source.replace("plan replace A B C D", "plan replace A C B D"),
  ]) {
    assert.throws(() => {
      const m = parse(bad);
      if (checkDiagnostics(m).some((d) => d.severity === "error")) throw Error("Invalid model");
      derive(m);
    });
  }
});

test("a concave eave follows the controls and neighbouring patches share the same edge", () => {
  const concave = source.replace("X2+500,Y1-1500", "X2+500,Y1-700").replace("X4-500,Y1-1500", "X4-500,Y1-700");
  const roof = derive(parse(concave)).roofs![0]!;
  assert.ok(roof.projectedAreaM2! < 135 && roof.projectedAreaM2! > 125);
  const extended = source.replace(
    /^(  surface .*?) X5\+1500,(\S+)$/gm,
    "$1 X5+1500,$2 X5+2500,$2 X5+3500,$2 X5+4500,$2",
  );
  const pair = derive(parse(extended)).roofs![0]!;
  near(pair.projectedAreaM2!, 162);
  assert.equal(pair.faces.length, roof.faces.length * 2);
});

test("a plan-only insertion on an ordinary straight wall removes exactly the two jamb strips", () => {
  const simple =
    source.slice(0, source.indexOf("space /out")).replace("  replace E F G I\n", "") +
    `space /out outside:1
space /L1/w room X1..X3 Y1..Y3
boundary /L1/w /out edge:S t:240
  window detail:Bay insert:left
`;
  const p = derive(parse(simple)),
    q = derive(parse(simple.replace(" insert:left", "")));
  const wall = (f: typeof p) =>
    areaOf(f.plans[0]!.entities.filter((e) => e.of === "boundary" && e.class === "cut").map((e) => e.polygon!));
  near(wall(q) - wall(p), 2 * 240 * 240);
  assert.ok(!sectionForm(p, { axis: "X", at: 3000, look: "W" }).replacements);
  const overlap = simple.replace(
    "  window detail:Bay insert:left",
    "  window detail:Bay insert:left at:0.35\n  window detail:Bay insert:left at:0.65",
  );
  assert.ok(checkDiagnostics(parse(overlap)).some((d) => d.code === "GEO03"));
});

const stepped = `muro 2.0.0
grid X 0 2000 4000 6000
grid Y 0 4000
level L1 12800 h:2900 slab:170
level L2 16600 h:2600 slab:170
space /L1/store room X1..X4 Y1..Y2
  area X2..X4 Y1..Y2 name:drop ceiling-z:L1+2000
space /L2/seat hall X1..X3 Y1..Y2 + X3..X4 Y1..Y2
  area X1..X2 Y1..Y2 name:first floor-z:L2-400
  area X2..X3 Y1..Y2 name:front floor-z:L2-1600
  area X3..X4 Y1..Y2 name:rear floor-z:L2+400
space /out outside:1
boundary /L1/store /out
boundary /L2/seat /out`;

test("a sunken floor keeps its thickness and only cuts the overlapping plenum below", () => {
  const m = parse(stepped);
  assert.deepEqual(checkDiagnostics(m), []);
  const f = derive(m);
  const floors = f.slabs.filter((r) => r.kind === "floor" && r.space === "/L2/seat");
  assert.deepEqual(floors.map((r) => [r.z0, r.z1]).sort(), [[14830, 15000], [16030, 16200], [16430, 17000]]);
  const ceilings = f.slabs.filter((r) => r.kind === "ceiling" && r.space === "/L1/store");
  assert.equal(areaOf(ceilings.map((r) => r.outline)), 24e6);
  const below = ceilings.find((r) => r.z1 === 14830)!;
  assert.equal(below.z0, 14800);
  assert.equal(areaOf([below.outline]), 8e6);
  const cut = sectionForm(f, { axis: "X", at: 3000, look: "W" });
  const floor = cut.entities.find((e) => e.ref === "/L2/seat" && e.kind === "floor" && e.class === "cut")!;
  assert.deepEqual(new Set(floor.polygon.map((p) => p.z)), new Set([14830, 15000]));
  assert.equal(f.plans[1]!.heights!.find((r) => r.floorArea === "front")!.floor, 15000);
  assert.ok(formBodies(f).some((r) => r.of === "space" && r.ref === "/L2/seat" && r.bottom.every((z) => z === 15000)));
});

test("a lower ceiling that crosses a depressed slab reports the amount and both rooms without changing either finish", () => {
  const m = parse(stepped.replace("L1+2000", "L1+2100"));
  const hits = checkDiagnostics(m);
  assert.deepEqual(hits.map((d) => [d.code, d.line, d.path]), [["HGT01", 10, ["/L1/store", "/L2/seat"]]]);
  assert.match(hits[0]!.message, /front.*100 mm/);
  const f = derive(m);
  assert.ok(f.slabs.some((r) => r.kind === "ceiling" && r.z0 === 14900));
  assert.ok(f.slabs.some((r) => r.kind === "floor" && r.z0 === 14830));
  assert.throws(() => parse(stepped.replace("2.0.0", "1.9")), /require muro 2/);
});

const terrace = (outside: boolean) => `muro 2.0.0
grid X 0 3000 6000
grid Y 0 4000
level L1 55300 slab:150
space /L1/deck terrace X1..X3 Y1..Y2${outside ? " outside:1" : ""}
  area X1..X2 Y1..Y2 name:deck floor-z:L1+1100
space /out outside:1
${outside ? "" : "boundary /L1/deck /out type:open"}`;

test("an exterior gains only the assigned slab and a semi-outdoor terrace retains its base floor without a ceiling", () => {
  for (const outside of [true, false]) {
    const m = parse(terrace(outside));
    assert.deepEqual(checkDiagnostics(m), []);
    const f = derive(m);
    assert.equal(f.spaces[0]!.semiOutdoor, !outside);
    assert.ok(f.plans[0]!.heights!.every((r) => !("ceiling" in r)));
    assert.ok(!formBodies(f).some((b) => b.of === "space" || b.kind === "ceiling" || b.kind === "roof"));
    assert.deepEqual(f.slabs.map((r) => [r.z0, r.z1]), outside ? [[56250, 56400]] : [[55150, 56400], [55150, 55300]]);
    assert.equal(areaOf(f.slabs.map((r) => r.outline)), outside ? 12e6 : 24e6);
    const scene = sceneOf(f);
    const plates = scene.nodes.filter((n) => n.role === "plate");
    assert.deepEqual(plates.map((n) => n.solid!.top[0]), [56400, 55300]);
    const section = sectionForm(f, { axis: "X", at: 1500, look: "W" });
    assert.ok(section.entities.some((e) => e.class === "cut" && e.kind === "floor" && e.polygon.some((p) => p.z === 56400)));
    const bad = terrace(outside).replace("floor-z:L1+1100", "ceiling-z:L1+2200");
    assert.ok(checkDiagnostics(parse(bad)).some((d) => d.code === "GEO03" && d.line === 6));
  }
  assert.equal(derive(parse(terrace(true).replace(" floor-z:L1+1100", ""))).slabs.length, 0);
  assert.ok(checkDiagnostics(parse(terrace(true).replace(" slab:150", ""))).some((d) => d.code === "GEO03"));
});

test("a curved semi-outdoor edge leaves the local floor in the scene without an air solid", () => {
  const m = parse(terrace(false)
    .replace("slab:150", "slab:150\nlevel R 59000 slab:150")
    .replace("type:open", `edge:S type:open
boundary /L1/deck /out edge:N
  line X1,Y2 arc X2,Y2+400 X3,Y2
boundary /L1/deck /out edge:E
boundary /L1/deck /out edge:W`));
  assert.deepEqual(checkDiagnostics(m), []);
  const f = derive(m);
  assert.ok(!formBodies(f).some((b) => b.of === "space" || b.kind === "ceiling"));
  assert.ok(f.plans[0]!.heights!.some((r) => r.floor === 56400));
  const plates = sceneOf(f).nodes.filter((n) => n.role === "plate");
  assert.deepEqual(new Set(plates.flatMap((p) => p.solid!.top)), new Set([55300, 56400]));
});

const ramp = readFileSync(new URL("../conformance/cases/local-slope/main.muro", import.meta.url), "utf8");
const withoutSlope = ramp.replace(/  area.*\n/, "");

test("room and area profiles preserve independent roofs, adjacent allocations and stated landings", () => {
  const both = withoutSlope.replace("space /out", `  floor X1,L1+400 X4,L1+10
  ceiling Y1,L1+3000 Y4,L1+2400
  area X2..X3 Y2..Y3 name:flat floor-z:L1+10
space /out`);
  const neighbour = `
space /L1/annex room X4..X4+1000 Y1..Y3 + X4..X4+2000 Y3..Y4
boundary /L1/hall /L1/annex
boundary /L1/annex /out`;
  const m = parse(both + neighbour);
  assert.deepEqual(checkDiagnostics(m), []);
  const f = derive(m);
  const before = derive(parse(withoutSlope + neighbour));
  assert.deepEqual(f.roofs, before.roofs);
  assert.deepEqual(formBodies(f).filter((b) => b.of === "roof" || b.ref === "/L1/annex"),
    formBodies(before).filter((b) => b.of === "roof" || b.ref === "/L1/annex"));
  assert.ok(f.slabs.some((b) => b.top?.includes(13200)));
  assert.ok(f.slabs.some((b) => b.bottom?.includes(15200)));
  assert.ok(f.spaces.find((s) => s.path === "/L1/hall")!.heightRegions!
    .some((r) => r.floorArea === "flat" && r.floor === 12810));
  const cut = sectionForm(f, { axis: "X", at: 4000, look: "W" });
  assert.ok(cut.entities.some((e) => e.class === "cut" && e.kind === "ceiling" &&
    e.polygon.some((p) => p.z === 15800)));
});

test("a bounded ramp has the same intermediate elevations in plan, section and scene", () => {
  const m = parse(ramp);
  assert.deepEqual(checkDiagnostics(m), []);
  const f = derive(m, { cut: 205 });
  const footprint = f.plans[0]!.entities.filter((e) => e.of === "space" && e.class === "cut").map((e) => e.polygon!);
  // Half of a 4 by 2 m patch is above the plan cut.
  near(areaOf(footprint), 28e6);
  const cross = sectionForm(f, { axis: "X", at: 4000, look: "W" });
  const pieces = cross.entities.filter((e) => e.kind === "floor" && e.class === "cut");
  assert.equal(pieces.filter((e) => e.polygon.some((p) => p.z === 13005)).length, 1);
  assert.equal(pieces.filter((e) => e.polygon.some((p) => p.z === 12800)).length, 2);
  const slope = sceneOf(f).nodes.find((n) => n.role === "plate" && !n.solid!.level)!;
  assert.deepEqual(slope.solid!.top, [13200, 12810, 12810, 13200]);
  assert.deepEqual(slope.solid!.bottom, slope.solid!.top);
  assert.deepEqual(f.roofs, derive(parse(withoutSlope)).roofs);
  for (const svg of [svgPlan(m), svgSection(m, { axis: "X", at: 4000 })])
    assert.doesNotMatch(svg, /NaN|Infinity/);
});

test("a local floor follows ordered Y stations, checks all knots and cannot overlap another floor area", () => {
  const profile = (value: string) => ramp.replace("X2,L1+400 X3,L1+10", value);
  const m = parse(profile("Y2,L1 Y2+500,L1+150 Y3,L1+100"));
  assert.deepEqual(checkDiagnostics(m), []);
  const f = derive(m, { cut: 100 });
  const strips = f.slabs.filter((s) => s.kind === "floor" && s.top);
  assert.equal(strips.length, 2);
  assert.ok(strips.every((s) => s.top!.includes(12950)));
  near(areaOf(f.plans[0]!.entities.filter((e) => e.of === "space").map((e) => e.polygon!)), 24e6 + 4e6 / 3);
  for (const bad of ["X2,L1", "X1,L1 X3,L1", "X2,L1 Y3,L1", "X2,L1 X3,L1-170",
    "X2,L1 X2+2000,L1+2800 X3,L1", "X2,L1 X3,missing"])
    assert.ok(checkDiagnostics(parse(profile(bad))).some((d) => d.code === "GEO03"), bad);
  const clash = ramp.replace("space /out", "  area X2..X3 Y1..Y3 name:step floor-z:L1+50\nspace /out");
  assert.ok(checkDiagnostics(parse(clash)).some((d) => d.code === "GEO03"));
  const door = withoutSlope.replace("boundary /L1/hall /out",
    "boundary /L1/hall /out\n  door edge:S w:1000 h:2100");
  assert.ok(checkDiagnostics(parse(door.replace("space /out", "  floor X1,L1+400 X4,L1+10\nspace /out")))
    .some((d) => d.code === "OPN13"));
});

test("a floor profile below a linked void leaves both upper roofs and the opening intact", () => {
  const building = withoutSlope
    .replace("level R 16600 slab:170", "level L2 16600 h:2600 slab:170\nlevel R 20400 slab:170")
    .replace("space /out", `space /L2/void void X1..X4 Y1..Y4 void:1
boundary /L1/hall /L2/void type:void
boundary /L2/void /out
space /out`)
    .replaceAll("level:L1 type:", "level:L2 type:");
  const m = parse(building.replace("space /L2/void", "  floor X1,L1+400 X4,L1+10\nspace /L2/void"));
  assert.deepEqual(checkDiagnostics(m), []);
  const f = derive(m);
  assert.deepEqual(f.roofs, derive(parse(building)).roofs);
  assert.equal(f.roofs!.length, 2);
  assert.ok(f.plans[0]!.entities.some((e) => e.class === "above" && e.ref === "/L2/void"));
  assert.ok(!f.slabs.some((r) => r.space === "/L2/void" && r.kind === "floor"));
  assert.ok(f.slabs.some((r) => r.space === "/L1/hall" && r.top?.includes(13200)));
});

test("the published area and profile examples reproduce their stated elevations without warnings", () => {
  function example(page: string, marker: string) {
    const text = readFileSync(new URL("../docs/reference/muro/" + page + ".md", import.meta.url), "utf8");
    const block = [...text.matchAll(/```muro\n([\s\S]*?)\n```/g)].find((hit) => hit[1]!.includes(marker));
    assert.ok(block, marker);
    const m = parse(block[1]!);
    assert.deepEqual(checkDiagnostics(m), []);
    return derive(m);
  }
  const lower = example("area", "name:soffit");
  assert.ok(lower.slabs.some((r) => r.kind === "ceiling" && r.z0 === 2800 && r.z1 === 2830));
  assert.ok(lower.slabs.some((r) => r.kind === "floor" && r.z0 === 2830 && r.z1 === 3000));
  const outdoor = example("area", "name:deck");
  assert.ok(outdoor.slabs.every((r) => r.kind === "floor"));
  assert.deepEqual(outdoor.slabs.map((r) => r.z1).sort(), [55300, 55500, 56400]);
  assert.deepEqual(example("paths", "name:ramp"), derive(parse(ramp)));
});

test("a remote curve or explicit wall top preserves a flush board and the measured slab intrusion", () => {
  for (const edit of ["", "  top L2", "  line X1,Y1 cubic 1100,400 3000,550 X1,Y2"]) {
    const source = !edit ? stepped : stepped.replace("boundary /L1/store /out", [
      "boundary /L1/store /out edge:W", edit, ...["N","S","E"].map(side => "boundary /L1/store /out edge:" + side),
    ].join("\n"));
    for (const hit of [0, 100]) {
      const m = parse(source.replace("L1+2000","L1+" + (2000 + hit)));
      const diags = checkDiagnostics(m);
      assert.deepEqual(diags.map(d => d.code), hit ? ["HGT01"] : []);
      if (hit) assert.match(diags[0]!.message, /front.*100 mm/);
      const f = derive(m);
      assert.equal(!!f.storeys, !!edit);
      for (const [at, bottom, top] of [[3000, 14800 + hit, 14830 + hit], [5000, 14800 + hit, 15700]] as const) {
        const planes = sectionForm(f, { axis: "X", at, look: "W" }).entities
          .filter(e => e.kind === "ceiling" && e.ref === "/L1/store" && e.class === "cut");
        assert.deepEqual(new Set(planes.flatMap(e => e.polygon.map(p => p.z))), new Set([bottom, top]));
      }
      const scene = sceneOf(f).nodes.filter(n => n.role === "body" && n.kind === "ceiling" &&
        n.ref === "/L1/store" && n.solid!.top.every(z => z === 14830 + hit));
      near(areaOf(scene.map(n => n.solid!.ring)), 8e6);
    }
  }
});

const crossed = `muro 2.0.0
grid X 0 3000 6000 9000
grid Y 0 2000 4000
level L1 0 h:3000 slab:150
level R 4200 slab:180
space /L1/a room X1..X2 Y1..Y3
  floor X1,Y1,L1 X2,Y1,L1+300 X1,Y3,L1+80
  ceiling X1,Y1,L1+2700 X2,Y1,L1+3000 X1,Y3,L1+2000
  area X1..X2 Y1..Y2 name:strip ceiling-z:"X1,L1+2100 X1+1500,L1+2300 X2,L1+2050"
space /L1/yard terrace X2..X3 Y1..Y3 outside:1
  area X2..X3 Y1..Y2 name:deck floor-z:"X2,Y1,L1+900 X3,Y1,L1+1500 X2,Y2,L1+850"
space /L1/bay terrace X3..X4 Y1..Y3
  area X3..X4 Y1..Y2 name:fall floor-z:"X3,L1+1000 X4,L1+1400"
space /out outside:1
boundary /L1/a /out edge:W
boundary /L1/a /out edge:N
boundary /L1/a /out edge:S
boundary /L1/a /L1/yard
boundary /L1/bay /out type:open
boundary /L1/bay /L1/yard type:open`;

test("three grid intersections set a plane and local profiles retain both axes on ordinary and fitted storeys", () => {
  for (const src of [crossed, crossed.replace("edge:W","edge:W\n  top R")]) {
    const m = parse(src);
    assert.deepEqual(checkDiagnostics(m), []);
    const f = derive(m), bodies = formBodies(f);
    const space = bodies.filter(b => b.of==="space" && b.ref==="/L1/a");
    near(areaOf(space.map(b=>b.poly)),12e6);
    const heights = new Set<number>();
    for (const b of space) for (const [i,p] of b.poly.entries()) {
      near(b.bottom[i]!,p.x/10+p.y/50);
      const z = b.top[i]!;
      if (p.y < 2000) {
        near(z,p.x <= 1500 ? 2100 + p.x*200/1500 : 2300 - (p.x-1500)*250/1500);
        heights.add(Math.round(z));
      } else if (p.y > 2000) near(z,2700+p.x/10 - p.y*700/4000);
    }
    for (const h of [2050,2100,2300]) assert.ok(heights.has(h));
    for (const [ref,area,cut,peak] of [["/L1/bay",12e6,9e6,1400],["/L1/yard",6e6,9250000,1500]] as const) {
      const surfaces = bodies.filter(b=>b.ref===ref && b.of==="slab");
      assert.ok(surfaces.every(b=>b.kind==="floor"));
      near(areaOf(surfaces.map(b=>b.poly)),area);
      near(Math.max(...surfaces.flatMap(b=>b.top)),peak);
      for (const b of surfaces) b.bottom.forEach((h,i)=>near(b.top[i]!-h,150));
      near(areaOf(f.plans[0]!.entities.flatMap(e=>e.ref===ref && e.of==="space" && e.polygon?[e.polygon]:[])),cut);
      assert.ok(!bodies.some(b=>b.of==="space"&&b.ref===ref));
    }
    assert.ok(checkDiagnostics(parse(src.replace("L1+2300","L1+2650"))).some(d=>d.code==="GEO03"));
  }
  assert.throws(()=>parse(crossed.replace("X1,Y3,L1+80","X3,Y1,L1+80")),/non-collinear/);
  assert.throws(()=>parse(crossed.replace("X1,Y3,L1+80","X1,L1+80")),/grid,grid,level/);
});

test("a folded local ceiling keeps its board and reports the worst intrusion below a depressed floor", () => {
  for (const wall of ["", "\n  top L2"]) for (const excess of [0,100]) {
    const m = parse(stepped.replace("boundary /L1/store /out","boundary /L1/store /out" + wall)
      .replace("ceiling-z:L1+2000", 'ceiling-z:"Y1,L1+1800 Y1+2000,L1+' + (2000+excess) + ' Y2,L1+1900"'));
    const d = checkDiagnostics(m);
    assert.deepEqual(d.map(e=>e.code),excess ? ["HGT01"] : []);
    if (excess) assert.match(d[0]!.message,/front.*100 mm/);
    const f = derive(m);
    const panels = formBodies(f).filter(b=>b.ref==="/L1/store" && b.kind==="ceiling" &&
      b.poly.every(p=>p.x>=2000 && p.x<=4000));
    near(areaOf(panels.map(b=>b.poly)),8e6);
    near(Math.max(...panels.flatMap(b=>b.top)),14830+excess);
    for(const b of panels) b.bottom.forEach((h,i)=>assert.ok(b.top[i]!>=h+30-1e-6));
  }
});

test("an outdoor fall and a sloping ceiling below it use the common footprint for clearance", () => {
  const source = `muro 2.0.0
grid X 0 3000
grid Y 0 4000
level L1 0 h:3000 slab:150
level L2 4000 slab:180
space /L1/a room X1..X2 Y1..Y2
  area X1..X2 Y1..Y2 name:drop ceiling-z:"Y1,L1+2450 Y2,L1+2300"
space /L2/b terrace X1..X2 Y1..Y2 outside:1
  area X1..X2 Y1..Y2 name:ramp floor-z:"Y1,L2-1340 Y2,L2-1490"
space /out outside:1
boundary /L1/a /out`;
  for (const code of [source,source+"\n  top L2"]) {
    const clear = parse(code);
    assert.deepEqual(checkDiagnostics(clear),[]);
    const cells = formBodies(derive(clear)).filter(b=>b.kind==="ceiling");
    near(areaOf(cells.map(b=>b.poly)),12e6);
    for (const b of cells) b.bottom.forEach((h,i)=>near(b.top[i]!-h,30));
    const hit = checkDiagnostics(parse(code.replace("-1490","-1590")));
    assert.deepEqual(hit.map(d=>d.code),["HGT01"]);
    assert.match(hit[0]!.message,/ramp.*100 mm/);
  }
});

import { auditGeometry,type Audit } from "../src/geometry-audit.js";
const fold=readFileSync("conformance/cases/folded-surface/main.muro","utf8");
test("a returning skin has one projection, two cut intervals and one layer of matter at the shared bend",()=>{
  const m=parse(fold),f=derive(m),r=f.roofs![0]!;
  assert.equal(r.folded,true);
  near(r.projectedAreaM2,81);
  near(r.modeledProjectionM2,81);
  near(r.surfaceAreaM2!,81+27*Math.SQRT2);
  const bodies=formBodies(f);
  const roof=bodies.filter(b=>b.of==="roof");
  const volume=roof.reduce((sum,b)=>{
    let v=0;
    for(let j=2;j<b.poly.length;j++){
      const indices=[0,j-1,j];
      v+=areaOf([indices.map(i=>b.poly[i]!)])*indices.reduce((n,i)=>n+b.top[i]!-b.bottom[i]!,0)/3;
    }
    return sum+v;
  },0);
  // Subtract the wedge of double thickness, 200 by 200 by 9000 mm.
  near(volume/1e9,108*.2-.2*.2*9/2);
  const cut=sectionForm(f,{axis:"X",at:5650,look:"E"});
  const zs=cut.entities.filter(e=>e.of==="roof"&&e.class==="cut").flatMap(e=>e.polygon.map(p=>Math.round(p.z)));
  assert.deepEqual(new Set(zs),new Set([3800,4000,6150,6350]));
  assert.ok(bodies.filter(b=>b.of==="boundary").every(b=>b.top.every(h=>Math.abs(h-3800)<1e-6)));
  const report:Audit={errors:[],warnings:[],checks:{}};
  auditGeometry(m,f,report);
  assert.deepEqual(report.errors,[]);
  assert.throws(()=>derive(parse(fold.replaceAll(/R\+\d+/g,"R"))),/coincident/);
});

test("a twisted return accepts either winding, removes a hole on both branches and refuses a crossing",()=>{
  const rows=fold.trim().split("\n").slice(-4);
  const prefix=fold.slice(0,fold.indexOf("  surface")).replace("R 4000","R 7000").replace("tolerance 10","tolerance 35");
  const net=rows.map((row,j)=>"  surface "+row.trim().split(" ").slice(1).map((ref,i)=>{
    const [xy,z]=ref.split(",R");
    const h=Number(z)+j*[400,-40,-480,-900,-700,-500,-300][i]!;
    return xy+",R"+(h===0?"":h>0?"+"+h:h);
  }).join(" "));
  for(const order of [net,net.slice().reverse()]){
    const m=parse(prefix+order.join("\n")+"\n  hole X3-800,Y1+250 X3-200,Y1+250 X3-200,Y1+850 X3-800,Y1+850");
    const f=derive(m),roof=f.roofs![0]!;
    near(roof.projectedAreaM2,80.64);
    assert.ok(roof.surfaceAreaM2!>125&&roof.sampling!.bound<=35);
    assert.doesNotMatch(svgSection(m,{axis:"Y",at:610}),/NaN|Infinity/);
    const report:Audit={errors:[],warnings:[],checks:{}};
    auditGeometry(m,f,report);
    assert.deepEqual(report.errors,[]);
  }
  assert.throws(()=>derive(parse(fold.replaceAll("R+3000","R-2000"))),/crossing/);
  assert.throws(()=>derive(parse(fold.replace(/R[+][123]000/g,"R"))),/coincident/);
});
