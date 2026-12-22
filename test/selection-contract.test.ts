import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { derive } from "../src/core/derive.js";
import { parse } from "../src/core/parse.js";
import { sectionForm } from "../src/core/section.js";

test("D31 importing one part reads only dimensions used by that part", () => {
  const source = readFileSync(new URL("../conformance/cases/shared-joint-length/main.muro", import.meta.url), "utf8")
    .replace("use finish Base thickness\n  section part Facing stone 0,-finish host.tread,-finish host.tread,0 0,0",
      "use facing Base Trim");
  const facing = (input: string) => derive(parse(input)).joints!.find(j => j.label === "tread")!.shapes;
  const expected = [{
    view: "section", kind: "part", id: "facing", material: "stone", start: { x: 0, y: 0 },
    segments: [{ x: 20, y: 0 }, { x: 20, y: 90 }, { x: 0, y: 90 }].map(end => ({ kind: "line", end })),
  }];
  assert.deepEqual(facing(source), expected);
  // Extra belongs only to the wall. The stair has no host.t.
  const extra = "  section part Extra steel host.t,0 host.t+10,0 host.t+10,25 host.t,25\n";
  assert.deepEqual(facing(source.replace("detail Tread joint", extra + "detail Tread joint")), expected);
});

test("D32 only crossings inside the attached span count towards section ambiguity", () => {
  const source = `muro 2.0.0
grid X 0 6000
grid Y 0 6000
level L1 0 h:2900 slab:200
path /west X1,Y1 arc X1-1000,Y1+3000 X1,Y2
detail Joint joint
  section part Plate steel 0,50 10,50 10,200 0,200
space /L1/hall room X1..X2 Y1..Y2
space /out outside:1
boundary /L1/hall /out edge:W t:200
  line /west
  attach trim Joint at:0.25 span:400 scope:section
boundary /L1/hall /out edge:E
boundary /L1/hall /out edge:N
boundary /L1/hall /out edge:S`;
  const cut = { axis: "X", at: -740, look: "E" } as const;
  const both = derive(parse(source.replace("at:0.25 span:400", "at:0.5 span:6000")));
  assert.throws(() => sectionForm(both, cut), /Ambiguous section/);
  // The arc has centre (4000, 3000) mm and radius 5000 mm.
  // The lower crossing lies within 200 mm along the arc of its quarter point.
  const hits = sectionForm(derive(parse(source)), cut).replacements!;
  assert.deepEqual(hits.map(hit => [hit.detail, hit.paths.map(p => p.id)]), [["Joint", ["Plate"]]]);
  // The upper crossing is above y = 3000. The selected lower crossing is below it.
  assert.ok(Math.abs(hits[0]!.centre) < 3000);
});
