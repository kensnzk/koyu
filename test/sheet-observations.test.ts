import assert from "node:assert/strict";
import childProcess from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { resolve } from "node:path";
import { test } from "node:test";

import { deriveBase } from "../src/core/derive.js";
import { parse } from "../src/core/parse.js";
import { elevationForm } from "../src/core/section.js";
import type { Measurements } from "../src/draw/drafting.js";
import { dxfFrame } from "../src/draw/dxf-frame.js";
import { paintInDepthOrder, type Face } from "../src/draw/face-order.js";
import { horizontal } from "../src/draw/horizontal.js";
import { pdfFrame, sheetPdf } from "../src/draw/pdf.js";
import { printDrawings, type View } from "../src/draw/print.js";
import { stairView } from "../src/draw/stair.js";
import { auditDrawings, reviewProjections } from "../src/drawing-audit.js";
import { loadDrawingSet, renderDrawings } from "../src/drawing-file.js";
import type { Audit } from "../src/geometry-audit.js";
import { checkPrintedGeometry, groupAt, measuredStrokes } from "../src/printed-geometry.js";

const source = readFileSync("conformance/cases/stair-path/main.muro", "utf8");
const measurements = (): Measurements => ({ axes: [], contours: [] });
const audit = (): Audit => ({ errors: [], warnings: [], checks: {} });

test("S33 installed sides agree across plan, transverse profile and both longitudinal sections", () => {
  const scale = 4/25;
  for (const install of ["left", "right", "both", "default", "none"]) {
    const construction = install === "none" ? "" : "rail:920 post:900" +
      (install === "default" ? "" : " side:" + install);
    const form = deriveBase(parse(source.replace("rail:900 post:900", construction)));
    const run = form.runs[0]!;
    const render = (view: string, extra: Record<string,string> = {}) => {
      const m = measurements();
      const options = new Map(Object.entries({ view, ...extra }));
      const page = stairView(form, run, scale, "en", options, m);
      checkPrintedGeometry(page.svg, {kind:"stair", target:run.path, scale:25, opts:options},
        m, scale, message=>assert.fail(message));
      return {
        svg: page.svg,
        rings: (key: string) => m.contours.filter(c => c.subject === key).flatMap(c => c.rings),
      };
    };
    // G runs east along Y=4300. Its rail axes are inset 60 from either edge.
    const installed = ["left", "right"].filter(s => [s, "both", "default"].includes(install));
    const plan = render("plan");
    const rails = plan.rings("stair-rail G");
    assert.equal(rails.length, installed.length);
    for (const [i, s] of installed.entries()) {
      const points = rails[i]!;
      assert.deepEqual([points[0]!.x, points.at(-1)!.x], [1800, 4500]);
      assert.deepEqual([...new Set(points.map(q => q.y))], [s === "left" ? 4840 : 3760]);
    }
    const cross = render("cross", { flight: "G", step: "3" });
    const head = 1670 + 3.5 * 173 + 920;
    const spans = cross.rings("stair-cut handrail").map(r => [
      Math.min(...r.map(q=>q.x)), Math.max(...r.map(q=>q.x)),
      Math.min(...r.map(q=>q.y)), Math.max(...r.map(q=>q.y)),
    ]).sort((a,b)=>a[0]!-b[0]!);
    assert.deepEqual(spans, installed.map(s=>[...(s === "left" ? [40,80] : [1120,1160]),head-40,head]));
    const dim = cross.rings("stair-dimension 920")[0];
    assert.deepEqual(dim?.map(q=>q.y), installed.length ? [head-920, head] : undefined);
    for (const side of ["left", "right", ""]) {
      const cut = render("longitudinal", side ? { flight: "G", side } : { flight: "G" });
      // The cut can meet another rail on a return landing. Limit the test to flight G.
      const along = cut.rings("stair-cut handrail").some(r=>r.some(q=>q.x === 2700 && q.y === 4320));
      assert.equal(along, installed.includes(side), install+" / "+side);
      assert.equal(cut.svg.match(/>HANDRAIL\s+H 920</g)?.length ?? 0, Number(along), install+" / "+side);
    }
  }
});

test("S34 a depth crossing divides a projected face at x=2 without losing its material or subject", () => {
  const panel = (fill:string, z0:number, z1:number):Face => ({
    ring: [[0,0,z0],[4,0,z1],[4,3,z1],[0,3,z0]], fill, attrs: fill+"-source",
  });
  const paint = (input: Face[]) => {
    const output: Face[] = [];
    paintInDepthOrder(input, f=>output.push(f));
    return output;
  };
  const back = panel("flat", 0, 0), slope = panel("rising", -6, 6);
  for (const input of [[back,slope],[slope,back]]) {
    const parts = paint(input);
    assert.equal(parts.length, 3);
    const area = (f:Face) => Math.abs(f.ring.reduce((sum,[x,y],i,ring)=>{
      const [u,v]=ring[(i+1)%ring.length]!;
      return sum + x*v-y*u;
    },0))/2;
    for(const subject of [back,slope])
      assert.equal(parts.filter(f=>f.fill===subject.fill).reduce((a,f)=>a+area(f),0),12);
    for (const f of parts) {
      assert.equal(f.attrs,f.fill+"-source");
      for (const [x,,z] of f.ring) assert.equal(z, f.fill === "flat" ? 0 : 3*x-6);
    }
    const visible = (x:number) => parts.filter(f=>f.ring.some(p=>p[0]<x) && f.ring.some(p=>p[0]>x)).at(-1)!.fill;
    assert.deepEqual([visible(1),visible(3)], ["flat","rising"]);
    assert.equal(parts.filter(f=>f.ring.filter(p=>p[0]===2&&p[2]===0).length===2).length,2);
  }
  const edge: Face = {ring: [[0,0,1],[0,2,1],[0,2,2]],fill:"edge"};
  assert.deepEqual(paint([edge]), []);
  // With ten faces the first pass samples only even indices.
  const front=panel("front",2,2);
  const coplanar = Array<Face>(10).fill(back);
  coplanar[1]=front;
  assert.deepEqual(paint(coplanar),[...Array<Face>(9).fill(back),front]);
  const batch = Array<Face>(10).fill(edge);
  batch[1] = back;
  assert.deepEqual(paint(batch), [back]);
});

test("S35 a millimetre DXF places the visible line and rejects broken section, plane and text records", () => {
  const line = "0\nLINE\n10\n2\n20\n3\n11\n52\n21\n13\n370\n35";
  const frame = (content:string) => "0\nSECTION\n2\nENTITIES\n"+content+"\n0\nENDSEC\n0\nEOF";
  const read = (data:string) => dxfFrame(Buffer.from(data),100,60);
  const svg = read(frame(line));
  assert.match(svg,/<path d="M2,57L52,47" stroke-width="0.35"\/>/);
  assert.equal(read(frame(line+"\n"+line+"\n60\n1")),svg);
  const poly = "0\nPOLYLINE\n60\n1\n0\nVERTEX\n10\n4\n20\n8\n0\nVERTEX\n10\n10\n20\n12\n0\nSEQEND";
  assert.equal(read(frame(poly+"\n"+line)),svg);
  assert.match(read(frame(poly.replace("60\n1","60\n0")+"\n"+line)), /points="4,52 10,48"/);
  assert.throws(()=>read(frame(poly.replace("\n0\nSEQEND","")+"\n"+line)),/Missing DXF SEQEND/);
  assert.throws(()=>read("0\nENDSEC\n"+frame(line)),/Invalid DXF section boundary/);
  assert.throws(()=>read(frame(line).replace("\n0\nEOF","")),/DXF missing EOF/);
  assert.throws(()=>read(frame("10\n1\n"+line)),/Expected a DXF entity/);
  assert.throws(()=>read(frame(line).replace("ENTITIES","BLOCKS")),/entity outside block/);
  assert.throws(()=>read(frame(line+"\n67\n1")),/XY model space/);
  assert.throws(()=>read(frame("0\nTEXT\n1\nTITLE\n40\n3\n72\n1\n10\n3\n20\n4")),/left-baseline/);
});

const base = resolve("test/fixtures/drawing-contract");
const entry = resolve(base,"observations.muro");
function set(view:string, frame = "", trailing = "") {
  return loadDrawingSet(entry, p=>p===entry ? `drawing 1.0.0
source ./main.muro
frame S 420,297
  viewport 10,10 400,235
${frame}
drawing P S Studio
  ${view}
${trailing}` : undefined);
}

test("S36 frames keep the page selector, table limits and text baseline and reject invalid arguments at their row", () => {
  const drawing = set("schedule typed 1/50 columns:1 rows:99","  background ./frame.pdf page:2","  text Room 10,260 4");
  assert.deepEqual(drawing.frames.get("S")!.background, {file:resolve(base,"frame.pdf"),page:2});
  const page = drawing.drawings[0]!;
  assert.deepEqual(page.labels,[{kind:"text",value:"Room",at:[10,260],size:4,tip:undefined}]);
  assert.deepEqual(Object.fromEntries(page.views[0]!.opts),{columns:"1",rows:"99"});
  assert.throws(()=>set("schedule other 1/50"),/observations.muro:7: Unknown schedule selection other/);
  for (const value of ["0","100","1.5"]) for (const k of ["columns","rows"])
    assert.throws(()=>set("schedule typed 1/50 "+k+":"+value),new RegExp("observations.muro:7: Expected a positive integer below 100 for "+k));
  assert.throws(()=>set("plan L1 1/50","","  text Room 10,260 0"),/observations.muro:8: Expected text/);
  assert.throws(()=>set("plan L1 1/50","  background ./frame.pdf page:0"),/observations.muro:5: Expected page/);
});

test("S37 a plan reserves the title cell and schedule callout and refuses to run out of space silently", () => {
  const title = "  text Studio 20,270 4";
  const plan = "plan L1 1/50 refs:T";
  const schedule = "drawing T S List\n  schedule typed 1/50";
  const issue = (view:string, line:string) => renderDrawings(set(view,"  line "+line+"\n"+title,schedule)).get("P")!;
  const page = issue(plan,"18,260 18,275");
  assert.match(page,/<text x="20" y="270"[^>]*>Studio<\/text>/);
  assert.equal(page.match(/data-of="reference" data-ref="T"/g)?.length,1);
  assert.throws(()=>issue(plan,"22,260 22,275"),/Title text crosses a frame line: Studio/);
  assert.throws(()=>issue(plan+" crop:0,0,100,100","18,260 18,275"),/No space for reference T/);
});

test("S38 missing PDF tools explain the failing operation and never substitute another page", t => {
  const { KOYU_CHROME, KOYU_PYTHON } = process.env;
  try {
    const missing = resolve(base,"unavailable-executable");
    process.env.KOYU_PYTHON = missing;
    assert.throws(()=>pdfFrame("a.pdf",2,420,297),/Python 3 with PyMuPDF/);
    const pages = new Map([["A",'<svg width="420mm" height="297mm"></svg>']]);
    process.env.KOYU_CHROME = missing;
    assert.throws(()=>sheetPdf(pages),/^Error: PDF printing failed\. Set KOYU_CHROME/);
    const attempted: string[] = [];
    // Exercise automatic discovery without depending on an installed browser.
    const html:string[]=[];
    const stub = t.mock.method(childProcess,"execFileSync",(command:string,args:string[])=>{
      attempted.push(command);
      html.push(readFileSync(new URL(args.at(-1)!),"utf8"));
      throw new Error("unavailable");
    });
    syncBuiltinESMExports();
    try {
      assert.throws(()=>sheetPdf(pages),/^Error: PDF printing failed\. Set KOYU_CHROME/);
      delete process.env.KOYU_CHROME;
      assert.throws(()=>sheetPdf(pages),/^Error: PDF printing failed\. Set KOYU_CHROME/);
    } finally {
      stub.mock.restore();
      syncBuiltinESMExports();
    }
    const choices = ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
      "/Applications/Chromium.app/Contents/MacOS/Chromium","/usr/bin/chromium","/usr/bin/google-chrome"];
    for(const job of html) {
      assert.match(job,/<img class="p0" src="0.svg">/);
      assert.match(job,/\.p0\{page:p0;width:1680px;height:1188px\}/);
      assert.match(job,/@page p0\{/);
    }
    assert.deepEqual(attempted,[missing,choices.find(p=>existsSync(p))??"chromium"]);
  } finally {
    if(KOYU_CHROME===undefined) delete process.env.KOYU_CHROME; else process.env.KOYU_CHROME=KOYU_CHROME;
    if(KOYU_PYTHON===undefined) delete process.env.KOYU_PYTHON; else process.env.KOYU_PYTHON=KOYU_PYTHON;
  }
});

test("S39 a translated cubic preserves both controls and an unclosed SVG group supplies no contour", () => {
  const curve = {
    kind:"line" as const, id:"J", view:"section" as const, material:"ink",
    start:{x:0,y:0}, segments:[{kind:"cubic" as const,c1:{x:20,y:30},c2:{x:60,y:-20},end:{x:80,y:0}}],
  };
  const path = '<path data-of="line" data-ref="J" d="M100 50 C110 35 130 60 140 50"/>';
  assert.equal(measuredStrokes(path,[curve],.5),undefined);
  for (const coord of ["110","35","130","60"])
    assert.equal(measuredStrokes(path.replace(coord,String(Number(coord)+.1)),[curve],.5),"J");
  const marker = 'data-id="curve"';
  const body = marker+'><g>'+path+'</g>';
  assert.equal(groupAt('<g '+body+'</g>',marker),body);
  assert.equal(groupAt('<g '+body,marker),"");
});

test("S40 the concave room reports 15.75 square metres with its label inside the south wing", () => {
  const model = parse(`muro 2.0.0
grid X 0 1500 6000
grid Y 0 1500 6000
level L1 0 h:3000 slab:200
space /L1/r room X1..X2 Y1..Y3 + X2..X3 Y1..Y2 name:Wing
space /out outside:1
boundary /L1/r /out`);
  const form = deriveBase(model);
  const sheet = horizontal(model,form,"areas","L1",.1,"en");
  // A 6 m square less the missing 4.5 m square. Neither arithmetic centre
  // nor area centroid is inside this room.
  assert.match(sheet.svg,/>Wing<\/text>/);
  assert.match(sheet.svg,/>15\.75 m²<\/text>/);
  const [a,,,d,x,y] = sheet.modelToSheet;
  const box = sheet.labelBounds![0]!;
  assert.equal((box.x+box.width/2-x)/a,3000);
  // The first widest chord lies 15 percent of the way up the 6000 mm extent.
  assert.equal((box.y+box.height/2-y)/d,900);
  assert.ok((box.y-y)/d < 1500 && (box.y+box.height-y)/d > 0);
});

test("S41 preflight preserves the full wall height, checks plan coordinates and names a malformed insert", () => {
  const { model, frames, drawings, language } = set("plan L1 1/50");
  const form = deriveBase(model), report = audit();
  const inspect = reviewProjections(model,form,report);
  const elevation = elevationForm(form,"S");
  inspect(elevation,true);
  assert.deepEqual(report.errors,[]);
  const wall = elevation.entities.find(e=>e.of==="boundary")!;
  const retained = elevation.entities.filter(e=>e.ref!==wall.ref);
  assert.throws(()=>inspect({...elevation,entities:retained},true),/Incomplete projection of boundary/);
  wall.polygon[0]!.z = 5000;
  assert.throws(()=>inspect(elevation,true),/Projection mismatch boundary/);
  const records = new Map<View,Measurements>();
  const pages = printDrawings(model,frames,drawings,language,undefined,form,undefined,undefined,records);
  const check = () => {
    const result = audit();
    auditDrawings(model,form,drawings,pages,result,{frames,language,measurements:records});
    return result;
  };
  assert.deepEqual(check().errors,[]);
  assert.deepEqual(check().warnings,[]);
  const pane = form.detailInstances![0]!;
  const piece = pane.shapes.find(s=>s.id==="Left")!;
  assert.ok(piece.kind==="part");
  const [first,second,last] = piece.segments;
  piece.segments = [second!,first!,last!];
  assert.deepEqual(check().warnings,[pane.ref+" Self-intersection in Left"]);
  records.clear();
  assert.deepEqual(check().errors,["P missing model coordinates for plan L1"]);
});

const python = process.env.KOYU_PYTHON || "python3";
const havePdf = childProcess.spawnSync(python, ["-c","import pymupdf"]).status === 0;
test("S38 a wrong page count or size fails PDF assembly and only unique font substitutions are applied", {
  skip: !havePdf && process.env.KOYU_REQUIRE_PDF !== "1" ? "Install PyMuPDF" : false,
}, t => {
  // Supply a real intermediate PDF with fixed glyph mappings. The printer
  // ordinarily gets this file from Chrome, whose font choices vary by OS.
  const original = childProcess.execFileSync;
  const stub = t.mock.method(childProcess, "execFileSync", (cmd:string, args:string[], opts:object) => {
    const output = args.find(s=>s.startsWith("--print-to-pdf="));
    if (!output) return original(cmd,args,opts);
    return original(python,["-c",`
import sys, pymupdf as pdf
doc = pdf.open()
page = doc.new_page(width=600, height=600)
page.insert_text((12,32),"AB")
font = page.get_fonts()[0][0]
xref = doc.get_new_xref()
doc.update_object(xref,"<<>>")
doc.update_stream(xref,b"""begincmap
1 begincodespacerange
<00> <FF>
endcodespacerange
2 beginbfchar
<41> <2F3E>
<42> <2EC4>
endbfchar
endcmap""")
doc.xref_set_key(font,"ToUnicode",f"{xref} 0 R")
doc.save(sys.argv[1])
`,output.slice("--print-to-pdf=".length)]);
  });
  syncBuiltinESMExports();
  try {
    // U+2F3E has two written alternatives. U+2EC4 has one.
    const svg = '<svg width="200mm" height="200mm"><text>\u6236\u6238\u897f</text></svg>';
    assert.throws(()=>sheetPdf(new Map([["A",svg],["B",svg]])),/PDF pagination differs/);
    assert.throws(()=>sheetPdf(new Map([["A",svg.replace("200mm","201mm")]])),/undersized PDF sheet 1/);
    let complete:Buffer;
    try { complete = sheetPdf(new Map([["A",svg]])); }
    catch (err) { assert.fail("One 200 mm square must fit a 600 pt page. "+String(err)); }
    const text = original(python,["-c",`
import sys, pymupdf as pdf
doc = pdf.open(stream=sys.stdin.buffer.read(), filetype="pdf")
print(doc[0].get_text().strip())
`],{input:complete, encoding:"utf8"});
    assert.equal(text.trim(),"\u2f3e\u897f");
  } finally {
    stub.mock.restore();
    syncBuiltinESMExports();
  }
});
