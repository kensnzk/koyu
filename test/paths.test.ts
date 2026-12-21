import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { formBodies } from "../src/core/bodies.js";
import { derive } from "../src/core/derive.js";
import { checkDiagnostics } from "../src/core/diagnose.js";
import { semanticDiff } from "../src/core/diff.js";
import { placeOpening } from "../src/core/graph.js";
import { toCanonical } from "../src/core/model.js";
import { parse, parseFiles } from "../src/core/parse.js";
import { sectionForm } from "../src/core/section.js";
import { svgDetail } from "../src/draw/detail.js";
import { sceneOf, svgPlan, svgSection, svgAxo, svgElevation } from "../src/draw/index.js";

const source = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const paths = source("../conformance/cases/paths/main.muro");
const folded = source("muro-fold.muro");
const front = "X1,Y1 cubic 2000,-800 4000,-800 X2,Y1";
const cut = { axis: "X", at: 3000, look: "W" } as const;

test("both storeys and the local drawing use the same path operators without a separate roof", () => {
  const m = parse(paths);
  assert.deepEqual(checkDiagnostics(m), []);
  const f = derive(m);
  // x = 6000t and y = -2400t(1-t), so the extra strip has area 2.4 m2.
  assert.deepEqual(
    f.spaces.map((s) => s.areaM2),
    [26.4, 26.4],
  );
  assert.deepEqual(
    f.openings.map((o) => [o.cx, o.cy, o.w, o.z0, o.z1]),
    [
      [3000, -600, 1200, 650, 2050],
      [3000, 4000, 1800, 4050, 5500],
    ],
  );
  const trace = f.storeys!.traces.filter((b) => b.curve === "/front");
  assert.equal(trace.length, 2);
  assert.ok(trace.every((b) => b.len > 6000));
  assert.deepEqual(trace[0]!.cubics, trace[1]!.cubics);
  const o = f.openings[0]!;
  const leaf = sectionForm(f, cut).entities.find(
    (e) => e.class === "cut" && e.of === "opening" && e.ref === o.ref && e.kind === "window",
  )!;
  assert.ok(leaf.polygon.some((p) => Math.abs(p.u + 600) < 17));
  assert.deepEqual(f.detailInstances![0]!.opening, { width: 1800, sill: 750, head: 2200 });
  assert.match(svgDetail(f.detailInstances![0]!), /d="M[^"]*L[^"]*A[^"]*C/);
  assert.ok(formBodies(f).every((b) => b.poly.length === b.bottom.length && b.top.every(Number.isFinite)));
  for (const svg of [svgPlan(m), svgSection(m, cut), svgElevation(m, { face: "S" }), svgAxo(m)])
    assert.doesNotMatch(svg, /NaN|Infinity/);
});

test("grid endpoints own local interior knots and moving a shared control affects both rooms", () => {
  const s = paths.replace(front, "X1,Y1 cubic 1000,0 2000,-750 3000,-750 cubic 4000,-750 5000,0 X2,Y1");
  const a = parse(s),
    b = parse(s.replaceAll("-750", "-900"));
  assert.deepEqual(
    semanticDiff(a, b).members!.paths!.changed.map((d) => d.path),
    ["/front"],
  );
  assert.equal(derive(a).openings[0]!.cy, -750);
  assert.ok(derive(b).spaces.every((s) => Math.abs(s.areaM2! - 26.7) < 1e-10));
  const inline = parse(paths.replaceAll("line /front", "line " + front).replace("path /front " + front, ""));
  assert.deepEqual(formBodies(derive(inline)), formBodies(derive(parse(paths))));
  const imported = parseFiles(
    { main: paths.replace("path /front " + front, "import p"), p: "path /front " + front },
    "main",
  );
  assert.equal(imported.paths![0]!.file, "p");
  assert.equal(toCanonical(imported), toCanonical(parse(paths)));
});

test("the fitted roof, tilted run, circular wall and local height changes survive a cut", () => {
  const m = parse(folded);
  assert.deepEqual(checkDiagnostics(m), []);
  const f = derive(m);
  const g = f.profile!;
  assert.deepEqual(
    g.floor.map((p) => p.z),
    [150, 150, 450, 450],
  );
  assert.deepEqual(
    g.ceiling.map((p) => p.z),
    [2550, 3750, 3150],
  );
  assert.equal(g.areas[0]!.floor, 600);
  assert.equal(g.walls.find((w) => w.arc)!.arc!.r, 7500);
  assert.equal(g.walls.find((w) => w.dy)!.dy, -600);
  assert.ok(Math.abs(f.openings[0]!.cy + 1500) < 1e-5);
  assert.ok(formBodies(f).some((b) => b.of === "roof" && Math.max(...b.top) === 5150));
  const view = sectionForm(f, { ...cut, at: 4500 });
  assert.ok(
    view.entities.some((e) => e.class === "cut" && e.of === "boundary" && new Set(e.polygon.map((p) => p.u)).size > 2),
  );
  assert.ok(JSON.stringify(sceneOf(f)).includes('"cap"'));
  assert.deepEqual(
    formBodies(
      derive(
        parse(
          folded
            .replace("space /out outside:1", "space /out outside:1\npath /arc X1,Y1 arc X2+1500,Y1-1500 X4,Y1")
            .replace("line X1,Y1 arc X2+1500,Y1-1500 X4,Y1", "line /arc"),
        ),
      ),
    ),
    formBodies(f),
  );
});

test("detail geometry stays local through insertion while the binding controls the host", () => {
  const host = source("muro-hosts.muro");
  const raw = host.replace(
    "section line backing membrane",
    "section line sweep rubber 0,723 cubic 3,721 6,727 9,725\n  section line backing membrane",
  );
  assert.notEqual(host, raw);
  const m = parse(raw),
    f = derive(m);
  assert.deepEqual(formBodies(f), formBodies(derive(parse(host))));
  const inserted = svgSection(m, { axis: "X", at: 3000 });
  assert.match(inserted, /data-ref="sweep"[^>]+d="M[^"]*C/);
  const wider = derive(parse(raw.replace("let span 1640", "let span 1750")));
  assert.ok(wider.openings.filter((o) => o.detail).every((o) => o.w === 1750));
  assert.notDeepEqual(formBodies(wider), formBodies(f));
});

test("the parent restricts path combinations, bindings, field arity and duplicate dimensions", () => {
  const keys = "width:R.x-L.x bottom:S.y top:H.y";
  assert.equal(toCanonical(parse(paths.replace(keys, "top:H.y bottom:S.y width:R.x-L.x"))), toCanonical(parse(paths)));
  for (const [a, b] of [
    ["cubic 2000,-800", "cubic"],
    ["X2,Y1\n\ndetail", "3000,0\n\ndetail"],
    ["line /front", "line /unknown"],
    ["top:H.y", "bottom:H.y"],
    ["top:H.y", ""],
    ["top:H.y", "head:H.y"],
    ["bottom:S.y", "bottom:S.y+10"],
    ["detail:Bay", "detail:Bay sill:400"],
    ["sill:650", "sill:bad"],
    ["path /front", "curve /front"],
    ["bind opening " + keys, "opening L R S H"],
    ["arc 10,720 20,730", "arc:10,720:20,730"],
    ["cubic 24,730 24,750", "cubic 24,730"],
    ["line pane glass L R", "part pane glass L R 0,10 1800,-10"],
    ["muro 2.0", "muro 1.9"],
  ])
    assert.throws(() => parse(paths.replace(a!, b!)), Error, a);
  const errors = checkDiagnostics(parse(paths.replace("2000,-800", "-2000,-800")));
  assert.equal(errors[0]?.code, "GEO03");
  assert.equal(errors[0]?.line, 7);
  assert.equal(checkDiagnostics(parse(folded.replace("X4,L1+300", "X3,L1+300")))[0]?.code, "GEO03");
});

test("a 1.9 window keeps the old head even when a carried sill differs", () => {
  const old =
    "muro 1.9\ngrid X 0 6000\ngrid Y 0 4000\nlevel L1 150 h:2600 slab:150\nspace /L1/a room X1..X2 Y1..Y2\nspace /out outside:1\nboundary /L1/a /out\n  window edge:S w:1300 h:1400 sill:700";
  const range = (s: string) => derive(parse(s)).openings.map((o) => [o.z0, o.z1]);
  assert.deepEqual(range(old), [[750, 2150]]);
  const current = old.replace("1.9", "2.0");
  assert.deepEqual(range(current), [[850, 2250]]);
  assert.ok(checkDiagnostics(parse(current.replace("sill:700","sill:2050"))).some(d=>d.code==="OPN11"));
  assert.ok(!checkDiagnostics(parse(old.replace("sill:700","sill:2050"))).some(d=>d.code==="OPN11"));
  assert.deepEqual(range(current.replace(" sill:700", "")), range(old));
});

test("canonical comparisons include a changed profile and a changed wall station", () => {
  const a = parse(folded);
  const b = parse(folded.replaceAll("Y3-600", "Y3-580").replaceAll("L1+300", "L1+320"));
  const diff = semanticDiff(a, b);
  assert.ok(JSON.stringify(diff.spaces.changed).includes("profiles"));
  assert.ok(JSON.stringify(diff.boundaries.changed).includes("stations"));
});

test("a 2.0 height area changes the enclosure in the same room and rejects a second floor", () => {
  const text = source("muro-height.muro");
  const model = parse(text);
  const f = derive(model);
  assert.deepEqual(checkDiagnostics(model), []);
  assert.equal(f.spaces.length, 1);
  const both = f.spaces[0]!.heightRegions!.find((r) => r.floorArea && r.ceilingArea)!;
  assert.deepEqual([both.floor, both.ceiling], [600, 2550]);
  const bad = text.replace("name:low", "name:low floor-z:L1+260");
  assert.ok(checkDiagnostics(parse(bad)).some((d) => d.code === "GEO03"));
});

const wideBay = source("../conformance/cases/path-openings/main.muro");
test("path openings use the full host length for width, jamb gaps and end clamps", () => {
  for (const line of [
    "X1,Y1 cubic 2000,-2400 4000,-2400 X2,Y1",
    "X2,Y1 arc X1+3000,Y1-1800 X1,Y1",
  ]) {
    const slot = (spec: string) => parse(wideBay
      .replace("X1,Y1 cubic 2000,-2400 4000,-2400 X2,Y1", line)
      .replace("w:6500", spec));
    for (const spec of ["w:6500", "w:1300 from-end:5000", "w:1300 from-start:5000", "w:6500 at:1"]) {
      const m = slot(spec);
      assert.deepEqual(checkDiagnostics(m), []);
      const f = derive(m);
      const wall = f.storeys!.traces.find((t) => t.curve)!;
      const o = f.openings[0]!, hole = wall.openings[0]!;
      const host = m.boundaries.find((b) => b.route)!;
      const placed = placeOpening(m, host, host.openings[0]!);
      assert.ok("segment" in placed);
      assert.deepEqual([placed.cx, placed.cy], [o.cx, o.cy]);
      assert.equal(hole.ref, o.ref);
      assert.ok(Math.abs(hole.to - hole.from - o.w) < 1e-6);
      if (spec.includes("from-end")) assert.ok(Math.abs(wall.len - hole.to - 5000) < 1e-6);
      if (spec.includes("from-start")) assert.equal(hole.from, 5000);
      if (spec.includes("at:1")) assert.ok(Math.abs(wall.len - hole.to) < 1e-6);
      if (spec === "w:6500") {
        assert.ok(Math.abs(o.cx - 3000) < 1e-6 && Math.abs(o.cy + 1800) < 1e-6);
        assert.ok(f.plans[0]!.entities.some((e) => e.of === "opening" && e.ref === o.ref));
        assert.ok(formBodies(f).some((b) => b.of === "opening" && b.ref === o.ref));
      }
    }
    assert.ok(checkDiagnostics(slot("w:9000")).some((d) => d.code === "OPN06"));
    assert.ok(checkDiagnostics(slot("w:1300 from-end:6800")).some((d) => d.code === "OPN08"));
  }
  const straight = parse(wideBay.replace("2.0.0", "1.9").replace(/  line .+\n/, ""));
  assert.deepEqual(checkDiagnostics(straight).map((d) => d.code), ["OPN06"]);
});

test("overlap is measured along a named path shared by two storeys", () => {
  const row = (width: number) => parse(paths.replaceAll("-800", "-2400")
    .replace("window w:1200 h:1400 sill:650", "window w:" + width + " at:0.4\n  window w:" + width + " at:0.6"));
  const spaced = row(1300);
  assert.deepEqual(checkDiagnostics(spaced), []);
  const wall = derive(spaced).storeys!.traces.find((t) => t.openings.length === 2)!;
  const gap = wall.openings[1]!.from - wall.openings[0]!.to;
  assert.ok(Math.abs(gap - (wall.len * 0.2 - 1300)) < 1e-6 && gap > 0);
  assert.ok(checkDiagnostics(row(1500)).some((d) => d.code === "OPN02" && d.message.includes("1445mm")));
});
