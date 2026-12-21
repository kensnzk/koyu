import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { arc } from "../src/core/chain.js";
import { derive, deriveBase } from "../src/core/derive.js";
import { partConflicts, resolveDetail, strokeExtent } from "../src/core/detail.js";
import { checkDiagnostics } from "../src/core/diagnose.js";
import { renderDiff, semanticDiff } from "../src/core/diff.js";
import { jointModel } from "../src/core/joints.js";
import { SourceError, toCanonical } from "../src/core/model.js";
import { parse, parseFiles } from "../src/core/parse.js";
import { applyPlanDetails, facePoint, openingRun, projectStroke, replacementHost, wallPanelClass } from "../src/core/placements.js";
import { readAttachment } from "../src/core/row-fields.js";
import { sectionForm, type SectionSpec } from "../src/core/section.js";

const near = (actual: number, expected: number) =>
  assert.ok(Math.abs(actual - expected) < 1e-7, `${actual} vs ${expected} mm`);
const mark = { view: "section", kind: "line", material: "steel", id: "Edge" } as const;

test("D03 D05 major and minor arcs distinguish internal minima from the chord", () => {
  // Both arcs have centre (17,21), radius 500 and a chord 400 above the centre.
  const start = { x: -283, y: 421 }, end = { x: 317, y: 421 };
  for (const major of [true, false]) {
    const via = { x: 17, y: major ? -479 : 521 };
    const path = { ...mark, start, segments: [arc(start, via, end, 1)] };
    assert.deepEqual(strokeExtent(path, "x"), major ? [-483, 517] : [-283, 317]);
    assert.deepEqual(strokeExtent(path, "y"), major ? [-479, 421] : [421, 521]);
    const { points } = projectStroke(path, p => p);
    assert.deepEqual(points[0], start);
    near(points.at(-1)!.x, end.x);
    near(points.at(-1)!.y, end.y);
    // Every projected chord follows the selected arc, with at most 0.05 mm sagitta.
    let angle = 0;
    for (let i = 1; i < points.length; ++i) {
      const a = points[i - 1]!, b = points[i]!;
      near(Math.hypot(b.x - 17, b.y - 21), 500);
      const mid = Math.hypot((a.x + b.x) / 2 - 17, (a.y + b.y) / 2 - 21);
      assert.ok(mid >= 499.95);
      const turn = Math.atan2((a.x - 17) * (b.y - 21) - (b.x - 17) * (a.y - 21),
        (a.x - 17) * (b.x - 17) + (a.y - 21) * (b.y - 21));
      assert.ok(major ? turn > 0 : turn < 0);
      angle += turn;
    }
    near(angle, (major ? 2 * Math.PI : 0) - 2 * Math.asin(3 / 5));
  }
});

test("D03 D05 both extrema and the projected chords of a cubic agree with its polynomial", () => {
  // x = 60kt, y = 30kt(1-t)(1-2t). Extrema at (3 ± sqrt(3))/6.
  for (const k of [1, 10]) {
    const path = { ...mark, start: { x: 0, y: 0 }, segments: [{
      kind: "cubic" as const, c1: { x: 20*k, y: 10*k }, c2: { x: 40*k, y: -10*k }, end: { x: 60*k, y: 0 },
    }] };
    const [min, max] = strokeExtent(path, "y");
    near(min, -5 * k / Math.sqrt(3));
    near(max, 5 * k / Math.sqrt(3));
    const { points } = projectStroke(path, p => ({ x: 101 + p.x, y: p.y - 20 }));
    const height = (x: number) => {
      const t = (x - 101) / (60*k);
      return 30*k*t*(1-t)*(1-2*t) - 20;
    };
    assert.deepEqual(points[0], { x: 101, y: -20 });
    assert.deepEqual(points.at(-1), { x: 101 + 60*k, y: -20 });
    for (let i = 1; i < points.length; ++i) {
      const a = points[i-1]!, b = points[i]!;
      assert.ok(a.x < b.x);
      near(b.y, height(b.x));
      // A chord through the inflection can have zero midpoint error.
      // The largest gap is where the polynomial has the chord's slope.
      const slope=(b.y-a.y)/(b.x-a.x);
      const delta=Math.sqrt((1+4*slope)/12);
      for (const t of [0.5-delta,0.5+delta]) {
        const x=101+60*k*t;
        if(x>a.x && x<b.x) assert.ok(Math.abs(a.y+(x-a.x)*slope-height(x))<0.05);
      }
    }
  }
});

const room = `muro 2.0.0
grid X 0 3000 6000
grid Y 0 4500
level L1 100 h:3000 slab:200
level R 4100 slab:200
space /out outside:1
space /L1/r room X1..X3 Y1..Y2
`;
const walls = `boundary /L1/r /out edge:N
boundary /L1/r /out edge:W
boundary /L1/r /out edge:E
boundary /L1/r /out edge:S
`;
const read = (source: string) => parseFiles({ "main.muro": source }, "main.muro");
const example = (name: string) => readFileSync("conformance/cases/" + name + "/main.muro", "utf8");
const bay = example("detail-hosts");
const location = (source: string, match: string) => {
  const lines = source.split("\n").flatMap((line, i) => line.includes(match) ? [i + 1] : []);
  assert.equal(lines.length, 1, match);
  return { file: "main.muro", line: lines[0]! };
};

test("G07 G08 the door reports both penetrations at its own line in floor then ceiling order", () => {
  const source = room + "  floor X1,L1 X2,L1 X3,L1+301\n  ceiling X1,L1+2020 X3,L1+2020\n" +
    walls + "  door w:1000 h:2100 name:Entry";
  const diagnostics = checkDiagnostics(read(source));
  assert.deepEqual(diagnostics.map(({message, ...fields}) => fields), Array(2).fill({
    ...location(source, "door "), path: ["/L1/r", "/out"], severity: "error", code: "OPN13",
  }));
  // The right jamb is 500 mm up a 301/3000 slope. The head exceeds the underside by 2100 - 2020.
  assert.match(diagnostics[0]!.message, /floor of \/L1\/r by 50\.167 mm/);
  assert.match(diagnostics[1]!.message, /ceiling of \/L1\/r by 80 mm/);
  assert.deepEqual(checkDiagnostics(read(source.replace("h:2100", "h:1969 sill:51"))), []);
});

test("D06 D07 D34 the reported coordinates, layer and placement identify each conflicting host", () => {
  assert.deepEqual(checkDiagnostics(read(bay)), []);
  for (const [source, instruction, expected] of [
    [bay.replace("Q -80,host.half", "Q -80,host.half+5"), "match wall.faces", (half: number) =>
      `(-80,${-half}) and (-80,${half+5}) span ${2*half+5} mm`],
    [bay.replace("A -host.half", "A -host.half+1"), "replace A B", (half: number) =>
      `Section seam (${1-half},610) to (${half},610)`],
    [bay.replace("H.y+90", "H.y+2200"), "replace A B", () =>
      "Seams 610..4300 must enclose opening 740..2100 within wall 0..3000 mm"],
    [bay.replace("0,2100", "0,4400"), "", () => "Detail Bay"],
  ] as const) {
    const diagnostics = checkDiagnostics(read(source));
    assert.equal(diagnostics.length, 2);
    for (const [i, name, half] of [[0, "One", 150], [1, "Two", 110]] as const) {
      const { message, ...fields } = diagnostics[i]!;
      assert.deepEqual(fields, { code: instruction ? "OPN12" : "OPN11", severity: "error",
        path: ["/L1/a", "/out"], ...location(source, "name:" + name) });
      if (instruction) assert.ok(message.includes(`(main.muro, line ${location(source, instruction).line}) at ${name}`));
      assert.ok(message.includes(expected(half)), message);
    }
  }
  const exterior = example("contract-detail-projections").replace("outside:1", "outside:1 detail:Bay");
  assert.deepEqual(checkDiagnostics(read(exterior)).map(({message, ...fields}) => fields), [
    { code: "HGT06", severity: "error", ...location(exterior, "outside:1"), path: ["/out"] },
  ]);
});

test("D20 D21 D28 floor decisions retain the placement and imported binding in both conflict orders", () => {
  const foot = `detail Foot joint
  bind floor 125
  section part Base concrete -50,0 50,0 50,500 -50,500`;
  const source = room + '  area X1..X2 Y1..Y2 name:bay\nimport "joint.muro"\n' + walls;
  const compose = (rows: string) => parseFiles({ "main.muro": source + rows, "joint.muro": foot }, "main.muro");
  const whole = "  attach Q Foot at:0.25", patch = "  attach B Foot at:0.25 area:bay";
  const m = compose(whole);
  const before = toCanonical(m);
  assert.deepEqual(jointModel(m).spaces.get("/L1/r")!.jointFloor,
    { z: 225, name: "Q", ...location(source + whole, "attach Q") });
  const j = derive(m).joints![0]!;
  assert.deepEqual([j.values.floor, j.values.floorBase, j.datum, j.station], [125, -200, 100, 1500]);
  assert.equal(toCanonical(m), before);
  assert.equal(m.spaces.get("/L1/r")!.jointFloor, undefined);
  for (const [a, b, first, second] of [[whole, patch, "Q", "B"], [patch, whole, "B", "Q"]] as const) {
    const rows = a + "\n" + b;
    const origin = (name: string) =>
      `joint.muro:line 2 via ${name} at main.muro:line ${location(source + rows, "attach " + name).line}`;
    assert.throws(() => jointModel(compose(rows)), (e: unknown) => {
      assert.ok(e instanceof SourceError);
      assert.equal(e.file, "main.muro");
      assert.equal(e.line, location(source + rows, "attach " + second).line);
      assert.ok(e.raw.includes(origin(second) + " and " + origin(first)), e.raw);
      return true;
    });
  }
});

test("K03 G11 a named upper station retains its source and both offset faces follow its tangent", () => {
  const source = room + "path /crown X1,Y1 cubic 2000,-800 4000,-800 X3,Y1\n" +
    walls + "  line X1,Y1 X3,Y1 z:L1\n  line /crown z:R";
  const a = read(source), b = read(source.replace("/crown z:R", "X1,Y1 X3,Y1 z:R"));
  const base = ["L1", "X1,Y1", "X3,Y1"], upper = ["R", "X1,Y1", "X3,Y1"];
  const curved = [base, [...upper, "/crown"]], flat = [base, upper];
  assert.equal(a.boundaries.at(-1)!.stations![0]!.line, location(source, "line X1,Y1").line);
  assert.equal(a.boundaries.at(-1)!.stations![1]!.line, location(source, "line /crown").line);
  for (const [m, n, from, to] of [[a, b, curved, flat], [b, a, flat, curved]] as const) {
    const walls = JSON.parse(toCanonical(m)).boundaries;
    assert.deepEqual(walls.find((item: {edge: string}) => item.edge === "S").stations, from);
    assert.deepEqual(semanticDiff(m, n).boundaries, { added: [], removed: [], changed: [{
      between: ["/L1/r", "/out"], edge: "S",
      fields: [{ field: "stations", from: JSON.stringify(from), to: JSON.stringify(to) }],
    }] });
  }
  // The normal rotates from (0,1) to (2,5)/sqrt(29). Interpolate the offset positions.
  const t = derive(a).storeys!.traces.find(t => t.rows)!;
  for (const h of [100, 1100, 4100]) for (const side of [-50, 50]) {
    const f = (h - 100) / 4000;
    const p = facePoint(t, 0, h, side);
    near(p.x, side * f * 2 / Math.sqrt(29));
    near(p.y, side * (1 - f + f * 5 / Math.sqrt(29)));
  }
});

test("D20 D22 an off-centre attachment reads the ceiling on both faces of the board", () => {
  const source = room + `  ceiling X1,L1+2300 X3,L1+3000
detail Edge joint
  section line Tip concrete 0,0 20,20
` + walls + `  line X1,Y1 X3,Y1 z:L1
  line X1,Y1+300 X3,Y1+300 z:L1+1500
  line X1,Y1+800 X3,Y1+800 z:R
  attach Z Edge at:0.25`;
  // The wall moves only in Y. Both planes rise 700 mm over 6000 along X.
  for (const fraction of [0.001, 0.25, 0.999]) {
    const { station, values } = derive(parse(source.replace("at:0.25","at:"+fraction))).joints![0]!;
    near(station, 6000*fraction);
    near(values.ceiling!, 2300 + 700*fraction);
    near(values.ceilingTop!, 2330 + 700*fraction);
  }
});

test("D05 a material collision names the two parts in the affected view only", () => {
  const box = (id: string, x: number, view: "plan" | "section") => ({
    ...mark, view, kind: "part" as const, id, start: { x, y: 0 },
    segments: [{ x: x + 10, y: 0 }, { x: x + 10, y: 20 }, { x, y: 20 }]
      .map(end => ({ kind: "line" as const, end })),
  });
  const conflicts = (x: number) => partConflicts({ name: "Joint", points: [], shapes: [
    box("Seal", 0, "plan"), box("Base", 0, "section"), box("Cap", x, "section"),
  ] });
  assert.deepEqual(conflicts(10), []);
  assert.deepEqual(conflicts(9), ["Intersecting parts Cap and Base in section"]);
});

test("K02 column order changes rank in both directions and selects the first column at X2", () => {
  const a = read(room + walls + "column 900 L1 x:X2\ncolumn 500 L1");
  const b = read(room + walls + "column 500 L1\ncolumn 900 L1 x:X2");
  const narrow = { size: 500, levels: ["L1"] }, wide = { size: 900, levels: ["L1"], x: ["X2"] };
  const column = (path: string, from: string, to: string) => ({ path, fields: [{ field: "rank", from, to }] });
  for (const [m, n, columns, first, second] of [
    [a, b, [wide, narrow], "900 square L1 x:X2", "500 square L1"],
    [b, a, [narrow, wide], "500 square L1", "900 square L1 x:X2"],
  ] as const) {
    assert.deepEqual(JSON.parse(toCanonical(m)).columns, columns);
    assert.deepEqual(semanticDiff(m, n).columns, { added: [], removed: [],
      changed: [column(first, "1", "2"), column(second, "2", "1")] });
    assert.deepEqual(derive(m).columns.filter(c => c.x === 3000).map(c => c.w),
      [columns[0].size, columns[0].size]);
  }
});

test("K21 D09 invalid boundary and opening type values identify the supplied and required values", () => {
  function rejects(source: string, match: string, expected: RegExp) {
    assert.throws(() => read(source), (error: unknown) => {
      assert.ok(error instanceof SourceError);
      assert.deepEqual({ line: error.line, file: error.file }, location(source, match));
      assert.match(error.raw, expected);
      return true;
    });
  }
  rejects(room + walls.trimEnd() + " type:curtain", "type:curtain", /wall.*open.*stair.*shaft.*void.*curtain/);
  const typed = bay.replace("boundary /", "asset W window w:1500 h:1360 sill:740 detail:Bay\nboundary /")
    .replaceAll("window detail:Bay", "window W");
  assert.deepEqual(checkDiagnostics(read(typed)), []);
  for (const [from, to, error] of [
    ["w:1500", "w:1499", /W.*w:1499.*Bay.*w:1500/],
    ["h:1360", "h:1361", /W.*h:1361.*Bay.*h:1360/],
    ["sill:740", "sill:741", /W.*sill:741.*Bay.*sill:740/],
  ] as const) rejects(typed.replace(from, to), "asset W", error);
});

test("D11 a south door swings around the east jamb in both directions", () => {
  for (const [swing, y] of [["a", 1000], ["b", -1000]] as const) {
    const form = derive(read(room + walls + "  door w:1000 h:2100 swing:" + swing + " hinge:E"));
    const ref = "/L1/r|/out@2/0";
    assert.deepEqual(form.plans[0]!.entities.filter(e => e.class === "swing"), [{
      class: "swing", of: "opening", ref,
      lines: [{ x1: 3500, y1: 0, x2: 3500, y2: y }],
      arc: { cx: 3500, cy: 0, r: 1000, from: { x: 3500, y }, to: { x: 2500, y: 0 }, ccw: y > 0 },
    }]);
    assert.deepEqual(openingRun(form, form.openings[0]!), {
      level: "L1", len: 6000, line: [{ x: 0, y: 0 }, { x: 6000, y: 0 }], distances: [0, 6000],
      normals: [{ x: 0, y: 1 }, { x: 0, y: 1 }], drift: { x: 0, y: 0 }, datum: 0, ref: "", k: 0,
      openings: [{ ref, from: 2500, to: 3500, points: [] }],
    });
  }
});

type Point = { x: number; y: number };
function rectangle(x1: number, y1: number, x2: number, y2: number) {
  return [{ x: x1, y: y1 }, { x: x2, y: y1 }, { x: x2, y: y2 }, { x: x1, y: y2 }];
}

// Check the whole perimeter without choosing a sampling density or a starting corner.
function checkRectangle(points: Point[], x1: number, y1: number, x2: number, y2: number) {
  let twiceArea = 0, perimeter = 0;
  for (const [i, a] of points.entries()) {
    const b = points[(i+1) % points.length]!;
    assert.ok(a.x >= x1 - 1e-7 && a.x <= x2 + 1e-7 && a.y >= y1 - 1e-7 && a.y <= y2 + 1e-7);
    assert.ok(Math.min(Math.abs(a.x-x1), Math.abs(a.x-x2), Math.abs(a.y-y1), Math.abs(a.y-y2)) < 1e-7);
    twiceArea += a.x*b.y - a.y*b.x;
    perimeter += Math.hypot(a.x-b.x, a.y-b.y);
  }
  near(Math.abs(twiceArea) / 2, (x2-x1)*(y2-y1));
  near(perimeter, 2*(x2-x1 + y2-y1));
}

test("D14 D15 D16 D17 opening scope selects seams and the projected parts close the plan cut", () => {
  const source = example("coordinated-parts").replace("  section point C",
    "  section part Next base -100,2400 100,2400 100,3160 -100,3160\n" +
    "  section replace wall Upper.p4 Upper.p3 Next.p4 Next.p3\n  section point C");
  const boundaryRef = "/L1/a|/out@3", ref = boundaryRef + "/0";
  for (const scope of ["both", "opening"]) {
    const m = read(source.replace("scope:both", "scope:" + scope));
    const decl = m.details!.get("Bay")!;
    assert.deepEqual([decl.path, decl.line, decl.file, decl.needsHost], ["Bay", 8, "main.muro", true]);
    const wall = JSON.parse(toCanonical(m)).boundaries.find((b: {edge: string}) => b.edge === "S");
    assert.deepEqual(wall.openings, [{
      kind: "window", detail: "Bay", w: 1200, h: 1400, at: 0.5, scope, insert: "left",
    }]);
    const local = resolveDetail(decl, { thickness: 200, scope: scope === "opening" ? "opening" : "both", ceiling: 2970 });
    const y = scope === "both" ? 3160 : 2400;
    assert.deepEqual(local.planSeams, [{ x: -200, y: -100 }, { x: -200, y: 100 }, { x: 1400, y: -100 }, { x: 1400, y: 100 }]);
    assert.deepEqual(local.replace, [{ x: -100, y: 0 }, { x: 100, y: 0 }, { x: -100, y }, { x: 100, y }]);
    const f = derive(m), d = f.detailInstances![0]!, plan = f.plans[0]!;
    const sourceRef = "main.muro:line " + location(source, "window detail:").line;
    assert.equal(d.source, sourceRef);
    const owner = ref + " at " + sourceRef;
    assert.equal(replacementHost(f, d).owner, owner);
    const invalid: [typeof f, string][] = [
      [{ ...f, openings: [] }, "unique opening"],
      [{ ...f, openings: [...f.openings,...f.openings] }, "unique opening"],
      [{ ...f, storeys: { ...f.storeys!, traces: [] } }, "unique fitted opening interval"],
    ];
    for (const [bad, reason] of invalid) {
      assert.throws(() => replacementHost(bad, d), (error: unknown) =>
        error instanceof Error && error.message.includes(owner) && error.message.includes(reason));
    }
    assert.deepEqual(d.targets, { plan: true, section: true });
    assert.equal(d.planOrigin, 0);
    assert.deepEqual(d.planSeams, local.planSeams);
    assert.deepEqual(d.replace, local.replace);
    assert.deepEqual(d.points, [
      { id: "L", view: "plan", at: { x: 0, y: 0 } }, { id: "R", view: "plan", at: { x: 1200, y: 0 } },
      { id: "S", view: "section", at: { x: 0, y: 700 } }, { id: "H", view: "section", at: { x: 0, y: 2100 } },
      ...(scope === "both" ? [{ id: "C", view: "section", at: { x: 100, y: 2970 } }] : []),
    ]);
    const {paths, ...placement} = plan.replacements![0]!;
    assert.deepEqual(placement, { ref, detail: "Bay", boundaryRef, fullPaths: true, clip: [rectangle(2200,-100,3800,100)] });
    const parts = [
      ["Glass", "glass", 2400, 0, 3600, 8], ["Left", "base", 2200, -100, 2382, 100],
      ["Right", "base", 3618, -100, 3800, 100], ["Outer", "finish", 2200, -140, 2382, -100],
    ] as const;
    assert.equal(paths.length, parts.length);
    for (const [id, material, x1, y1, x2, y2] of parts) {
      const p = paths.find(q => q.id === id)!;
      assert.equal(p.material, material);
      assert.equal(p.kind, "part");
      assert.deepEqual(p.points[0], p.points.at(-1));
      checkRectangle(p.points, x1, y1, x2, y2);
    }
    // The south wall continues 50 mm past each end at the outside corner.
    const pieces = plan.entities.filter(e => e.class === "cut" && e.ref === boundaryRef)
      .map(e => e.polygon!).sort((a,b) => a[0]!.x-b[0]!.x);
    assert.equal(pieces.length, 2);
    checkRectangle(pieces[0]!, -50, -100, 2200, 100);
    checkRectangle(pieces[1]!, 3800, -100, 6050, 100);
  }
});

test("D19 D20 D21 D22 D23 D24 D25 jointly placed details distinguish hosts, datums and decision sources", () => {
  const source = readFileSync("test/fixtures/joints.muro", "utf8");
  const m = read(source), f = derive(m);
  assert.equal(m.details!.get("Foot")!.needsHost, true);
  const south = "/L1/room|/out@3", north = "/L1/room|/out@1";
  const pos = (word: string) => "main.muro:line " + location(source, word).line;
  const top = jointModel(m).boundaries.find(b => b.edge === "S")!.limits!.top!;
  assert.equal(top.line, location(source, "bind top ").line);
  for (const [label, name, boundaryRef, y, inward, span] of [
    ["foot", "Foot", south, 0, 1, 1200], ["beam", "Beam", north, 5000, -1, 1],
    ["eave", "Eave", south, 0, 1, 1200], ["return", "Corner", south, 0, 1, 1],
  ] as const) {
    const j = f.joints!.find(q => q.label === label);
    assert.ok(j, label);
    assert.deepEqual([j.name, j.ref, j.boundaryRef, j.room, j.source, j.level, j.datum, j.span, j.scope],
      [name, boundaryRef + "#" + label, boundaryRef, "/L1/room", pos("attach " + label + " "), "L1", 0, span,
        label === "return" ? "plan" : "both"]);
    const station = label === "return" ? 0 : 3000;
    assert.equal(j.station, station);
    assert.deepEqual(j.origin, { x: station, y });
    near(j.inward.x, 0);
    near(j.inward.y, inward);
    assert.deepEqual(j.tangent, { x: 1, y: 0 });
    assert.deepEqual(j.hosts, {
      wall: { of: "boundary", ref: boundaryRef },
      floor: { of: "slab", kind: "floor", ref: "/L1/room" },
      ceiling: { of: "slab", kind: "ceiling", ref: "/L1/room" },
      ...(label === "beam" ? { member: { of: "beam", ref: "/beam" } } : {}),
      ...(label === "eave" ? { roof: { of: "roof", ref: "/roof" } } : {}),
      ...(label === "return" ? { return: { of: "boundary", ref: "/L1/room|/out@2" } } : {}),
    });
    assert.deepEqual(j.sources, label === "foot" ? { t: pos("bind t "), floor: pos("bind floor ") }
      : label === "eave" ? { roof: pos("bind roof "), roofT: pos("bind roofT ") } : {});
    assert.deepEqual(j.values, {
      bottom: 0, slab: 200, ceiling: 2850, ceilingTop: 2880,
      ...(label === "beam"
        ? { t: 100, half: 50, top: 3400, floor: 0, floorBase: -200,
          memberWidth: 6000, memberDepth: 400, memberTop: 2700, memberBase: 2200 }
        : { t: 220, half: 110, top: 3950, floor: -120, floorBase: -320 }),
      ...(label === "eave" ? { roof: 3600, roofBase: 3400, roofT: 200, eave: -500 } : {}),
      ...(label === "return" ? { returnT: 160 } : {}),
    });
  }
  const { paths, ...replacement } = f.plans[0]!.replacements!.find(r => r.detail === "Foot")!;
  assert.deepEqual(replacement, {
    ref: south + "#foot", detail: "Foot", boundaryRef: south, clip: [rectangle(2600,-110,3400,110)], fullPaths: true, joint: true,
  });
  assert.deepEqual(paths.map(p => [p.kind, p.id, p.material]), [["part", "Core", "concrete"]]);
  checkRectangle(paths[0]!.points, 2600, -110, 3400, 110);
});

test("D19 D20 a joint clips only the selected wall and mirrors its insert at fixed absolute heights", () => {
  const f = derive(read(room + `detail Mark joint
  bind bottom 120
  bind top 3700
  section part Finish steel -50,400 50,400 50,600 -50,600
  section replace wall Finish.p1 Finish.p3
` + walls + "  attach Q Mark at:0.25 span:500"));
  const boundaryRef = "/L1/r|/out@2";
  for (const [look, across] of [["E", -1], ["W", 1]] as const) {
    const s = sectionForm(f, {axis:"X", at:1500, look});
    assert.equal(s.replacements!.length, 1);
    const { paths, projected, ...r } = s.replacements![0]!;
    assert.deepEqual(r, { ref: boundaryRef+"#Q", detail: "Mark", boundaryRef, centre: 0, across, floor: 100,
      clip: { left: -50, right: 50, bottom: 500, top: 700 }, fullPaths: true, joint: true });
    assert.equal(paths.length, 1);
    assert.deepEqual(projected!.map(p => [p.id,p.kind,p.material]), [["Finish","part","steel"]]);
    const points = projected![0]!.points;
    assert.deepEqual(points[0], { x: -50 * across, y: 500 });
    checkRectangle(points, -50, 500, 50, 700);
    const cuts = (edge: string) => s.entities.filter(e => e.ref === edge && e.class === "cut")
      .map(e => e.polygon.map(p => ({ x: p.u, y: p.z }))).sort((a,b) => a[0]!.y-b[0]!.y);
    const south = cuts(boundaryRef), north = cuts("/L1/r|/out@1");
    assert.equal(south.length, 2);
    checkRectangle(south[0]!, -50, 220, 50, 500);
    checkRectangle(south[1]!, -50, 700, 50, 3800);
    assert.equal(north.length, 1);
    checkRectangle(north[0]!, 4500*across-50, 100, 4500*across+50, 4100);
  }
});

test("G20 G21 D21 a lowered floor reports the named area, reference rooms and excess at the floor line", () => {
  const source = room.replace("level L1", "level L0 -3900 h:3000 slab:200\nlevel L1") +
    "  area X1..X2 Y1..Y2 name:bay floor-z:L1-1000\n" + walls +
    "space /L0/room room X1..X3 Y1..Y2\nboundary /L0/room /out";
  // The board ends at -900. The upper slab starts at 100 - 1000 - 200.
  const diagnostics = checkDiagnostics(read(source));
  assert.equal(diagnostics.length, 1);
  const { message, ...fields } = diagnostics[0]!;
  assert.deepEqual(fields, { code: "HGT01", severity: "error", path: ["/L0/room", "/L1/r"],
    ...location(source, "name:bay") });
  assert.match(message, /\/L0\/room.*\/L1\/r \(bay\).*200 mm/);
  assert.deepEqual(checkDiagnostics(read(source.replace("L1-1000", "L1-800"))), []);
});

test("D21 D22 D28 a joint conflicts with the existing floor profile, patch or ceiling at the competing source", () => {
  for (const [key, original, declaration] of [
    ["floor", "  floor X1,L1 X3,L1+200\n", "floor X1,"],
    ["floor", "  area X1..X2 Y1..Y2 name:front floor-z:L1+20\n", "name:front"],
    ["ceiling", "", "h:2600"],
  ]) {
    const host = key === "floor" ? room : room.replace("room X1..X3 Y1..Y2", "room X1..X3 Y1..Y2 h:2600");
    const source = host + original + "detail Trim joint\n  section line D paint 0,0 10,10\n  bind " +
      (key === "floor" ? "floor 100" : "ceiling 2100") + "\n" + walls + "  attach High Trim";
    const result = checkDiagnostics(read(source));
    assert.equal(result.length, 1);
    const { message, ...fields } = result[0]!;
    const pos = (needle: string) => "main.muro:line " + location(source, needle).line;
    assert.deepEqual(fields, { code: "GEO03", severity: "error", ...location(source, "attach High") });
    assert.ok(message.includes(key + " decisions at " + pos("bind ") + " via High at " +
      pos("attach High") + " and " + pos(declaration!)), message);
  }
});

test("K11 K38 D09 opening edits retain positive dimensions and reject bad settings at their own line", () => {
  const source = room + "boundary /L1/r /out\n  door edge:S name:Entry w:1000 h:4001\n";
  const [issue, ...others] = checkDiagnostics(read(source));
  assert.ok(issue);
  const { message, ...fields } = issue;
  assert.deepEqual(others, []);
  assert.deepEqual(fields, { code: "OPN11", severity: "error", path: ["/L1/r", "/out"], ...location(source, "door ") });
  assert.match(message, /4001 mm.*4000 mm/);
  const patch = source + "over /L1/r /out\n  = door Entry ";
  for (const attr of ["w", "h"]) for (const bad of ["0", "-1"]) {
    const value = attr + ":" + bad;
    assert.throws(() => read(patch + value), (e: unknown) => {
      assert.ok(e instanceof SourceError);
      assert.deepEqual([e.file, e.line], ["main.muro", location(patch, "= door").line]);
      assert.ok(e.raw.includes(value) && e.raw.includes("positive"), e.raw);
      return true;
    });
  }
  const ok = read(patch + "w:1200 h:2400");
  assert.deepEqual(checkDiagnostics(ok), []);
  assert.deepEqual(derive(ok).openings.map(o => [o.name, o.w, o.z0, o.z1]), [["Entry", 1200, 100, 2500]]);
  const late = room.slice(room.indexOf("grid")) + walls + "  door w:1000 h:2000 at:X1+1200\nmuro 2.0.0";
  for(const version of ["1.9","2.0.0"]) assert.throws(() => read(late.replace("2.0.0",version)), (e: unknown) => {
    assert.ok(e instanceof SourceError);
    assert.deepEqual([e.file, e.line], ["main.muro", location(late, "at:X1").line]);
    assert.match(e.raw, /centre ratio/);
    return true;
  });
});

test("K02 K74 imports retain the first occurrence of a layer and report only the survey edit", () => {
  const model = (northing: number) => parseFiles({
    "main.muro": room + "import a\nimport b",
    a: "origin epsg:6677 easting:20 northing:" + northing + "\nimport common", b: "import ./common", common: walls,
  }, "main.muro");
  for (const [from, to] of [[123,456], [456,123]] as const) {
    const a = model(from), b = model(to);
    assert.deepEqual(a.layers, ["main.muro", "a", "common", "b"]);
    assert.equal(a.boundaries.length, 4);
    assert.deepEqual(renderDiff(semanticDiff(a,b)), ["± origin northing " + from + " → " + to]);
  }
});

test("K03 K05 G10 named paths and inline routes preserve both limits and every station", () => {
  const start = "X1,Y1", end = "X3,Y1";
  const model = (sag: number) => read(room + "path /arc X1,Y1 arc X2,Y1-" + sag + " X3,Y1\n" +
    walls + "  line X1,Y1 arc X2,Y1-" + sag + " X3,Y1 z:L1\n" +
    "  line X1,Y1 cubic 2000,-800 4000,-800 X3,Y1 z:R\n  bottom L1+120\n  top R-100");
  const arcRoute = (sag: number) => ({ start, steps: [{ kind: "arc", via: "X2,Y1-" + sag, end }] });
  const cubic = { start, steps: [{ kind: "cubic", c1: "2000,-800", c2: "4000,-800", end }] };
  for (const [from,to] of [[600,650], [650,600]] as const) {
    const a = model(from), b = model(to), route = arcRoute(from), changed = arcRoute(to);
    assert.deepEqual(checkDiagnostics(a), []);
    const wall = a.boundaries.find(q => q.edge === "S")!;
    assert.deepEqual(wall.route, { ...route, path: "line", line: 13, file: "main.muro" });
    assert.deepEqual(wall.arc, { points: [start, "X2,Y1-" + from, end], line: 13 });
    assert.deepEqual(wall.limits, { bottom: { height:"L1+120", line:15 }, top: { height:"R-100", line:16 } });
    assert.deepEqual(wall.stations?.map(row => row.line), [13,14]);
    const json = JSON.parse(toCanonical(a));
    assert.deepEqual(json.paths, { "/arc": route });
    assert.deepEqual(json.boundaries.find((q: { edge: string }) => q.edge === "S"), {
      between: ["/L1/r","/out"], a: "/L1/r", kind: "wall", edge: "S", route, bottom: "L1+120", top: "R-100",
      stations: [["L1",start,end], ["R",start,end,cubic]],
    });
    const diff = semanticDiff(a,b);
    assert.deepEqual(diff.boundaries.changed, [{ between: ["/L1/r","/out"], edge: "S", fields: [
      {field:"route", from: JSON.stringify(route), to: JSON.stringify(changed)},
    ] }]);
    assert.deepEqual(diff.members?.paths?.changed, [{path:"/arc", fields: [
      {field:"steps", from: JSON.stringify(route.steps), to: JSON.stringify(changed.steps)},
    ] }]);
  }
});

test("G02 G18 K04 authored profile lines and the area arc retain the specified coordinates", () => {
  const m = read(room + "  floor X1,L1 X3,L1+150\n  ceiling X1,Y1,L1+2800 X3,Y1,L1+3000 X1,Y2,L1+2950\n" + walls);
  const profiles = m.spaces.get("/L1/r")!.profiles!;
  assert.deepEqual(profiles.floor, [
    { grid: "X1", height: "L1", line: 8 }, { grid: "X3", height: "L1+150", line: 8 },
  ]);
  assert.deepEqual(profiles.ceiling, [
    { grid: "X1,Y1", height: "L1+2800", line: 9 }, { grid: "X3,Y1", height: "L1+3000", line: 9 },
    { grid: "X1,Y2", height: "L1+2950", line: 9 },
  ]);
  const source = example("axis-areas");
  const [ramp, drop] = read(source).spaces.get("/L1/a")!.areas;
  assert.deepEqual([ramp!.cell, ramp!.line, drop!.path, drop!.line], [
    ["X1,Y1","X2,Y1","X2,Y2"], location(source,"area cell:").line, "/bay", location(source,"area path:").line,
  ]);
  assert.deepEqual(drop!.rect, { x1: 500, x2: 3500, y1: 500, y2: 1000 });
  // Chord 3000 at y 1000 and sag 500 give radius 2500, centre (2000,3000).
  for (const p of drop!.outline!) near(Math.hypot(p.x-2000,p.y-3000), 2500);
});

test("K06 G31 G32 roof tolerance edits preserve all seven control columns and all four rows", () => {
  const source = example("folded-surface");
  const expected = ["Y1-1000","Y1+2000","Y2+2000","Y3+2000"].map(y => [
    "X1-1000,"+y+",R", "X1+2000,"+y+",R", "X2+2000,"+y+",R", "X3+2000,"+y+",R",
    "X3+1000,"+y+",R+1000", "X3,"+y+",R+2000", "X3-1000,"+y+",R+3000",
  ]);
  for (const [from,to] of [[10,12],[12,10]] as const) {
    const a = read(source.replace("tolerance 10", "tolerance " + from));
    const b = read(source.replace("tolerance 10", "tolerance " + to));
    assert.deepEqual(JSON.parse(toCanonical(a)).roofs["/fold"], {
      level: "L1", thickness: 200, tolerance: from, surface: expected,
    });
    assert.deepEqual(semanticDiff(a,b).members?.roofs?.changed, [{
      path: "/fold", fields: [{ field: "tolerance", from: String(from), to: String(to) }],
    }]);
  }
});

test("D20 D21 D22 a leaning wall reads the actual floor underside and cannot supply an absent host", () => {
  const source = room + `detail Foot joint
  section line Edge stone 0,host.floor 0,host.floorBase
` + walls + `  line X1,Y1 X3,Y1 z:L1
  line X1,Y1+300 X3,Y1+300 z:L1+1500
  line X1,Y1+800 X3,Y1+800 z:R
  attach Base Foot at:0.25`;
  // The wall leans 1 in 5. Extending it through a 200 slab would miss its lower face by 40.
  for (const signed of [source, source.replaceAll("Y1+", "Y1-")]) {
    for (const thickness of [200, 250]) {
      const model = read(signed.replaceAll("slab:200", "slab:" + thickness));
      assert.deepEqual(checkDiagnostics(model), []);
      const j = derive(model).joints![0]!;
      assert.deepEqual([j.values.floor, j.values.slab, j.values.floorBase, j.values.ceiling, j.values.ceilingTop],
        [0, thickness, -thickness, 2970, 3000]);
      assert.deepEqual(j.hosts.floor, { of: "slab", kind: "floor", ref: "/L1/r" });
      assert.deepEqual(j.shapes, [{
        view: "section", id: "Edge", kind: "line", material: "stone", start: { x: 0, y: 0 },
        segments: [{ kind: "line", end: { x: 0, y: -thickness } }],
      }]);
    }
  }
  for (const [invalid, field] of [
    [source.replace("Y1..Y2", "Y1..Y2 void:1"), "floor"],
    [source.replace("Y1..Y2", "Y1..Y2 ceiling:0").replace("host.floor ", "host.ceiling "), "ceiling"],
  ] as const) {
    const diagnostics = checkDiagnostics(read(invalid));
    assert.equal(diagnostics.length, 1);
    const { message, ...fields } = diagnostics[0]!;
    assert.deepEqual(fields, { code: "GEO03", severity: "error", ...location(invalid, "section line Edge") });
    assert.ok(message.includes("host dimension " + field + " ") && message.includes("/L1/r|/out@2#Base"), message);
  }
});

test("K21 K28 a fresh import exposes all readable and writable joint fields and each closed row domain", () => {
  const child = spawnSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import { readable, writable } from "./src/core/joint-fields.ts";
    import { ATTR_LEDGER } from "./src/core/vocabulary.ts";
    process.stdout.write(JSON.stringify({ read: [...readable], bind: [...writable], ledger: ATTR_LEDGER }));
  `], { encoding: "utf8" });
  assert.equal(child.status, 0, child.stderr);
  const { read, bind, ledger } = JSON.parse(child.stdout);
  assert.deepEqual(new Set(read), new Set([
    "t","half","bottom","top","floor","slab","floorBase","ceiling","ceilingTop","roof","roofBase","roofT",
    "eave","returnT","memberWidth","memberDepth","memberTop","memberBase","tread","riser","width","waist",
    "rail","step","rise","curb","wall",
  ]));
  assert.deepEqual(new Set(bind), new Set(["t","bottom","top","floor","slab","ceiling","roof","roofT"]));
  const field = { tier: "structure" };
  const choices = (...of: string[]) => ({ ...field, of });
  const scope = choices("plan","section","both","local"), side = choices("left","right");
  const cardinal = choices("N","E","S","W");
  assert.deepEqual(ledger["boundary.line"], { z: field });
  assert.deepEqual(ledger["bind opening"], { width: field, bottom: field, top: field });
  assert.deepEqual(ledger["bind ceiling"], { height: field });
  assert.deepEqual(ledger["boundary.attach"], {
    at: field, span: field, scope, room: field, area: field, edge: cardinal, corner: cardinal, roof: field, member: field,
  });
  assert.deepEqual(ledger["stair.attach"], {
    at: choices("step","start","end","landing","rail","post","side"), scope, on: field, side,
  });
  assert.deepEqual(ledger.flight, { width: field, risers: field });
  assert.deepEqual(ledger.landing, { z: field });
  assert.deepEqual(ledger.construction, {
    waist: field, rail: field, post: field, wall: field, curb: field, clearance: field, side: choices("left","right","both"),
  });
});

test("G10 G11 only one panel owns a cut through their shared horizontal seam", () => {
  const wall = derive(read(room + walls)).boundaries[0]!;
  const material = wall.material!, span = material.panels[0]!;
  const panel = { ...wall, material: { ...material, panels: [{ ...span, z1: 1600 }, { ...span, z0: 1600 }] } };
  const at = (z: number) => [0,1].map(i => wallPanelClass(panel,i,z,true));
  assert.deepEqual(at(1600 - 1e-8), ["cut","above"]);
  assert.deepEqual(at(1600), ["below","cut"]);
  assert.deepEqual(at(1600 + 1e-8), ["below","cut"]);
  assert.deepEqual(at(0), ["above","above"]);
  assert.deepEqual(at(4200), ["below","below"]);
});

test("D19 D28 D32 replacement errors identify each part, placement, material target and view", () => {
  const source = room + `detail Foot joint
  plan part Base concrete -50,0 50,0 50,500 -50,500
  plan replace wall -50,0 50,500
detail Other joint
  plan part Tile metal -50,0 50,0 50,500 -50,500
` + walls + "  attach Q Foot at:0.5 span:600";
  const owner = "/L1/r|/out@2#";
  const pair = source + "\n  attach R Other at:0.5 span:600";
  const anchor = (part: string) => owner + part + " at main.muro:line " + location(pair,"attach " + part[0]).line;
  for (const [text, expected] of [
    [pair, [anchor("Q.Base"), anchor("R.Tile"), "plan"]],
    [source.replace("concrete -50,0 50,0","concrete -50,100 50,100"), [anchor("Q"), "material", "wall", "plan"]],
  ] as const) {
    const diagnostics = checkDiagnostics(read(text));
    assert.equal(diagnostics.length, 1);
    const {message, ...fields} = diagnostics[0]!;
    assert.deepEqual(fields, { code: "GEO03", severity: "error", ...location(text,"edge:S") });
    for (const phrase of expected) assert.ok(message.includes(phrase), message);
  }
  assert.deepEqual(checkDiagnostics(read(source)), []);
  assert.deepEqual(checkDiagnostics(read(pair.replace("R Other at:0.5", "R Other at:0.75"))), []);
  const area = source.replace("detail Foot", "  area X1..X2 Y1..Y2 name:bay\ndetail Foot")
    .replace("Q Foot at:0.5", "Q Foot area:bay at:0.75");
  const miss = checkDiagnostics(read(area));
  assert.deepEqual(miss.map(({message, ...fields}) => fields), [
    { code: "GEO03", severity: "error", ...location(area, "attach Q") },
  ]);
  assert.match(miss[0]!.message, /^Q misses area bay\b/);
});

test("D20 D22 the ceiling top reaches a wall bend without using the slope above it", () => {
  for (const bend of [2760,2780]) for (const end of ["Y1+850", "Y1-50"]) {
    const source = room + `  ceiling Y1,L1+2300 Y2,L1+2750
detail Edge joint
  section line Tip concrete 0,host.ceiling 0,host.ceilingTop
` + walls + `  line X1,Y1 X3,Y1 z:L1
  line X1,Y1+400 X3,Y1+400 z:L1+${bend}
  line X1,${end} X3,${end} z:R
  attach Z Edge at:0.25`;
    const { values } = derive(read(source)).joints![0]!;
    // Below the bend y = 400h/bend. On each face h rises 450 from the moving
    // south edge to y = 4500. Intersect at the 1 mm inward probe offset.
    near(values.ceiling!, 2300 + 450/(4500 - 400*2750/bend));
    near(values.ceilingTop!, 2330 + 450/(4500 - 400*2780/bend));
  }
});

test("D19 D20 D28 a local placement cannot replace a wall and invalid joint rows identify their instruction", () => {
  const head = room + "detail Foot joint\n  section part Base stone 0,0 40,0 40,40 0,40\n";
  const placement = "  attach Z Foot scope:local";
  const source = head + "  section replace wall Base.p1 Base.p3\n" + walls + placement;
  assert.deepEqual(checkDiagnostics(read(head + walls + placement)), []);
  const diagnostics = checkDiagnostics(read(source));
  assert.equal(diagnostics.length, 1);
  const { message, ...fields } = diagnostics[0]!;
  assert.deepEqual(fields, { code: "GEO03", severity: "error", ...location(source,placement) });
  assert.match(message,/^Z A local detail .*replace a cut/);
  for (const [instruction, bad, issue] of [
    ["let Base 1","let Base",/^Invalid or duplicate .*identifier.*\bBase\b/],
    ["bind floor 100\n  bind floor 105","bind floor 105",/^Expected one bind\b/],
    ["match t 100\n  match t 110","match t 110",/^Expected one match\b/],
    ["bind half 50","bind half",/^Read-only .*dimension half\b/],
    ["plan replace floor 0,0 10,10","plan replace",/^Expected replace <target>/],
  ] as const) {
    const text = head + "  " + instruction + "\n" + walls;
    sourceFailure(text,bad,issue);
  }
  sourceFailure(room+"detail Empty joint\n  match t 100\n"+walls, "match t 100", /^A joint requires a drawn path\b/);
});

function sourceFailure(text: string, row: string, issue: RegExp) {
  assert.throws(() => read(text), (e: unknown) => {
    assert.ok(e instanceof SourceError);
    assert.deepEqual({ file:e.file, line:e.line },location(text,row));
    assert.match(e.raw,issue);
    return true;
  });
}

test("D06 D14 D16 D17 D18 opening anchors, seam edges and slab connections report the offending row", () => {
  const original = example("coordinated-parts");
  assert.deepEqual(checkDiagnostics(read(original)), []);
  for (const [from,to,issue] of [
    ["width:R.x-L.x","width:L.x-R.x",/^Opening width .*positive/],
    ["Left.p1 Left.p4","Left.p1 Left.p3",/^Plan seams .*straight edges/],
    ["Lower.p1 Lower.p2","Lower.p1 Lower.p3",/^Both replacement seams .*straight edges/],
    ["Threshold.p1 Threshold.p2","Threshold.p1 Threshold.p3",/^The floor connection .*finish height/],
    ["Board.p1 Board.p2","Board.p1 Board.p1",/^The ceiling connection .*distinct vertices/],
  ] as const) sourceFailure(original.replace(from,to),to,issue);

  const next = "  section part Next base -100,2400 100,2400 100,3160 -100,3160";
  const join = "  section replace wall Upper.p4 Upper.p3 Next.p4 Next.p3";
  const continued = original.replace("  section point C",next+"\n"+join+"\n  section point C");
  for (const edge of ["Lower.p1 Lower.p2","Upper.p3 Upper.p4","Next.p1 Next.p2"]) {
    // The last pair has the right coordinates but refers to the wrong part.
    const bad = join.replace("Upper.p4 Upper.p3",edge);
    sourceFailure(continued.replace(join,bad),bad,/^A wall continuation .*previous upper edge/);
  }
  assert.deepEqual(checkDiagnostics(read(continued)), []);
});

const coordinated = example("coordinated-parts");

function acceptedDetail(source: string) {
  try {
    return read(source);
  } catch (e) {
    if (e instanceof SourceError) assert.fail("Valid detail rejected at " + e.message);
    throw e;
  }
}

test("D29 D31 D34 shared parts supply plan and floor seams in their declared views", () => {
  const stock = `detail Stock joint
  section part Plate finish 100,0 600,0 600,-25 100,-25
  plan part Jamb base -200,-100 -18,-100 -18,100 -200,100
`;
  const text = coordinated.replace("detail Bay",stock+"detail Bay")
    .replace(/  section part Threshold .*/,"  use Threshold Stock Plate")
    .replace(/  plan part Left .*/,"  use Left Stock Jamb")
    .replace("C 100,host.ceiling","C 100,2970")
    .replace("  section part Board","  bind ceiling height:C.y\n  section part Board");
  const model = acceptedDetail(text);
  assert.deepEqual(checkDiagnostics(model), []);
  const decl = model.details!.get("Bay")!;
  assert.equal(decl.needsHost, undefined);
  const b = resolveDetail(decl);
  assert.deepEqual(b.planSeams, [
    {x:-200,y:-100},{x:-200,y:100},{x:1400,y:-100},{x:1400,y:100},
  ]);
  assert.equal(b.ceiling,2970);
  assert.deepEqual(b.joins, {
    floor:[{x:100,y:0},{x:600,y:0}],
    ceiling:[{x:100,y:2970},{x:680,y:2970}],
  });
  assert.deepEqual(b.shapes.flatMap(p => p.kind==="part" && ["Left","Threshold"].includes(p.id)
    ? [[p.id,p.view,p.material,p.start]] : []), [
    ["Left","plan","base",{x:-200,y:-100}],
    ["Threshold","section","finish",{x:100,y:0}],
  ]);
  const use = "use Left Stock Jamb";
  sourceFailure(text.replace(use,"use Left Stock"),"use Left Stock",/^Expected use .*part or length/);
  sourceFailure(text.replace(use,"use Left Stock Missing"),"use Left Stock",/^No shared part Stock\.Missing\b/);
  sourceFailure(text.replace("detail Stock joint","detail Stock joint\n  let d host.t")
    .replace(use,"use D Stock d"),"use D Stock d",/^A shared length .*host/);
});

const cuts = room + `detail Cut joint
  plan part Pad cement -100,-50 100,-50 100,50 -100,50
  plan replace wall Pad.p1 Pad.p3
  section part Base cement -50,200 50,200 50,300 -50,300
  section replace wall Base.p1 Base.p3
` + walls + "  attach A Cut span:300\n";
const south = "/L1/r|/out@2";
const cutAtCentre = {axis:"X",look:"W",at:3000} as const;

test("D19 D20 D28 separate plan and section replacements preserve the intervening wall", () => {
  const text = cuts.replace("  attach","  attach B Cut at:0.75 scope:plan\n  attach")
    .replace("detail Cut", `detail Cap joint
  section part Tip finish -50,600 50,600 50,700 -50,700
  section replace wall Tip.p1 Tip.p3
detail Cut`) + "  attach C Cap span:300\n";
  const f = derive(acceptedDetail(text));
  const runs = f.plans[0]!.entities.filter(e => e.ref===south && e.class==="cut")
    .map(e => e.polygon!).sort((a,b) => Math.min(...a.map(p=>p.x))-Math.min(...b.map(p=>p.x)));
  // Half-width 100 at the 1/2 and 3/4 stations. The corner joints add 50.
  assert.equal(runs.length,3);
  checkRectangle(runs[0]!,50,-50,2900,50);
  checkRectangle(runs[1]!,3100,-50,4400,50);
  checkRectangle(runs[2]!,4600,-50,6050,50);
  const s = sectionForm(f,cutAtCentre);
  assert.deepEqual(s.replacements!.map(r=>[r.ref,r.clip.bottom,r.clip.top]), [
    [south+"#A",300,400], [south+"#C",700,800],
  ]);
  const remains = s.entities.filter(e=>e.ref===south && e.class==="cut")
    .map(e=>e.polygon.map(p=>({x:p.u,y:p.z}))).sort((a,b)=>Math.min(...a.map(p=>p.y))-Math.min(...b.map(p=>p.y)));
  assert.equal(remains.length,3);
  checkRectangle(remains[0]!,-50,100,50,300);
  checkRectangle(remains[1]!,-50,400,50,700);
  checkRectangle(remains[2]!,-50,800,50,4100);
});

test("G11 D19 D20 a fifth of the rise shifts each section vertex along the leaning wall", () => {
  const text = cuts.replace("  attach","  line X1,Y1 X3,Y1 z:L1\n  line X1,Y1+800 X3,Y1+800 z:R\n  attach");
  const s = sectionForm(derive(acceptedDetail(text)),cutAtCentre);
  assert.deepEqual(s.replacements!.map(r=>[r.ref,r.across,r.centre,r.clip]), [
    [south+"#A",1,0,{left:-10,right:110,bottom:300,top:400}],
  ]);
  const parts = s.replacements![0]!.projected!;
  assert.deepEqual(parts.map(p=>p.id),["Base"]);
  const relative = (u:number,z:number) => ({x:u-(z-100)/5,y:z});
  checkRectangle(parts[0]!.points.map(p=>relative(p.x,p.y)),-50,300,50,400);
  const remains = s.entities.filter(e=>e.ref===south && e.class==="cut")
    .map(e=>e.polygon.map(p=>relative(p.u,p.z))).sort((a,b)=>Math.min(...a.map(p=>p.y))-Math.min(...b.map(p=>p.y)));
  assert.equal(remains.length,2);
  checkRectangle(remains[0]!,-50,100,50,300);
  checkRectangle(remains[1]!,-50,400,50,4100);
});

test("D03 D05 D06 D14 D16 D17 malformed projections and cyclic bindings identify the responsible row", () => {
  const plan = "plan L R 1200,t 0,t", right = "plan point R 1200,0";
  for (const [from,to,row,reason] of [
    ["detail Bay","detail Bay\n  part Ghost steel","part Ghost",/^A part requires a projection/],
    [plan,"plan L Ghost 1200,t 0,t","plan L Ghost",/^Unknown plan point: Ghost\b/],
    [plan,plan+"\n    plan L R 9,2 0,2","plan L R 9,2",/^Duplicate plan projection of Glass\b/],
    [plan,"plan L R","plan L R",/^A single line .*part/],
    [plan,"plan L R 10,0","plan L R",/^A part .*simple.*nonzero ring.*Glass/],
    [right,"plan point R 1200+?,0","plan point R",/^Invalid detail expression: 1200\+\?/],
    [right,"plan point R 1200,0,0","plan point R",/^Expected a coordinate pair: 1200,0,0/],
    [right,"plan point R missing,0","plan point R",/^Unknown detail length: missing\b/],
    [right,"plan point R host.t,0","bind opening",/^An opening dimension .*depend.*host/],
    [right,"plan point R host.ceiling,0","plan point R",/^Read host\.ceiling .*group ceiling/],
    ["bind opening","match wall.faces L\n  bind opening","match wall.faces",/^Expected match wall\.faces .*negative.*positive/],
    ["section S H t,2100 t,700","section S H 9,2100 9,700","section S H",/^Part Glass .*transverse extents .*plan .*section .*0\.\.8 .*0\.\.9/],
    ["Left.p1 Left.p4 Right.p2 Right.p3","Left.p1 Left.p4","plan replace",/^Expected plan replace .*start-.*end-/],
    ["Lower.p1 Lower.p2 Upper.p4 Upper.p3","Lower.p1 Lower.p2","section replace wall",/^Expected replace .*lower-.*upper-/],
    ["section replace floor","section replace ceiling","section replace ceiling Threshold",/^Expected a single section replace ceiling/],
    ["section point C","group ceiling    \n  section point C","group ceiling    ",/^Use one final group ceiling/],
    ["section point C 100,host.ceiling","bind ceiling height:H.y","bind ceiling",/^Declare the ceiling point .*group/],
    ["section point C 100,host.ceiling","section point C 100,host.ceiling\n  bind ceiling height:C.y","bind ceiling",/^A ceiling detail .*depend .*host ceiling/],
  ] as const) {
    sourceFailure(coordinated.replace(from,to),row,reason);
  }
});

test("D06 D14 D17 D34 failed host reads identify both the window and the offending statement", () => {
  for (const [source,statement,reason] of [
    [coordinated.replace("Y1..Y2","Y1..Y2 ceiling:0"), "section point C", /: The host has no ceiling/],
    [coordinated.replace("Lower base -100,0 100,0","Lower base -100,0 99,0"),"section replace wall",/: A wall seam .*host faces.*same height/],
  ] as const) {
    const issues = checkDiagnostics(acceptedDetail(source));
    assert.equal(issues.length,1);
    const {message,...info} = issues[0]!;
    assert.deepEqual(info,{code:"OPN12",severity:"error",...location(source,"window detail"),path:["/L1/a","/out"]});
    assert.ok(message.includes("Detail Bay (main.muro, line "+location(source,statement).line+")"),message);
    assert.match(message,reason);
  }
});

function geometryIssue(source:string,row:string) {
  const issues = checkDiagnostics(acceptedDetail(source));
  assert.equal(issues.length,1);
  const {message,...info} = issues[0]!;
  assert.deepEqual(info,{code:"GEO03",severity:"error",...location(source,row)});
  return message;
}

function ownerAt(source:string,row:string,ref:string) {
  return ref+" at main.muro:line "+location(source,row).line;
}

test("D19 D24 D25 D30 attachment errors identify the label, source and missing selection", () => {
  for (const token of ["at:bogus","span:400","scope:none","corner:Z"]) {
    const source = cuts.replace("span:300","span:300 "+token);
    sourceFailure(source,"attach A",new RegExp("^Invalid attachment option on A: Invalid or duplicate boundary\\.attach option "+token+"$"));
  }
  for (const [source,row,reason] of [
    [cuts.replace("span:300","edge:N"),"attach A",/^A needs a single wall segment/],
    [cuts.replace("4500","0.7"),"attach A",/^A misses the adjacent room/],
    [cuts.replace("span:300","at:0 corner:E"),"attach A",/^A needs a unique meeting wall .*endpoint/],
    [cuts.replace("plan replace wall","plan replace member"),"attach A",/^A has no member .*replacement/],
    [cuts.replace(/  section.*\n/g,"").replace("span:300","scope:section"),"attach A",/^A has no section projection/],
    [cuts+"  attach A Cut at:0.25\n","A Cut at:0.25",/^A is duplicated on \/L1\/r\|\/out@2\b/],
  ] as const) assert.match(geometryIssue(source,row),reason);
});

test("D19 D25 D30 joint expressions and material conflicts identify their dimension and placement", () => {
  const line = "  section line Guide steel 0,0 1,1";
  const source = (row:string) => room+"detail Trim joint\n"+line+"\n  "+row+"\n"+walls+"  attach Z Trim";
  for(const [row,issue] of [
    ["match t host.unknown",/^Unknown host dimension unknown\b/],
    ["bind bottom host.t",/^A decision .*read its host/],
    ["section replace wall 0,0 1,1",/^No replacement part in section/],
    ["section replace wall 0,0 0,1",/^A replacement needs positive area/],
  ] as const) sourceFailure(source(row),row,issue);
  for (const [row,key] of [["match memberWidth 10","memberWidth"],["section line Top steel 0,host.memberTop 1,1","memberTop"]] as const) {
    const text = source(row);
    const message = geometryIssue(text,row);
    assert.ok(message.startsWith("Missing host dimension "+key+" at main.muro:line "+location(text,"attach Z").line),message);
    assert.ok(message.includes(south+"#Z"),message);
  }
  const conflict = cuts.replace("plan part Pad","plan part Inset metal 0,0 50,0 50,50 0,50\n  plan part Pad");
  const msg = geometryIssue(conflict,"section replace wall");
  assert.match(msg,/^Intersecting parts .*Pad .*Inset .*plan/);
  assert.ok(msg.includes(south+"#A") && msg.includes("main.muro:line "+location(conflict,"attach A").line),msg);
});

function sectionIssue(source:string, cut: SectionSpec = cutAtCentre) {
  const form = derive(acceptedDetail(source));
  try {
    sectionForm(form,cut);
  } catch (e) {
    assert.ok(e instanceof Error);
    return e.message;
  }
  assert.fail("The section must reject this placement");
}

test("D16 D17 D19 D28 a conflicting cut identifies the target and both replacement owners", () => {
  for(const section of [false,true]) {
    const text = cuts + "  attach B Cut span:300"+(section ? " scope:section" : "")+"\n";
    const message = section ? sectionIssue(text) : geometryIssue(text,"edge:S");
    assert.ok(message.startsWith("Overlapping replacements of "+south),message);
    for(const label of ["A","B"]) assert.ok(message.includes(ownerAt(text,"attach "+label,south+"#"+label)),message);
  }
  const text = coordinated.replace("detail Bay", `detail Cut joint
  plan part Pad cement -200,-50 200,-50 200,50 -200,50
  plan replace wall Pad.p1 Pad.p3
detail Bay`).replace("  window","  attach P Cut span:600\n  window");
  const wall = "/L1/a|/out@3", message = geometryIssue(text,"edge:S");
  assert.ok(message.startsWith("Overlapping replacements of "+wall),message);
  assert.ok(message.includes(ownerAt(text,"window detail",wall+"/0")),message);
  assert.ok(message.includes(ownerAt(text,"attach P",wall+"#P")),message);
});

test("D19 D20 a missed wall and an empty replacement report distinct causes in each projection", () => {
  const owner = ownerAt(cuts,"attach A",south+"#A");
  for(const [from,to,pattern] of [
    ["Pad.p1 Pad.p3","-100,-300 100,-180",/misses wall in plan/],
    ["Pad.p1 Pad.p3","300,-50 400,50",/no replacement material .* wall in plan/],
    ["Base.p1 Base.p3","-500,200 -400,300",/misses wall in section/],
    ["Base.p1 Base.p3","-50,300 50,400",/no replacement material .* wall in section/],
  ] as const) {
    const text = cuts.replace(from,to);
    const message = from.startsWith("Pad") ? geometryIssue(text,"edge:S") : sectionIssue(text);
    assert.ok(message.startsWith(owner),message);
    assert.match(message,pattern);
  }
});

test("D32 D38 a double crossing and an absent offset identify the selected curved station", () => {
  const curve = room + `detail Curved joint
  section line Edge steel 0,20 20,10
` + walls + "  line X1,Y1 arc X2,Y1-600 X3,Y1\n  attach Z Curved";
  const owner = ownerAt(curve,"attach Z",south+"#Z");
  const both = sectionIssue(curve+" span:6000",{axis:"Y",at:-300,look:"S"});
  const none = sectionIssue(curve.replace("20,10","-100,10")+" at:0",{...cutAtCentre,at:0});
  assert.match(both,/^Ambiguous section/);
  assert.match(none,/^Missing section crossing/);
  assert.ok(both.includes(owner),both);
  assert.ok(none.includes(owner),none);
});

test("D16 D39 paired windows leave a 20 mm strip until their seams meet or overlap", () => {
  const row = "window detail:Bay insert:left scope:both", wall = "/L1/a|/out@3";
  const pair = (at:number) => coordinated.replace(row,row+" at:0.25\n  "+row+" at:"+at);
  const plan = derive(acceptedDetail(pair(0.52))).plans[0]!;
  const portions = plan.entities.filter(e=>e.ref===wall && e.class==="cut")
    .map(e=>e.polygon!).sort((a,b)=>Math.min(...a.map(p=>p.x))-Math.min(...b.map(p=>p.x)));
  assert.equal(portions.length,3);
  // Each cut extends 800 to either side of its centre at 1500 or 3120.
  checkRectangle(portions[0]!,-50,-100,700,100);
  checkRectangle(portions[1]!,2300,-100,2320,100);
  checkRectangle(portions[2]!,3920,-100,6050,100);
  const close = pair(0.51), overlap = geometryIssue(close,"edge:S");
  assert.match(overlap,/^Overlapping plan details/);
  assert.ok(overlap.includes(ownerAt(close,"at:0.25",wall+"/0")),overlap);
  assert.ok(overlap.includes(ownerAt(close,"at:0.51",wall+"/1")),overlap);
  const intersects = geometryIssue(pair(0.48),"edge:S");
  assert.match(intersects,/^A plan seam crosses another opening/);
  assert.ok(intersects.includes(wall+"/0"),intersects);
  const beyond = geometryIssue(coordinated.replace(row,row+" at:0.12"),"edge:S");
  assert.match(beyond,/^Plan seams exceed available wall/);
  assert.ok(beyond.includes(wall+"/0"),beyond);
});

test("D16 D40 opening anchors and displaced leaf cuts retain the owner and original geometry", () => {
  const face = example("opening-elevation").replace("asset W", `  plan point A 0,-100
  plan point B 0,100
  match wall.faces A B
asset W`);
  sourceFailure(face,"match wall.faces",/^Wall and ceiling connections .*plan and section opening anchors/);
  const f = deriveBase(acceptedDetail(coordinated));
  const entities = f.plans[0]!.entities;
  const leaf = entities.find(e=>e.of==="opening" && e.class==="cut")!;
  entities.push({...leaf,polygon:leaf.polygon!.map(p=>({x:p.x,y:p.y+1000}))});
  const before = structuredClone(entities);
  const owner = ownerAt(coordinated,"window detail","/L1/a|/out@3/0");
  assert.throws(()=>applyPlanDetails(f),(e:unknown)=>{
    assert.ok(e instanceof Error && e.message.startsWith(owner));
    assert.match(e.message,/does not enclose .*opening cut in plan/);
    return true;
  });
  assert.deepEqual(f.plans[0]!.entities,before);
});

test("D05 D19 D32 a folded projection and a negligible material area identify different owners", () => {
  // A chord of 600 and sagitta of 60 place the centre at a distance of 780 from the arc.
  const lip = room.replace("3000 6000","300 600") + `detail Trim joint
  plan part Lip steel -130,740 130,740 130,810 -130,810
` + walls + "  line X1,Y1 arc X2,Y1-60 X3,Y1\n  attach Z Trim\n";
  const fold = geometryIssue(lip,"edge:S");
  assert.match(fold,/^Self-intersection in /);
  assert.ok(fold.includes(ownerAt(lip,"attach Z",south+"#Z.Lip")),fold);
  assert.deepEqual(checkDiagnostics(acceptedDetail(lip.replaceAll(",810",",770"))),[]);
  const tiny = cuts.replace("-100,-50 100,-50 100,50 -100,50","0,0 0.001,0 0.001,0.001 0,0.001");
  const area = geometryIssue(tiny,"section replace wall");
  assert.match(area,/^Pad .*positive projected area/);
  assert.ok(area.includes("main.muro:line "+location(tiny,"attach A").line) && area.includes(south+"#A"),area);
});

test("D19 D26 G43 attachment rows retain their own line and identify missing stair options", () => {
  const stair = example("contract-detail-stair");
  for (const [text,row,issue] of [
    [stair.replace(" at:side",""),"attach edge",/^Invalid attachment option on edge: Missing stair\.attach option at\b/],
    [stair.replace(" risers:10",""),"flight F",/^Missing flight option risers\b/],
    [stair.replace(" width:1200",""),"flight F",/^Missing flight option width\b/],
  ] as const) sourceFailure(text,row,issue);
  for (const [source,kind,match,label,detail,fields] of [
    [stair,"stair.attach","attach edge","edge","Edge",{at:"side",side:"right",on:"G",scope:"local"}],
    [cuts,"boundary.attach","attach A","A","Cut",{span:300}],
  ] as const) {
    const {line} = location(source,match);
    const tokens = source.split("\n")[line-1]!.trim().split(/\s+/).slice(1);
    assert.deepEqual(readAttachment(kind,tokens,line,reason=>assert.fail(reason)),{label,detail,line,fields});
  }
});

test("D03 D05 D34 D40 a host-dependent bulge determines the shared transverse extent at placement", () => {
  const curve = coordinated.replace("plan L R 1200,t 0,t","plan L arc 600,host.half R")
    .replace("section S H t,2100 t,700","section S H 100,2100 100,700");
  const model = acceptedDetail(curve);
  assert.deepEqual(checkDiagnostics(model),[]);
  const local = resolveDetail(model.details!.get("Bay")!,{thickness:200,ceiling:2970,scope:"both"});
  const panel = local.shapes.find(p=>p.view==="plan" && p.id==="Glass");
  assert.ok(panel && panel.kind==="part");
  // R = (600² + 100²) / (2 × 100). The centre is that far below the high point.
  assert.deepEqual(panel.start,{x:0,y:0});
  assert.deepEqual(panel.segments,[{
    kind:"arc",via:{x:600,y:100},end:{x:1200,y:0},center:{x:600,y:-1750},radius:1850,large:false,ccw:false,
  }]);
  assert.deepEqual(strokeExtent(panel,"y"),[0,100]);
  const text = curve.replace("edge:S t:200","edge:S t:202");
  const issues = checkDiagnostics(acceptedDetail(text));
  assert.equal(issues.length,1);
  const {message,...info} = issues[0]!;
  assert.deepEqual(info,{code:"OPN12",severity:"error",...location(text,"window detail"),path:["/L1/a","/out"]});
  assert.match(message,/Glass .*transverse extents .*plan .*section .*0\.\.101 .*0\.\.100/);
});
