import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";
import { checkDrawings, diffDrawings, listDrawings, loadDrawingSet, renderDrawings } from "../src/drawing-file.js";
import { toCanonical } from "../src/core/model.js";
import * as grammar from "../src/draw/view-fields.js";

const root = resolve("test/fixtures/drawing-contract");
const entry = resolve(root, "drawings.muro");
const input = readFileSync(entry, "utf8");
const read = (source: string) => loadDrawingSet(entry, file => file === entry ? source : undefined);
const studio = read(input);
const variants = loadDrawingSet(resolve(root, "variants.muro"));
const stairs = loadDrawingSet(resolve(root, "stairs.muro"));
// Render inside the test that measures the page. Numbered continuations
// share a selection ID with the parent drawing.
const page = (id: string) => renderDrawings(studio, id.split("-")[0]).get(id)!;
const variant = (id: string) => renderDrawings(variants,id).get(id)!;
const words = (svg: string) => [...svg.matchAll(/<text\b[^>]*>([^<]*)<\/text>/g)]
  .map(m => m[1]!.replace(/\s+/g, " "));
const column = (id: string, key: string, count: number) => {
  const text = words(page(id));
  const first = text.indexOf(key);
  assert.notEqual(first, -1, key);
  return text.slice(first + 1, first + count + 1);
};
const codes = (svg: string) => [...svg.matchAll(/data-code="(.*?)" data-count="(.*?)"/g)]
  .map(([, code, count]) => [code, Number(count)]);

// Measure straight SVG paths in paper mm. Model views use a nested scale,
// schedules draw directly on the sheet. Neither the labels nor data-scale
// supply expected lengths.
function extent(d: string, scale: number) {
  const points = [...d.matchAll(/[ML]\s*([\d.-]+)\s+([\d.-]+)/g)];
  assert.ok(points.length >= 3);
  return [1, 2].map(i => {
    const values = points.map(m => Number(m[i]));
    return Number(((Math.max(...values) - Math.min(...values)) * scale).toFixed(4));
  });
}
function ink(svg: string, kind = "part", ref = "Glass") {
  const scale = Number(svg.match(/<g transform="translate\([^)]+\) scale\(([\d.]+)\)"><svg/)?.[1] ?? 1);
  return [...svg.matchAll(/<path data-of="([^"]+)" data-ref="([^"]+)"[^>]* d="([^"]+)"/g)]
    .filter(([, of, name]) => of === kind && name === ref)
    .map(m => extent(m[3]!, scale));
}
function crop(svg: string) {
  const box = svg.match(/scale\(([\d.]+)\)"><svg width="([\d.]+)" height="([\d.]+)" viewBox="([^"]+)" overflow="hidden"/);
  assert.ok(box);
  assert.deepEqual(box[4]!.split(" ").slice(2), box.slice(2, 4));
  return [Number(box[2]) * Number(box[1]), Number(box[3]) * Number(box[1])];
}

test("S01 the same building composes once through either header and repeated frame imports", () => {
  const compatible = read(input.replace("drawing 1.0.0", "drawings 1").replace("import ./frames.muro",
    "import ./frames.muro\nimport ././frames.muro"));
  assert.deepEqual(listDrawings(compatible), listDrawings(studio));
  assert.equal(compatible.source, resolve(root, "main.muro"));
  assert.deepEqual(compatible.files, [resolve(root, "frames.muro"), entry]);
  assert.equal(toCanonical(variants.model), toCanonical(studio.model));
});

test("S02 the frame and viewport preserve paper millimetres", () => {
  assert.match(page("P"), /width="420mm" height="297mm" viewBox="0 0 420 297"/);
  assert.match(page("T"), /width="1189mm" height="841mm" viewBox="0 0 1189 841"/);
  assert.match(page("P"), /points="5,5 415,5 415,292 5,292 5,5"/);
  assert.match(page("P"), /translate\(10 10\)" data-scale="50" data-of="plan"/);
  assert.match(page("P"), /x="10" y="247" font-size="2.5"[^>]*>Issue record</);
});

test("S29 a 4 by 6 metre roof prints at 1/50 and 1/100 on two physical A3 sheets", () => {
  for (const id of ["H","B"]) assert.match(page(id), /width="420mm" height="297mm" viewBox="0 0 420 297"/);
  assert.deepEqual(ink(page("H"), "roof", "/r"), [[80,120]]);
  assert.deepEqual(ink(page("B"), "site", "/r"), [[40,60]]);
});

test("S03 entry info overrides imports, a local revision overrides all three values on one sheet", () => {
  const info = {project:"East Hall", office:"West", client:"Trust", author:"AB",
    checked:"CD", date:"2026-11-01", status:"Tender"};
  const local = {...info, revision:"R2", issued:"2026-11-03", change:"Second issue"};
  const common = {...info, revision:"R1", issued:"2026-11-02", change:"First issue"};
  for (const d of listDrawings(studio).drawings) assert.deepEqual(d.info, d.id === "P" ? local : common);
  const fields = {sheet:"P", title:"Floor plan", scale:"1/50", page:"1/1", ...local};
  for (const [key,value] of Object.entries(fields)) assert.deepEqual(column("P", key.toUpperCase(), 1), [value]);
  assert.deepEqual(column("S", "REVISION", 5), ["R1", "ISSUED", "2026-11-02", "CHANGE", "First issue"]);
});

test("S04 Japanese labels preserve names, codes, literal notes and leader positions in paper mm", () => {
  const localized = renderDrawings(read(input.replace("language en", "language ja")));
  const plan = localized.get("P")!;
  assert.match(plan, /lang="ja"/);
  assert.match(plan, /Noto Sans CJK JP/);
  assert.match(plan, /M320 200 L330 205/);
  const text = words(plan);
  assert.ok(text.includes("Studio — L1 \u5e73\u9762\u56f3"));
  assert.ok(text.includes("Hall") && text.includes("24.00 m²") && !text.includes("/L1/r"));
  assert.deepEqual(text.slice(-8), ["\u6539\u8a02", "R2", "\u6539\u8a02\u65e5", "2026-11-03",
    "\u5909\u66f4\u5185\u5bb9", "Second issue", "Units in mm", "See D"]);
  const schedule = words(localized.get("Q")!);
  assert.equal(schedule[0], "\u5efa\u5177\u8868 / \u5168\u5efa\u5177");
  assert.ok(schedule.includes("W / Pane") && schedule.includes("\u306f\u3081\u6bba\u3057 / Double"));
});

test("S05 imported frame paths resolve beside their declaration and the DXF uses the paper origin", () => {
  const templates = resolve(root, "../riverside-archive/templates");
  assert.deepEqual(variants.frames.get("Side")!.background, {file:resolve(templates,"borders.pdf"),page:2});
  assert.deepEqual(variants.frames.get("Bottom")!.background, {file:resolve(templates,"office.dxf"),page:undefined});
  const svg = variant("DX")!;
  assert.match(svg, /data-background="dxf"/);
  assert.match(svg, /points="9,288 411,288 411,9 9,9 9,288"/);
  assert.ok(words(svg).includes("PROJECT"));
  assert.ok(!svg.includes(templates));
});

test("S06 independent view boxes place left and right edges at 10 and 410 mm and reserve 8 mm for captions", () => {
  const sheet = page("M");
  assert.deepEqual(column("M","SCALE",1), ["As shown"]);
  const transforms = [...sheet.matchAll(/translate\(([\d.]+) 10\)" data-scale="(\d+)"[^>]*><text[^>]*>([^<]+)<\/text><g transform="translate\(0 8\)"><g transform="translate\(([\d.]+) [^)]+\) scale\(([\d.]+)\)"><svg [^>]*width="([\d.]+)"/g)];
  assert.deepEqual(transforms.map(m=>[m[2],m[3]!.replace(/\s+/g," ")]), [["10","Height / 1/10"],["20","Front / 1/20"]]);
  const [left,right] = transforms;
  assert.equal(Number(left![1])+Number(left![4]),10);
  assert.equal(Number(right![1])+Number(right![4])+Number(right![5])*Number(right![6]),410);
});

test("S07 a crop changes the displayed extent and retains model scale under either spelling", () => {
  for (const [id, alias, size] of [["L","local",[200,100]],["Z","wall-section",[100,140]]] as const) {
    const alternate = variant(id)!;
    assert.ok(alternate.includes('data-of="'+alias+'"'));
    assert.deepEqual(crop(page(id)), size);
    assert.deepEqual(crop(alternate), size);
    assert.deepEqual(ink(alternate), ink(page(id)));
  }
  assert.deepEqual(crop(page("O")), [200,220]);
  assert.deepEqual(ink(page("L")), [[150,0.8]]);
  assert.deepEqual(ink(page("Z")), [[0.8,160]]);
  assert.deepEqual(ink(page("O")), [[150,160]]);
});

test("S08 dimensions, grid lines and cut widths respect the selected paper settings", () => {
  assert.deepEqual(words(page("P")).filter(v => /^\d+$/.test(v)), ["4000","4000","6000","6000"]);
  assert.deepEqual(words(page("S")).filter(v => /^\d+$/.test(v)), ["6000"]);
  assert.deepEqual(words(page("E")).filter(v => /^\d+$/.test(v)), ["4000"]);
  assert.match(page("P"), /fill="url\(#cut-hatch\)"[^>]*stroke-width="1.4"/);
  assert.match(page("P"), /<line [^>]*stroke-dasharray="4 3"/);
  assert.match(page("S"), /<line [^>]*stroke-dasharray="none"/);
  assert.match(page("S"), /<path d="[^"]+" fill="#ffffff"[^>]*stroke-width="2"/);
});

test("S09 numbered callouts connect the plan to S, D and Q, the section and schedule to D", () => {
  const refs = (id: string) => [...page(id).matchAll(/data-of="reference" data-ref="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(refs("P"), ["S","D","Q"]);
  assert.deepEqual(refs("S"), ["D"]);
  assert.ok(words(page("Q")).includes("Bay / D"));
});

test("S10 the plan tags both opening codes, the cropped plan tags W and the DXF plan suppresses tags", () => {
  const tags = (svg: string) => [...svg.matchAll(/data-tag="([^"]+)"/g)].map(m=>m[1]);
  assert.deepEqual(tags(page("P")), ["U01","W"]);
  assert.deepEqual(tags(page("L")), ["W"]);
  assert.deepEqual(tags(variant("DX")!), []);
  assert.deepEqual(ink(page("P")), [[30,0.16]]);
});

test("S11 the eastward section through the pane measures its actual section and all datums", () => {
  assert.ok(words(page("S")).includes("Studio — section at X1+2000 looking E"));
  assert.deepEqual(words(page("S")).filter(v=>/^(FL|RF|CL) /.test(v)).sort(),
    ["CL +3170","FL +0","FL +100","RF +3580"]);
  assert.deepEqual(ink(page("S")), [[0.16,32]]);
});

test("S12 the south elevation shows the window and the 90 degree AB elevation changes axes", () => {
  assert.deepEqual(ink(page("E")), [[30,32]]);
  assert.deepEqual(words(page("E")).slice(0,5), ["L1","+0","z 0","X1","X2"]);
  assert.deepEqual(words(page("R")).slice(0,3), ["A1","A2","Studio — AB S elevation"]);
  assert.deepEqual(ink(page("R")), []);
});

test("S13 the index lists declarations once, including the mixed scales and local revision", () => {
  assert.deepEqual(column("I-1","SHEET",10), ["P","S","E","R","D","M","Q","T","A","C"]);
  assert.deepEqual(column("I-2","SHEET",9), ["H","B","J","F","G","I","L","Z","O"]);
  assert.deepEqual(column("I-1","REVISION",2), ["R2","R1"]);
  assert.equal(column("I-1","SCALE",6)[5], "1/10, 1/20");
});

test("S14 the step overrides Stone with Wood and inherits wall and ceiling finishes", () => {
  assert.deepEqual(column("F","FLOOR",3), ["Stone","Wood",""]);
  assert.deepEqual(column("F","WALL FINISH",3), ["Paint","Paint",""]);
  assert.deepEqual(column("F","CEILING FINISH",3), ["Board","Board",""]);
  assert.deepEqual(column("F","SPEC",3), ["","","Brick"]);
});

test("S15 the parts table counts one pane across three projections and attributes each part", () => {
  assert.deepEqual(column("G","CODE",7), ["U01","W","Glass","Left","Right","Lower","Upper"]);
  assert.deepEqual(column("G","MATERIAL / TYPE",7), ["","W","glass","stone","stone","stone","stone"]);
  assert.deepEqual(column("G","QTY",7), Array(7).fill("1"));
  assert.deepEqual(column("G","PLACEMENTS",7).slice(2), Array(5).fill("/L1/r|/out@3/0"));
});

test("S16 the ceiling stays at 3170 mm and the 100 mm step reduces local clearance to 3070 mm", () => {
  assert.deepEqual(ink(page("C"), "ceiling", "/L1/r"), [[80,100],[80,20]]);
  assert.deepEqual(words(page("C")).filter(v => /^C[HL] /.test(v)), ["CH 3170","CL 3170","CH 3070","CL 3170"]);
});

test("S17 the plan shows the explicit roof footprint and top elevation at 3580 mm", () => {
  assert.deepEqual(ink(page("H"), "roof", "/r"), [[80,120]]);
  assert.ok(words(page("H")).includes("Z 3580"));
  assert.match(page("H"), /data-low="3580" data-high="3580"/);
});

test("S18 the 4 by 6 metre room counts its step once and totals 24 square metres", () => {
  assert.deepEqual(ink(page("A"), "space", "/L1/r"), [[80,120]]);
  assert.deepEqual(words(page("A")).slice(1,5), ["INDOOR 24.00 m² / semi-outdoor 0.00 m² / OUTDOOR 0.00 m²",
    "Hall","4 × 6 m","24.00 m²"]);
  assert.match(page("A"), /data-area="24" data-outline="24" data-curve="0"/);
});

test("S19 the site has four measured sides, 48 square metres, a north marker and a roof", () => {
  assert.deepEqual(ink(page("B"), "site", "/L1"), [[60,80]]);
  assert.deepEqual(ink(page("B"), "site", "/r"), [[40,60]]);
  assert.deepEqual(words(page("B")).slice(0,6), ["SITE /L1 48 m²","N","6000","8000","6000","8000"]);
  for (const [bearing, dx, dy] of [[0,0,-1],[90,-1,0],[180,0,1],[270,1,0],[30,-0.5,-Math.sqrt(3)/2]] as const) {
    const set = loadDrawingSet(entry, file => file.endsWith("main.muro")
      ? readFileSync(file,"utf8").replace("azimuth Y 0", "azimuth Y " + bearing) : undefined);
    const site = renderDrawings(set,"B").get("B")!;
    const plan = renderDrawings(set,"P").get("P")!;
    const rotation = Number(/translate\(38 74\) rotate\(([^)]+)\)/.exec(site)![1]);
    assert.equal((rotation + 360) % 360, (360 - bearing) % 360);
    const arrow = /class="north-arrow">\s*<line x1="([^"]+)" y1="([^"]+)" x2="([^"]+)" y2="([^"]+)"/.exec(plan)!;
    const x = Number(arrow[3]) - Number(arrow[1]), y = Number(arrow[4]) - Number(arrow[2]);
    const length = Math.hypot(x,y);
    assert.ok(Math.abs(x / length - dx) < 0.001 && Math.abs(y / length - dy) < 0.001, String(bearing));
  }
});

test("S20 each interior follows its own wall, with a window on the south and door on the east", () => {
  assert.deepEqual(words(page("J")).slice(1,5), ["S 4000 mm","Paint","W","1500 × 1600"]);
  assert.deepEqual(ink(page("J")), [[30,32]]);
  for (const [id,length] of [["N",4000],["W",6000],["E",6000]] as const) {
    const text = words(variant(id)!);
    assert.ok(text[1]!.endsWith(length + " mm"));
    assert.equal(text.includes("U01"), id === "E");
  }
});

test("S21 the two-flight stair resolves 20 nosings, the second flight and its third tread", () => {
  const steps = renderDrawings(stairs);
  const plan = steps.get("Plan")!;
  assert.equal(plan.match(/data-of="stair-nose"/g)?.length, 20);
  assert.ok(words(plan).includes("FL 1670"));
  for (const [sheet, side] of [["Left","left"], ["Right","right"]] as const) {
    const profile = words(steps.get(sheet)!);
    assert.ok(profile[0]!.includes("G / " + side));
    assert.deepEqual(profile.slice(2,5), ["9 × 300 = 2700", "10 × 173 = 1730", "L1 FL 0"]);
    assert.ok(profile.includes("L2 FL 3400") && profile.includes("HANDRAIL H 900"));
  }
  const cross = steps.get("Cross")!;
  assert.ok(words(cross)[0]!.includes("G / 3"));
  assert.ok(words(cross).includes("1200"));
  assert.deepEqual(crop(cross), [72,100]);
});

test("S22 the named placement measures 1500 by 1600 mm across plan, section and elevation", () => {
  const plan = page("D");
  assert.deepEqual(ink(plan), [[150,0.8]]);
  assert.ok(words(plan).includes("Bay / Pane"));
  assert.equal(words(plan)[3], "1500");
  const views = page("M").split(/(?=<g [^>]*data-scale=)/);
  assert.equal(views.length, 3);
  assert.deepEqual(ink(views[1]!), [[0.8,160]]);
  assert.deepEqual(ink(views[2]!), [[75,80]]);
  assert.deepEqual(words(views[1]!).slice(-2), ["SECTION","1600"]);
  assert.deepEqual(words(views[2]!).slice(3,5), ["ELEVATION","1500"]);
});

test("S23 schedule selection keeps the global codes, quantity and dimensions in mm", () => {
  const door = ["U01",1], window = ["W",1];
  assert.deepEqual(codes(page("Q")), [door,window]);
  assert.deepEqual(codes(page("T")), [window]);
  assert.deepEqual(codes(variant("U")!), [door]);
  assert.deepEqual(codes(variant("D")!), [door]);
  assert.deepEqual(codes(variant("F")!), [window]);
  assert.deepEqual(column("Q","U01 / Entry",3), ["× 1","900","2200"]);
  assert.deepEqual(column("Q","W / Pane",3), ["× 1","1500","1600"]);
  assert.deepEqual(ink(page("Q")), [[30,32]]);
});

const fields = ["code","front","type","name","kind","qty","width","height","sill","head","style",
  "panels","hinge","swing","spec","fire","detail","wall","levels","rooms","placements"];

test("S24 the schedule prints the selected columns, including a namespaced value, at the written widths", () => {
  const table = page("T");
  assert.deepEqual(words(table).slice(2), [
    ...fields.map(f=>f.toUpperCase()), "SHOP.GLASS",
    "W","W","Pane","window","1","1500","1600","500","2100","fixed","—","—","—","Double","—",
    "Bay","200","L1 × 1","/L1/r, /out","/L1/r|/out@3/0","Clear"
  ]);
  assert.deepEqual(ink(table), [[30,32]]);
  const widths = [...table.matchAll(/<rect x="[\d.]+" y="12" width="([\d.]+)"/g)].map(m=>Number(m[1]));
  assert.deepEqual(widths, [32,60,...Array(17).fill(32),50,100,50]);
});

test("S25 the index reserves both continuation numbers and repeats the title block on each page", () => {
  const subset = renderDrawings(studio, "I");
  assert.deepEqual([...subset.keys()], ["I-1","I-2"]);
  for (const id of subset.keys()) {
    assert.equal(subset.get(id), page(id));
    const text = words(page(id));
    assert.equal(text[text.lastIndexOf("SHEET")+1], id);
    assert.deepEqual(column(id,"PAGE",1), [id.slice(-1)+"/2"]);
  }
  const collision = read(input + "drawing i-1 A3 Clash\n  plan L1 1/100\n");
  assert.throws(() => renderDrawings(collision,"P"), /uplicate output number/i);
});

test("S26 preflight measures each issued set against the building and reports all page names", () => {
  for (const set of [studio, variants, stairs]) {
    const issued = renderDrawings(set);
    const result = checkDrawings(set);
    assert.deepEqual(result.errors, []);
    assert.deepEqual(result.pages, [...issued.keys()]);
    assert.equal(result.ok, true);
    if (set === stairs) {
      assert.equal(result.checks.stairRisers, 20);
      assert.equal(result.checks.printedStairs, 4);
    } else {
      assert.equal(result.checks.openingPositions, 2);
      assert.equal(result.checks.openingHeights, 2);
      assert.equal(result.checks.detailDimensions, 3);
      assert.equal(result.checks.printedGroups, 3);
    }
    if (set === studio) assert.equal(result.checks.references, 5);
  }
});

test("S27 a revision affects its index entry and a capacity change adds and removes page names in both directions", () => {
  const r3 = read(input.replace("R2 2026-11-03", "R3 2026-11-04"));
  const unchanged = {buildingChanged:false, sourceChanged:false, settings:[], affected:[], added:[], removed:[]};
  const expected = {...unchanged, settings:["P"], affected:["P","I-1"]};
  assert.deepEqual(diffDrawings(studio,r3), expected);
  assert.deepEqual(diffDrawings(r3,studio), expected);
  const equivalent = read(input.replace("grid-line:dash dims:both", "dims:both grid-line:dash"));
  assert.deepEqual(diffDrawings(studio,equivalent), unchanged);
  const single = read(input.replace("rows:10", "rows:20"));
  assert.deepEqual(diffDrawings(studio,single), {...unchanged, settings:["I"],
    affected:["I-1","I-2","I"], added:["I"], removed:["I-1","I-2"]});
  assert.deepEqual(diffDrawings(single,studio), {...unchanged, settings:["I"],
    affected:["I","I-1","I-2"], added:["I-1","I-2"], removed:["I"]});
});

test("S28 the visible south wall retains a reversed, rectangular 30 by 32 mm opening in one contour", () => {
  const facade = [...page("E").matchAll(/<path data-of="boundary"[^>]* d="([^"]+)"/g)];
  assert.equal(facade.length,1);
  const rings = facade[0]![1]!.split("Z").filter(s=>s.trim());
  assert.equal(rings.length,2);
  assert.deepEqual(extent(rings[1]!,0.25), [30,32]);
  const areas = rings.map(ring => {
    const points = [...ring.matchAll(/[ML]\s*([\d.]+)\s+([\d.]+)/g)].map(m=>({x:+m[1]!,y:+m[2]!}));
    assert.equal(points.length,4);
    return points.reduce((sum,p,i)=>{
      const q = points[(i+1)%points.length]!;
      return sum + p.x*q.y - p.y*q.x;
    },0)/2;
  });
  assert.ok(areas[0]!*areas[1]! < 0);
  assert.ok(Math.abs(Math.abs(areas[1]!)/16 - 30*32) < 1e-6);
});

test("S31 accepted drawing files exercise every documented parser setting and enumerated choice", () => {
  const sets = ["drawings","variants","stairs"].map(id => loadDrawingSet(resolve(root,id+".muro")));
  const allViews = sets.flatMap(s=>listDrawings(s).drawings.flatMap(d=>d.views));
  const unique = (items: string[]) => [...new Set(items)].sort();
  const sourceLines = [...new Set(sets.flatMap(s=>s.files))].flatMap(file=>readFileSync(file,"utf8").split(/\r?\n/));
  const tokens = sourceLines.filter(line=>line.trim()).map(line=>line.trim().split(/\s+/));
  const names = unique(allViews.map(v=>v.kind));
  const rows = (kind: string) => unique(tokens.filter(t=>t[0]===kind).map(t=>t[1]!));
  const commands = unique(tokens.map(t=>t[0]!).filter(t=>!names.includes(t)));
  const choices = (key: string, kind?: string) => unique(allViews.flatMap(v=>
    (!kind || v.kind===kind) && v.options[key] ? [v.options[key]!] : []));
  const {viewOptions, sharedOptions, cropAliases, cropRules, frameFields, revisionKeys} = grammar;
  const accepted = {
    version: "1.1.0", previousVersion: "1.0.0", legacyVersion: "1",
    additions: {ceiling:["details","crop"],roof:["details","crop"],"stair.plan":["details"]},
    languages: rows("language"), commands,
    sharedOptions: ["align","box","caption"],
    views: Object.fromEntries(names.filter(name=>!(name in cropAliases)).map(name=>[
      name,unique(allViews.filter(v=>v.kind===name).flatMap(v=>Object.keys(v.options))
        .filter(k=>!sharedOptions.includes(k))),
    ])),
    cropAliases: {local:"plan","wall-section":"section"},
    cropRules: {require:"crop", exclude:"dims"},
    backgroundPage: tokens.find(t=>t[0]==="background" && t[2])![2]!.split(":")[0],
    choices: {
      detailView:choices("view","detail"), stairView:choices("view","stair"), stairSide:choices("side","stair"),
      schedule:unique(allViews.filter(v=>v.kind==="schedule").map(v=>v.target)),
      ...Object.fromEntries(["tags","face","grid-line","hatch","align","dims","levels"].map(k=>[k,choices(k)])),
    },
    titles:rows("info"), revisionKeys:["change","issued","revision"], frameFields:rows("field"),
    scheduleFields:[...fields].sort(),
  };
  const sorted = (sets: Record<string,readonly string[]>) =>
    Object.fromEntries(Object.entries(sets).map(([k,v])=>[k,[...v].sort()]));
  const parser = {
    version:grammar.drawingVersion, previousVersion:grammar.previousDrawingVersion, legacyVersion:grammar.legacyDrawingVersion,
    additions:grammar.drawingAdditions, languages:grammar.languages, commands,
    sharedOptions, views:viewOptions, cropAliases, cropRules, backgroundPage:grammar.backgroundPage,
    choices:grammar.choices, titles:grammar.titles, revisionKeys, frameFields, scheduleFields:grammar.scheduleFields,
  };
  const schema = JSON.parse(readFileSync("src/schema.json","utf8")).drawing;
  assert.deepEqual(schema,parser);
  assert.deepEqual(accepted,{...parser,languages:[...parser.languages].sort(), sharedOptions:[...sharedOptions].sort(),
    views:sorted(viewOptions), choices:sorted(parser.choices), titles:[...parser.titles].sort(),
    revisionKeys:[...revisionKeys].sort(), frameFields:[...frameFields].sort(), scheduleFields:[...parser.scheduleFields].sort()});
  assert.deepEqual(rows("label"), accepted.frameFields);
  for (const alias of Object.keys(cropAliases)) assert.ok(names.includes(alias));
  for (const option of sharedOptions) assert.ok(choices(option).length > 0, option);
});

test("S32 disabling details preserves dimensions, counts and placement codes across issued views", () => {
  // A callout to D requires a visible detail at the cut.
  const source = input.replace("refs:S,D,Q","refs:S,Q").replaceAll(" refs:D","");
  const selected = renderDrawings(read(source));
  const outlines = renderDrawings(read(source.replaceAll(/details:(W|all)/g, "details:none")));
  for (const id of ["P","S","E","J","Q"]) {
    assert.equal(ink(selected.get(id)!).length,1,id);
    assert.deepEqual(ink(outlines.get(id)!), [], id);
  }
  assert.deepEqual(codes(outlines.get("Q")!), [["U01",1],["W",1]]);
  const text = words(outlines.get("Q")!);
  assert.deepEqual(text.slice(text.indexOf("W / Pane"),text.indexOf("W / Pane")+4), ["W / Pane","× 1","1500","1600"]);
  assert.ok(text.includes("500 / 2100"));
  assert.deepEqual(words(outlines.get("J")!), words(page("J")));
});

test("S05 a closed classic DXF polyline retains 150 by 40 mm and a 0.35 mm stroke on either sheet", async () => {
  const { dxfFrame } = await import("../src/draw/dxf-frame.js");
  const vertices = [[3,5],[153,5],[153,45],[3,45]];
  const frame = Buffer.from([
    0,"SECTION",2,"HEADER",9,"$INSUNITS",70,4,0,"ENDSEC",
    0,"SECTION",2,"BLOCKS",0,"BLOCK",2,"Cell",10,3,20,5,
    0,"POLYLINE",66,1,70,1,370,35,
    ...vertices.flatMap(([x,y]) => [0,"VERTEX",10,x,20,y]),
    0,"SEQEND",0,"LINE",10,3,20,25,11,153,21,25,0,"ENDBLK",0,"ENDSEC",
    0,"SECTION",2,"ENTITIES",0,"INSERT",2,"Cell",10,14,20,17,0,"ENDSEC",0,"EOF",
  ].join("\r\n"));
  for (const [width,height,expected,divider] of [
    [210,297,"14,280 164,280 164,240 14,240 14,280","M14,260L164,260"],
    [420,594,"14,577 164,577 164,537 14,537 14,577","M14,557L164,557"],
  ] as const) {
    const svg = dxfFrame(frame,width,height);
    assert.ok(svg.includes('<polyline points="'+expected+'" stroke-width="0.35"/>'));
    assert.ok(svg.includes('<path d="'+divider+'"/>'));
  }
});

test("S15 repeated parts wrap their placement references and subtotals across five pages without duplication", () => {
  const source = resolve(root, "main.muro");
  const windows = Array.from({length:13}, (_,i) =>
    "  window W name:Pane"+i+" at:"+((i+0.5)/13)+" insert:left scope:opening");
  const building = readFileSync(source,"utf8")
    .replace("grid X 0 4000","grid X 0 26000")
    .replace("5000,-1000 5000,7000","27000,-1000 27000,7000")
    .replace(/  window W .*/, windows.join("\n"));
  const list = `drawing 1.0.0
source ./main.muro
import ./frames.muro
drawing G A3 Parts
  parts all 1/1 rows:4`;
  const issued = renderDrawings(loadDrawingSet(entry, file =>
    file===entry ? list : file===source ? building : undefined));
  assert.deepEqual([...issued.keys()], ["G-1","G-2","G-3","G-4","G-5"]);
  const actual = [...issued.values()].flatMap(svg => {
    const text = words(svg);
    const count = text.indexOf("CODE") - 1;
    return Array.from({length:count}, (_,i) => ["CODE","QTY","PLACEMENTS"].map(key => text[text.indexOf(key)+1+i]));
  });
  const refs = Array.from({length:13}, (_,i) => "/L1/r|/out@3/"+i);
  assert.deepEqual(actual, [
    ["U01","1","L1"], ["W","13","L1"],
    ...["Glass","Left","Right","Lower","Upper"].flatMap(id => [
      [id,"5",refs.slice(0,5).join(", ")],
      [id,"5",refs.slice(5,10).join(", ")],
      [id,"3",refs.slice(10).join(", ")],
    ]),
  ]);
});

test("S01 version the new view options independently of the building and reusable frames",()=>{
  const current="drawing 1.1.0";
  const latest=input.replace("drawing 1.0.0",current);
  assert.deepEqual(listDrawings(read(latest)),listDrawings(studio));
  const newer=[
    "roof all 1/50 details:none","roof all 1/50 crop:0,0,200,200",
    "ceiling L1 1/50 details:all","ceiling L1 1/50 crop:0,0,200,200",
    "stair /L1/s 1/25 view:plan details:none",
  ];
  for(const row of newer){
    const source=latest+"\ndrawing Extra A3 Example\n  "+row;
    const view=listDrawings(read(source)).drawings.at(-1)!.views[0]!;
    assert.equal(view.options.details??view.options.crop,row.split(":").at(-1));
    for(const header of ["drawing 1.0.0","drawings 1"])
      assert.throws(()=>read(source.replace(current,header)),/requires drawing 1\.1\.0/);
  }
  const frames=resolve(root,"frames.muro");
  const content=readFileSync(frames,"utf8").replace("drawing 1.0.0",current);
  const withFrame=(source:string)=>loadDrawingSet(entry,file=>file===entry?source:file===frames?content:undefined);
  assert.deepEqual(listDrawings(withFrame(latest)),listDrawings(studio));
  assert.throws(()=>withFrame(input),/requires drawing 1\.1\.0/);
  const repeated=latest.replace("import ./frames.muro","import ./frames.muro\nimport ./older.muro");
  assert.throws(()=>loadDrawingSet(entry,file=>file===entry?repeated:file===frames?content:
    file===resolve(root,"older.muro")?"drawings 1\nimport ./frames.muro":undefined),/requires drawing 1\.1\.0/);
});
