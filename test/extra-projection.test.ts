import assert from "node:assert/strict";
import { test } from "node:test";
import { derive, deriveBase } from "../src/core/derive.js";
import { checkDiagnostics } from "../src/core/diagnose.js";
import { toCanonical } from "../src/core/model.js";
import { parse, parseFiles } from "../src/core/parse.js";
import { sectionForm } from "../src/core/section.js";
import { siteReport } from "../src/core/site.js";
import { auditGeometry, type Audit } from "../src/geometry-audit.js";

test("K68 overlapping oblique storeys and a triangular yard contribute once to the site projection", () => {
  const building = `muro 2.0.0
grid X 0 4000
grid Y 0 4000
axis D0 X1,Y1 X2,Y1+800
axis D1 X1,Y1+1000 X2,Y1+1800
axis D2 X1,Y1+2000 X2,Y1+2800
axis D3 X1,Y1+3000 X2,Y1+3800
level L1 0 h:2700 slab:150
level L2 3200 h:2700 slab:150
space /L1/a room cell:X1,D0;X2,D0;X2,D2;X1,D2
space /L2/b room cell:X1,D1;X2,D1;X2,D3;X1,D3
space /out outside:1
boundary /L1/a /out
boundary /L2/b /out`;
  const yard = "\nzone /site site:1\nspace /site/yard cell:X1,Y1;X2,Y1;X2,D0 level:L1 outside:1";
  // Each floor covers 4 × 2 m, with a shared projection of 4 × 1 m.
  // The triangle outside the lower floor adds 4 × 0.8 / 2 m².
  for (const [extra, area, coverage, ratio] of [["", 12, 100, 133.3], [yard, 13.6, 88.2, 117.6]] as const) {
    const m = parse(building + extra);
    assert.deepEqual(checkDiagnostics(m), []);
    const r = siteReport(m);
    assert.deepEqual([r.totalFloor, r.footprint, r.derivedArea, r.areaBasis], [16, 12, area, area]);
    assert.deepEqual([r.coveragePercent, r.floorAreaRatioPercent], [coverage, ratio]);
  }
});

test("K69 reversing a diagonal partition keeps the door and both joins on the thicker outside walls", () => {
  const input = (line: string) => parse(`muro 2.0.0
grid X 0 3000
grid Y 0 3000 6000
level L1 0 h:2700 slab:300
space /L1/a room X1..X2 Y1..Y2
space /L1/b room X1..X2 Y2..Y3
space /out outside:1
boundary /L1/a /L1/b t:100
  line ${line}
  door w:900 at:0.25
boundary /L1/a /out t:120
boundary /L1/b /out t:120`);
  const forward = input("X1,Y1+2000 X2,Y1+4000");
  const reverse = input("X2,Y1+4000 X1,Y1+2000");
  assert.equal(toCanonical(forward), toCanonical(reverse));
  for (const m of [forward, reverse]) {
    assert.deepEqual(checkDiagnostics(m), []);
    const f = derive(m);
    const door = f.openings[0]!;
    assert.deepEqual([door.cx, door.cy, door.w], [750, 2500, 900]);
    const partition = f.boundaries.find(b => b.a === "/L1/a" && b.b === "/L1/b")!;
    const xs = partition.material!.panels.flatMap(p => p.footprint.map(v => v.x)).sort((a,b) => a-b);
    // Both side edges end on the inner faces of the 120 mm walls.
    assert.deepEqual([...xs.slice(0, 2), ...xs.slice(-2)], [60, 60, 2940, 2940]);
  }
});

test("K70 an isolated room vertex cannot separate from the sloped ceiling above a local floor", () => {
  const m = parse(`muro 2.0.0
grid X 0 3000 6000
grid Y 0 4500
level L1 500 h:3000 slab:200
level R 4500 slab:200
space /out outside:1
space /L1/room room X1..X3 Y1..Y2
  area X1..X2 Y1..Y2 name:low floor-z:L1-250
  ceiling X1,L1+2500 X3,L1+2900
boundary /L1/room /out edge:S
  top R
boundary /L1/room /out edge:N
boundary /L1/room /out edge:W
boundary /L1/room /out edge:E`);
  const f = deriveBase(m);
  const inspect = () => {
    const a: Audit = { errors: [], warnings: [], checks: {} };
    auditGeometry(m, f, a);
    return a.errors;
  };
  assert.deepEqual(inspect(), []);
  const low = f.storeys!.bodies.find(b => b.of === "space" && b.bottom.every(z => z === 250))!;
  const i = low.poly.findIndex(p => p.x === 3000);
  assert.equal(low.top[i], 3200);
  low.top = low.top.map((z,j) => i === j ? z - 20 : z);
  assert.deepEqual(inspect(), ["Room ceiling mismatch /L1/room"]);
});

test("K71 two imported claims on the same beam name both placements and their respective lines", () => {
  const main = `muro 2.0.0
grid X 0 6000
grid Y 0 5000 10000
level L1 0 h:3100 slab:200
level R 4200 slab:200
detail Beam joint
  section part Steel steel -250,host.memberBase 150,host.memberBase 150,host.memberTop -250,host.memberTop
  section replace member Steel.p1 Steel.p3
space /out outside:1
space /L1/a room X1..X2 Y1..Y2-50
space /L1/b room X1..X2 Y2+50..Y3
beam /beam level:L1 from:X1,Y2 to:X2,Y2 w:400 d:500 top:2700
import south
import north`;
  const section = (first: boolean, second: boolean) => {
    const south = "boundary /L1/a /out edge:N" + (first ? "\n  attach clipA Beam member:/beam" : "");
    const north = "boundary /L1/b /out edge:S" + (second ? "\n\n  attach clipB Beam member:/beam" : "");
    const f = derive(parseFiles({main, south, north}, "main"));
    return sectionForm(f, {axis:"X", at:3000, look:"W"});
  };
  for (const first of [true, false]) {
    assert.deepEqual(section(first, !first).replacements!.map(r => r.clip),
      [{left:4800, right:5200, bottom:2200, top:2700}]);
  }
  assert.throws(() => section(true, true),
    /Overlapping replacements of \/beam .*#clipA at south:line 2 .*#clipB at north:line 3/);
});
