import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { areaSchedule, derive } from "../src/form.js";
import { parse, toCanonical } from "../src/index.js";
import { areaM2, zoneAreaM2 } from "../src/model.js";
import { parseFile } from "../src/parse-file.js";
import { daylightInputs } from "../src/core/light.js";
import { siteReport } from "../src/core/site.js";
import { semanticDiff } from "../src/core/diff.js";
import { checkDiagnostics } from "../src/core/diagnose.js";
import { svgPlan } from "../src/draw/index.js";
import { caught } from "./helpers/schematic.js";

const src = readFileSync(new URL("../conformance/cases/paths/main.muro", import.meta.url), "utf8");

test("an unresolved path retains its diagnostic and cannot produce chord-based room quantities", () => {
  const m = parse(src.replace("2000,-800", "-2000,-800").replace("Y1..Y2\n","Y1..Y2 daylight:1\n"));
  assert.equal(checkDiagnostics(m)[0]?.code,"GEO03");
  assert.match(toCanonical(m),/front/);
  for (const read of [
    () => areaM2(m.spaces.get("/L1/a")!), () => areaM2(m.spaces.get("/L2/b")!),
    () => siteReport(m), () => daylightInputs(m), () => derive(m),
  ]) assert.throws(read,/line 7: .*front/);
});

test("curved floor areas agree across model, form, daylight, site, zone, diff and plan", () => {
  const m = parse(src.replace("space /L1/a", "zone /L1\nspace /L1/a").replace("Y1..Y2\n", "Y1..Y2 daylight:1\n"));
  const canonical = toCanonical(m);
  // 6 x 4 plus the integral of 6 * 2.4t(1-t), for either storey.
  assert.equal(areaM2(m.spaces.get("/L1/a")!), 26.4);
  assert.equal(zoneAreaM2(m, "/L1"), 26.4);
  assert.equal(daylightInputs(m)[0]!.floor, 26.4);
  const report = siteReport(m);
  assert.equal(report.totalFloor, 52.8);
  assert.equal(report.footprint, 26.4);
  assert.equal(report.derivedArea, 26.4);
  assert.deepEqual(areaSchedule(derive(m)).levels.map(l => l.indoorM2), [26.4,26.4,0]);
  assert.match(svgPlan(m, {level:"L1"}), /26\.40 m2/);
  assert.equal(toCanonical(m), canonical);
  const diff = semanticDiff(parse(src), parse(src.replaceAll("-800", "-900")));
  assert.deepEqual(diff.spaces.changed.map(s => s.fields), [0,1].map(() => [
    {field:"area", from:"26.40 m2", to:"26.70 m2"},
  ]));
});

test("the implicit roof quantity includes the shaped slab once across all of its strips", () => {
  const schedule = areaSchedule(derive(parse(src)));
  assert.equal(schedule.implicitRoofSlabs.length, 1);
  const roof = schedule.implicitRoofSlabs[0]!;
  assert.equal(roof.space, "/L2/b");
  assert.equal(roof.level, "L2");
  assert.equal(roof.areaM2.toFixed(2), "26.40");
});

test("site containment follows an outward curve and area containment follows an inward curve", () => {
  const outside = parse(src + "\nzone /site site:1\npolygon /site -100,-100 6100,-100 6100,4100 -100,4100");
  assert.ok(caught(outside).some(f => f.message.includes("/L1/a escapes")));
  const inward = src.replaceAll("-800", "800").replace("Y1..Y2\n",
    "Y1..Y2\n  area X1+100..X2-100 Y1+100..Y1+700 name:Cut\n");
  assert.ok(checkDiagnostics(parse(inward)).some(d => d.code === "SEG02"));
  assert.ok(!checkDiagnostics(parse(inward.replace("Y1+100..Y1+700", "Y1+750..Y1+900"))).some(d => d.code === "SEG02"));
});

test("the archive totals agree on every floor including arc, cubic, shared and internal boundaries", () => {
  const m = parseFile("test/fixtures/riverside-archive/main.muro");
  const form = derive(m);
  assert.equal(areaM2(m.spaces.get("/L3/a")!), 140.70);
  for (const s of form.spaces.filter(s => s.indoor)) {
    assert.equal(areaM2(m.spaces.get(s.path)!), Math.round(s.areaM2! * 100)/100, s.path);
  }
  assert.deepEqual(areaSchedule(form).levels.map(l => l.indoorM2), [1239.91,1020.54,1160.11,1139.84,1135.42,0]);
  const report = siteReport(m);
  assert.equal(report.totalFloor, 5695.82);
  assert.ok(report.footprint > 1239.9 && report.footprint < report.derivedArea);
});

test("a shared arc transfers area between rooms and an exterior bulge cannot enter a detached room", () => {
  const shared = parse(`muro 2.0.0
grid X 0 6000 12000
grid Y 0 6000
level L1 0 h:2600 slab:200
level R 3300 slab:200
space /L1/a room X1..X2 Y1..Y2
space /L1/b room X2..X3 Y1..Y2
boundary /L1/a /L1/b
  line X2,Y1 arc X2+1000,Y1+3000 X2,Y2`);
  const transfer = 25 * Math.asin(3/5) - 12;
  const a = areaM2(shared.spaces.get("/L1/a")!)!;
  const b = areaM2(shared.spaces.get("/L1/b")!)!;
  assert.equal(a, Math.round((36+transfer)*100)/100);
  assert.equal(b, Math.round((36-transfer)*100)/100);
  assert.equal(a+b, 72);
  assert.equal(checkDiagnostics(shared).some(d => d.code === "GEO02"), false);
  const intruding = parse(src + "\nspace /L1/c room X1+2500..X1+3500 Y1-2000..Y1-300");
  assert.ok(checkDiagnostics(intruding).some(d => d.code === "GEO02"));
});
