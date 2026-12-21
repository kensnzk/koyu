import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { derive } from "../src/core/derive.js";
import { checkDiagnostics } from "../src/core/diagnose.js";
import { parse } from "../src/core/parse.js";
import { area, areaOf } from "../src/core/poly.js";
import { toCanonical } from "../src/core/model.js";

const source = readFileSync(new URL("../conformance/cases/axis-areas/main.muro", import.meta.url), "utf8");
const near = (a: number, b: number, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, a + " != " + b);

test("independent axes set the transverse height, independent of line direction and endpoint order", () => {
  const reverse = source.replace("D1 X1,Y1 X1+1000,Y1-1000", "D1 X1+1000,Y1-1000 X1,Y1")
    .replace("D2 X2,Y1 X1,Y2", "D2 X1,Y2 X2,Y1");
  assert.equal(toCanonical(parse(source)), toCanonical(parse(reverse)));
  for (const input of [source, reverse, source.replaceAll(/D1,(\S+) D2,(\S+) D3,([^\s"]+)/g, "D3,$3 D2,$2 D1,$1")]) {
    const m = parse(input);
    assert.deepEqual(checkDiagnostics(m), []);
    const f = derive(m);
    assert.equal(f.storeys, undefined);
    const cells = f.spaces[0]!.heightRegions!;
    near(areaOf(cells.map(c => c.poly)), 16e6, 0.01);
    near(areaOf(cells.filter(c => c.floorArea).map(c => c.poly)), 8e6, 0.01);
    // Circular segment with chord 3000 and sagitta 500.
    const sector = 2500 ** 2 * Math.asin(1500 / 2500);
    near(areaOf(cells.filter(c => c.ceilingArea).map(c => c.poly)), sector - 1500 * 2000, 1600);
    assert.ok(cells.some(c => c.floorArea && c.ceilingArea));
    for (const cell of cells) {
      assert.ok(area(cell.poly) > 0);
      for (const [i, p] of cell.poly.entries()) {
        const t = 1 - Math.abs(p.x + p.y - 4000) / 4000;
        near(typeof cell.floor === "number" ? cell.floor : cell.floor[i]!, cell.floorArea ? 200 * t : 0);
        near(typeof cell.ceiling === "number" ? cell.ceiling : cell.ceiling![i]!, cell.ceilingArea ? 2300 : 3000 - 300 * t);
      }
    }
  }
});

test("a profiled room and its plan cut use the same independent axes", () => {
  const input = source.replace(/  area .*\n/g, "").replace("ceiling D1,L1+3000 D2,L1+2700 D3,L1+3000",
    "floor D1,L1 D2,L1+400 D3,L1");
  const f = derive(parse(input), { cut: 200 });
  // Two triangles of leg 2000 sit below the cut.
  near(areaOf(f.plans[0]!.entities.filter(e => e.of === "space" && e.class === "cut").map(e => e.polygon!)), 4e6);
});

test("the reader keeps authored area references and rejects ambiguous or invalid outlines and stations", () => {
  const { areas } = JSON.parse(toCanonical(parse(source))).spaces["/L1/a"];
  assert.deepEqual(areas.map(({ cell, path }: { cell?: string[]; path?: string }) => cell ?? path),
    [["X1,Y1", "X2,Y1", "X2,Y2"], "/bay"]);
  for (const [from, to, pattern] of [
    ["D2 X2,Y1 X1,Y2", "D2 X2,Y1+10 X1,Y2", /parallel/],
    ["D2,L1+2700", "X1,L1+2700", /one grid family/],
    ["D3,L1+3000", "D2,L1+3000", /span the host/],
    ["path:/bay", "path:/absent", /Unknown area path/],
    ["path:/bay", "cell:X1,Y1;X2,Y1;X2,Y2 path:/bay", /one area outline/],
    ["cell:X1,Y1;X2,Y1;X2,Y2", "cell:X1,Y1;X2,Y2;X1,Y2;X2,Y1", /Invalid cell/],
    ["X1+2000,Y1+500", "X1+2000,Y1-500", /outside the space/],
    ["ceiling-z:L1+2300", "floor-z:L1+80", /same face overlap/],
  ] as const) assert.throws(() => derive(parse(source.replace(from, to))), pattern);
  const prior = "muro 1.9\ngrid X 0 4000\ngrid Y 0 4000\nlevel L1 0 h:3000 slab:200\nspace /L1/a room X1..X2 Y1..Y2\n";
  assert.throws(() => parse(prior + "  area cell:X1,Y1;X2,Y1;X2,Y2 name:edge"), /2.0.0/);
});
