import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { formBodies } from "../src/core/bodies.js";
import { sectionForm } from "../src/core/section.js";
import { derive } from "../src/core/derive.js";
import { checkDiagnostics } from "../src/core/diagnose.js";
import { toCanonical } from "../src/core/model.js";
import { parse, parseFiles } from "../src/core/parse.js";
import { parseFile } from "../src/parse-file.js";

const building = `grid X 0 9600
grid Y 0 4800
level L1 100 h:3000 slab:200
space /L1/a room X1..X2 Y1..Y2
space /out outside:1`;

const layers = {
  types: "asset W window w:1200 h:1400 sill:600 style:sliding from-start:300",
  plan: `boundary /L1/a /out
  window W edge:S name:First
  window W edge:N name:Explicit w:1200 at:0.5 style:fixed`,
  revise: "over asset W w:1500 h:1600 sill:700 style:hinged from-start:500",
};

function read(order: string[], version = "2.0", files: Record<string, string> = {}) {
  return parseFiles({
    ...layers,
    ...files,
    main: [`muro ${version}`, building, ...order.map(f => "import " + f)].join("\n"),
  }, "main");
}

test("2.0 resolves previously placed windows from the winning type, preserving explicit equal values", () => {
  const after = read(["types", "plan", "revise"]);
  const before = read(["types", "revise", "plan"]);
  assert.deepEqual(toCanonical(after), toCanonical(before));
  assert.deepEqual(checkDiagnostics(after), []);
  const f = derive(after);
  const a = f.openings.find(o => o.name === "First")!;
  const b = f.openings.find(o => o.name === "Explicit")!;
  assert.deepEqual([a.w, a.z0, a.z1, a.style, a.cx], [1500, 800, 2400, "hinged", 1250]);
  assert.deepEqual([b.w, b.z0, b.z1, b.style, b.cx], [1200, 800, 2400, "fixed", 4800]);
});

test("set edits keep their typed overrides and replace an inherited position as a unit", () => {
  const edit = `over /L1/a /out
  = window First w:1200 hinge:R from-end:150
  - window Explicit
  + window W name:New edge:N`;
  const m = read(["types", "plan", "edit", "revise"], "2.0", { edit });
  const [a, b] = m.boundaries[0]!.openings;
  assert.deepEqual([a!.w, a!.h, a!.hinge, a!.gap], [1200, 1600, "R", { end: "end", mm: 150 }]);
  assert.equal(a!.attrs.hinge, undefined);
  assert.deepEqual([b!.w, b!.h, b!.attrs.name], [1500, 1600, "New"]);
  assert.deepEqual(checkDiagnostics(m), []);
});

test("a weaker late opinion does not change the type, and pre-2.0 openings retain declaration-time defaults", () => {
  const main = `muro 2.0\n${building}\nimport types\nimport plan\nimport revise\nover asset W w:999`;
  const m = parseFiles({ main, ...layers }, "main");
  assert.equal(m.boundaries[0]!.openings[0]!.w, 1500);
  const old = read(["types", "plan", "revise"], "1.9");
  assert.equal(old.assets.get("W")!.attrs.w, 1500);
  assert.equal(old.boundaries[0]!.openings[0]!.w, 1200);
});

test("report an invalid late inherited value at the actual placement, including an added instance", () => {
  const files = {
    types: "asset D door w:900",
    plan: "boundary /L1/a /out",
    add: "over /L1/a /out\n  + door D name:One edge:S",
    revise: "over asset D w:bad",
  };
  assert.throws(() => read(["types", "plan", "add", "revise"], "2.0", files), /add:line 2:.*w.*bad/);
});

test("a version line after an import still selects the final type in 2.0", () => {
  const main = `${building}\nimport types\nimport plan\nmuro 2.0\nimport revise`;
  assert.equal(parseFiles({ main, ...layers }, "main").boundaries[0]!.openings[0]!.w, 1500);
});

const source = (name: string) =>
  readFileSync(new URL("../conformance/cases/" + name + "/main.muro", import.meta.url), "utf8");
const typed = source("typed-details");

test("a type reference and a detail survive composition, canonical output and derivation", () => {
  const m = parse(typed);
  assert.deepEqual(checkDiagnostics(m), []);
  const json = JSON.parse(toCanonical(m));
  assert.equal(json.assets.W.attrs.detail, "Bay");
  assert.deepEqual(json.boundaries[0].openings.map((o: {ref: string; detail: string}) => [o.ref, o.detail]),
    [["Pair", "Entry"], ["W", "Bay"]]);
  const f = derive(m);
  assert.deepEqual(f.openings.map(o => o.asset), ["Pair", "W"]);
  assert.deepEqual(f.openings.map(o => o.ref), f.detailInstances!.map(d => d.ref));
  const old = read(["types", "plan"], "1.9");
  assert.ok(derive(old).openings.every(o => !("asset" in o)));
});

test("moving a shared detail to the type keeps both host thicknesses, bodies and section cuts", () => {
  const direct = source("detail-hosts");
  const inherited = direct.replace("boundary /", "asset W window w:1500 h:1360 sill:740 detail:Bay\nboundary /")
    .replaceAll("window detail:Bay", "window W");
  const a = derive(parse(direct)), b = derive(parse(inherited));
  assert.deepEqual(b.detailInstances, a.detailInstances);
  assert.deepEqual(formBodies(b), formBodies(a));
  const cut = { axis: "X", at: 2100, look: "W" } as const;
  assert.deepEqual(sectionForm(b, cut), sectionForm(a, cut));
});

test("another detail on one placement must keep the specified type size", () => {
  const other = typed.slice(typed.indexOf("detail Bay"), typed.indexOf("asset Pair")).replace("detail Bay", "detail Other");
  const s = typed.replace("asset Pair", other + "asset Pair").replace("window W name:N3", "window W detail:Other name:N3");
  assert.equal(derive(parse(s)).openings[1]!.detail, "Other");
  assert.throws(() => parse(s.replace("Other\n  plan point L 0,0", "Other\n  plan point L 100,0")),
    /Asset W.*w:2200.*Other.*w:2100/);
});

test("type dimensions must agree with the detail even for unused types and later revisions", () => {
  assert.throws(() => parse(typed.replace("w:1800", "w:1750")), /Asset Pair.*w:1750.*Entry.*w:1800/);
  assert.throws(() => parse(typed.replace("h:2350", "h:2200")), /Asset Pair.*h:2200.*Entry.*h:2350/);
  assert.throws(() => parse(typed + "asset X window detail:Bay sill:500"), /Asset X.*sill:500.*Bay.*sill:680/);
  assert.throws(() => parse(typed + "asset X window detail:Missing"), /Unknown opening detail/);
  assert.throws(() => parse(typed + "asset X door detail:Bay"), /floor level/);
  assert.throws(() => parse(typed + "asset X component detail:Bay"), /door or window asset/);
  assert.throws(() => parse(typed.replace("style:fixed", "style:fixed insert:left")), /placement/);
  assert.throws(() => parse(typed.replace("window W name:N3", "window W w:2200 name:N3")), /supplies both/);
  assert.throws(() => parseFiles({ main: typed + "import change", change: "over asset Pair w:1750" }, "main"),
    /Asset Pair.*w:1750.*Entry.*w:1800/);
  const updated = parseFiles({ main: typed.replace(" detail:Entry edge:S", " edge:S") + "import change", change: "over asset Pair detail:Entry" }, "main");
  assert.equal(updated.boundaries[0]!.openings[0]!.detail, "Entry");
});

test("an imported revision can supply the binding for a placement that already requests insertion", () => {
  const main = source("detail-hosts").replace("boundary /", "asset W window style:fixed\nboundary /")
    .replaceAll("window detail:Bay", "window W") + "\nimport bindings";
  const m = parseFiles({main, bindings: "over asset W detail:Bay"}, "main");
  const f = derive(m);
  assert.deepEqual(f.openings.map(o => [o.asset, o.w]), [["W", 1500], ["W", 1500]]);
  assert.equal(sectionForm(f, { axis: "X", at: 2100, look: "W" }).replacements!.length, 1);
  assert.throws(() => parse(main.replace("import bindings", "")), /require a detail/);
});

test("the five-storey archive keeps each local drawing in its door or window type", () => {
  const m = parseFile("test/fixtures/riverside-archive/main.muro");
  const placed = m.boundaries.flatMap(b => b.openings);
  const doors = placed.filter(o => o.ref === "Pair");
  const windows = placed.filter(o => o.ref === "WBay");
  assert.equal(doors.length, 41);
  assert.deepEqual(doors.filter(o => o.detail === "Entry").map(o => o.attrs.name), ["E3"]);
  assert.ok(doors.every(o => o.w === 1800 && o.h === 2350 && o.attrs.style === "sliding-double"));
  assert.equal(windows.length, 15);
  assert.ok(windows.every(o => o.detail === "ReadingBay" && o.w === 2200 && o.h === 1700));
  assert.ok(windows.some(o => o.attrs.name === "N3"));
  assert.deepEqual(placed.filter(o => o.detail && !o.ref), []);
});
