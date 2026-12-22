import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { parse } from "../src/index.js";
import { areaSchedule, derive } from "../src/form.js";

const entry = new URL("../conformance/cases/roof-frame-dimensions/main.muro", import.meta.url);
const source = readFileSync(entry, "utf8");

test("a ridge splits a column into two unequal widths but yields one volume", () => {
  const model = parse(`muro 2.0.0
grid X 0 3000 6000
grid Y 0 2000 4000
level L1 0 h:2800 slab:200
level L2 4000 h:2800 slab:200
space /out outside:1
space /L1/a room X1..X3 Y1..Y3
boundary /L1/a /out edge:S t:200
  top L1+3300
column 400 L1 at:X2,Y2 d:600
roof /lid level:L1 t:200
  outline X1-500,Y1-500 X3+500,Y1-500 X3+500,Y3+500 X1-500,Y3+500
  face X1-500,Y1-500,L1+3000 X2+100,Y1-500,L1+3900 X2+100,Y3+500,L1+3900 X1-500,Y3+500,L1+3000
  face X2+100,Y1-500,L1+3900 X3+500,Y1-500,L1+3050 X3+500,Y3+500,L1+3050 X2+100,Y3+500,L1+3900
`);
  const form = derive(model);
  assert.equal(form.storeys!.bodies.filter(b => b.of === "column").length, 2);
  const columns = areaSchedule(form).columns;
  assert.equal(columns.length, 1);
  assert.equal(columns[0]!.areaM2, 0.24);
  const expected = 0.6 * (0.3 * (3.625 + 3.7) / 2 + 0.1 * (3.7 + 3.675) / 2);
  assert.ok(Math.abs(columns[0]!.volumeM3 - expected) < 1e-10);
});

test("a geometric takeoff keeps space allocations separate from inclined surfaces and physical members", () => {
  const schedule = areaSchedule(derive(parse(source)));
  assert.deepEqual(schedule.levels, areaSchedule(derive(parse(source.split("roof /roof")[0]!))).levels);
  assert.equal(schedule.levels[0]!.indoorM2, 48);
  const roof = schedule.roofs[0]!;
  assert.equal(roof.modeledProjectionM2, 48);
  assert.ok(Math.abs(roof.surfaceAreaM2! - 48 * Math.hypot(1, 0.25)) < 1e-10);
  assert.equal(schedule.columns[1]!.areaM2, 0.2);
  assert.equal(schedule.beams[0]!.volumeM3, 1);
  assert.ok(Math.abs(schedule.foundations[0]!.volumeM3 - 2.16) < 1e-10);
});

test("an outline with no surveyed heights has a projection and no surface quantity", () => {
  const schedule = areaSchedule(derive(parse(source.replace("type:gable eave-z:3000 ridge-axis:X slope:1/4 t:150", ""))));
  assert.equal(schedule.roofs[0]!.projectedAreaM2, 48);
  assert.equal(schedule.roofs[0]!.modeledProjectionM2, 0);
  assert.equal(schedule.roofs[0]!.surfaceAreaM2, undefined);
});
