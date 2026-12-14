import assert from "node:assert/strict";
import { test } from "node:test";
import { parse, parseFiles } from "../src/core/parse.js";
import { gridPoint, toCanonical } from "../src/core/model.js";
import { checkDiagnostics } from "../src/core/diagnose.js";
import { derive } from "../src/core/derive.js";
const errors = (text: string) => checkDiagnostics(parse(text)).filter(d => d.severity === "error").map(d => d.code);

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

test("an instance can replace an asset gap and unused assets still respect version and position rules", () => {
  const text = room.replace("boundary", "asset D door w:900 from-end:150\nboundary") + "door D at:0.5";
  assert.equal(derive(parse(text)).openings[0]!.cx, 1500);
  assert.equal(derive(parse(text.replace(" D at:0.5"," D"))).openings[0]!.cx, 2400);
  assert.throws(() => parse("muro 1.8\nasset D door w:900 from-end:120"), /require muro 1.9/);
  assert.throws(() => parse("muro 1.9\nasset W window w:900 at:X1"), /wall interval/);
  assert.throws(() => parse("muro 1.9\nasset D door w:900 from-start:10 from-end:20"), /only one/);
});
