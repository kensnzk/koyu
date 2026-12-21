import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { derive } from "../src/core/derive.js";
import { formBodies } from "../src/core/bodies.js";
import { checkDiagnostics } from "../src/core/diagnose.js";
import { semanticDiff } from "../src/core/diff.js";
import { SourceError, toCanonical } from "../src/core/model.js";
import { parse, parseFiles } from "../src/core/parse.js";
import { sectionForm, elevationForm } from "../src/core/section.js";
import { sceneOf, svgAxo, svgPlan, svgSection, svgElevation } from "../src/draw/index.js";
import { svgDetail } from "../src/draw/detail.js";
import { referenceCut } from "../src/draw/section.js";

const source = readFileSync(new URL("./muro-detail.muro", import.meta.url), "utf8");
const cut = { axis: "X", at: 3000, look: "E" } as const;
const model = parse(source);
const baseline = derive(model);
const close = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-7, actual + " vs " + expected);
const extent = (values: number[]) => [Math.min(...values), Math.max(...values)];

test("the two plan anchors determine true width on both sloping faces, including the wall cutout", () => {
  for (const width of [1640, 2140]) {
    const m = parse(source.replace("span 1640", "span " + width));
    assert.deepEqual(checkDiagnostics(m), []);
    const f = derive(m);
    const bound = f.openings.filter(o => o.detail === "J");
    assert.equal(bound.length, 2);
    for (const opening of bound) {
      const { ref, boundary, w, z0, z1 } = opening;
      assert.deepEqual([w, z0, z1], [width, 870, 2380]);
      const p = f.plans[0]!.entities.find(e => e.ref === ref && e.class === "cut")!.lines![0]!;
      close(Math.hypot(p.x2 - p.x1, p.y2 - p.y1), width);
      close(Math.abs(p.x2 - p.x1), width / Math.hypot(1, 0.25));
      const panels = f.boundaries.find(b => b.boundary === boundary)!.material!.panels;
      const below = panels.find(p => p.z1 === z0)!;
      close(Math.hypot(below.x2 - below.x1, below.y2 - below.y1), width);
      const scene = sceneOf(f).nodes.find(n => n.ref === ref && n.role === "body")!.solid!;
      const [lo, hi] = extent(scene.ring.map(p => p.x));
      const projected = (width + 220 * 0.25) / Math.hypot(1, 0.25);
      close(hi! - lo!, projected);
      for (const face of ["S", "N"] as const) {
        const e = elevationForm(f, face).entities.find(e => e.ref === ref)!;
        const [a, b] = extent(e.polygon.map(p => p.u));
        close(b! - a!, projected);
      }
    }
  }
});

test("a single ordinate moves both opening bottoms through the body cutter, without moving the jambs", () => {
  const raised = parse(source.replace("base 720", "base 890"));
  const f = derive(raised);
  const o = f.openings.find(o => o.name === "W1")!;
  assert.equal(o.z0, 1040);
  assert.equal(o.z1, 2380);
  assert.deepEqual(f.plans, baseline.plans);
  assert.notEqual(svgSection(raised, cut), svgSection(model, cut));
  assert.notEqual(svgElevation(raised, { face: "S" }), svgElevation(model, { face: "S" }));
  for (const look of ["E", "W"] as const) {
    const slice = sectionForm(f, { ...cut, look });
    const poly = slice.entities.find(e => e.ref === o.ref && e.class === "cut")!.polygon;
    const [left, right] = extent(poly.map(p => p.u));
    close(right! - left!, 220 * Math.hypot(1, 0.25));
    assert.deepEqual(extent(poly.map(p => p.z)), [1040, 2380]);
    assert.ok(!sectionForm(f, { ...cut, look, at: 1000 }).entities.some(e => e.ref === o.ref && e.class === "cut"));
  }
  for (const op of f.openings.filter(o => o.detail)) {
    const body = sceneOf(f).nodes.find(n => n.ref === op.ref && n.role === "body")!.solid!;
    assert.deepEqual([...new Set(body.bottom)], [1040]);
    assert.ok(f.boundaries.find(b => b.boundary === op.boundary)!.material!.panels.some(p => p.z1 === 1040));
  }
  assert.equal(derive(parse(source.replace("base 720", "base 1700"))).plans[0]!.entities
    .some(e => e.ref === o.ref && e.class === "cut"), false);
});

test("a local arc edit survives canonical and diff but cannot change general drawings or 3D", () => {
  const m = parse(source.replace("arc -13,base+20", "arc -13,base+23"));
  const f = derive(m);
  const d = f.details!.find(d => d.name === "J")!;
  const before = baseline.details!.find(d => d.name === "J")!;
  assert.notEqual(toCanonical(m), toCanonical(model));
  assert.equal(semanticDiff(model, m).members!.details!.changed[0]!.path, "J");
  assert.notEqual(svgDetail(d), svgDetail(before));
  const path = d.shapes.find(s => s.id === "gasket")!;
  assert.ok(path.kind === "part");
  const seg = path.segments[1]!;
  assert.ok(seg.kind === "arc" && seg.large && !seg.ccw);
  close(seg.radius, (25 + 64) / 16);
  assert.deepEqual(formBodies(f), formBodies(baseline));
  assert.deepEqual(sceneOf(f), sceneOf(baseline));
  assert.equal(svgPlan(m), svgPlan(model));
  assert.equal(svgSection(m, cut), svgSection(model, cut));
  assert.equal(svgElevation(m, { face: "S" }), svgElevation(model, { face: "S" }));
  assert.equal(svgAxo(m), svgAxo(model));
});

test("a ceiling detail affects one room and its section without moving its neighbour", () => {
  const f = derive(parse(source.replace("datum 0,2460", "datum 0,2630")));
  assert.equal(f.spaces.find(s => s.detail === "C")!.z1, 2810);
  assert.equal(f.spaces.find(s => s.path === "/L1/b")!.z1, 3030);
  const top = sectionForm(f, cut).entities.find(e => e.ref === "/L1/a" && e.kind === "ceiling")!;
  assert.deepEqual(extent(top.polygon.map(p => p.z)), [2780, 2810]);
  assert.deepEqual(f.openings, baseline.openings);
  assert.deepEqual(f.slabs.filter(s => s.space === "/L1/b"), baseline.slabs.filter(s => s.space === "/L1/b"));
});

test("definitions may be imported or reordered and retain provenance independently of geometry", () => {
  const j = source.indexOf("detail J"), c = source.indexOf("detail C"), end = source.indexOf("space /");
  const declarations = source.slice(c, end) + source.slice(j, c);
  const m = parseFiles({ "main.muro": source.slice(0, j) + "import parts.muro\n" + source.slice(end),
    "parts.muro": declarations }, "main.muro");
  assert.equal(m.details!.get("J")!.file, "parts.muro");
  assert.equal(toCanonical(m), toCanonical(model));
  assert.deepEqual(derive(m), baseline);
  assert.throws(() => parseFiles({ a: "muro 2.0\nimport b", b: "detail D\n  let x missing" }, "a"),
    (e: unknown) => e instanceof SourceError && e.file === "b" && e.line === 2);
});

test("invalid references, conflicting dimensions, detached points and degenerate arcs fail closed", () => {
  for (const [before, after, message] of [
    ["muro 2.0", "muro 1.9", /requires muro 2.0/],
    ["window detail:J", "window detail:absent", /Unknown opening/],
    ["window detail:J", "window detail:J w:300", /supplies both/],
    ["window detail:J", "door detail:J", /floor level/],
    ["detail:C", "detail:C h:2400", /conflicts/],
    ["bind opening width:R.x-L.x bottom:S.y top:H.y", "bind opening width:L.x-R.x bottom:S.y top:H.y", /positive/],
    ["bind opening width:R.x-L.x bottom:S.y top:H.y", "bind opening width:S.x-L.x bottom:R.y top:H.y", /Unknown plan/],
    ["spacerL rubber L", "spacerL rubber 0,0", /anchor/],
    ["arc -13,base+20", "arc -13,base+15", /non-collinear/],
    ["let span 1640", "let span 10*21", /expression/],
    ["detail C", "detail J", /Duplicate detail/],
    ["let glass 8", "let glass depth", /Unknown detail length/],
  ] as const) assert.throws(() => parse(source.replace(before, after)), message);
  for (const value of ["-10", "4000"]) {
    const s = value === "-10" ? source.replace("base 720", "base -10") : source.replace("0,2230", "0,4000");
    assert.equal(checkDiagnostics(parse(s)).filter(d => d.code === "OPN11").length, 2);
  }
  const outside = source.replace("space /out outside:1", "space /out outside:1 detail:C");
  assert.ok(checkDiagnostics(parse(outside)).some(d => d.code === "HGT06"));
});

test("a detail matching the old lintel convention yields the same building as a 1.9 source", () => {
  const bound = source.replace("0,2230", "0,2000");
  const legacy = (bound.slice(0, bound.indexOf("detail J")) + bound.slice(bound.indexOf("space /L1/a")))
    .replace("muro 2.0", "muro 1.9").replace("detail:C", "h:2490")
    .replaceAll("detail:J", "w:1640 h:1280 sill:900");
  const a = parse(bound), b = parse(legacy);
  assert.deepEqual(checkDiagnostics(b), []);
  assert.deepEqual(formBodies(derive(a)), formBodies(derive(b)));
  assert.deepEqual(sceneOf(derive(a)), sceneOf(derive(b)));
  assert.equal(svgPlan(a), svgPlan(b));
  assert.equal(svgSection(a, cut), svgSection(b, cut));
  assert.equal(svgElevation(a, { face: "S" }), svgElevation(b, { face: "S" }));
  assert.equal(svgAxo(a), svgAxo(b));
});

test("independent source binds one section point through a second point to a room and three openings", () => {
  const input = readFileSync(new URL("./muro-independent.muro", import.meta.url), "utf8");
  for (const rise of [1560, 1660]) {
    const m = parse(input.replace("rise 1560", "rise " + rise));
    assert.deepEqual(checkDiagnostics(m), []);
    const f = derive(m);
    const work = f.spaces.find(s => s.detail === "Aperture")!;
    assert.equal(work.areaM2, 50.88);
    assert.equal(work.z1, 1170 + rise + 470 + 30);
    assert.equal(f.slabs.find(s => s.kind === "ceiling" && s.space === work.path)!.z1, work.z1);
    const bound = f.openings.filter(o => o.detail === "Aperture");
    assert.deepEqual(bound.map(o => [o.cx, o.cy]), [[270, 6710], [3150, 4550], [6030, 2390]]);
    for (const o of bound) assert.deepEqual([o.w, o.z0, o.z1], [1620, 1170, 1170 + rise]);
    const middle = bound.find(o => o.name === "Beta")!;
    const probe = referenceCut(m, "Probe")!;
    const normal = sectionForm(f, { cut: probe });
    const slice = sectionForm(f, { axis: "X", at: 3150, look: "W" });
    for (const [view, expected] of [[normal, 224], [slice, 280]] as const) {
      const p = view.entities.find(e => e.ref === middle.ref && e.class === "cut")!.polygon;
      const [a, b] = extent(p.map(q => q.u));
      close(b! - a!, expected);
      assert.deepEqual(extent(p.map(q => q.z)), [1170, 1170 + rise]);
    }
    const projected = elevationForm(f, "N").entities.find(e => e.ref === middle.ref)!;
    const [lo, hi] = extent(projected.polygon.map(p => p.u));
    close(hi! - lo!, 1620 * 0.8 + 224 * 0.6);
  }
});
