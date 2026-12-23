import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { formBodies } from "../src/core/bodies.js";
import { derive } from "../src/core/derive.js";
import { checkDiagnostics } from "../src/core/diagnose.js";
import { NEWEST_LANGUAGE_VERSION, toCanonical } from "../src/core/model.js";
import { parse,parseFiles } from "../src/core/parse.js";
import { sectionForm } from "../src/core/section.js";
import { detailSheet,prepareDrawings, svgPlan, svgSection } from "../src/draw/index.js";
import { planMarks } from "../src/draw/marks.js";

const fixture = (name: string) =>
  readFileSync(new URL("../conformance/cases/" + name + "/main.muro", import.meta.url), "utf8");
const bay = fixture("coordinated-parts");
const street = fixture("surfaces");
const xcut = { axis: "X", at: 3000, look: "W" } as const;

test("each sheet can retain the complete ordinary wall, opening, floor and ceiling cuts", () => {
  const bound = parse(bay);
  const plain = parse(bay.replace(" insert:left", ""));
  const sheets = prepareDrawings(bound);
  const plan = sheets.planSheet();
  const section = sheets.sectionSheet(xcut);
  assert.match(plan.svg, /data-detail="Bay"/);
  assert.match(section.svg, /data-detail="Bay"/);
  assert.equal(sheets.planSheet({ openingDetails: false }).svg, svgPlan(plain));
  assert.equal(sheets.sectionSheet({ ...xcut, openingDetails: false }).svg, svgSection(plain, xcut));
  const line = { cut: { x1: 3000, y1: -1000, x2: 3000, y2: 5000 } };
  assert.equal(svgSection(bound, { ...line, openingDetails: false }), svgSection(plain, line));
  assert.equal(svgPlan(bound, { openingDetails: false }), svgPlan(plain));
  assert.deepEqual(sheets.planSheet({ openingDetails: true }), plan);
  assert.deepEqual(sheets.sectionSheet(xcut), section);
  assert.deepEqual(formBodies(derive(bound)), formBodies(derive(plain)));
});

test("a prepared plan and section can select different types and occurrences on curved hosts", () => {
  const source = street.replace("space /out", "asset West window detail:Bay\nasset East window detail:Bay\nspace /out")
    .replaceAll("window detail:Bay insert:right", "window West insert:right")
    .replace("window detail:Bay insert:left", "window East insert:left");
  const sheets = prepareDrawings(parse(source));
  const level = "L2";
  const axis = "Y", at = 3000;
  const east = parse(source.replaceAll("West insert:right", "West"));
  const west = parse(source.replace("East insert:left", "East"));
  assert.equal(sheets.planSheet({ level, openingDetails: o => o.asset === "East" }).svg, svgPlan(east, { level }));
  assert.equal(sheets.sectionSheet({ axis, at, openingDetails: o => o.asset === "West" }).svg,
    svgSection(west, { axis, at }));
  const north = sheets.planSheet({ level, openingDetails: o => o.name === "North" });
  assert.equal(north.svg.match(/data-detail="Bay"/g)?.length, 1);
  assert.equal(sheets.planSheet({ level }).svg.match(/data-detail="Bay"/g)?.length, 3);
});

const example = (instructions = "", opening = "door w:1000 h:2100") => `muro 2.0
grid X 0 6000
grid Y 0 5000
level L1 0 h:3000 slab:200
level R 4000 slab:200
space /out outside:1
space /L1/a room X1..X2 Y1..Y2
${instructions}
boundary /L1/a /out edge:S t:200
  ${opening}
boundary /L1/a /out edge:N
boundary /L1/a /out edge:E
boundary /L1/a /out edge:W
`;
test("one material and two views share transverse dimensions and resolve their own vertices", () => {
  const m = parse(bay);
  assert.deepEqual(checkDiagnostics(m), []);
  const d = derive(m).detailInstances![0]!;
  assert.deepEqual(
    d.shapes.slice(0, 2).map((p) => [p.id, p.view, "material" in p && p.material]),
    [
      ["Glass", "plan", "glass"],
      ["Glass", "section", "glass"],
    ],
  );
  const [, , tag, dim] = d.shapes;
  assert.ok(tag?.kind === "note" && dim?.kind === "dim");
  assert.deepEqual(tag.a, { x: 1200, y: 0 });
  assert.deepEqual(dim.b, { x: 0, y: 2100 });
  assert.match(JSON.stringify(toCanonical(m)), /Glass\.p2/);
  const deeper = derive(parse(bay.replace("let t 8", "let t 24"))).detailInstances![0]!;
  for (const part of deeper.shapes.slice(0, 2)) {
    assert.ok(part.kind === "part");
    assert.equal(part.segments[1]!.end[part.view === "plan" ? "y" : "x"], 24);
  }
});
test("a shifted, repeated, missing or out-of-view projection cannot silently become a drawing", () => {
  for (const [a, b, err] of [
    ["plan L R 1200,t 0,t", "plan 0,20 1200,20 1200,28 0,28", /transverse/],
    ["1200,t 0,t", "1200,t arc 600,11 0,t", /transverse/],
    ["1200,t 0,t", "1200,t cubic 800,12 400,12 0,t", /transverse/],
    ["plan L R 1200,t 0,t", "plan L R 1200,t 0,t\n    plan L R 1200,t 0,t", /Duplicate plan/],
    ["part Glass glass", "part Empty glass\n  part Glass glass", /requires a projection/],
    ["Glass.p1 Glass.p2", "Glass.p1 Glass.p7", /Unknown section point/],
    ["Left.p1 Left.p4", "Left.p1 Left.p3", /straight edges/],
    ["Threshold.p1 Threshold.p2", "Threshold.p1 S", /finish height/],
  ] as const)
    assert.throws(() => parse(bay.replace(a, b)), err);
  const invalidJoin = parse(bay.replace("Board.p1 Board.p2", "Board.p1 Board.p3"));
  assert.ok(checkDiagnostics(invalidJoin).some((d) => d.code === "OPN12" && d.message.includes("finish height")));
  const mismatch = parse(bay.replace("t,2100 t,700", "host.half,2100 host.half,700"));
  assert.ok(checkDiagnostics(mismatch).some((x) => x.code === "OPN12" && x.message.includes("transverse")));
});
test("wall seams subtract the host, preserving outboard parts and opening-local floor and ceiling cuts", () => {
  for (const src of [bay, bay.replace("detail Bay", "  floor Y1,L1 Y2,L1\ndetail Bay")]) {
    const m = parse(src),
      f = derive(m),
      before = derive(parse(src.replace(" insert:left", "")));
    assert.deepEqual(formBodies(f), formBodies(before));
    const plan = f.plans[0]!.replacements![0]!;
    assert.equal(plan.fullPaths, true);
    assert.equal(Math.min(...plan.paths.find((q) => q.id === "Outer")!.points.map((p) => p.y)), -140);
    assert.equal(Math.min(...plan.clip.flat().map((p) => p.y)), -100);
    assert.match(svgPlan(m, { level: "L1" }), /data-ref="Outer"/);
    const sec = sectionForm(f, xcut);
    assert.equal(sec.replacements![0]!.fullPaths, true);
    assert.deepEqual(sec.replacements![0]!.joins, [
      { kind: "ceiling", ref: "/L1/a", from: 100, to: 680, z: 2970 },
      { kind: "floor", ref: "/L1/a", from: 100, to: 600, z: 0 },
    ]);
    for (const e of sec.entities.filter(
      (e) => e.class === "cut" && e.of === "slab" && e.ref === "/L1/a" && (e.kind === "ceiling" || e.kind === "floor"),
    )) {
      const us = e.polygon.map((p) => p.u);
      assert.ok(Math.max(...us) <= 100 || Math.min(...us) >= (e.kind === "ceiling" ? 680 : 600));
    }
    assert.match(svgSection(m, xcut), /data-ref="Board"/);
    assert.equal(sectionForm(f, { ...xcut, at: 500 }).replacements, undefined);
    assert.equal(sectionForm(before, xcut).replacements, undefined);
    assert.throws(() => sectionForm(derive(parse(src.replace("insert:left", "insert:right"))), xcut), /connection/);
  }
});
test("a ceiling continuation must start at the previous upper seam and can be omitted with its group", () => {
  const extension =
    "  section part Next base -100,2400 100,2400 100,3160 -100,3160\n  section replace wall Upper.p4 Upper.p3 Next.p4 Next.p3\n";
  const s = bay.replace("  section point C", extension + "  section point C");
  assert.equal(derive(parse(s)).detailInstances![0]!.replace![3].y, 3160);
  assert.equal(derive(parse(s.replace("scope:both", "scope:opening"))).detailInstances![0]!.replace![3].y, 2400);
  assert.throws(() => parse(s.replace("Upper.p4 Upper.p3 Next", "Lower.p1 Lower.p2 Next")), /continuation/);
  const cut = sectionForm(derive(parse(s)), xcut);
  assert.ok(
    cut.entities
      .filter((e) => e.class === "cut" && e.kind === "ceiling")
      .every((e) => e.polygon.every((p) => p.u >= 680)),
  );
});
test("a door frame must clear both finishes even when its centre is clear", () => {
  const s = example("  floor X1,L1 X1+3000,L1 X2,L1+300");
  const bad = checkDiagnostics(parse(s)).filter((d) => d.code === "OPN13");
  assert.equal(bad.length, 1);
  assert.match(bad[0]!.message, /floor.*50 mm/);
  assert.deepEqual(checkDiagnostics(parse(s.replace("h:2100", "h:2100 sill:50"))), []);
  assert.equal(derive(parse(s.replace("h:2100", "h:2100 sill:50"))).openings[0]!.z0, 50);
  assert.throws(() => parse(s.replace("h:2100", "h:2100 sill:-1")), /nonnegative/);
  const low = example("  ceiling Y1,L1+2020 Y2,L1+3100");
  assert.ok(checkDiagnostics(parse(low)).some((d) => d.code === "OPN13" && d.message.includes("ceiling")));
  const flat = s.replace(
    "boundary /L1/a /out edge:S",
    "  area X1+2300..X1+3700 Y1..Y1+1400 name:Landing floor-z:L1\nboundary /L1/a /out edge:S",
  );
  assert.deepEqual(checkDiagnostics(parse(flat)), []);
});
test("profiles on either axis preserve sliding panels and hinged leaves at the plan cut", () => {
  for (const instructions of ["", "  floor Y1,L1 Y1+100,L1 Y1+2500,L1+130 Y2,L1\n  ceiling X1,L1+2940 X2,L1+3170"]) {
    for (const style of ["", " style:sliding-double"]) {
      const m = parse(example(instructions, "door w:1600 h:2100" + style)),
        f = derive(m);
      assert.deepEqual(checkDiagnostics(m), []);
      const marks = planMarks(f, "L1").filter((p) => p.of === "opening" && p.class === "swing");
      assert.ok(marks.some((p) => p.role === (style ? "slide-panel" : "door-arc")));
      if (instructions) assert.ok(formBodies(f).some((b) => b.kind === "floor" && b.top.includes(130)));
    }
  }
  for (const floor of ["", "  floor X1,L1 X2,L1"]) {
    const gate = derive(parse(example(floor, "door w:900 h:1200")));
    assert.ok(gate.plans[0]!.entities.some((e) => e.class === "swing"));
    const high = derive(parse(example(floor, "door w:900 h:2000 sill:1500")));
    assert.ok(!high.plans[0]!.entities.some((e) => e.class === "swing"));
  }
});
test("the hinge and swing radius use both displaced jambs at cut height", () => {
  const m = parse(
    example(
      "",
      "line X1,Y1 cubic 2000,-400 4000,-400 X2,Y1 z:L1\n  line X1,Y1+800 X2,Y1+800 z:R\n  door w:1200 h:2100",
    ),
  );
  const f = derive(m);
  const o = f.openings[0]!,
    s = o.swing!;
  const op = f.plans[0]!.entities.find((e) => e.class === "swing")!;
  assert.ok(op.arc && op.arc.r < 1200);
  assert.ok(Math.abs(op.arc.r - Math.hypot(s.hinge.x - s.jamb.x, s.hinge.y - s.jamb.y)) < 1e-7);
  assert.ok(Math.abs(s.hinge.y - (-300 + 400 * 0.03 + 240)) < 1);
});
test("one run bends and tilts under the same tolerance-controlled roof used for cuts", () => {
  const src = street
    .replace("line X3,Y3 X5,Y3 z:L2", "line X3,Y3 cubic 2000,400 4000,400 X5,Y3 z:L2")
    .replace("  lining 100", "  tolerance 5\n  lining 100");
  const m = parse(src),
    f = derive(m),
    roof = f.roofs![0]!,
    sample = roof.sampling!;
  assert.equal(sample.tolerance, 5);
  assert.ok(sample.bound <= 5 && roof.faces.length === 2 * sample.divisions ** 2);
  assert.match(JSON.stringify(toCanonical(m)), /tolerance/);
  assert.deepEqual(checkDiagnostics(m), []);
  const opening = f.openings.find((q) => q.ref.includes("/L2/e") && q.cy > 5000)!;
  assert.ok(Math.abs(opening.cy - (6000 + 300 - 210)) < 0.01);
  const r = sectionForm(f, { ...xcut, at: 9000 }).replacements!.find((a) => a.ref === opening.ref)!;
  assert.ok(r.projected?.length && r.outline);
  assert.ok(Math.abs(r.outline[3]!.x - r.outline[0]!.x + (600 * 1950) / 4000) < 0.1);
  assert.throws(() => parse(src.replace("tolerance 5", "tolerance 0")), /tolerance/);
});

test("an opening elevation shares station and height with both other projections, in any order", () => {
  const face = "    elevation 0,S.y R.x,S.y R.x,H.y 0,H.y\n";
  for (const before of ["    plan L R", "  plan note pane"]) {
    const source = bay.replace(before, face + before);
    const form = derive(parse(source));
    assert.deepEqual(formBodies(form), formBodies(derive(parse(bay))));
    const instance = form.detailInstances![0]!;
    assert.equal(instance.elevationOrigin, 0);
    assert.equal(instance.shapes.filter(s => s.view === "elevation").length, 1);
    assert.match(toCanonical(parse(source)), /"elevation"/);
    assert.throws(() => parse(source.replace("0,S.y R.x,S.y", "-10,S.y R.x,S.y")), /width extents/);
    assert.throws(() => parse(source.replace("0,H.y\n", "0,H.y+5\n")), /height extents/);
    assert.throws(() => parse(source.replace(face, face + face)), /Duplicate elevation/);
  }
});

test("a front-only opening binds actual corners and refuses imaginary cut geometry", () => {
  const front = fixture("opening-elevation");
  const model = parse(front);
  const previous = parse(front.replace("muro 2.0.0","muro 2.0"));
  assert.equal(JSON.parse(toCanonical(model)).muro,"2.0.0");
  assert.equal(JSON.parse(toCanonical(previous)).muro,"2.0");
  assert.deepEqual(derive(model).openings,derive(previous).openings);
  const [major,minor,patch=0] = NEWEST_LANGUAGE_VERSION.split(".").map(Number);
  const next = [major,minor,patch+1].join(".");
  assert.throws(() => parse(front.replace("2.0.0",next)),/newer|reads up to/);
  assert.deepEqual(checkDiagnostics(model), []);
  const form = derive(model);
  assert.equal(form.plans[0]?.replacements, undefined);
  assert.throws(() => parse(front.replace("elevation line frame metal L", "elevation line frame metal 40,650")
    .replace("L.x,R.y L", "L.x,R.y 40,650")), /anchor/);
  assert.ok(checkDiagnostics(parse(front.replace("edge:S", "edge:S insert:right"))).some(d => d.code === "OPN12"));
  assert.throws(() => parse(front.replace("muro 2.0.0", "muro 1.9")), /2.0/);
});

const joints=readFileSync(new URL("./fixtures/joints.muro",import.meta.url),"utf8");

test("wall junctions bind named and whole-room faces and the roof without any openings",()=>{
  const model=parse(joints), written=toCanonical(model);
  assert.deepEqual(checkDiagnostics(model),[]);
  const f=derive(model);
  assert.equal(f.openings.length,0);
  assert.equal(toCanonical(model),written);
  assert.match(written,/"attachments"/);
  assert.doesNotMatch(written,/floor-z/);
  assert.deepEqual(f.plans[0]!.replacements!.map(r=>r.detail).sort(),["Corner","Foot"]);
  const d=f.joints!.find(q=>q.label==="foot")!;
  assert.equal(d.values.floor,-120);
  assert.equal(d.values.floorBase,-320);
  assert.equal(d.values.ceiling,2850);
  assert.equal(d.values.t,220);
  assert.equal(f.roofs![0]!.thickness,200);
  assert.equal(f.roofs![0]!.faces[0]!.vertices[0]!.z,3600);
  const cut=sectionForm(f,xcut);
  assert.deepEqual(cut.replacements!.map(q=>q.detail).sort(),["Beam","Cap","Eave","Foot","Soffit"]);
  assert.ok(!sectionForm(f,{...xcut,at:2000}).replacements);
  const walls=formBodies(f).filter(b=>b.ref===d.boundaryRef && b.of==="boundary");
  assert.ok(walls.some(b=>b.bottom[0]===3600 && b.top[0]===3950));
  assert.ok(walls.every(b=>Math.max(...b.top)<=3400 || Math.min(...b.bottom)>=3600));
  assert.match(svgPlan(model,{level:"L1"}),/data-detail="Corner"/);
  assert.match(svgSection(model,xcut),/data-detail="Eave"/);
  assert.match(detailSheet(f,{name:"Foot",opening:"foot"}).svg,/FL -120 mm/);
  const views=prepareDrawings(model);
  assert.doesNotMatch(views.planSheet({jointDetails:false}).svg,/data-detail/);
  const limited=views.sectionSheet({...xcut,jointDetails:d=>d.name==="Cap"}).svg;
  assert.match(limited,/data-detail="Cap"/);
  assert.doesNotMatch(limited,/data-detail="Eave"/);
  const changed=derive(parse(joints.replace("110,-120","110,-150")));
  assert.match(detailSheet(changed,{name:"Foot",opening:"foot"}).svg,/FL -150 mm/);
  assert.equal(changed.joints!.find(q=>q.label==="foot")!.values.floorBase,-350);
  assert.deepEqual(f.roofs,changed.roofs);
});

test("host claims preserve both file locations, and reject a missing target and a duplicated clip",()=>{
  const i=joints.indexOf("space /out");
  const m=parseFiles({"site.muro":'muro 2.0.0\nimport "details.muro"\n'+joints.slice(i).replace("edge:S","edge:S t:190"),
    "details.muro":joints.slice(joints.indexOf("grid X"),i)},"site.muro");
  const fault=checkDiagnostics(m).find(q=>q.code==="GEO03")!;
  assert.match(fault.message,/details.muro.*site.muro/);
  for(const [a,b,reason] of [["match returnT 160","match returnT 150","returnT"],
    ["at:0 corner:W","at:0.2 corner:W","meeting wall"],
    ["area:bay","area:absent","named area"],["member:/beam","member:/other","misses member"],
    ["member:/beam","member:/beam\n  attach beam2 Beam member:/beam","Overlapping replacements"],
    ["bind ceiling 2850","bind ceiling host.ceiling","cannot read its host"],
    ["name:bay","name:bay floor-z:L1+20","Competing floor"]] as const)
    assert.throws(()=>sectionForm(derive(parse(joints.replace(a,b))),xcut),new RegExp(reason));
});

test("a joint can use a common part, match a column, and reject a crossing curved component",()=>{
  const input=joints.replace("detail Beam joint","detail Trim joint\n  section part Lip metal -210,0 210,0 210,10 -210,10\ndetail Beam joint\n  use Common Trim Lip")
    .replace("member:/beam","member:L1/X2/Y2")+"\ncolumn 400 L1 at:X2,Y2";
  const f=derive(parse(input.replaceAll("200,host.memberBase","200,host.memberBase+10")));
  const q=f.joints!.find(d=>d.label==="beam")!;
  assert.equal(q.values.memberWidth,400);
  assert.ok(q.shapes.some(s=>s.id==="Common"));
  assert.ok(sectionForm(f,xcut).replacements!.some(d=>d.detail==="Beam"));
  const collision=joints.replace("  section replace member", "  section part Other steel -220,2220 cubic -50,2220 0,2290 230,2310 -180,2390\n  section replace member");
  assert.throws(()=>derive(parse(collision)),/Intersecting parts/);
});

test("a closed pair of arcs has one closing point in material overlap checks",()=>{
  const round=joints.replace("  section replace member",
    "  section part Roller metal 220,2000 arc 260,2040 300,2000 arc 260,1960 220,2000\n  section replace member");
  assert.deepEqual(checkDiagnostics(parse(round)),[]);
  assert.throws(()=>derive(parse(round.replaceAll("220,2000","120,2300").replace("260,2040","160,2340")
    .replace("300,2000","200,2300").replace("260,1960","160,2260"))),/Intersecting parts/);
});
