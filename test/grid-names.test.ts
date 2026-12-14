import assert from "node:assert/strict";
import { test } from "node:test";
import { parse, parseFiles } from "../src/core/parse.js";
import { gridPoint, toCanonical } from "../src/core/model.js";
import { checkDiagnostics } from "../src/core/diagnose.js";
import { derive } from "../src/core/derive.js";
import { renderDiff, semanticDiff } from "../src/core/diff.js";
import { svgPlan } from "../src/draw/plan.js";
import { referenceCut, svgSection, svgElevation } from "../src/draw/section.js";

const base = `muro 1.9
grid X 0:01 3000:1 6000:0
grid Y 0:Y1 13000:Y3 19300:Y4
level L1 0 h:2800 slab:200
space /L1/r room 01..0 Y3..Y4
column 300 L1 x:01 y:Y4`;
const inserted = base.replace("19300", "14800:Y3′ 19300");
const errors = (text: string) => checkDiagnostics(parse(text)).filter(d => d.severity === "error").map(d => d.code);

test("a new station leaves the next named grid line and existing references in place", () => {
  const a = parse(base), b = parse(inserted);
  assert.deepEqual(errors(inserted), []);
  assert.deepEqual(gridPoint(b, "1,Y3′+600"), { x: 3000, y: 15400 });
  assert.deepEqual(gridPoint(b, "01,Y4"), { x: 0, y: 19300 });
  assert.deepEqual(derive(a), derive(b));
  assert.equal(derive(b).columns[0]!.x, 0);
  assert.deepEqual(renderDiff(semanticDiff(a,b)), ["+ grid Y Y3′ 14800"]);
  assert.deepEqual(JSON.parse(toCanonical(b)).grid.namesX, ["01","1","0"]);
  assert.match(svgPlan(b), />Y3′<\/text>/);
  assert.match(svgSection(b, {axis:"X", at:3000, look:"E"}), />Y3′<\/text>/);
  assert.match(svgElevation(b, {face:"E"}), />Y3′<\/text>/);
  assert.throws(() => gridPoint(b, "X1,Y4"), /Undefined/);
  assert.throws(() => parse(inserted.replace("19300:Y4", "19300:Y8")), /Undefined/);
  assert.deepEqual(semanticDiff(b, parse(inserted.replace("14800:Y3′ 19300:Y4","14800:Y4 19300:Y3′"))).grid,
    [{axis:"Y", name:"Y3′", kind:"moved", from:14800, to:19300},
     {axis:"Y", name:"Y4", kind:"moved", from:19300, to:14800}]);
});

test("grid names are literal and unique across imported grids, independent axes and local frames", () => {
  const kana = "\u30a4";
  const m = parse(`muro 1.9\ngrid X 0:C 3000:A\ngrid Y 0:${kana} 4000:Z slope:1/5`);
  assert.deepEqual(gridPoint(m, `A-100,${kana}+400`), {x:2900,y:980});
  for (const grid of ["grid X 0:1 10", "grid X 0:A 10:A", "grid X 0:A+1 10:B",
    "grid Y 0:X2 10:A\ngrid X 0 10", "grid X 0 10\ngrid Y 0:X2 10:A"]) {
    assert.throws(() => parse("muro 1.9\n" + grid), /name|Duplicate/);
  }
  for (const extra of ["axis Mark 01,Mark 1,Y3", "frame AB at:01,Mark angle:0 A:0:Mark,100:P B:0,100"]) {
    assert.throws(() => parseFiles({main:base.replace("0:Y1","0:Mark")+"\nimport other",other:extra}, "main"), /Duplicate/);
  }
  assert.throws(() => parse(base.replace("1.9","1.8")), /require muro 1.9/);
});

test("frame stations use local offsets, section and elevation marks and name-based changes", () => {
  const text = `${base}
frame AB at:0,Y4 angle:90 A:0:C,6000:A B:0:Q,4000:P
space /L1/wing room C..A Q..P`;
  const m = parse(text);
  assert.deepEqual(gridPoint(m, "C+100,P-200"), {x:2200,y:19400});
  assert.throws(() => gridPoint(m, "A1,P"));
  assert.deepEqual(JSON.parse(toCanonical(m)).frames.AB.namesA, ["C","A"]);
  assert.match(svgSection(m, {cut:referenceCut(m,"Q+200")!, atRef:"Q+200"}), />C<\/text>/);
  assert.match(svgElevation(m, {face:"S",frame:"AB"}), />C<\/text>/);
  assert.deepEqual(renderDiff(semanticDiff(m,parse(text.replace("6000:A","2000:B,6000:A")))), ["+ grid A B 2000"]);
});

const room = `muro 1.9
grid X 0 3000
grid Y 0 4000
level L1 0 h:2600 slab:150
space /L1/r room X1..X2 Y1..Y2
space /out outside:1
boundary /L1/r /out edge:S
  `;

test("wall gaps locate the near jamb, ratios locate centres, and overruns are rejected", () => {
  const source = room + "door w:900 from-start:150\n  window w:800 h:1200 from-end:200\n  seg w:300 from-end:0";
  for (const width of [3000, 4500]) {
    const text = source.replace("3000", String(width));
    assert.deepEqual(errors(text), []);
    const m = parse(text);
    assert.deepEqual(derive(m).openings.map(o=>o.cx).sort((a,b)=>a-b), [600, width-600]);
    const json = JSON.parse(toCanonical(m)).boundaries[0];
    assert.equal(json.segs[0].at, "from-end:0");
    assert.equal(derive(parse(room.replace("3000",String(width))+"door w:900 at:0.4")).openings[0]!.cx, width*0.4);
  }
  for (const kind of ["door", "window", "seg"]) {
    const line = room + kind + " w:900 ";
    for (const bad of ["at:X1+1000","from-start:-1","from-end:0 from-start:0","at:0.5 from-end:0"]) {
      assert.throws(()=>parse(line+bad));
    }
    for (const bad of ["at:0.1","from-end:2101"]) assert.ok(errors(line+bad).includes(kind === "seg" ? "SEG08":"OPN08"));
    assert.throws(()=>parse(line.replace("1.9","1.8")+"from-start:5"), /require muro 1.9/);
  }
  const legacy = room.replace("1.9","1.8")+"door w:900 ";
  assert.equal(derive(parse(legacy+"at:X1+1000")).openings[0]!.cx,1000);
  assert.equal(derive(parse(legacy+"at:0.1")).openings[0]!.cx,450);
});

test("over replaces a named door's dimension without retaining its previous end", () => {
  const text = room + "door w:900 name:D from-start:100";
  const m = parseFiles({ main:text+"\nimport edit", edit:"over /L1/r /out\n  = door D from-end:200" }, "main");
  assert.equal(toCanonical(m),toCanonical(parse(text.replace("from-start:100","from-end:200"))));
  assert.equal(derive(m).openings[0]!.cx,2350);
});

test("return stair distances match equivalent grid stations on either axis in both directions", () => {
  for (const up of ["N","S","E","W"]) {
    const x = up === "N" || up === "S";
    const start = up === "N" || up === "E";
    const text = `muro 1.9
grid X 1000:01 7000:02
grid Y 3000:03 9000:04
level L1 0 h:2600
level L2 3200 h:2600
space /L1/s 01..02 03..04 stair:${up} form:return entry:1000 landing:1400 flight-offsets:0..2400,3000..6000 arrival-offset:650
space /L2/s 01..02 03..04
stack s L1..L2 type:stair`;
    const cross = x ? "01" : "03";
    const ref = start ? (x ? "03":"01")+"+650" : (x ? "04":"02")+"-650";
    const grid = text.replace(/flight-offsets:.*650/, `flights:${cross}..${cross}+2400,${cross}+3000..${cross}+6000 arrival-at:${ref}`);
    assert.deepEqual(errors(text),[]);
    assert.deepEqual(errors(grid),[]);
    assert.deepEqual(derive(parse(text)).runs,derive(parse(grid)).runs);
    assert.ok(errors(text.replace("650","650 arrival-at:"+ref)).includes("RUN05"));
    assert.ok(errors(text.replace("2400","3200")).includes("RUN05"));
    assert.ok(errors(text.replace("650","4800")).includes("RUN05"));
  }
});

test("an instance can replace an asset gap and unused assets still respect version and position rules", () => {
  const text = room.replace("boundary", "asset D door w:900 from-end:150\nboundary") + "door D at:0.5";
  assert.equal(derive(parse(text)).openings[0]!.cx, 1500);
  assert.equal(derive(parse(text.replace(" D at:0.5"," D"))).openings[0]!.cx, 2400);
  assert.throws(() => parse("muro 1.8\nasset D door w:900 from-end:120"), /require muro 1.9/);
  assert.throws(() => parse("muro 1.9\nasset W window w:900 at:X1"), /wall interval/);
  assert.throws(() => parse("muro 1.9\nasset D door w:900 from-start:10 from-end:20"), /only one/);
});

test("numeric stair station names preserve zeroes and never become distances", () => {
  const text = `muro 1.9
grid X 0 6000
grid Y 1000:1 1650:01 7000:2
level L1 0 h:2600
level L2 3200 h:2600
space /L1/s X1..X2 1..2 stair:N form:return entry:1000 landing:1400 arrival-at:01
space /L2/s X1..X2 1..2
stack s L1..L2 type:stair`;
  assert.deepEqual(errors(text),[]);
  const m = parse(text);
  assert.equal(m.spaces.get("/L1/s")!.attrs["arrival-at"],"01");
  assert.equal(derive(m).runs[0]!.parts[2]!.t0,650);
  assert.deepEqual(derive(m).runs,derive(parse(text.replace("arrival-at:01","arrival-offset:650"))).runs);
});

test("gaps follow the true wall distance in a rotated enclosure and require one segment", () => {
  const rotated = `muro 1.9
grid X 0 4000
grid Y 0 4000
frame AB at:X1,Y1 angle:30 A:0:Left,3000:Right B:0,4000
level L1 0 h:2700 slab:150
space /L1/r Left..Right B1..B2
space /out outside:1
boundary /L1/r /out
  door w:900 from-start:150 edge:S`;
  const door = derive(parse(rotated)).openings[0]!;
  assert.ok(Math.abs(door.cx - 300 * Math.sqrt(3)) < 1e-6);
  assert.ok(Math.abs(door.cy - 300) < 1e-6);
  assert.ok(errors(rotated.replace(" edge:S","")).includes("OPN05"));
});
