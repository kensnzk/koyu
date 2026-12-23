import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { dictionary, drawingKeywords, editorPath, schemaPath, serialize } from "../scripts/schema.js";
import { ATTR_LEDGER, attrSpec } from "../src/core/vocabulary.js";
import { readFields, ROW_FIELDS } from "../src/core/row-fields.js";
import { JOINT_FIELDS } from "../src/core/joint-fields.js";
import { checkDiagnostics } from "../src/core/diagnose.js";
import { toCanonical } from "../src/core/model.js";
import { parse } from "../src/core/parse.js";
import { parseFile } from "../src/parse-file.js";

const schema = dictionary();
const read = (path: string) => readFileSync(path, "utf8");
const codes = (cell: string) => [...cell.matchAll(/`([^`]+)`/g)].map(m => m[1]!);
const table = (s: string) => s.split("\n").filter(row => row.startsWith("| `"))
  .map(line => line.slice(1, -1).split("|").map(c => c.trim()));

test("the checked-in schema equals the current parser, attribute, joint, drawing and JSON dictionaries", () => {
  assert.equal(read(schemaPath), serialize(schema), "Run npm run schema:update and review the dictionary diff");
  const editor = JSON.parse(read(editorPath)).repository;
  const words = editor["keyword-drawing"].match.match(/\(([a-z|-]+)\)/)[1].split("|").sort();
  assert.deepEqual(words, drawingKeywords(schema));
  assert.deepEqual([...editor["keyword-edit"].match.match(/\(\[([+=-]+)\]/)[1]].sort(), schema.muro.edits);
});

test("the notation index covers all current declarations, indented instructions and edits", () => {
  const index = read("docs/reference/muro/index.md");
  const words = (heading: string) => {
    const block = index.split("## " + heading + "\n")[1]!.split("\n## ")[0]!;
    const cells = block.split("\n").filter(s => s.startsWith("| [`")).map(s => s.split("](")[0]!);
    return [...new Set(cells.flatMap(codes).map(s => s.split(" ")[0]!))].sort();
  };
  assert.deepEqual(words("Lines with no indentation"), schema.muro.declarations.filter(h => h !== "koyu"));
  assert.deepEqual(words("Indented lines"), [...schema.muro.children, ...schema.muro.edits].sort());
});

test("the reference has every owner, key and tier exactly once, including structural rows", () => {
  const text = read("docs/reference/muro/attributes.md").split("## The ledger, element by element")[1]!
    .split("## Inheritance and override")[0]!;
  const rows: string[] = [];
  const record = (owner: string, keys: string, tier: string) => {
    for (const key of codes(keys)) rows.push([owner, key, tier === "carried" ? "carry" : tier].join("/"));
  };
  for (const block of text.split("\n### ").slice(1)) {
    const name = block.split("\n")[0]!;
    const owner = name.startsWith("door /") ? "opening" : name.split(" ")[0]!;
    for (const row of table(block)) {
      const [keys, tier] = row as [string, string];
      if (["structure", "interpreted", "carried"].includes(tier)) record(owner, keys, tier);
      else if (name === "area / seg / column") {
        const element = codes(keys)[0]!;
        record(element, tier, "structure");
        record(element, row[2]!, "interpreted");
        record(element, row[3]!, "carry");
      } else record(codes(keys)[0]!.replace("grid Y", "grid"), tier, "structure");
    }
  }
  const expected = Object.entries(ATTR_LEDGER).flatMap(([owner, fields]) =>
    Object.entries(fields).map(([key, spec]) => [owner, key, spec.tier].join("/")));
  assert.deepEqual(rows.sort(), expected.sort(), "Update the owner tables in docs/reference/muro/attributes.md");
});

test("structural rows reject misplaced, unknown and repeated keys even when another owner accepts them", () => {
  const fail = (message: string): never => { throw Error(message); };
  for (const row of Object.keys(ROW_FIELDS) as (keyof typeof ROW_FIELDS)[]) {
    assert.deepEqual(Object.keys(ATTR_LEDGER[row]!), Object.keys(ROW_FIELDS[row]));
    for (const [key, rule] of Object.entries(ROW_FIELDS[row])) {
      const spec = attrSpec(row, key);
      assert.equal(spec?.tier, "structure");
      assert.deepEqual(spec?.of, Array.isArray(rule) ? rule : undefined);
    }
    for (const key of ["newField", "__proto__", "constructor", "toString", "acme.extra"]) {
      assert.equal(attrSpec(row, key), undefined);
      assert.throws(() => readFields(row, [key + ":1"], fail), /Invalid/);
    }
  }
  assert.equal(attrSpec("constructor", "name"), undefined);
  assert.throws(() => readFields("stair.attach", ["at:start", "room:/L1/r"], fail), /room/);
  assert.throws(() => readFields("stair.attach", ["scope:section"], fail), /Missing.*at/);
  assert.throws(() => readFields("flight", ["risers:10"], fail), /Missing.*width/);
  assert.throws(() => readFields("bind opening", ["width:B.x-A.x", "top:C.y"], fail), /Missing.*bottom/);
  assert.throws(() => readFields("boundary.attach", ["at:step"], fail));
  assert.throws(() => readFields("flight", ["width:900", "width:950"], fail));
  assert.throws(() => readFields("construction", ["post:" + "9".repeat(400)], fail));
  assert.throws(() => readFields("bind opening", ["height:A.y"], fail));
});

test("the profile dictionary matches standalone declarations and the opening anchor grammar", () => {
  assert.deepEqual(schema.muro.standaloneDetail,{version:"2.1.0",requires:"part",host:false});
  assert.deepEqual(schema.muro.openingProjection.placement,
    {source:"section",anchors:["left","right","sill","head"],extent:"local"});
  assert.deepEqual(schema.rows["detail.use"],{at:"point",angle:"degrees",mirror:["x","y"]});
  const fail = (msg:string):never => { throw Error(msg); };
  assert.deepEqual(readFields("detail.use",["at:East2"],fail),{at:"East2"});
  for (const fields of [["at:East2","at:A"],["at:A.x"],["at:1"],["at:"],["scope:local"]])
    assert.throws(()=>readFields("detail.use",fields,fail));
});

test("host write permissions are a subset of reads and all joint fields are documented", () => {
  const ref = read("docs/reference/muro/detail.md").split("## Shared fields and projections")[1]!.split("\n## ")[0]!;
  assert.deepEqual(table(ref).map(row => row.map(codes)), Object.entries(JOINT_FIELDS)
    .map(([key, field]) => [[key], field.read, field.bind, field.replace]));
  for (const {read, bind} of Object.values(JOINT_FIELDS))
    for (const key of bind) assert.ok(read.some(field => field === key));
});

test("drawing examples and editor completions offer exactly the primary views", () => {
  const reference = read("docs/reference/drawing.md").split("## Drawing definitions")[1]!.split("`details:all`")[0]!;
  const views = Object.keys(schema.drawing.views).sort();
  const snippets = JSON.parse(read("editors/vscode/drawing.code-snippets"));
  assert.equal(snippets["Drawing set"].body[0],"drawing "+schema.drawing.version);
  const names = snippets["Drawing view"].body.join(" ").match(/\|([a-z,-]+)\|/)[1].split(",");
  assert.deepEqual(names.sort(), views);
  assert.deepEqual(table(reference).map(r => codes(r[0]!)[0]!.split(" ")[0]).sort(), views);
});

test("canonical JSON key tables match the serializer, including optional records", () => {
  const reference = read("docs/reference/json/schema.md");
  for (const [record, keys] of Object.entries(schema.canonical.records)) {
    const heading = record === "root" ? "Top level" : record;
    const section = reference.split("## " + heading + "\n")[1]!.split("\n## ")[0]!;
    const names = table(section).flatMap(row => codes(row[0]!));
    assert.deepEqual(names.sort(), [...keys].sort(), "Check the " + heading + " table");
  }
});

test("nested canonical fields agree with the reference and the structural options", () => {
  const fields = schema.canonical.nested;
  const reference = read("docs/reference/json/schema.md").split("## Nested record keys\n")[1]!.split("\n## ")[0]!;
  const names = table(reference).map(row => [codes(row[0]!)[0]!, codes(row[1]!).sort()]);
  assert.deepEqual(names.sort(), Object.entries(fields).map(([k, v]) => [k, [...v].sort()]).sort());
  for (const [record, row, fixed] of [
    ["stair.build", "construction", []],
    ["flight", "flight", ["name", "kind", "path"]],
    ["landing", "landing", ["name", "kind", "path"]],
    ["stair.attachments", "stair.attach", ["label", "detail"]],
    ["placements", "attach", ["detail"]],
    ["boundaries.attachments", "boundary.attach", ["label", "detail"]],
  ] as const) assert.deepEqual(fields[record], [...fixed, ...Object.keys(ROW_FIELDS[row])].sort(), record);
});

test("actual building records use the documented keys without leaking source locations", () => {
  const {records, nested} = schema.canonical;
  const missing = new Set([...Object.entries(records), ...Object.entries(nested)]
    .flatMap(([kind, keys]) => keys.map(key => kind + "." + key)));
  function check(kind: string, data: object, frame?: string) {
    const keys = records[kind] ?? nested[kind];
    assert.ok(keys, "Unregistered record " + kind);
    const allowed = new Map((frame ? [...frame] : [""]).flatMap(axis =>
      keys.map(key => [key.replace("{axis}", axis), key] as const)));
    for (const key of Object.keys(data)) {
      const name = allowed.get(key);
      assert.ok(name, kind + "." + key);
      missing.delete(kind + "." + name);
    }
  }
  function checkPath(path: {steps: object[]} | string | undefined) {
    if (!path || typeof path === "string") return;
    check("paths", path);
    for (const step of path.steps) check("paths.steps", step);
  }
  function inspect(model: ReturnType<typeof parse>) {
    const doc = JSON.parse(toCanonical(model));
    check("root", doc);
    for (const k of ["grid", "origin"]) if (doc[k]) check(k, doc[k]);
    for (const [name, frame] of Object.entries<object>(doc.frames ?? {})) check("frames", frame, name);
    for (const k of ["levels", "columns", "spaces", "boundaries", "zones", "assets", "details", "roofs", "beams", "foundations", "placements"])
      for (const item of Object.values<object>(doc[k] ?? {})) check(k, item);
    for (const col of doc.columns ?? []) for (const s of col.sections ?? []) check("columns.sections", s);
    for (const id in doc.paths) checkPath(doc.paths[id]);
    for (const id in doc.roofs) {
      const roof = doc.roofs[id];
      for (const k of ["trim", "lining"]) if (roof[k]) check("roofs." + k, roof[k]);
    }
    for (const b of doc.boundaries) {
      for (const o of b.openings ?? []) if (o.requested) check("openings.requested",o.requested);
      for (const k of ["openings", "segs"]) for (const item of b[k] ?? []) check(k, item);
      checkPath(b.route);
      for (const row of b.stations ?? []) checkPath(row[3]);
      for (const a of b.attachments ?? []) check("boundaries.attachments", a);
    }
    for (const id in doc.spaces) {
      const { areas, profiles, stair } = doc.spaces[id];
      for (const a of areas ?? []) check("spaces.areas", a);
      if (profiles) check("spaces.profiles", profiles);
      if (!stair) continue;
      check("spaces.stair", stair);
      if (stair.build) check("stair.build", stair.build);
      for (const a of stair.attachments) check("stair.attachments", a);
      for (const part of stair.parts) {
        check(part.kind, part);
        if (Array.isArray(part.width)) for (const point of part.width) check("flight.width", point);
      }
    }
    return doc;
  }

  // Check each field against its declared building version. The input
  // dimensions below supply the expectations independently of the dictionary.
  const example = (name: string) => read("conformance/cases/" + name + "/main.muro")
    .replace(/^(muro|koyu) \S+/, "muro 2.0.0");
  function valid(input: string, version = "2.0.0") {
    const model = parse(input);
    assert.deepEqual(checkDiagnostics(model).filter(d => d.severity === "error"), []);
    const doc = inspect(model);
    assert.equal(doc.muro, version);
    return doc;
  }
  const placed = valid(read("conformance/cases/detail-grid/main.muro"),"2.1.0");
  assert.deepEqual(placed.placements.row, {detail:"Trim", at:"X1+400,Y1+800,L1", on:"/L1/r", face:"floor",
    area:"strip", to:"X2-400,Y1+800", count:3, span:80, scope:"section"});
  assert.equal(placed.placements.side.angle,"90");
  assert.equal(schema.rows.attach.at,"host-xyz|grid-point|contact-reference|grid-point-height|path-fraction-height|area-fraction-height");
  assert.deepEqual(schema.rows.attach.edge,["N","E","S","W"]);
  assert.equal(schema.rows.attach.offset,"local-xy");
  const contact=valid(read("conformance/cases/detail-contact/main.muro"),"2.1.0");
  assert.deepEqual(contact.placements.trim,{detail:"Strip",on:"/L1/r",at:"/L1/i",edge:"W",offset:"100,0"});
  assert.equal(schema.rows.attach.to,"host-xy|grid-point");
  const local=valid(read("conformance/cases/detail-host/main.muro"),"2.1.0");
  assert.deepEqual(local.placements.clip,{detail:"Clip",on:"/girder",at:"800,50,20",span:100});
  const studio = valid(read("test/fixtures/revision/main.muro")
    .replace("A:0,4000 B:0,6000", "A:0:Left,4000:Right B:0:Low,6000:High")
    .replace("  seg w:400", "  seg edge:N w:400")
    .replace("attach trim Trim", "attach trim Trim edge:W")
    .replace("edge:E", "edge:E\n  bottom L1+100\n  top L1+3000")
    .replace("qa.tag:1", "qa.tag:1\n  outline X1-400,Y1-400 X2+400,Y1-400 X2+400,Y2+400 X1-400,Y2+400"));
  assert.equal(studio.azimuth, 0);
  assert.deepEqual(studio.origin, { epsg: 6677, easting: 1, northing: 2, elevation: 3, vertical: 6695 });
  assert.deepEqual(studio.axes.D0, ["X1,Y1", "X2,Y2"]);
  assert.deepEqual(studio.frames.AB, {
    at: "X1,Y1", angle: 12, A: [0, 4000], B: [0, 6000], namesA: ["Left", "Right"], namesB: ["Low", "High"],
  });
  assert.deepEqual(studio.columns[0].attrs, { name: "C", spec: "RC" });
  assert.deepEqual(studio.roofs["/r"].attrs, { "qa.tag": 1 });
  const byEdge = (edge: string) => studio.boundaries.find((b: {edge: string}) => b.edge === edge);
  assert.deepEqual([byEdge("E").bottom, byEdge("E").top], ["L1+100", "L1+3000"]);
  assert.deepEqual(byEdge("N").segs, [{ w: 400, at: 0.5, edge: "N", attrs: { name: "Seg", fire: 60 } }]);
  assert.deepEqual(byEdge("W").attachments, [
    { detail: "Trim", label: "trim", edge: "W", room: "/L1/r", at: 0.5, span: 400, scope: "section" },
  ]);
  const named = valid(example("named-stations-and-gap"));
  assert.deepEqual(named.grid.namesX, ["01", "1"]);
  assert.deepEqual(named.grid.namesY, ["B", "B′", "A"]);
  assert.equal(valid(example("sloped-y-grid")).grid.slopeY, 1 / 5);
  const basement = valid(example("json-underground-not-inferred"));
  assert.equal(basement.levels.B2.underground, 1);
  assert.ok(!("underground" in basement.levels.B1));
  const hall = valid(example("mixed-frame-cell-with-hole")).spaces["/L1/hall"];
  assert.deepEqual(hall.holes, [["X2+1000,Y2", "X2+1000,Y3", "X2,Y3", "X2,Y2"]]);
  assert.deepEqual(valid(example("axis-areas")).spaces["/L1/a"].areas, [
    { cell: ["X1,Y1", "X2,Y1", "X2,Y2"], attrs: { name: "ramp", "floor-z": "D1,L1 D2,L1+200 D3,L1" } },
    { path: "/bay", attrs: { name: "drop", "ceiling-z": "L1+2300" } },
  ]);

  const gable = valid(example("roof-frame-dimensions"));
  assert.equal(gable.mode, "spatial");
  assert.deepEqual(gable.columns[0].sections, [{ levels: ["L2"], w: 400, d: 500 }]);
  assert.deepEqual([gable.roofs["/roof"].ridgeAxis, gable.roofs["/roof"].slope], ["X", 1 / 4]);
  const members = valid(example("member-section-frame") + `
foundation /strip level:L1 type:strip from:X1,Y1 to:X2,Y1 w:500 t:300
foundation /mat level:L1 type:mat t:200 top:-500
  outline X1,Y1 X2,Y1 X2,Y2 X1,Y2`);
  assert.equal(members.columns[0].frame, "AB");
  assert.deepEqual([members.foundations["/a"].frame, members.foundations["/b"].frame], ["AB", "XY"]);
  assert.deepEqual(members.foundations["/strip"], {
    level: "L1", type: "strip", from: "X1,Y1", to: "X2,Y1", w: 500, t: 300,
  });
  assert.deepEqual(members.foundations["/mat"].outline, ["X1,Y1", "X2,Y1", "X2,Y2", "X1,Y2"]);

  const slope = example("local-slope");
  const roofs = valid(slope.replace("eave-z:3700", "eave-z:3700 cover:partial")
    .replace("roof /west", "  hole X3,Y2 X3+500,Y2 X3+500,Y2+500 X3,Y2+500\nroof /west")).roofs;
  assert.equal(roofs["/east"].partial, true);
  assert.deepEqual(roofs["/east"].holes, [["X3,Y2", "X3+500,Y2", "X3+500,Y2+500", "X3,Y2+500"]]);
  assert.deepEqual([roofs["/west"].highZ, roofs["/west"].rise], [3700, "+X"]);
  const panel = valid(slope.split("roof /east")[0]! + `roof /panel level:L1 t:180
  face X1-200,Y1-200,R X4+200,Y1-200,R X4+200,Y4+200,R X1-200,Y4+200,R`);
  assert.deepEqual(panel.roofs["/panel"].faces, [
    ["X1-200,Y1-200,R", "X4+200,Y1-200,R", "X4+200,Y4+200,R", "X1-200,Y4+200,R"],
  ]);
  assert.equal(valid(example("folded-surface")).roofs["/fold"].tolerance, 10);
  const curved = valid(example("surfaces") + "\n  trim W /west -400\n");
  assert.deepEqual(curved.roofs["/r"].trim, { side: "W", curve: "/west", dy: -400 });
  assert.deepEqual(curved.roofs["/r"].lining, { gap: 100, t: 30 });
  assert.equal(curved.roofs["/r"].surface[1][1], "X2+500,Y1+1500,R+1800");
  assert.deepEqual(curved.paths["/east"].steps, [{ kind: "cubic", c1: "2000,-800", c2: "4000,-800", end: "X5,Y3" }]);
  assert.deepEqual(curved.paths["/west"].steps, [{ kind: "arc", via: "X1-1000,Y2", end: "X1,Y3" }]);
  assert.deepEqual(curved.boundaries.find((b: {stations?: unknown}) => b.stations).stations, [
    ["L2", "X3,Y3", "X5,Y3"], ["R", "X3,Y3-600", "X5,Y3-600"],
  ]);

  const house = valid(read("examples/house.muro"),"2.1.0");
  const hallDoor = house.boundaries.find((b: {between: string[]}) =>
    b.between.includes("/home/hall1") && b.between.includes("/home/ldk"));
  assert.deepEqual(hallDoor.openings, [{ kind: "door", w: 800, at: 0.5, edge: "E", hinge: "S", swing: "b" }]);
  assert.deepEqual(valid(example("syntax-line-example")).boundaries[0].line, ["X1,Y2-3000", "X1+3000,Y2"]);
  assert.deepEqual(valid(example("typed-details")).boundaries[0].openings[0], {
    kind: "door", ref: "Pair", detail: "Entry", w: 1800, h: 2350, at: 0.25, edge: "S",
    attrs: { name: "E3", style: "sliding-double" },
  });
  const hosts = valid(example("detail-hosts")).boundaries;
  assert.deepEqual(hosts.flatMap((b: {openings?: {scope: string, insert?: string}[]}) =>
    (b.openings ?? []).map(o => [o.scope, o.insert])), [["opening", undefined], ["both", "left"]]);
  const joints = valid(read("test/fixtures/joints.muro"));
  assert.equal(joints.beams["/beam"].top, 2700);
  const selected = joints.boundaries.flatMap((b: {attachments?: object[]}) => b.attachments ?? []);
  const host = (label: string) => selected.find((a: {label: string}) => a.label === label);
  assert.deepEqual([host("beam").member, host("foot").area, host("eave").roof, host("return").corner],
    ["/beam", "bay", "/roof", "W"]);
  const stair = valid(example("contract-detail-stair").replace("curb:60", "wall:560 side:right")
    .replaceAll("host.curb", "host.wall")).spaces["/L1/s"].stair;
  assert.deepEqual(stair.build, { waist: 200, rail: 900, post: 900, wall: 560, side: "right" });
  assert.deepEqual(stair.parts[1], { kind: "landing", name: "M", path: "/pad", z: "L1+1670" });
  assert.deepEqual(stair.attachments, [
    { label: "edge", detail: "Edge", at: "side", on: "G", side: "right", scope: "local" },
  ]);
  const spiral = valid(example("stair-spiral")).spaces["/L1/coil"].stair;
  assert.deepEqual([spiral.build.curb, spiral.build.clearance], [70, 2100]);
  assert.deepEqual(spiral.parts[0].width, [
    { riser: 1, mm: 1000 }, { riser: 7, mm: 1200 }, { riser: 13, mm: 950 },
    { riser: 19, mm: 1250 }, { riser: 25, mm: 1100 },
  ]);
  const bound = valid(read("conformance/cases/diagnostic-opn14/main.muro").replace("name:N3", "name:N3 sill:500"),"2.1.0");
  assert.deepEqual(bound.boundaries[0].openings[0].requested, {w:1600,h:1900,sill:500});
  assert.deepEqual([...missing].sort(), [], "Add a valid source example for each canonical field");

  // Also reject unexpected keys in larger composed examples. These do
  // not count towards the required field witnesses above.
  for (const dir of [
    "examples/joined-library", "test/fixtures/stair-library", "test/fixtures/riverside-archive",
    "conformance/cases/stair-path", "conformance/cases/grid-relative-members", "conformance/cases/syntax-origin-azimuth",
  ]) inspect(parseFile(dir + "/main.muro"));
});

test("the accepted member and boundary types match the published value tables", () => {
  for (const [owner, file, heading] of [
    ["boundary", "boundary", "type"],
    ["roof", "roof", "Roof type"],
    ["foundation", "members", "Foundation type"],
  ] as const) {
    const text = read("docs/reference/muro/" + file + ".md");
    const rows = text.split("| " + heading + " |")[1]!.split("\n\n")[0]!;
    assert.deepEqual(table(rows).flatMap(row => codes(row[0]!)), schema.placements[owner].type, owner);
  }
  const ref = read("docs/reference/muro/attributes.md").split("### boundary\n")[1]!;
  const values = table(ref).find(row => row[0] === "`type`")![2]!;
  assert.deepEqual(codes(values), schema.placements.boundary.type);
  const src = read("test/fixtures/revision/main.muro");
  for (const kind of schema.placements.boundary.type) {
    const m = parse(src.replace("edge:N", "edge:N type:" + kind));
    assert.equal(m.boundaries.find(b => b.edge === "N")!.kind, kind);
  }
  assert.throws(() => parse(src.replace("edge:N", "edge:N type:passage")), /boundary type/);
});

test("the published riser domain is enforced on the row and on a parsed flight", () => {
  const {min, max} = schema.rows.flight.risers;
  assert.ok(read("docs/reference/muro/vertical-circulation.md").includes(`risers (${min} to ${max})`));
  const src = read("conformance/cases/stair-path/main.muro");
  const fail = (msg: string): never => { throw Error(msg); };
  for (const count of [2, 10000]) {
    assert.equal(readFields("flight", ["width:900", "risers:" + count], fail).risers, count);
    const a = parse(src.replace("risers:10", "risers:" + count));
    const part = a.spaces.get("/L1/s")!.stair!.parts[0]!;
    assert.ok(part.kind === "flight" && part.risers === count);
  }
  for (const count of [1, 2.5, 10001]) {
    assert.throws(() => readFields("flight", ["width:900", "risers:" + count], fail), /risers/);
    assert.throws(() => parse(src.replace("risers:10", "risers:" + count)), /risers/);
  }
});

test("the projection choices in the attachment reference match the parser", () => {
  const text = read("docs/reference/muro/detail.md").split("## Shared fields and projections")[1]!.split("\n## ")[0]!;
  const choices = codes(text).filter(x => x.startsWith("scope:")).map(x => x.slice(6));
  assert.deepEqual([...new Set(choices)].sort(), [...schema.rows["boundary.attach"].scope].sort());
  assert.deepEqual(schema.rows["boundary.attach"].scope, schema.rows["stair.attach"].scope);
});
