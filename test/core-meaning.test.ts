import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { formBodies } from "../src/core/bodies.js";
import { derive } from "../src/core/derive.js";
import { checkDiagnostics } from "../src/core/diagnose.js";
import { renderDiff, semanticDiff, type ModelDiff } from "../src/core/diff.js";
import { toCanonical, type Model } from "../src/core/model.js";
import { parse, parseFiles } from "../src/core/parse.js";
import { checkDrawings, diffDrawings, loadDrawingSet } from "../src/drawing-file.js";

const read = (file: string) => readFileSync(file, "utf8");
const directory = "test/fixtures/revision";
const source = read(directory + "/main.muro");
const ceiling = source.replace("floor-z:L1+100", "ceiling-z:L1+2700");
const fields = JSON.parse(read("src/schema.json")).canonical as {
  records: Record<string, string[]>, nested: Record<string, string[]>
};

function change(text: string, from: string, to: string): string {
  assert.equal(text.split(from).length, 2, "Expected exactly one source occurrence of " + from);
  assert.notEqual(from, to);
  return text.replace(from, to);
}

function checked(text: string) {
  const model = parse(text);
  assert.deepEqual(checkDiagnostics(model), []);
  return model;
}

// Each witness edits the source, fixes both expected leaf values independently
// and names the affected record. A change to an unrelated field cannot satisfy it.
type Edit = [record: string, leaf: string, from: string, to: string, before: unknown, after: unknown];
const edits: [string, Edit[]][] = [
  [read("conformance/cases/detail-contact/main.muro"), [
    ["placements", "placements.trim.edge", "edge:W", "edge:E", "W", "E"],
    ["placements", "placements.trim.offset", "offset:100,0", "offset:200,0", "100,0", "200,0"],
  ]],
  [read("conformance/cases/detail-grid/main.muro")+"space /out outside:1\nboundary /L1/r /out t:160\n", [
    ["placements", "placements.row.count", "count:3", "count:5", 3, 5],
    ["placements", "placements.row.span", "span:80", "span:60", 80, 60],
    ["placements", "placements.side.angle", "angle:90", "angle:45", "90", "45"],
  ]],
  [source, [
    ["root", "muro", "2.0.0", "2.0", "2.0.0", "2.0"],
    ["root", "mode", "name Studio", "mode spatial\nname Studio", undefined, "spatial"],
    ["root", "name", "name Studio", "name House", "Studio", "House"],
    ["origin", "origin.epsg", "epsg:6677", "epsg:6678", 6677, 6678],
    ["origin", "origin.easting", "easting:1", "easting:11", 1, 11],
    ["origin", "origin.northing", "northing:2", "northing:22", 2, 22],
    ["origin", "origin.elevation", "elevation:3", "elevation:0", 3, 0],
    ["origin", "origin.vertical", "vertical:6695", "vertical:6696", 6695, 6696],
    ["root", "azimuth", "azimuth Y 0", "azimuth Y 90", 0, 90],
    ["grid", "grid.X.1", "grid X 0 4000", "grid X 0 4050", 4000, 4050],
    ["frames", "frames.AB.angle", "angle:12", "angle:15", 12, 15],
    ["root", "axes.D0.0", "D0 X1,Y1", "D0 X1+200,Y1", "X1,Y1", "X1+200,Y1"],
    ["levels", "levels.L1.h", "h:3200", "h:3300", 3200, 3300],
    ["assets", "assets.D.attrs.name", "name:Leaf", "name:Panel", "Leaf", "Panel"],
    ["root", "polygons./L1.0.0", "-1000,-1000", "-1200,-1000", -1000, -1200],
    ["zones", "zones./L1.attrs.name", "name:First", "name:Floor", "First", "Floor"],
    ["spaces", "spaces./L1/r.attrs.name", "name:Rm", "name:Room", "Rm", "Room"],
    ["spaces.areas", "spaces./L1/r.areas.0.attrs.floor-z", "L1+100", "L1+250", "L1+100", "L1+250"],
    ["boundaries", "boundaries.2.attrs.spec", "spec:Blk", "spec:Brick", "Blk", "Brick"],
    ["openings", "boundaries.2.openings.0.attrs.sill", "sill:500", "sill:900", 500, 900],
    ["segs", "boundaries.1.segs.0.attrs.fire", "fire:60", "fire:90", 60, 90],
    ["boundaries.attachments", "boundaries.3.attachments.0.span", "span:400", "span:450", 400, 450],
    ["columns", "columns.0.attrs.spec", "spec:RC", "spec:Steel", "RC", "Steel"],
    ["beams", "beams./b.w", "w:400 d:700", "w:440 d:700", 400, 440],
    ["foundations", "foundations./p.top", "top:-600", "top:-550", -600, -550],
    ["roofs", "roofs./r.attrs", "qa.tag:1", "qa.tag:2", {"qa.tag":1}, {"qa.tag":2}],
    ["details", "details.Trim.rows.0.3", "Plate steel", "Plate wood", "steel", "wood"],
    ["paths", "paths./arch.start", "arch X1,Y1", "arch X1,Y1+10", "X1,Y1", "X1,Y1+10"],
    ["paths.steps", "paths./arch.steps.0.via", "X1-200", "X1-220", "X1-200,Y1+3000", "X1-220,Y1+3000"],
  ]],
  [read("conformance/cases/diagnostic-opn14/main.muro").replace(" w:1500","").replace(" h:1900",""), [
    ["openings.requested", "boundaries.0.openings.0.requested.w", "w:1600", "w:1700", 1600, 1700],
  ]],
  [ceiling, [
    ["spaces.areas", "spaces./L1/r.areas.0.attrs.ceiling-z", "L1+2700", "L1+2800", "L1+2700", "L1+2800"],
  ]],
  [read("conformance/cases/grid-relative-members/main.muro").replace("muro 1.7", "muro 2.0.0"), [
    ["columns.sections", "columns.0.sections.0.w", "w:600", "w:650", 600, 650],
  ]],
  [read("conformance/cases/surfaces/main.muro").replace("muro 2.0\n", "muro 2.0.0\n") + "\n  trim W /west -400\n", [
    ["roofs.trim", "roofs./r.trim.dy", "/west -400", "/west -420", -400, -420],
    ["roofs.lining", "roofs./r.lining.t", "lining 100 30", "lining 100 40", 30, 40],
    ["spaces.profiles", "spaces./L1/w.profiles.floor.1.1", "L1+280 ", "L1+300 ", "L1+280", "L1+300"],
  ]],
  [read("conformance/cases/stair-path/main.muro")
    .replace("space /L1/s", "detail Trim joint\n  section part Plate steel 0,50 10,50 10,200 0,200\nspace /L1/s")
    .replace("width:1200", "width:1=1200,10=1100")
    .replace("clearance:2100", "clearance:2100\n  attach trim Trim at:start scope:section"), [
    ["spaces.stair", "spaces./L1/s.stair.parts.0.name", "flight F", "flight First", "F", "First"],
    ["flight", "spaces./L1/s.stair.parts.2.risers", "width:1200 risers:10", "width:1200 risers:11", 10, 11],
    ["flight.width", "spaces./L1/s.stair.parts.0.width.0.mm", "1=1200", "1=1220", 1200, 1220],
    ["landing", "spaces./L1/s.stair.parts.1.z", "L1+1670", "L1+1680", "L1+1670", "L1+1680"],
    ["stair.build", "spaces./L1/s.stair.build.rail", "rail:900", "rail:950", 900, 950],
    ["stair.attachments", "spaces./L1/s.stair.attachments.0.at", "at:start", "at:end", "start", "end"],
  ]],
];

test("every variable canonical root field, record and attribute owner has a source edit", () => {
  const cases = edits.flatMap(([, rows]) => rows);
  const records = {...fields.records, ...fields.nested};
  const doc = JSON.parse(toCanonical(checked(source)));
  assert.equal(doc.format, "koyu-canonical/2.1");
  assert.equal(doc.unit, "mm");
  const roots = cases.map(([, leaf]) => leaf.split(".")[0]!);
  assert.deepEqual([...new Set(["format", "unit", ...roots])].sort(), [...fields.records.root!].sort());
  assert.deepEqual([...new Set(cases.map(([record]) => record))].sort(), Object.keys(records).sort());
  const owners = Object.keys(records).filter(key => records[key]!.includes("attrs"));
  const exercised = cases.filter(([, leaf]) => leaf.split(".").includes("attrs")).map(([record]) => record);
  assert.deepEqual([...new Set(exercised)].sort(), owners.sort());
});

// The comparison reports edits to areas and columns as removals and additions.
// Read the old and new values independently, even inside a compound field.
function assertEdit(d: ModelDiff, path: string[], from: unknown, to: unknown) {
  const [root, id, key, ...tail] = path;
  if (root === "mode") return assert.deepEqual(d.mode, {from:from ?? "building", to:to ?? "building"});
  if (root === "muro") return assert.deepEqual(d.version, {from,to});
  if (root === "name" || root === "azimuth") return assert.deepEqual(d[root], {from,to});
  if (root === "origin") return assert.deepEqual(d.origin, [{field:id, from:String(from), to:String(to)}]);
  if (root === "grid") return assert.deepEqual(d.grid, [{axis:"X", name:"X2", kind:"moved", from, to}]);
  if (root === "columns") {
    const label = (value: unknown) => key === "attrs" ? `500 square L1 x:X1,X2 name:C spec:${value}`
      : `800 square d:900 L1,L2 at:X1+150,Y1-75 section L2 w:${value} d:700`;
    return assert.deepEqual(d.columns, {added:[{at:1,label:label(to)}], removed:[{at:1,label:label(from)}], changed:[]});
  }
  if (root === "polygons") {
    const area = (x: unknown) => x === -1000 ? "48.00 m2" : "48.80 m2";
    return assert.deepEqual(d.polygons.changed, [{path:id,fields:[{field:"area",from:area(from),to:area(to)}]}]);
  }
  if (key === "openings" && tail[1] === "requested") {
    return assert.deepEqual(d.boundaries.changed, [{between:["/L1/a","/out"],
      fields:["window N3 requested.w","window N3 w"].map(field=>({field,from:String(from),to:String(to)}))}]);
  }
  const changed = root === "boundaries" ? d.boundaries.changed.find(b => b.edge === ["E","N","S","W"][Number(id)])
    : root === "levels" || root === "assets" || root === "spaces" || root === "zones" || root === "frames" || root === "axes"
      ? d[root]?.changed.find(c => c.path === id)
      : d.members?.[root as keyof NonNullable<ModelDiff["members"]>]?.changed.find(c => c.path === id);
  assert.ok(changed, "Missing record for " + path.join("."));
  if (key === "areas") {
    const area = (side: "from" | "to") => {
      const entry = changed.fields.find(f => f.field === "area" && f[side] !== undefined);
      return JSON.parse(entry![side]!).attrs[tail.at(-1)!];
    };
    return assert.deepEqual([area("from"),area("to")], [from,to]);
  }
  if (root === "placements" || root === "roofs" || root === "paths" || root === "details" || root === "beams" || root === "foundations"
    || key === "stair" || key === "profiles" || key === "attachments") {
    const field = changed.fields.find(f => f.field === key);
    assert.ok(field);
    const leaf = (json: string) => tail.reduce((v,k) => v[k], JSON.parse(json));
    return assert.deepEqual([leaf(field.from!),leaf(field.to!)], [from,to]);
  }
  const field = key === "openings" ? "window Window sill" : key === "segs" ? "seg Seg fire"
    : root === "axes" ? "from" : path.at(-1);
  assert.deepEqual(changed.fields, [{field, from:String(from), to:String(to)}]);
}

for (const [text, rows] of edits) {
  for (const [, leaf, from, to, before, after] of rows) {
    test("a change to " + leaf + " survives composition, canonical JSON and both diff directions", () => {
      const a = checked(text), b = checked(change(text, from, to));
      const path = leaf.split(".");
      const value = (m: Model) => path.reduce((v, key) => v[key], JSON.parse(toCanonical(m)));
      assert.deepEqual(value(a), before);
      assert.deepEqual(value(b), after);
      for (const [left, right, oldValue, newValue] of [[a,b,before,after], [b,a,after,before]] as const) {
        const diff = semanticDiff(left, right);
        assertEdit(diff, path, oldValue, newValue);
        assert.ok(renderDiff(diff).length, "No text for " + leaf);
      }
    });
  }
}

function equivalent(left: string, right: string) {
  const a = checked(left), b = checked(right);
  assert.equal(toCanonical(a), toCanonical(b));
  assert.deepEqual(derive(a), derive(b));
  for (const d of [semanticDiff(a,b), semanticDiff(b,a)]) {
    assert.deepEqual(d, semanticDiff(a,a));
    assert.deepEqual(renderDiff(d), []);
  }
}

test("areas on the same footprint sort by their full attributes across source and field order", () => {
  const floor = "  area X1..X2 Y1..Y1+1000 name:Desk floor-z:L1+100";
  const ceiling = "  area X1..X2 Y1..Y1+1000 name:Ceiling ceiling-z:L1+2800";
  equivalent(change(source, floor, floor + "\n" + ceiling), change(source, floor, ceiling + "\n" + floor));
});

test("column selectors and attribute order make no difference to identity", () => {
  equivalent(source, change(source, "x:X1,X2 name:C spec:RC", "x:X2,X1 spec:RC name:C"));
});

test("two distinct column attributes cannot cancel against a single quoted label", () => {
  const a = checked(source), b = checked(change(source, "name:C spec:RC", 'name:"C spec:RC"'));
  assert.notEqual(toCanonical(a), toCanonical(b));
  const {added, removed} = semanticDiff(a,b).columns;
  assert.equal(added.length, 1);
  assert.equal(removed.length, 1);
  assert.notEqual(added[0]!.label, removed[0]!.label);
});

test("an edited opening and segment are visible alongside a second edit on the same boundary", () => {
  const revised = source.replace("sill:500", "sill:900").replace("spec:Blk", "spec:RC")
    .replace("edge:N", "edge:N t:150").replace("fire:60", "fire:90");
  const d = semanticDiff(checked(source), checked(revised));
  assert.deepEqual(d.boundaries.changed, [
    {between:["/L1/r","/out"],edge:"N",fields:[{field:"t",to:"150"}, {field:"seg Seg fire",from:"60",to:"90"}]},
    {between:["/L1/r","/out"],edge:"S",fields:[{field:"spec",from:"Blk",to:"RC"}, {field:"window Window sill",from:"500",to:"900"}]},
  ]);
});

test("sill, floor and ceiling edits agree across model diff, solid heights, section and schedule", () => {
  const load = (text: string) => loadDrawingSet(resolve(directory, "drawings.muro"),
    p => p === resolve(directory, "main.muro") ? text : undefined);
  const a = load(source), b = load(change(source,"sill:500","sill:900")), c = load(change(source,"L1+100","L1+250"));
  const low = load(ceiling), high = load(change(ceiling, "L1+2700", "L1+2800"));
  for (const set of [a,b,c,low,high]) {
    const {errors, warnings} = checkDrawings(set);
    assert.deepEqual(errors, []);
    assert.deepEqual(warnings, []);
  }
  const heights = (m: Model) => derive(m).openings.map(o => [o.z0, o.z1]);
  assert.deepEqual(heights(a.model), [[500,2100]]);
  assert.deepEqual(heights(b.model), [[900,2500]]);
  const floor = (m: Model) => formBodies(derive(m)).filter(b => b.kind === "floor").flatMap(b => b.top);
  assert.equal(Math.max(...floor(a.model)), 100);
  assert.equal(Math.max(...floor(c.model)), 250);
  const underside = (m: Model) => formBodies(derive(m)).filter(b => b.kind === "ceiling").flatMap(b => b.bottom);
  assert.equal(Math.min(...underside(low.model)), 2700);
  assert.equal(Math.min(...underside(high.model)), 2800);
  assert.deepEqual(diffDrawings(a,b), {buildingChanged:true, sourceChanged:false, settings:[], affected:["A2","A3"], added:[], removed:[]});
  assert.deepEqual(diffDrawings(a,c).affected, ["A2"]);
  assert.deepEqual(diffDrawings(low,high).affected, ["A2"]);
  assert.deepEqual(semanticDiff(a.model,b.model).boundaries.changed[0]?.fields,
    [{field:"window Window sill", from:"500", to:"900"}]);
  const delta = semanticDiff(a.model,c.model).spaces.changed[0]?.fields;
  assert.ok(delta);
  assert.deepEqual(delta.map(f => [f.field, f.from && JSON.parse(f.from).attrs["floor-z"], f.to && JSON.parse(f.to).attrs["floor-z"]]),
    [["area", undefined, "L1+250"], ["area", "L1+100", undefined]]);
});

test("API, CLI and MCP agree on canonical order, before/after values and an otherwise unchanged window", t => {
  const dir = mkdtempSync(join(tmpdir(), "koyu-meaning-"));
  t.after(() => rmSync(dir, { recursive:true, force:true }));
  const file = join(dir, "before.muro"), after = join(dir, "after.muro");
  const before = change(source, "asset D door w:800 name:Leaf", "asset 2 door w:800\nasset 10 door w:900");
  const revised = change(before, "sill:500", "sill:900");
  writeFileSync(file, before);
  writeFileSync(after, revised);
  const a = checked(before), b = checked(revised);
  const bytes = toCanonical(a), diff = semanticDiff(a,b);
  assert.deepEqual(diff.boundaries.changed[0]?.fields, [{field:"window Window sill", from:"500", to:"900"}]);
  const cli = (...args: string[]) => spawnSync(process.execPath, ["--import", "tsx", "src/cli.ts", ...args], {encoding:"utf8"});
  const json = cli("json", file), delta = cli("diff", file, after, "--json");
  assert.equal(json.status, 0, json.stderr);
  assert.equal(json.stdout, bytes);
  assert.equal(delta.status, 1, delta.stderr);
  assert.deepEqual(JSON.parse(delta.stdout), diff);

  const input = [{name:"canonical_json", arguments:{file}}, {name:"diff", arguments:{file, after}}]
    .map((params,id) => JSON.stringify({jsonrpc:"2.0", id, method:"tools/call", params}) + "\n").join("");
  const mcp = spawnSync(process.execPath, ["--import","tsx","src/mcp.ts"], {input,encoding:"utf8"});
  assert.equal(mcp.status, 0, mcp.stderr);
  const [raw, changes] = mcp.stdout.trim().split("\n").map(line => {
    const {result} = JSON.parse(line);
    assert.ok(!result.isError);
    return result.content[0].text as string;
  });
  // MCP indents by one space and omits the final newline. Parse and reprint
  // would silently reorder integer-like keys even with correct indentation.
  assert.deepEqual([...raw!.matchAll(/^  "(\d+)":/gm)].map(m => m[1]), ["10", "2"]);
  assert.equal(raw!.split("\n").map(l => l.match(/^ */)![0] + l).join("\n") + "\n", bytes);
  assert.deepEqual(JSON.parse(changes!), diff);
});

test("the survey frame carries zeroes, additions and removals without leaking source positions", () => {
  const a = checked(source), b = checked(source.replace(/^(origin|azimuth) .*\n/gm, ""));
  const ab = semanticDiff(a,b), ba = semanticDiff(b,a);
  assert.deepEqual(ab.azimuth, {from:0});
  assert.deepEqual(ba.azimuth, {to:0});
  assert.ok(renderDiff(ab).includes("− azimuth Y 0"));
  assert.ok(renderDiff(ba).includes("+ azimuth Y 0"));
  assert.deepEqual(renderDiff(semanticDiff(a,checked(change(source,"azimuth Y 0","azimuth Y 90")))),["± azimuth Y 0 → 90"]);
  const values = {easting:"1", elevation:"3", epsg:"6677", northing:"2", vertical:"6695"};
  assert.deepEqual(ab.origin, Object.entries(values).map(([field,from]) => ({field,from})));
  assert.deepEqual(ba.origin, Object.entries(values).map(([field,to]) => ({field,to})));
  assert.deepEqual(semanticDiff(a, checked("\n" + source)).origin, undefined);
});

test("an extra identical column declaration is counted once, at its own rank", () => {
  const same = "column 500 L1 x:X1,X2 name:C spec:RC";
  const a = parse(source), b = parse(source + same + "\n");
  const added = semanticDiff(a,b).columns, removed = semanticDiff(b,a).columns;
  assert.deepEqual(added.added.map(c => c.at), [2]);
  assert.deepEqual(added.added, removed.removed);
  assert.deepEqual(added.changed, []);
  assert.deepEqual(removed.changed, []);
});

test("the composed result compares equally to a direct edit while the lower layer remains distinguishable", () => {
  const direct = checked(change(source, "name:Rm", "name:Room"));
  const composed = parseFiles({"main.muro": source + "import ./edit.muro\n", "edit.muro": "over /L1/r name:Room\n"}, "main.muro");
  assert.deepEqual(checkDiagnostics(composed), []);
  assert.equal(toCanonical(composed), toCanonical(direct));
  assert.deepEqual(semanticDiff(composed,direct), semanticDiff(direct,direct));
  assert.deepEqual(semanticDiff(checked(source),composed).spaces.changed,
    [{path:"/L1/r", fields:[{field:"name",from:"Rm",to:"Room"}]}]);
});

test("a carried area attribute is retained and compared even when the solids do not move", () => {
  const a = checked(change(source, "name:Desk", "name:Desk qa.tag:1"));
  const b = checked(change(source, "name:Desk", "name:Desk qa.tag:2"));
  assert.deepEqual(formBodies(derive(a)),formBodies(derive(b)));
  const diff = semanticDiff(a,b);
  const fields = diff.spaces.changed[0]!.fields;
  assert.equal(JSON.parse(fields.find(f => f.from)!.from!).attrs["qa.tag"], 1);
  assert.equal(JSON.parse(fields.find(f => f.to)!.to!).attrs["qa.tag"], 2);
  assert.notEqual(toCanonical(a),toCanonical(b));
});
