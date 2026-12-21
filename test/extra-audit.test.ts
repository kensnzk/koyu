import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import type { FormBody } from "../src/core/bodies.js";
import { derive, deriveBase } from "../src/core/derive.js";
import { areaM2 } from "../src/core/model.js";
import { parse } from "../src/core/parse.js";
import { horizontal } from "../src/draw/horizontal.js";
import { auditDrawings } from "../src/drawing-audit.js";
import { loadDrawingSet, renderDrawings } from "../src/drawing-file.js";
import { parseFile, parseFileWith } from "../src/file-source.js";
import { auditGeometry } from "../src/geometry-audit.js";
import { windowRevisions } from "./helpers/window-revisions.js";

const report = () => ({errors: [] as string[], warnings: [] as string[], checks: {}});
const fixture = resolve("test/fixtures/drawing-contract");

function inspect(set: ReturnType<typeof loadDrawingSet>, page: string, from: string, to: string) {
  const pages = renderDrawings(set);
  const form = deriveBase(set.model);
  const read = () => {
    const a = report();
    auditDrawings(set.model, form, set.drawings, pages, a);
    return a.errors;
  };
  assert.deepEqual(read(), []);
  const svg = pages.get(page)!;
  assert.ok(svg.includes(from));
  pages.set(page, svg.replace(from, to));
  return read();
}

test("K72 A false printed width fails even when witnesses, outline and group data agree", () => {
  assert.deepEqual(inspect(windowRevisions().original, "T", ">1200</text>", ">1201</text>"),
    ["T printed schedule text for U01"]);
});

test("K73 The audit checks the identity of the second index page without a frame registry", () => {
  const set = loadDrawingSet(join(fixture, "drawings.muro"));
  assert.deepEqual(inspect(set, "I-2", 'data-ref="I-2"', 'data-ref="I-1"'),
    ["I missing or wrong page I-2"]);
});

test("K74 Two relative imports of one unsaved layer retain its absolute path and a single room", t => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "koyu-overlay-")));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  const entry = join(dir, "main.muro"), pending = join(dir, "pending.muro");
  writeFileSync(entry, `muro 2.0.0
grid X 0 4000
grid Y 0 3000
level L1 0 h:2600 slab:200
import ./pending.muro
import ./dir/../pending.muro`);
  const model = parseFileWith(entry, path => path === pending
    ? "space /L1/r X1..X2 Y1..Y2\nspace /out outside:1\nboundary /L1/r /out"
    : undefined);
  assert.deepEqual(model.layers, [entry, pending]);
  const room = model.spaces.get("/L1/r")!;
  assert.deepEqual([room.file, room.line, areaM2(room)], [pending, 1, 12]);
  assert.equal(existsSync(pending), false);
  assert.throws(() => parseFile(entry), /main\.muro:line 5: Cannot read file: \.\/pending\.muro/);
});

test("K75 A 300 by 400 mm slab in a ramp or escalator opening identifies the blocked run", () => {
  for (const device of ["ramp", "escalator"]) {
    const model = parse(`muro 2.0.0
grid X 0 4000
grid Y 0 8000
level L1 0 h:2900 slab:200
level L2 3400 h:2900 slab:200
space /L1/s X1..X2 Y1..Y2 ${device}:N entry:1600
space /L2/s X1..X2 Y1..Y2
boundary /L2/s /L1/s type:stair
space /out outside:1
boundary /L1..L2/s /out`);
    const f = derive(model);
    const read = () => {
      const a = report();
      auditGeometry(model, f, a);
      return a.errors;
    };
    assert.deepEqual(read(), []);
    f.slabs.push({kind:"floor", level:"L2", space:"/L2/s", z0:3200, z1:3400,
      outline:[{x:750,y:1600},{x:1050,y:1600},{x:1050,y:2000},{x:750,y:2000}]});
    assert.deepEqual(read(), ["Floor blocks " + device + " opening /L1/s"]);
  }
});

test("K76 A roof surface allows a hole flush with the perimeter and rejects a 1 mm overrun", () => {
  const rows = ["Y1","Y2","Y3","Y4"].map(y => "  surface " +
    ["X1","X2","X3","X4"].map(x => x + "," + y + ",L1+3400").join(" "));
  const roof = (x: string) => derive(parse(`muro 2.0.0
grid X 0 1000 2000 3000
grid Y 0 1000 2000 3000
level L1 0 h:3000 slab:200
roof /r level:L1 t:180
${rows.join("\n")}
  hole X3,Y2 ${x},Y2 ${x},Y3 X3,Y3`)).roofs![0]!;
  const r = roof("X4");
  assert.deepEqual([r.projectedAreaM2, r.modeledProjectionM2, r.surfaceAreaM2], [8, 8, 8]);
  assert.throws(() => roof("X4+1"), /line 5: \/r: A roof hole extends beyond its outline/);
});

test("K77 MCP explains incomplete and extra probe coordinates and nonboolean drawing checks independently", () => {
  const space = {file: join(fixture, "main.muro"), kind: "space", ref: "/L1/r"};
  const calls = [
    ["geometry", {...space, point: {x: 2000}}],
    ["geometry", {...space, point: {x: 2000, y: 3000, z: 0}}],
    ["drawings", {file: join(fixture, "drawings.muro"), check: 1}],
    ["geometry", {...space, point: {x: 2000, y: 3000}}],
  ];
  const input = calls.map(([name, args], i) => JSON.stringify({
    jsonrpc: "2.0", id: i + 1, method: "tools/call", params: {name, arguments: args},
  })).join("\n");
  const run = spawnSync(process.execPath, ["--import", "tsx", "src/mcp.ts"], {input, encoding: "utf8"});
  assert.equal(run.status, 0, run.stderr);
  const replies = run.stdout.trim().split("\n").map(s => JSON.parse(s));
  assert.deepEqual(replies.map(r => r.id), [1, 2, 3, 4]);
  assert.deepEqual(replies.slice(0, 3).map(({result}) => [result.isError, result.content[0].text]), [
    [true, "point needs finite x and y coordinates in millimetres"],
    [true, "point needs only x and y"],
    [true, "check must be boolean"],
  ]);
  const {items} = JSON.parse(replies[3].result.content[0].text);
  assert.deepEqual(items.map((s: {ref:string, z:number[]}) => [s.ref, s.z]), [["/L1/r", [0, 3170]]]);
});

test("K78 The visible roof polygons meet at the edge of the canopy for either drawing order", () => {
  const model = parse(`muro 2.0.0
grid X 0 4000
grid Y 0 2000
level L1 0 h:3000 slab:200
space /L1/s X1..X2 Y1..Y2
space /out outside:1
boundary /L1/s /out`);
  const form = deriveBase(model);
  function panel(ref: string, w: number, low: number, high: number): FormBody {
    const poly = [{x:0,y:0},{x:w,y:0},{x:w,y:2000},{x:0,y:2000}];
    const top = [low, high, high, low];
    return {of:"roof", ref, level:"L1", poly, cap:poly, top, bottom:top.map(z => z - 100)};
  }
  const canopy = panel("canopy", 1000, 3500, 3500), slope = panel("slope", 4000, 3000, 4000);
  for (const bodies of [[canopy, slope], [slope, canopy]]) {
    const {svg} = horizontal(model, {...form, storeys: {bodies, rooms:[], traces:[], curves:[],
      eaves:[], ridges:[], tolerance:.45}}, "roof", "all", .1, "en");
    const paths = Array.from(svg.matchAll(/<path data-of="roof" data-ref="([^"]+)" d="([^"]+)"/g));
    assert.deepEqual(paths.map(m => m[1]).sort(), ["canopy", "slope"]);
    const points = paths.map(([, ref, d]) => ({
      ref, xy: Array.from(d!.matchAll(/[ML]([\d.-]+) ([\d.-]+)/g), m => [+m[1]!, +m[2]!]),
    }));
    const x0 = Math.min(...points.flatMap(p => p.xy.map(([x]) => x!)));
    const y0 = Math.min(...points.flatMap(p => p.xy.map(([,y]) => y!)));
    for (const {ref, xy} of points) {
      const [left, right] = ref === "canopy" ? [0, 100] : [100, 400];
      assert.deepEqual(xy.map(([x,y]) => [x! - x0, y! - y0]).sort(),
        [[left,0], [left,200], [right,0], [right,200]].sort());
    }
  }
});
