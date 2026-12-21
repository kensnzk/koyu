import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { formBodies } from "../src/core/bodies.js";
import { derive } from "../src/core/derive.js";
import { checkDiagnostics } from "../src/core/diagnose.js";
import { parse } from "../src/core/parse.js";
import { plane } from "../src/core/plenum.js";
import { pointIn } from "../src/core/poly.js";

test("G52 A named flight reaches the finished floor at its exit", () => {
  const source = readFileSync("conformance/cases/stair-path/main.muro", "utf8");
  const model = parse(source.replace("space /L2/s stair X1..X2 Y1..Y2",
    "$&\n  area X1+4500..X2 Y1+3650..Y1+4950 name:Arrival floor-z:L2+350"));
  assert.deepEqual(checkDiagnostics(model).filter(d => d.severity === "error"), []);
  const form = derive(model);
  const bodies = formBodies(form);
  function top(kind: "floor" | "stair", x: number): number {
    const p = { x, y: 4300 };
    const hits = bodies.filter(b => b.kind === kind &&
      (kind === "floor" ? b.ref === "/L2/s" : b.of === "run") && pointIn(p, b.poly, 1e-5));
    assert.ok(hits.length > 0);
    return Math.max(...hits.map(b => plane(b.cap ?? b.poly, b.top).at(p)));
  }
  const last = top("stair", 4495);
  const floor = top("floor", 4505);
  // Ten equal rises go from the 1670 mm landing to 3400 + 350 mm.
  assert.deepEqual({ floor, end: form.runs[0]!.z1, last, finalRise: floor - last },
    { floor: 3750, end: 3750, last: 3542, finalRise: 208 });
});

test("G53 Ordinary and fitted upper floors exclude the same incoming ramp and escalator footprints", () => {
  const areas: Record<string, number> = {};
  for (const [device, length] of [["ramp:E slope:8", 22400], ["escalator:E lane:1200", 6000]] as const) {
    for (const fitted of [false, true]) {
      const src = `muro 2.0.0
grid X 0 ${length}
grid Y 0 4000
level L1 0 h:2200 slab:200
level L2 2600 h:2200 slab:200
space /L1/s run X1..X2 Y1..Y2 ${device} entry:800
space /L2/s run X1..X2 Y1..Y2
stack s L1..L2 type:stair
space /out outside:1
boundary /L1/s /out${fitted ? "\n  top L2" : ""}
boundary /L2/s /out`;
      const m = parse(src);
      assert.deepEqual(checkDiagnostics(m).filter(d => d.severity === "error"), []);
      const f = derive(m);
      assert.equal(!!f.storeys, fitted);
      const floor = formBodies(f).filter(b => b.kind === "floor" && b.ref === "/L2/s");
      const area = floor.reduce((sum, b) => sum + b.poly.reduce((a, p, i) => {
        const q = b.poly[(i + 1) % b.poly.length]!;
        return a + (p.x * q.y - p.y * q.x) / 2;
      }, 0), 0);
      areas[f.runs[0]!.device + (fitted ? "Fitted" : "Ordinary")] = area;
    }
  }
  // Two end bands of 800 x 4000. Three 1200 lanes leave 400 across the 4400 run.
  const bands = 2 * 800 * 4000;
  const escalator = bands + 400 * 4400;
  assert.deepEqual(areas, {
    rampOrdinary: bands, rampFitted: bands,
    escalatorOrdinary: escalator, escalatorFitted: escalator,
  });
});
