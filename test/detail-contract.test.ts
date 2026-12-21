import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { formBodies } from "../src/core/bodies.js";
import { derive } from "../src/core/derive.js";
import { checkDiagnostics } from "../src/core/diagnose.js";
import { semanticDiff } from "../src/core/diff.js";
import { toCanonical, type Model } from "../src/core/model.js";
import { parse, parseFiles } from "../src/core/parse.js";
import { sectionForm } from "../src/core/section.js";
import { planMarks } from "../src/draw/marks.js";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const source = (name: string) => read("../conformance/cases/" + name + "/main.muro")
  .replace("muro 2.0\n", "muro 2.0.0\n");
const schema = JSON.parse(read("../src/schema.json"));
const pane = source("contract-detail-projections");
const bay = source("detail-hosts");
const shell = `muro 2.0.0
grid X 0 4200
grid Y 0 3600
level L1 0 h:2800 slab:150
space /L1/a room X1..X2 Y1..Y2
space /out outside:1`;
const walls = `boundary /L1/a /out edge:E
boundary /L1/a /out edge:W
boundary /L1/a /out edge:N
boundary /L1/a /out edge:S`;
const door = shell + "\n" + walls + "\n  door w:900 h:2100 at:0.5 name:Entry swing:a hinge:E";
const curtain = shell + "\n" + walls + "\n  window w:1400 h:1000 name:Front sill:650 style:curtain-wall panels:4";
const cut = { axis: "X", at: 2100, look: "W" } as const;
const extent = (v: number[]) => [Math.min(...v), Math.max(...v)];

function canonicalOpening(m: Model, edge: string) {
  return JSON.parse(toCanonical(m)).boundaries.find((b: {edge: string}) => b.edge === edge).openings[0];
}

// The whole boundary delta must contain just the requested placement edit.
function edit(a: Model, b: Model, edge: string, field: string, before: string | undefined, after: string) {
  for (const [left, right, from, to] of [[a, b, before, after], [b, a, after, before]] as const) {
    const item = { field, ...(from === undefined ? {} : { from }), ...(to === undefined ? {} : { to }) };
    assert.deepEqual(semanticDiff(left, right).boundaries, {
      added: [], removed: [], changed: [{ between: ["/L1/a", "/out"], edge, fields: [item] }],
    });
  }
}

test("D01 Unicode references and reordered binding fields share a canonical definition", () => {
  const a = parse(pane.replaceAll("Bay", "Ba\u00fd"));
  const b = parse(pane.replaceAll("Bay", "Bay\u0301")
    .replace("width:R.x-L.x bottom:S.y top:H.y", "top:H.y width:R.x-L.x bottom:S.y"));
  assert.equal(toCanonical(a), toCanonical(b));
  assert.deepEqual(Object.keys(JSON.parse(toCanonical(b)).details), ["Ba\u00fd"]);
  assert.deepEqual(semanticDiff(a, b), semanticDiff(a, a));
  assert.equal(derive(b).openings[0]!.detail, "Ba\u00fd");
});

test("D02 D03 D04 point arithmetic, mixed segments, endpoint numbering and marks", () => {
  const model = parse(pane);
  const d = derive(model).detailInstances![0]!;
  const marks = [...new Set([...d.shapes.map(s => s.kind), ...d.points.map(() => "point")])].sort();
  assert.deepEqual(marks, schema.muro.marks);
  assert.deepEqual(d.points.map(p => [p.id, p.at.x, p.at.y]), [
    ["L", 40, 15], ["R", 1440, 15], ["S", 15, 650], ["H", 15, 2200], ["C", 0, 2600],
  ]);
  const fan = d.shapes.find(s => s.id === "Fan");
  assert.ok(fan?.kind === "line");
  assert.deepEqual(fan.segments.map(s => s.kind), schema.muro.pathOperators);
  assert.deepEqual(fan.segments, [
    { kind: "arc", via: { x: 140, y: 750 }, end: { x: 240, y: 650 }, center: { x: 140, y: 650 },
      radius: 100, large: false, ccw: false },
    { kind: "cubic", c1: { x: 300, y: 650 }, c2: { x: 400, y: 680 }, end: { x: 500, y: 700 } },
  ]);
  assert.deepEqual(d.shapes.filter(s => s.kind === "dim" || s.kind === "note"), [
    { view: "plan", kind: "dim", id: "Width", a: { x: 40, y: 15 }, b: { x: 1440, y: 15 }, offset: -120 },
    { view: "section", kind: "note", id: "Label", a: { x: 23, y: 2200 }, b: { x: 240, y: 2290 }, text: "Glass" },
    { view: "elevation", kind: "dim", id: "Reach", a: { x: 40, y: 650 }, b: { x: 500, y: 700 }, offset: 75 },
  ]);
});

test("D05 the same glass extent appears in three projections", () => {
  const d = derive(parse(pane)).detailInstances![0]!;
  const parts = d.shapes.filter(s => s.kind === "part").map(s => {
    assert.ok(s.kind === "part");
    const points = [s.start, ...s.segments.map(seg => seg.end)];
    return [s.view, s.id, s.material, extent(points.map(p => p.x)), extent(points.map(p => p.y))];
  });
  assert.deepEqual(parts, [
    ["plan", "Pane", "glass", [40, 1440], [15, 23]],
    ["section", "Pane", "glass", [15, 23], [650, 2200]],
    ["elevation", "Pane", "glass", [40, 1440], [650, 2200]],
  ]);
  assert.throws(() => parse(pane.replace("face+t,H.y", "face+t+1,H.y")), /different transverse extents/);
  assert.throws(() => parse(pane.replace("1440,2200", "1441,2200")), /different width extents/);
});

test("D06 D07 width, sill, head and underside use the floor datum once", () => {
  const m = parse(pane);
  assert.deepEqual(checkDiagnostics(m), []);
  assert.deepEqual(canonicalOpening(m, "S"), {
    kind: "window", detail: "Bay", w: 1400, h: 1550, at: 0.5, scope: "both",
  });
  const f = derive(m);
  assert.deepEqual(f.openings.map(o => [o.w, o.cx, o.z0, o.z1]), [[1400, 2400, 750, 2300]]);
  assert.deepEqual(f.slabs.filter(s => s.kind === "ceiling").map(s => [s.z0, s.z1]), [[2700, 2730]]);
  assert.deepEqual(f.detailInstances![0]!.opening, { width: 1400, sill: 650, head: 2200 });
  assert.equal(f.detailInstances![0]!.elevationOrigin, 40);
  const front = derive(parse(source("opening-elevation")));
  assert.deepEqual(front.openings.map(o => [o.asset, o.w, o.z0, o.z1]), [["W", 1400, 770, 2320]]);
});

test("D08 D14 each opening resolves both faces and only its own ceiling group", () => {
  const f = derive(parse(bay));
  assert.deepEqual(schema.placements.opening.scope, ["opening", "both"]);
  assert.deepEqual(f.detailInstances!.map(d => [d.label, d.host?.scope, d.wall, d.ceiling,
    d.points.some(p => p.id === "T"), d.shapes.some(s => s.id === "Finish")]), [
    ["Two", "opening", [{ x: -80, y: -110 }, { x: -80, y: 110 }], undefined, false, false],
    ["One", "both", [{ x: -80, y: -150 }, { x: -80, y: 150 }], 2570, true, true],
  ]);
});

test("D09 final type defaults preserve an explicit equal width and the whole position override", () => {
  const layers = {
    types: "asset W window w:1200 h:1300 sill:600 from-start:100",
    walls: walls.replace("edge:N", "edge:N\n  window W w:1200 at:0.5 name:Keep") + "\n  window W name:Bay",
    edit: "over asset W w:1400 h:1500 sill:700 from-start:400",
  };
  const main = shell + "\nimport types\nimport walls\nimport edit";
  const m = parseFiles({ ...layers, main }, "main");
  const reordered = parseFiles({ ...layers, main: main.replace("walls\nimport edit", "edit\nimport walls") }, "main");
  assert.equal(toCanonical(m), toCanonical(reordered));
  assert.deepEqual(checkDiagnostics(m), []);
  assert.deepEqual(["N", "S"].map(edge => canonicalOpening(m, edge)), [
    { kind: "window", ref: "W", w: 1200, h: 1500, at: 0.5, attrs: { name: "Keep", sill: 700 } },
    { kind: "window", ref: "W", w: 1400, h: 1500, at: "from-start:400", attrs: { name: "Bay", sill: 700 } },
  ]);
  assert.deepEqual(derive(m).openings.map(o => [o.name, o.cx, o.w, o.z0, o.z1]), [
    ["Keep", 2100, 1200, 700, 2200], ["Bay", 1100, 1400, 700, 2200],
  ]);
});

test("D10 an explicit sill moves the opening only in 2.0", () => {
  const a = parse(curtain), b = parse(curtain.replace("sill:650", "sill:750"));
  edit(a, b, "S", "window Front sill", "650", "750");
  const old = parse(curtain.replace("2.0.0", "1.9"));
  assert.deepEqual([a, b, old].map(m => {
    const o = derive(m).openings[0]!;
    return [canonicalOpening(m, "S").attrs.sill, o.z0, o.z1];
  }), [[650, 650, 1650], [750, 750, 1750], [650, 1000, 2000]]);
});

test("D11 a swing edit reverses the leaf normal about the same east hinge", () => {
  const a = parse(door), b = parse(door.replace("swing:a", "swing:b"));
  edit(a, b, "S", "door Entry swing", "a", "b");
  for (const [model, swing, room, y] of [[a, "a", "/L1/a", 900], [b, "b", "/out", -900]] as const) {
    assert.deepEqual(canonicalOpening(model, "S"), {
      kind: "door", w: 900, h: 2100, at: 0.5, hinge: "E", swing, attrs: { name: "Entry" },
    });
    assert.deepEqual(derive(model).openings[0]!.swing, {
      into: room, hinge: { x: 2550, y: 0 }, leaf: { x: 2550, y }, jamb: { x: 1650, y: 0 }, ccw: y > 0,
    });
  }
});

test("D12 right hinge from the room faces the west jamb of a south opening", () => {
  const at = door.replace("hinge:E", "hinge:R");
  const a = parse(at), b = parse(at.replace("at:0.5", "from-start:400"));
  edit(a, b, "S", "door Entry at", "0.5", "from-start:400");
  assert.equal(canonicalOpening(b, "S").at, "from-start:400");
  assert.deepEqual(derive(b).openings[0]!.swing, {
    into: "/L1/a", hinge: { x: 400, y: 0 }, leaf: { x: 400, y: 900 }, jamb: { x: 1300, y: 0 }, ccw: false,
  });
});

test("D13 every operation on a 2.0 opening produces its prescribed symbols", () => {
  const single = ["door-leaf", "door-arc"];
  const double = [...single, "door-arc"];
  const bypass = ["slide-panel", "slide-centre"];
  const slide = [...bypass, "slide-tail"];
  const auto = [...bypass, "auto-direction"];
  const doors = {
    hinged: single, "hinged-double": double, "hinged-unequal": double,
    sliding: slide, "sliding-double": slide, "sliding-bypass": bypass,
    auto, "auto-single": auto, "auto-double": auto, entrance: ["entrance"],
    "gate-hinged": ["gate-post", ...single], "gate-hinged-double": ["gate-post", ...double],
    "gate-sliding": ["gate-post", ...slide], "rolling-shutter": ["rolling-shutter"], overhead: ["overhead-door"],
  };
  const windows = {
    fixed: ["window", "window-fixed"], projecting: ["window", "window-sash"],
    "curtain-wall": ["window", ...Array(3).fill("curtain-wall-mullion")],
  };
  const expected = { ...doors, ...windows };
  assert.deepEqual(Object.keys(expected).sort(), [...schema.attributes.opening.style.of].sort());
  for (const [style, symbols] of Object.entries(expected)) {
    const input = style in doors ? door + " style:" + style :
      style === "curtain-wall" ? curtain : curtain.replace("curtain-wall panels:4", style);
    const model = parse(input);
    assert.deepEqual(checkDiagnostics(model), [], style);
    assert.equal(canonicalOpening(model, "S").attrs.style, style);
    const marks = planMarks(derive(model), "L1").filter(m => m.of === "opening");
    assert.deepEqual(marks.map(m => m.role).sort(), [...symbols].sort(), style);
    if (style === "curtain-wall") {
      assert.deepEqual(marks.filter(m => m.role === "curtain-wall-mullion").map(m => m.lines![0]!.x1),
        [1750, 2100, 2450]);
    }
  }
});

test("D15 adding insert:right on Two cuts only the north wall and preserves bodies", () => {
  const a = parse(bay), b = parse(bay.replace("name:Two", "name:Two insert:right"));
  assert.deepEqual(schema.placements.opening.insert, ["left", "right"]);
  edit(a, b, "N", "window Two insert", undefined, "right");
  const two = { kind: "window", detail: "Bay", w: 1500, h: 1360, at: 0.5, attrs: { name: "Two" }, scope: "opening" };
  assert.deepEqual(canonicalOpening(a, "N"), two);
  assert.deepEqual(canonicalOpening(b, "N"), { ...two, insert: "right" });
  const f0 = derive(a), f1 = derive(b);
  assert.deepEqual(formBodies(f1), formBodies(f0));
  const original = sectionForm(f0, cut), updated = sectionForm(f1, cut);
  const northCut = (section: typeof original) => section.entities
    .filter(e => e.class === "cut" && e.ref.startsWith("/L1/a|/out@2"))
    .map(e => [e.kind, ...extent(e.polygon.map(p => p.z))]);
  assert.deepEqual(northCut(original), [["wall", 0, 740], ["wall", 2100, 3000], ["window", 740, 2100]]);
  assert.deepEqual(northCut(updated), [["wall", 0, 610], ["wall", 2190, 3000]]);
  assert.deepEqual(updated.replacements!.slice(1), original.replacements);
  assert.deepEqual(updated.replacements!.map(r => [r.centre, r.across, r.clip]), [
    [3600, -1, { left: 3490, right: 3710, bottom: 610, top: 2190 }],
    [0, 1, { left: -150, right: 150, bottom: 610, top: 2190 }],
  ]);
});

test("D16 D17 D18 wall material and finish spans removed in each projection", () => {
  const f = derive(parse(source("coordinated-parts")));
  const plan = f.plans[0]!;
  const r = plan.replacements![0]!;
  const planCuts = plan.entities.filter(e => e.class === "cut" && e.ref === r.boundaryRef);
  assert.deepEqual(planCuts.map(e => extent(e.polygon!.map(p => p.x))), [[-50, 2200], [3800, 6050]]);
  const glass = r.paths.find(p => p.id === "Glass")!;
  assert.deepEqual([extent(glass.points.map(p => p.x)), extent(glass.points.map(p => p.y))], [[2400, 3600], [0, 8]]);
  const section = sectionForm(f, { ...cut, at: 3000 });
  const left = section.entities.filter(e => e.class === "cut" && e.ref === r.boundaryRef);
  assert.deepEqual(left.map(e => extent(e.polygon.map(p => p.z))), [[2400, 4000]]);
  for (const [kind, start, end] of [["floor", 100, 600], ["ceiling", 100, 680]] as const) {
    const remaining = section.entities.filter(e => e.class === "cut" && e.kind === kind)
      .map(e => extent(e.polygon.map(p => p.u))).sort(([a], [b]) => a! - b!);
    assert.deepEqual(remaining, [[0, start], [end, 5000]], kind);
  }
});

test("D19 a directed station and span select the second room, including both endpoints", () => {
  const input = `muro 2.0.0
grid X 0 3000 6800
grid Y 0 5000
level L1 100 h:2900 slab:200
detail Mark joint
  section line Datum steel 0,0 100,0
space /L1/a room X1..X2 Y1..Y2
space /L1/b room X2..X3 Y1..Y2
space /out outside:1
boundary /L1/a /out
boundary /L1/b /out
boundary /L1/a /L1/b
  attach mark Mark edge:E room:/L1/b at:0.25 span:600 scope:section`;
  const m = parse(input), wider = parse(input.replace("span:600", "span:700"));
  const expected = (span: number) => [
    { label: "mark", detail: "Mark", room: "/L1/b", at: 0.25, span, scope: "section", edge: "E" },
  ];
  for (const [a, b, from, to] of [[m, wider, 600, 700], [wider, m, 700, 600]] as const) {
    assert.deepEqual(JSON.parse(toCanonical(a)).boundaries[0].attachments, expected(from));
    const field = semanticDiff(a, b).boundaries.changed[0]!.fields[0]!;
    assert.equal(field.field, "attachments");
    assert.deepEqual(JSON.parse(field.from!), expected(from));
    assert.deepEqual(JSON.parse(field.to!), expected(to));
  }
  const f = derive(m), j = f.joints![0]!;
  assert.deepEqual([j.room, j.datum, j.origin, j.inward.x, j.station, j.span],
    ["/L1/b", 100, { x: 3000, y: 1250 }, 1, 1250, 600]);
  assert.deepEqual([949, 950, 1550, 1551].map(at =>
    sectionForm(f, { axis: "Y", at, look: "N" }).replacements?.map(r => r.detail) ?? []),
    [[], ["Mark"], ["Mark"], []]);
  assert.deepEqual(f.plans[0]!.replacements ?? [], []);
  assert.deepEqual(sectionForm(derive(wider), { axis: "Y", at: 1551, look: "N" })
    .replacements!.map(r => r.detail), ["Mark"]);
});

const joints = read("fixtures/joints.muro");
const stair = source("contract-detail-stair");
const expectedReads = {
  wall: { t: 220, half: 110, bottom: 0, top: 3950 },
  floor: { floor: -120, slab: 200, floorBase: -320 },
  ceiling: { ceiling: 2850, ceilingTop: 2880 },
  roof: { roof: 3600, roofBase: 3400, roofT: 200, eave: -500 },
  return: { returnT: 160 },
  member: { memberWidth: 6000, memberDepth: 400, memberTop: 2700, memberBase: 2200 },
  stair: { tread: 300, riser: 173, width: 1200, waist: 200, rail: 900,
    step: 1, rise: 3400, curb: 60, wall: 560, floor: 1843, slab: 200 },
};

// Exercise the expression evaluator, including every host dimension used by a note.
function readHost(input: string, name: string, values: Record<string, number>) {
  const row = "detail " + name + " joint";
  const note = Object.keys(values).map(field => "{host." + field + "}").join(" ");
  const m = parse(input.replace(row, row + '\n  section note Read 0,0 50,50 "' + note + '"'));
  assert.deepEqual(checkDiagnostics(m), []);
  const j = derive(m).joints!.find(j => j.name === name)!;
  const label = j.shapes.find(s => s.id === "Read");
  assert.ok(label?.kind === "note");
  assert.equal(label.text, Object.values(values).join(" "));
  for (const [key, expected] of Object.entries(values)) {
    const actual = j.values[key as keyof typeof j.values];
    assert.ok(actual !== undefined && Math.abs(actual - expected) < 1e-6, key);
  }
}

test("D20 D21 D22 D23 D24 D25 D26 each schema host read resolves in the selected placement", () => {
  assert.deepEqual(Object.keys(schema.joints).sort(), Object.keys(expectedReads).sort());
  for (const [target, values] of Object.entries(expectedReads)) {
    assert.deepEqual([...schema.joints[target].read].sort(), Object.keys(values).sort(), target);
  }
  readHost(joints, "Foot", { ...expectedReads.wall, ...expectedReads.floor, ...expectedReads.ceiling });
  readHost(joints, "Corner", expectedReads.return);
  readHost(joints, "Beam", expectedReads.member);
  readHost(joints, "Eave", expectedReads.roof);
  const { wall, ...curb } = expectedReads.stair;
  readHost(stair, "Edge", curb);
  readHost(stair.replace("curb:60", "wall:560").replaceAll("host.curb", "host.wall"), "Edge", { wall });
});

test("D20 D21 D22 D23 bound dimensions determine the corresponding solid faces", () => {
  const input = joints.replace("h:3100 slab:200", "h:3100").replace("match slab 200", "bind slab 240")
    .replace("bind top 3950", "bind top 3950\n  bind bottom 140");
  const f = derive(parse(input)), bodies = formBodies(f);
  const foot = f.joints!.find(j => j.label === "foot")!;
  const wall = bodies.filter(b => b.ref === foot.boundaryRef);
  assert.deepEqual(wall.map(b => [Math.min(...b.bottom), Math.max(...b.top)]), [[140, 3400], [3600, 3950]]);
  const ranges = (kind: string) => [...new Set(bodies.filter(b => b.kind === kind)
    .map(b => [Math.min(...b.bottom), Math.max(...b.top)].join(" ")))].sort();
  assert.deepEqual(ranges("floor"), ["-240 0", "-360 -120"]);
  assert.deepEqual(ranges("ceiling"), ["2850 2880"]);
  assert.deepEqual(ranges("roof"), ["3400 3600"]);
  const bindings = Object.values(schema.joints as Record<string, { bind: string[] }>).flatMap(row => row.bind);
  assert.deepEqual(f.joints!.flatMap(j => Object.keys(j.decisions ?? {})).sort(), bindings.sort());
});

test("D20 D21 D22 D23 D24 D25 D26 every allowed target and projection receives material", () => {
  const input = joints.replace("top:2700", "top:1300")
    .replace("match memberDepth 400", `match memberDepth 400
  plan part Web steel -300,-80 300,-80 300,80 -300,80
  plan replace member Web.p1 Web.p3`)
    .replace("match returnT 160", `match returnT 160
  section part Seal concrete 220,0 500,0 500,200 220,200
  section replace return Seal.p1 Seal.p3`).replace("corner:W scope:plan", "corner:W scope:both");
  const f = derive(parse(input));
  assert.deepEqual(f.plans[0]!.replacements!.flatMap(r => r.paths.map(p => p.id)).sort(),
    ["Core", "End", "Return", "Web"]);
  for (const [at, paths] of [[0, ["Seal"]], [3000, ["Base", "Beam", "Board", "Flash", "Pan", "Slab", "Upstand"]]] as const) {
    const s = sectionForm(f, { ...cut, at });
    assert.deepEqual(s.replacements!.flatMap(r => r.paths.map(p => p.id)).sort(), paths);
  }
  const finished = stair.replace("  section part Strip steel 0,0 35,0 35,host.curb 0,host.curb",
    "  section part Finish stone 0,-20 host.tread,-20 host.tread,0 0,0\n  section replace stair Finish.p1 Finish.p3")
    .replace("at:side side:right on:G scope:local", "at:step on:G scope:section");
  const steps = derive(parse(finished));
  const slices = sectionForm(steps, { axis: "Y", at: 4300, look: "N" }).replacements!;
  assert.equal(slices.length, 9);
  for (const [i, r] of slices.entries()) {
    const x = 1800 + i * 300, z = 1670 + (i + 1) * 173;
    assert.ok(Math.abs(r.clip.left - x) < 1e-6 && Math.abs(r.clip.right - x - 300) < 1e-6);
    assert.deepEqual([r.clip.bottom, r.clip.top, r.paths[0]!.id], [z - 20, z, "Finish"]);
  }
  const pairs = [...f.joints!, ...steps.joints!].flatMap(j =>
    (j.windows ?? []).map(w => w.target + " " + w.view));
  const expected = Object.entries(schema.joints as Record<string, { replace: string[] }>)
    .flatMap(([target, spec]) => spec.replace.map(view => target + " " + view));
  assert.deepEqual([...new Set(pairs)].sort(), expected.sort());
});

test("D27 stair sites use the selected flight or landing and their own elevation", () => {
  const sites = ["step", "start", "end", "landing", "rail", "post", "side"];
  assert.deepEqual([...schema.rows["stair.attach"].at].sort(), [...sites].sort());
  const rows = sites.map(site => "  attach " + site + " Edge at:" + site +
    " on:" + (site === "landing" ? "M" : "G") +
    (["rail", "post", "side"].includes(site) ? " side:right" : "") + " scope:local").join("\n");
  const f = derive(parse(stair.replace(/  attach edge.*/, rows)));
  const bySite = (site: string) => f.joints!.filter(j => j.label === site);
  const levels = (site: string) => bySite(site).map(j => j.datum);
  assert.deepEqual(levels("step"), Array.from({ length: 9 }, (_, i) => 1670 + (i + 1) * 173));
  assert.deepEqual(levels("landing"), [1670]);
  assert.deepEqual(levels("start"), [1670]);
  assert.deepEqual(levels("end"), [3400]);
  assert.deepEqual(levels("side"), [1843]);
  const posts = [1, 4, 7, 9].map(i => 1670 + 173 * i);
  assert.deepEqual(levels("post"), posts);
  assert.deepEqual(levels("rail"), posts.map(z => z + 900 + 173 / 2));
  assert.equal(bySite("side")[0]!.origin.y, 3720);
  assert.deepEqual(f.plans[0]!.replacements ?? [], []);
  assert.deepEqual(sectionForm(f, { axis: "Y", at: 4300, look: "N" }).replacements ?? [], []);
});

test("D28 D30 competing decisions, missing owners and failed comparisons keep their source", () => {
  for (const [input, line, message] of [
    [joints.replace("match t 220", "bind t 220"), 51, /Competing t.*line 21.*line 51.*line 8.*line 50/],
    [joints.replace("member:/beam", "member:/other"), 58, /beam misses member \/other/],
    [joints.replace("match slab 200", "match slab 250"), 11, /slab is 200 mm, expected 250 mm.*line 50.*#foot/],
  ] as const) {
    const diagnostics = checkDiagnostics(parse(input));
    assert.deepEqual(diagnostics.map(d => [d.code, d.severity, d.line]), [["GEO03", "error", line]]);
    assert.match(diagnostics[0]!.message, message);
  }
});

test("D29 use imports a dimension or a single named part under its local identifier", () => {
  const input = source("shared-joint-length");
  const facing = (s: string) => derive(parse(s)).joints!.find(j => j.label === "tread")!.shapes;
  const part = facing(input)[0]!;
  assert.ok(part.kind === "part");
  assert.deepEqual([part.id, part.material, part.start.y, part.segments[1]!.end.y], ["Facing", "stone", -20, 0]);
  const alias = input.replace("use finish Base thickness\n  section part Facing stone 0,-finish host.tread,-finish host.tread,0 0,0",
    "use facing Base Trim\n  section dim Depth facing.p1 facing.p3 40");
  const shapes = facing(alias);
  assert.deepEqual(shapes.map(s => s.id), ["facing", "Depth"]);
  assert.deepEqual(shapes[1], { kind: "dim", id: "Depth", view: "section",
    a: { x: 0, y: 0 }, b: { x: 20, y: 90 }, offset: 40 });
});

test("D09 a typed detail supplies the operation and preserves carried placement attributes", () => {
  const m = parse(source("opening-elevation")
    .replace("detail:Front", "detail:Front spec:Unit fire:FR30 style:curtain-wall panels:4")
    .replace("window W edge:S", "window W edge:S name:West"));
  const record = JSON.parse(toCanonical(m));
  const attrs = { fire: "FR30", panels: 4, spec: "Unit", style: "curtain-wall" };
  assert.deepEqual(record.assets.W, { kind: "window", attrs: { ...attrs, detail: "Front" } });
  assert.deepEqual(record.boundaries[0].openings, [{
    kind: "window", ref: "W", detail: "Front", w: 1400, h: 1550, at: 0.5, edge: "S", attrs: { ...attrs, name: "West" },
  }]);
  const o = derive(m).openings[0]!;
  assert.deepEqual([o.name, o.asset, o.detail, o.style, o.panels], ["West", "W", "Front", "curtain-wall", 4]);
});

test("D01 D19 a joint keeps its instructions and its explicit host choices in canonical data", () => {
  const record = JSON.parse(toCanonical(parse(joints)));
  assert.equal(record.details.Corner.joint, true);
  assert.deepEqual(record.details.Corner.rows[0], ["match", "returnT", "160"]);
  const attachments = record.boundaries.flatMap((b: { attachments?: unknown[] }) => b.attachments ?? []);
  const common = { room: "/L1/room", at: 0.5, span: 1200, scope: "both" };
  assert.deepEqual(attachments, [
    { ...common, label: "beam", detail: "Beam", span: 1, member: "/beam" },
    { ...common, label: "ceiling", detail: "Soffit" },
    { ...common, label: "coping", detail: "Cap", roof: "/roof" },
    { ...common, label: "eave", detail: "Eave", roof: "/roof" },
    { ...common, label: "foot", detail: "Foot", area: "bay" },
    { ...common, label: "return", detail: "Corner", at: 0, span: 1, scope: "plan", corner: "W" },
  ]);
});

test("D27 both differences and placement origins keep the selected side", () => {
  const left = parse(stair.replace("side:right", "side:left")), right = parse(stair);
  const expected = (side: string) => [{ label: "edge", detail: "Edge", at: "side", scope: "local", on: "G", side }];
  for (const [a, b, from, to, y] of [[left, right, "left", "right", 4880], [right, left, "right", "left", 3720]] as const) {
    assert.deepEqual(JSON.parse(toCanonical(a)).spaces["/L1/s"].stair.attachments, expected(from));
    assert.equal(derive(a).joints![0]!.origin.y, y);
    const changes = semanticDiff(a, b).spaces.changed;
    assert.deepEqual(changes.map(c => [c.path, c.fields.map(f => f.field)]), [["/L1/s", ["stair"]]]);
    const [field] = changes[0]!.fields;
    assert.deepEqual(JSON.parse(field!.from!).attachments, expected(from));
    assert.deepEqual(JSON.parse(field!.to!).attachments, expected(to));
  }
});
