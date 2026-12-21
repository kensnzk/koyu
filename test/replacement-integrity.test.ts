import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { formBodies } from "../src/core/bodies.js";
import { derive, deriveBase } from "../src/core/derive.js";
import { parse } from "../src/core/parse.js";
import { applyPlanDetails } from "../src/core/placements.js";
import { areaOf, pointIn } from "../src/core/poly.js";
import { sectionForm } from "../src/core/section.js";

const bay = readFileSync("conformance/cases/coordinated-parts/main.muro", "utf8");
const cut = { axis: "X", at: 3000, look: "W" } as const;
const slice = (text: string) => sectionForm(derive(parse(text)), cut);
const joint = (rows: string) => bay
  .replace("detail Bay", "detail Patch joint\n  " + rows.replaceAll("\n", "\n  ") + "\ndetail Bay")
  .replace("  window", "  attach P Patch at:0.5 span:500\n  window");
const plan = "plan part Skin finish -200,80 200,80 200,100 -200,100\nplan replace wall -200,-100 200,150";
const section = "section part Lining finish -100,200 -80,200 -80,500 -100,500\nsection replace wall -100,100 100,500";
const plain = (rows: string) => joint(rows).replace(/  window .*/, "");

test("every plan selection must receive material inside the cut it actually removes", () => {
  const input = plain(plan);
  const f = derive(parse(input));
  const before = deriveBase(parse(input));
  const wall = f.joints![0]!.boundaryRef;
  const faces = (form: typeof f) => form.plans[0]!.entities
    .filter(e => e.ref === wall && e.class === "cut").map(e => e.polygon!);
  const remains = faces(f);
  assert.equal(areaOf(remains), areaOf(faces(before)) - 400 * 200);
  assert.equal(remains.some(p => pointIn({ x: 3000, y: 0 }, p)), false);
  assert.equal(remains.some(p => pointIn({ x: 2770, y: 0 }, p)), true);
  // Still inside the rectangle, but the finish now only touches the wall.
  assert.throws(() => derive(parse(input.replaceAll(",80", ",120"))), /#P.*line.*material.*wall.*plan/i);
  assert.throws(() => derive(parse(plain(plan + "\nplan replace wall 400,-100 500,100"))),
    /#P.*line.*material.*wall.*plan/i);
});

test("a section line and a misplaced part cannot remove a wall, even with a valid plan", () => {
  const source = plain(plan + "\n" + section + "\nsection line Mark fine -100,120 100,120");
  const ok = slice(source);
  const wall = ok.replacements![0]!.boundaryRef;
  const faces = ok.entities.filter(e => e.ref === wall && e.class === "cut")
    .map(e => e.polygon.map(({u:x, z:y}) => ({x,y})));
  assert.equal(areaOf(faces), 200 * (4000 - 400));
  const misplaced = source.replaceAll(",200 ", ",600 ");
  assert.throws(() => slice(misplaced), /#P.*line.*material.*wall.*section/i);
  assert.equal(sectionForm(derive(parse(misplaced)), { ...cut, at: 2000 }).replacements, undefined);
});

test("an opening with seams on parts outside the selection cannot erase its plan or section", () => {
  const empty = bay.replace(/  part Glass glass[^]*?  plan part Left/, "  plan line Pane glass L R\n  section line PaneCut glass S H\n  plan part Left");
  const planEmpty = empty.replaceAll("-18,", "-320,").replaceAll("1218,", "1510,");
  assert.throws(() => derive(parse(planEmpty)), /material.*plan/i);
  const sectionEmpty = empty.replaceAll("100,700", "100,-80").replaceAll("100,2100", "100,2500");
  assert.throws(() => slice(sectionEmpty), /material.*section/i);
  assert.equal(slice(sectionEmpty.replace(" insert:left", "")).replacements, undefined);
});

test("finish anchors do not justify a floor or ceiling removal on the wrong side of the face", () => {
  for (const [kind, from, to] of [["floor", ",-25", ",25"], ["ceiling", "C.y+30", "C.y-30"]] as const) {
    assert.throws(() => slice(bay.replaceAll(from, to)), new RegExp("material.*" + kind + ".*section", "i"));
  }
  const withoutCeiling = bay.replaceAll("C.y+30", "C.y-30").replace("scope:both", "scope:opening");
  const s = slice(withoutCeiling);
  assert.deepEqual(s.replacements![0]!.joins?.map(j => j.kind), ["floor"]);
  const ceiling = s.entities.filter(e => e.class === "cut" && e.kind === "ceiling");
  assert.equal(areaOf(ceiling.map(e => e.polygon.map(({u:x,z:y}) => ({x,y})))), 5000 * 30);
});

test("a second owner inside a removed slab reports both placements even away from the finish", () => {
  for (const [kind, base, top] of [["floor", -180, -150], ["ceiling", 2980, 2990]] as const) {
    const pair = (x: number) => joint(`section part Pad finish ${x},${base} ${x+200},${base} ${x+200},${top} ${x},${top}
section replace ${kind} Pad.p1 Pad.p3`);
    assert.throws(() => slice(pair(200)), /Overlapping replacements.*\/0 at line \d+.*#P at line \d+/);
    assert.equal(slice(pair(700)).replacements?.length, 2);
  }
});

const bend = "  line X1,Y1 X2,Y1 z:L1\n  line X1,Y1+400 X2,Y1+400 z:L1+1513\n  line X1,Y1 X2,Y1 z:R\n";
const bent = bay.replace("  window", bend + "  window").replace("scope:both", "scope:opening")
  .replace(/  section replace floor .*/, "");

test("both sides of an opening follow the intermediate wall station, including a nonconvex clip", () => {
  const f = derive(parse(bent));
  const ordinary = deriveBase(parse(bent.replace(" insert:left", "")));
  assert.deepEqual(formBodies(f), formBodies(ordinary));
  for (const look of ["W", "E"] as const) {
    const s = sectionForm(f, {...cut, look});
    const r = s.replacements![0]!;
    const station = r.outline!.filter(p => p.y === 1513).map(p => Math.abs(p.x)).sort((a,b) => a-b);
    assert.deepEqual(station, [300, 500]);
    const glass = r.projected!.find(p => p.id === "Glass")!;
    assert.ok(glass.points.some(p => p.y === 1513 && Math.abs(p.x) === 400));
    assert.ok(!s.entities.some(e => e.class === "cut" && e.ref === r.ref));
    const remains = s.entities.filter(e => e.class === "cut" && e.ref === r.boundaryRef);
    assert.ok(remains.every(e => e.polygon.every(p => p.z >= 2400 - 1e-6)));
    assert.ok(Math.abs(areaOf(remains.map(e => e.polygon.map(({u:x,z:y}) => ({x,y})))) - 200*1600) < 1);
    const other = (e: typeof s.entities[number]) => e.class !== "cut" || (e.ref !== r.ref && e.ref !== r.boundaryRef);
    assert.deepEqual(s.entities.filter(other), sectionForm(ordinary, {...cut, look}).entities.filter(other));
  }
});

test("an oblique cut missing one face at the intermediate station preserves the entire ordinary section", () => {
  const spec = { cut: {x1:3000, y1:0, x2:4500, y2:1000} };
  const ordinary = sectionForm(derive(parse(bent.replace(" insert:left", ""))), spec);
  assert.ok(ordinary.entities.some(e => e.of === "opening" && e.class === "cut"));
  assert.deepEqual(sectionForm(derive(parse(bent)), spec), ordinary);
});

test("a stale host, duplicate interval or empty projection cannot remove the opening", () => {
  for (const fault of ["wall", "interval", "material"] as const) {
    const f = deriveBase(parse(bent));
    const d = f.detailInstances![0]!;
    if (fault === "wall") d.boundaryRef = f.boundaries.find(b => b.ref !== d.boundaryRef)!.ref;
    if (fault === "interval") {
      const trace = f.storeys!.traces.find(t => t.ref === d.boundaryRef)!;
      trace.openings.push(trace.openings[0]!);
    }
    if (fault === "material") d.shapes = [];
    const expected = fault === "wall" ? /unique opening/ : fault === "interval" ? /unique fitted/ : /material/;
    const before = structuredClone(f.plans);
    assert.throws(() => applyPlanDetails(f), expected);
    assert.deepEqual(f.plans, before);
    assert.throws(() => sectionForm(f, cut), expected);
  }
});

test("a valid piece cannot authorize deletion of a second opening cut outside the plan strip", () => {
  const f = deriveBase(parse(bay));
  const entities = f.plans[0]!.entities;
  const leaf = entities.find(e => e.of === "opening" && e.class === "cut")!;
  entities.push({...leaf, polygon:leaf.polygon!.map(({x,y}) => ({x, y:y+1000}))});
  const before = structuredClone(entities);
  assert.throws(() => applyPlanDetails(f), /enclose the opening cut in plan/);
  assert.deepEqual(f.plans[0]!.entities, before);
});

test("a sampled arc and cubic cross the same change of wall slope as a straight pane", () => {
  const input=bent.replace("  section dim height", [
    "  section line ArcSeal rubber 0,700 arc 40,1400 0,2100",
    "  section line Bead finish 30,2100 cubic 30,1700 30,1200 30,700",
    "  section dim height"
  ].join("\n"));
  const section=slice(input);
  const projected=section.replacements![0]!.projected!;
  for(const id of ["Bead","ArcSeal"]){
    const crossing=projected.find(p=>p.id===id)!.points.filter(p=>Math.abs(p.y-1513)<1e-7);
    assert.equal(crossing.length,1,id);
    const offset=Math.abs(Math.abs(crossing[0]!.x)-400);
    // A radius of 6145 mm gives the sagitta of 40 mm over the 1400 mm chord.
    const expected=id==="Bead" ? 30 : Math.sqrt(6145**2-113**2)-6105;
    assert.ok(Math.abs(offset-expected)<.06,id+" offset "+offset);
  }
});
