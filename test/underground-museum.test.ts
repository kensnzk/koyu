import assert from "node:assert/strict";
import { test } from "node:test";
import { derive, formBodies } from "../src/form.js";
import { doorsBetween } from "../src/graph.js";
import { parseFile } from "../src/parse-file.js";

test("the museum has three clear gallery passages and three W1 openings in the curved court wall", () => {
  const model = parseFile("examples/underground-museum/main.muro");
  const form = derive(model);
  for (const space of form.spaces.filter(s => s.type === "gallery")) {
    assert.equal(doorsBetween(model, "/B1/entry", space.path)?.doors, 0, space.path);
  }
  assert.deepEqual(doorsBetween(model, "/B2/arc", "/B2/spline")?.path,
    ["/B2/arc", "/B2/cross", "/B2/spline"]);

  const bodies = formBodies(form);
  const wall = (a: string, b: string) => bodies
    .filter(p => p.kind === "wall" && p.ref.startsWith(`/B2/${a}|/B2/${b}@`))
    .flatMap(p => p.poly);
  const xs = (a: string, b: string) => wall(a, b).map(p => p.x);
  const ys = wall("arc", "spline").map(p => p.y);
  const mid = (19500 + 24300) / 2;
  const widths = [
    Math.min(...xs("north", "arc")) - Math.max(...xs("book", "westN")),
    Math.min(...xs("entry2", "service")) - Math.max(...xs("north", "spline")),
    Math.min(...ys.filter(y => y > mid)) - Math.max(...ys.filter(y => y < mid)),
  ];
  for (const width of widths) assert.ok(Math.abs(width - 4800) < 0.0001, String(width));
  const piers = form.columns.filter(c => c.level === "B2" && c.y === 14400);
  const west = piers.find(c => c.grid === "X4-500/Y7")!;
  const east = piers.find(c => c.grid === "X8+350/Y7")!;
  assert.equal(west.x + west.w / 2, 0);
  assert.equal(east.x - east.w / 2, 33450);
  assert.ok(!form.columns.some(c => c.level !== "B3" && c.grid === "X6/Y8"));
  const girder = form.beams!.find(b => b.ref === "/north/spine")!;
  assert.deepEqual([girder.z0, girder.z1], [-2450, 0]);
  assert.deepEqual([...new Set(girder.outline.map(p => p.y))].sort((a, b) => a - b), [14400, 29100]);
  const wing = form.foundations!.filter(b => b.ref.startsWith("/wing/"));
  assert.deepEqual(wing.map(b => [b.ref, b.z0, b.z1]), [
    ["/wing/north", -10290, -9040], ["/wing/pit", -10290, -9490], ["/wing/south", -10290, -9040],
  ]);
  const hall = bodies.filter(b => b.ref === "/B2/sculpt" && b.kind === "floor");
  assert.deepEqual(new Set(hall.flatMap(b => b.bottom)), new Set([-9040, -9490]));

  assert.deepEqual(form.openings.filter(o => o.asset === "W1").map(o => [o.name, o.w, o.z0, o.z1]), [
    ["N21", 3000, -7620, -6170], ["N22", 3000, -7620, -6170], ["N23", 3000, -7620, -6170],
  ]);
});
