import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { bodyRingAt, formBodies } from "../src/core/bodies.js";
import { deriveBase } from "../src/core/derive.js";
import { checkDiagnostics } from "../src/core/diagnose.js";
import { parse } from "../src/core/parse.js";
import { areaOf, bounds } from "../src/core/poly.js";
import { sectionForm } from "../src/core/section.js";

const tilt = `  line X1,Y1 X2,Y1 z:L1
  line X1,Y1-800 X2,Y1-800 z:L1+3200
`;

test("K55 a longitudinal cut retains the inclined window even on the lower seam face", () => {
  const model = parse(readFileSync("test/fixtures/drawing-contract/main.muro", "utf8")
    .split("roof /r")[0]!.replace("  window W", tilt + "  window W"));
  assert.deepEqual(checkDiagnostics(model), []);
  const f = deriveBase(model);
  const ref = f.detailInstances![0]!.ref;
  // Y = -Z/4. At the lower seam Z = 400 the faces are at -200 and 0.
  // At Y = -300 both faces are parallel and clear of the section plane.
  for (const at of [-200, -300]) for (const look of ["N", "S"] as const) {
    const spec = { axis: "Y" as const, at, look };
    const cut = sectionForm(f, spec);
    assert.deepEqual(cut, sectionForm({ ...f, detailInstances: undefined }, spec));
    assert.equal(cut.replacements, undefined);
    const leaf = cut.entities.filter(e => e.ref === ref && e.class === "cut");
    assert.deepEqual(leaf.map(e => e.kind), ["frame", "window", "frame"]);
    const glass = leaf[1]!.polygon;
    const xs = glass.map(p => p.u), zs = glass.map(p => p.z);
    // 30 mm jambs, 32 mm glazing thickness along Y.
    assert.deepEqual([Math.min(...xs), Math.max(...xs)], look === "N" ? [1280,2720] : [-2720,-1280]);
    assert.deepEqual([Math.min(...zs), Math.max(...zs)], [-4*at-64, -4*at+64]);
  }
  const across = sectionForm(f, { axis: "X", at: 2000, look: "E" });
  assert.deepEqual(across.replacements?.map(r => [r.ref, r.outline]), [[ref, [
    {x:200,y:400}, {x:0,y:400}, {x:450,y:2200}, {x:650,y:2200},
  ]]]);
  assert.ok(!across.entities.some(e => e.ref === ref && e.class === "cut"));
});

test("K56 the curved leg of a T stops on the moving face of a thinner through wall", () => {
  const model = parse(`muro 2.0.0
grid X 0 2000 6000
grid Y 0 3000 7000
level L1 0 h:2800 slab:200
level R 3200 slab:200
space /out outside:1
space /L1/a room X1..X3 Y1..Y2
space /L1/b room cell:X2,Y2;X3,Y3;X2,Y3
boundary /L1/a /out edge:N t:200
  line X1,Y2 X3,Y2 z:L1
  line X1,Y2-80 X3,Y2-80 z:R
boundary /L1/a /out edge:E
boundary /L1/a /out edge:S
boundary /L1/a /out edge:W
boundary /L1/b /out edge:N
boundary /L1/b /out edge:S type:open
boundary /L1/b /out edge:W t:280
  line X2,Y2 arc X2-200,Y2+2000 X2,Y3
`);
  assert.deepEqual(checkDiagnostics(model), []);
  const f = deriveBase(model);
  const main = f.boundaries.find(b => b.a === "/L1/a" && b.segment.edgeOfA === "N")!;
  const leg = f.boundaries.find(b => b.a === "/L1/b" && b.segment.edgeOfA === "W")!;
  assert.deepEqual([main.segment.x1, leg.segment.x1, main.segment.x2], [0, 2000, 6000]);
  const walls = formBodies(f);
  for (const h of [0, 1600, 3200]) {
    const y = 3100 - h/40;
    const through = walls.filter(b => b.ref === main.ref).flatMap(b => bodyRingAt(b,h));
    assert.equal(Math.max(...through.map(p => p.y)), y);
    const returnFace = walls.filter(b => b.ref === leg.ref).flatMap(b => bodyRingAt(b,h));
    assert.equal(Math.min(...returnFace.map(p => p.y)), y);
    // A 4000 mm chord and 200 mm sag give R = 10100. The tangent
    // at (2000,3000) has unit normal (99,20)/101 up to sign.
    const xs = returnFace.filter(p => p.y === y).map(p => p.x).sort((a,b) => a-b);
    assert.equal(xs.length, 2);
    for (const [i, side] of [-1,1].entries()) {
      const expected = 2000 + (side*140*101 - 20*(y-3000))/99;
      assert.ok(Math.abs(xs[i]! - expected) < 1e-6);
    }
  }
});

const opening = `muro 2.0.0
grid X 0 4000
grid Y 0 6000
level L1 0 h:2800 slab:200
level R 3200 slab:200
space /out outside:1
space /L1/r room X1..X2 Y1..Y2
boundary /L1/r /out edge:N
boundary /L1/r /out edge:W t:200
boundary /L1/r /out edge:E t:200
boundary /L1/r /out edge:S t:100
${tilt}  window w:1000 h:1400 sill:600 `;

test("K57 a join passing either interior jamb reports GEO03 on the affected boundary", () => {
  for (const end of ["start", "end"]) {
    const m = parse(opening + "from-" + end + ":99");
    const message = "Wall join passes an opening or the opposite end on /L1/r|/out@1";
    assert.deepEqual(checkDiagnostics(m), [{ code: "GEO03", severity: "error", message, line: 11 }]);
    assert.throws(() => deriveBase(m), { message });
  }
});

test("K57 contact at either jamb keeps the full opening and the exact remaining wall", () => {
  for (const end of ["start", "end"]) for (const gap of [101, 100]) {
    const model = parse(opening + "from-" + end + ":" + gap);
    assert.deepEqual(checkDiagnostics(model), []);
    const f = deriveBase(model);
    const path = f.storeys!.traces.find(t => t.openings.length)!;
    const from = end === "start" ? gap : 4000-1000-gap;
    const to = from + 1000;
    assert.deepEqual(path.openings.map(o => [o.from, o.to]), [[from, to]]);
    const bodies = formBodies(f);
    const wall = bodies.filter(b => b.ref === path.ref);
    const plan = f.plans[0]!.entities.filter(e => e.class === "cut" && e.ref === path.ref);
    assert.equal(areaOf(plan.map(e => e.polygon!)), 280000);
    const at = end === "start" ? from+15 : to-15;
    const section = sectionForm(f, {axis:"X", at, look:"E"});
    const spansAtJamb = section.entities
      .filter(e => e.class === "cut" && (e.ref === path.ref || e.ref === path.openings[0]!.ref))
      .map(e => {
        const zs = e.polygon.map(p => p.z);
        return {kind:e.kind, low:Math.min(...zs), high:Math.max(...zs)};
      }).sort((a,b) => a.low-b.low);
    assert.deepEqual(spansAtJamb, [
      {kind:"wall", low:0, high:600},
      {kind:"frame", low:600, high:2000},
      {kind:"wall", low:2000, high:3200},
    ]);
    for (const z of [300, 1200, 2200]) {
      const rings = wall.map(b => bodyRingAt(b,z)).filter(r => r.length);
      const spans = rings.map(r => [bounds(r).x1, bounds(r).x2]).sort((a,b) => a[0]!-b[0]!);
      assert.equal(areaOf(rings), (3800 - (z === 1200 ? 1000 : 0))*100);
      if (z === 1200) {
        assert.deepEqual(spans, [[100,from], [to,3900]].filter(([a,b]) => a !== b));
        const frames = bodies.filter(b => b.ref === path.openings[0]!.ref && b.kind === "frame")
          .map(b => bodyRingAt(b,z)).filter(r => r.length);
        assert.deepEqual(frames.map(r => [bounds(r).x1, bounds(r).x2]), [[from,from+30], [to-30,to]]);
      }
    }
  }
  // A shorter return only consumes the first 100 mm below its own top.
  const low = parse(opening.replace("edge:W t:200", "edge:W t:200\n  top L1+900") + "from-start:100");
  assert.deepEqual(checkDiagnostics(low), []);
  const f = deriveBase(low);
  const ref = f.storeys!.traces.find(t => t.openings.length)!.ref;
  const west = formBodies(f).filter(b => b.ref === ref && bounds(b.poly).x1 < 100);
  assert.deepEqual(west.map(b => [bounds(b.poly).x1, bounds(b.poly).x2, b.bottom[0], b.top[0]]),
    [[0,100,900,3200]]);
});
