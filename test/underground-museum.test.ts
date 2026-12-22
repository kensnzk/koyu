import assert from "node:assert/strict";
import { test } from "node:test";
import { derive, formBodies } from "../src/form.js";
import { doorsBetween } from "../src/graph.js";
import { parseFile } from "../src/parse-file.js";

test("the museum has clear gallery passages, a rectangular court, elliptical upper walls and a concentric roof opening", () => {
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
  const mid = (32400 + 40800) / 2;
  const widths = [
    Math.min(...xs("north", "arc")) - Math.max(...xs("book", "westN")),
    Math.min(...xs("entry2", "service")) - Math.max(...xs("north", "spline")),
    Math.min(...ys.filter(y => y > mid)) - Math.max(...ys.filter(y => y < mid)),
  ];
  for (const width of widths) assert.ok(Math.abs(width - 8400) < 0.0001, String(width));
  const piers = form.columns.filter(c => c.level === "B2" && c.y === 25200);
  const west = piers.find(c => c.grid === "X4-500/Y7")!;
  const east = piers.find(c => c.grid === "X8+350/Y7")!;
  assert.equal(west.x + west.w / 2, 0);
  assert.equal(east.x - east.w / 2, 47850);
  assert.ok(!form.columns.some(c => c.level !== "B3" && c.grid === "X6/Y8"));
  const girder = form.beams!.find(b => b.ref === "/north/spine")!;
  assert.deepEqual([girder.z0, girder.z1], [-3500, 0]);
  assert.deepEqual([...new Set(girder.outline.map(p => p.y))].sort((a, b) => a - b), [25200, 47700]);
  const wing = form.foundations!.filter(b => b.ref.startsWith("/wing/"));
  assert.deepEqual(wing.map(b => [b.ref, b.z0, b.z1]), [
    ["/wing/north", -13890, -12640], ["/wing/pit", -13890, -13090], ["/wing/south", -13890, -12640],
  ]);
  const hall = bodies.filter(b => b.ref === "/B2/sculpt" && b.kind === "floor");
  assert.deepEqual(new Set(hall.flatMap(b => b.bottom)), new Set([-12640, -13090]));

  const court = form.storeys!.traces.filter(t => t.ref.includes("/court@"));
  const base = court.filter(t => t.level === "B3");
  assert.equal(base.length, 4);
  const corners = new Set(["4200,-4800", "43800,-4800", "4200,19200", "43800,19200"]);
  assert.deepEqual(new Set(base.flatMap(t => [t.line[0]!, t.line.at(-1)!].map(p => [p.x, p.y].join()))), corners);
  for (const t of base) {
    const x = new Set(t.line.map(p => p.x)), y = new Set(t.line.map(p => p.y));
    assert.ok(x.size === 1 || y.size === 1, t.ref);
  }
  // Normalize the four cubic spans by the semi-axes of the design ellipse.
  const ellipticalRadius = (p: { x: number, y: number }) => Math.hypot((p.x - 24000) / 12600, (p.y - 7200) / 7200) / Math.SQRT2;
  for (const level of ["B2", "B1"]) {
    const ring = court.filter(t => t.level === level);
    assert.equal(ring.length, 4);
    for (const t of ring) assert.ok(t.line.every(p => Math.abs(ellipticalRadius(p) - 1) < 0.0003), t.ref);
  }
  for (const side of ["north", "south", "east", "west"]) {
    const rim = bodies.filter(b => b.ref === "/roof/" + side).flatMap(b => b.poly);
    // The roof mesh clips the curve into chords. Check the nearest edge of each roof.
    assert.ok(Math.abs(Math.min(...rim.map(ellipticalRadius)) - 0.96) < 0.0003, side);
  }
  const slits = form.openings.filter(o => o.asset === "W5");
  assert.equal(slits.length, 4);
  for (const o of slits) {
    assert.deepEqual([o.level, o.w, o.z0, o.z1], ["B2", 9600, -9600, -9060]);
    assert.ok(Math.abs(ellipticalRadius({ x: o.cx, y: o.cy }) - 1) < 0.0003);
  }
  const windows = form.openings.filter(o => o.asset === "W1");
  assert.deepEqual(windows.map(o => [o.name, Math.round(o.cx), o.cy, o.w, o.z0, o.z1]), [
    ["N31", 14100, 19200, 4200, -17550, -14200], ["N32", 33900, 19200, 4200, -17550, -14200],
  ]);
  const plan = form.plans.find(p => p.level === "B3")!;
  for (const o of windows) {
    const paths = plan.replacements!.find(r => r.ref === o.ref)!.paths;
    for (const [id, lo, hi] of [["paneA", 19184, 19192], ["paneB", 19208, 19216]] as const) {
      const points = paths.find(p => p.id === id)!.points;
      assert.deepEqual([...new Set(points.map(p => p.y))].sort((a,b) => a-b), [lo, hi]);
    }
    const detail = form.detailInstances!.find(d => d.ref === o.ref)!;
    const section = (id: string) => {
      const part = detail.shapes.find(s => s.view === "section" && s.id === id);
      assert.ok(part?.kind === "part");
      return [part.start, ...part.segments.map(s => s.end)];
    };
    assert.equal(Math.max(...section("setting").map(p => p.y)), section("paneA")[0]!.y);
    assert.deepEqual(section("drip").slice(1, 3), [{x:-62, y:409}, {x:-195, y:394}]);
    assert.equal(section("nose")[0]!.y - section("channel")[3]!.y, 8);
  }
});
