import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { dxfFrame } from "../src/draw/dxf-frame.js";
import { frameBackground } from "../src/draw/frame-file.js";
import { windowRevisions } from "./helpers/window-revisions.js";
import { drawingFile, renderDrawings } from "../src/drawing-file.js";

const folder = resolve("test/fixtures/riverside-archive/templates");
const border = join(folder,"office.dxf");
const pdf = join(folder,"borders.pdf");

test("DXF block inserts translate from bottom left and preserve paper millimetres", () => {
  const svg = frameBackground(border,undefined,420,297);
  assert.match(svg,/points="9,288 411,288 411,9 9,9 9,288"/);
  assert.match(svg,/M9,263L411,263/);
  assert.match(svg,/translate\(41,270\).*PROJECT/);
  assert.match(svg,/A8\.5 8\.5/);
  assert.throws(() => frameBackground(border,2,420,297),/Only PDF/);
  assert.throws(() => frameBackground(border,undefined,297,420),/outside/);
});

test("DXF input rejects unsupported units, geometry and recursive block inserts", () => {
  const source = readFileSync(border,"utf8").replaceAll("\r","");
  const render = (s:string) => dxfFrame(Buffer.from(s),420,297);
  assert.throws(() => render(source.replace("$INSUNITS\n70\n4","$INSUNITS\n70\n1")),/millimetre/);
  assert.throws(() => render(source.replace("LWPOLYLINE","SPLINE")),/Unsupported DXF entity SPLINE/);
  assert.throws(() => render(source.replace("90\n4","42\n0.5\n90\n4")),/bulges/);
  assert.throws(() => render(source.replace("ENDBLK","INSERT\n2\nSTAMP\n0\nENDBLK")),/recursive/);
  assert.throws(() => render(source.replace("INSERT\n8","INSERT\n50\n90\n8")),/translated/);
  assert.match(render(source.replace("PROJECT","P<&>")),/P&lt;&amp;&gt;/);
  assert.doesNotMatch(render(source.replace("PROJECT","P<&>")),/P<&>/);
});

test("relative frame resources travel with the imported layer and keep the same view", () => {
  const path = join(mkdtempSync(join(tmpdir(),"frame-")),"drawings.muro");
  writeFileSync(path,`drawing 1.0.0
source "${resolve("conformance/cases/opening-elevation/main.muro")}"
import "${folder}/frames.muro"
import "${resolve(folder,"../frames.muro")}"
drawing A Bottom "Plan"
  plan L1 1/50
drawing B A3 "Plan"
  plan L1 1/50`);
  const files = drawingFile(path);
  const a = files.get("A")!, b = files.get("B")!;
  const view = (s:string) => s.slice(s.indexOf('data-scale="50"'),s.indexOf("</svg>"));
  assert.ok(view(a).length > 100);
  assert.equal(view(a),view(b));
  assert.match(a,/data-background="dxf"/);
  assert.doesNotMatch(b,/data-background/);
  assert.ok(!a.includes(folder));
  writeFileSync(path,`drawing 1.0.0
source "${resolve("conformance/cases/opening-elevation/main.muro")}"
frame F 420,297
  background "${border}"
  viewport 14,14 392,244
  field title 41,270 4
drawing A F "Overlap"
  plan L1 1/50`);
  assert.throws(()=>drawingFile(path),/Title text overlap/);
});

const python = process.env.KOYU_PYTHON || "python3";
const missing = spawnSync(python,["-c","import pymupdf"]).status !== 0;
const requirePdf = process.env.KOYU_REQUIRE_PDF === "1";

test("PDF frame page, paper, vector artwork and mixed raster content", {
  skip: !requirePdf && missing ? "PyMuPDF unavailable" : false,
}, () => {
  let svg:string;
  try { svg = frameBackground(pdf,2,420,297); }
  catch (e) { assert.fail("The second A3 vector frame must load. "+String(e)); }
  assert.match(svg,/^<svg [^>]*xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
  assert.match(svg,/^<svg [^>]*data-background="pdf" width="420" height="297" preserveAspectRatio="none"/);
  assert.match(svg,/<path /);
  assert.match(svg,/<use /);
  assert.doesNotMatch(svg,/<image|borders\.pdf/);
  assert.throws(() => frameBackground(pdf,1,420,297),/^Error: PDF frame page 1 does not match 420 x 297 mm paper$/);
  assert.throws(() => frameBackground(pdf,3,420,297),/^Error: Missing PDF frame page 3$/);

  const mixed = join(mkdtempSync(join(tmpdir(),"mixed-")),"mixed.pdf");
  const created = spawnSync(python,["-c",`
import sys, pymupdf as pdf
d = pdf.open(sys.argv[1])
pic = pdf.Pixmap(pdf.csRGB, pdf.IRect(0,0,10,10), False)
pic.clear_with(80)
d[1].insert_image(pdf.Rect(3,3,23,23),pixmap=pic)
d.save(sys.argv[2])`,pdf,mixed]);
  assert.equal(created.status,0);
  const hybrid = frameBackground(mixed,2,420,297);
  assert.match(hybrid,/<path /);
  assert.match(hybrid,/<image [^>]*width="10"/);
});

test("sheet CLI prints a vector PDF with the selected frame and exact MediaBox", {
  skip: !requirePdf && (missing || !process.env.KOYU_CHROME) ? "Set KOYU_CHROME and install PyMuPDF" : false,
}, () => {
  const dir = mkdtempSync(join(tmpdir(),"print-"));
  const file = join(dir,"test.muro"), book = join(dir,"paper.pdf");
  writeFileSync(file,`drawing 1.0.0
language ja
source "${resolve("conformance/cases/opening-elevation/main.muro")}"
import "${folder}/frames.muro"
frame Small 210,297
  viewport 10,10 190,240
drawing A Side "\u5357\u7acb\u9762\u56f3"
  elevation S 1/50
drawing B Small "Plan"
  plan L1 1/50
  note "\u897f\u5074\u306e\u5f15\u5206\u3051\u6238 E3 / A-602" 90,250 107,267 3.5`);
  const res = spawnSync(process.execPath,["--import",import.meta.resolve("tsx"),resolve("src/cli.ts"),
    "sheet",file,"--pdf",book],{encoding:"utf8",cwd:dir});
  assert.equal(res.status,0,res.stderr);
  assert.equal(res.stdout,book+"\n");
  assert.equal(existsSync(join(dir,"out")),false);
  const check = spawnSync(python,["-c",`
import sys, pymupdf as pdf
doc = pdf.open(sys.argv[1])
assert len(doc) == 2
for p,w in zip(doc,[420,210]):
    assert abs(p.rect.width*25.4/72-w)<0.01
    assert abs(p.rect.height*25.4/72-297)<0.01
    assert p.get_drawings() and not p.get_images()
assert "\u5357\u7acb\u9762\u56f3" in doc[0].get_text()
assert "\u5e73\u9762\u56f3" in doc[1].get_text()
assert "\u897f\u5074\u306e\u5f15\u5206\u3051\u6238 E3 / A-602" in doc[1].get_text()
`,book],{encoding:"utf8"});
  assert.equal(check.status,0,check.stderr);
});

import { sheetPdf } from "../src/draw/pdf.js";

test("Japanese PDF titles preserve the written em dash and horizontal bar in separate sets", {
  skip: !requirePdf && (missing || !process.env.KOYU_CHROME) ? "Set KOYU_CHROME and install PyMuPDF" : false,
}, () => {
  // Noto can encode both characters as U+2015. Give each set one
  // unambiguous source so a blanket replacement fails the second case.
  for (const dash of ["\u2014", "\u2015"]) {
    const title = `RiversideArchive ${dash} L3 \u5e73\u9762\u56f3`;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="210mm" height="148mm" viewBox="0 0 210 148" lang="ja">
      <text x="10" y="30" font-size="5" font-family="'Noto Sans CJK JP','Noto Sans JP',sans-serif">${title}</text>
    </svg>`;
    const input = sheetPdf(new Map([["A-101", svg]]));
    const result = spawnSync(python, ["-c", `
import sys, pymupdf
doc = pymupdf.open(stream=sys.stdin.buffer.read(), filetype="pdf")
print(doc[0].get_text().strip())
`], {input, encoding:"utf8"});
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout.trim(), title);
  }
});

test("printed roof contours, curved wall divisions and labels occupy the expected paper coordinates",{
  skip: !requirePdf && (missing || !process.env.KOYU_CHROME) ? "Set KOYU_CHROME and install PyMuPDF" : false,
},()=>{
  const pages=drawingFile("examples/joined-library/drawings.muro");
  const ids=["A-112","A-120","A-311"];
  const file=join(mkdtempSync(join(tmpdir(),"koyu-contours-")),"plot.pdf");
  writeFileSync(file,sheetPdf(new Map(ids.map(id=>[id,pages.get(id)!]))));
  const run=spawnSync(python,["-c",`
import sys, pymupdf as pdf
doc=pdf.open(sys.argv[1])
assert len(doc)==3
def scan(page, rows):
    # Scan rendered pixels, independently of SVG paths and PDF object order.
    pix=page.get_pixmap(matrix=pdf.Matrix(2,2),colorspace=pdf.csGRAY)
    data=pix.samples
    for y,left,right,xs in rows:
        start=round(y*pix.height/297)*pix.width
        row=data[start:start+pix.width]
        ink=[i*420/pix.width for i,v in enumerate(row) if v<180 and left<i*420/pix.width<right]
        assert ink and all(any(abs(a-b)<.7 for b in ink) for a in xs), (y,ink)
        assert all(any(abs(a-b)<.7 for b in xs) for a in ink), (y,ink)
scan(doc[1],[(65,25,395,[288.15,330.5]), (97,25,395,[60.3,188.4,216.35,274.6,344.5]),
             (126,25,395,[60.3,188.3,217.4,287.4,357.4]), (200,25,395,[60.3,188.3])])
scan(doc[2],[(y,253,327,[257.1,267.1,278.2,289.5,300.6,311.7,321.8]) for y in [130,143]])
def label(page,text,x,y):
    words=page.get_text("words")
    matches=[pdf.Rect(*q[:4]) for q in words if q[4]==text and
        abs((q[0]+q[2])*25.4/144-x)<2 and abs((q[1]+q[3])*25.4/144-y)<2]
    assert matches, (text,x,y)
    p=page.get_pixmap(clip=matches[0],colorspace=pdf.csGRAY,matrix=pdf.Matrix(2,2))
    assert sum(c<160 for c in p.samples)>12, text
label(doc[0],"2720",264,134)
label(doc[0],"3070",280,95)
label(doc[2],"8104.13",289,159)
label(doc[2],"5600",285,139)
label(doc[2],"A-311",372,280)
`,file],{encoding:"utf8"});
  assert.equal(run.status,0,run.stderr);
});

test("a window keeps its paper dimensions across two issued PDF revisions",{
  skip: !requirePdf && (missing || !process.env.KOYU_CHROME) ? "Set KOYU_CHROME and install PyMuPDF" : false,
},t=>{
  const dir=mkdtempSync(join(tmpdir(),"koyu-window-pdf-"));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const file=join(dir,"window.pdf");
  const {original,revision}=windowRevisions();
  const pages=new Map<string,string>();
  for(const [i,set] of [original,revision].entries()){
    const views=renderDrawings(set);
    for(const id of ["P","S","E","D","T"])pages.set(id+i,views.get(id)!);
  }
  writeFileSync(file,sheetPdf(pages));
  const run=spawnSync(python,["-c",`
import sys, pymupdf as pdf
doc=pdf.open(sys.argv[1])
assert len(doc)==10
def outline(i,w,h,cx=None,base=None):
    # Read the printed vectors, without SVG attributes or measurement text.
    def matches(rect):
        x,y,r,b=(v*25.4/72 for v in rect)
        return (abs(r-x-w)<.02 and abs(b-y-h)<.02 and
                (cx is None or abs((x+r)/2-cx)<.02) and
                (base is None or abs(b-base)<.02))
    assert any(matches(p["rect"]) for p in doc[i].get_drawings() if p["type"] in ("s","fs")), (i,w,h)
for i,w,sill,head in [(0,1200,700,2100),(5,1500,800,2400)]:
    h=head-sill
    # The plan centres on X1 + 3 m. In the elevation the 6 mm offset
    # accounts for the unequal sheet margins. L1 is 173 mm from the top.
    outline(i,w/50,8/50,210)
    outline(i+1,8/50,h/50,base=173-sill/50)
    outline(i+2,w/50,h/50,216,173-sill/50)
    outline(i+3,w/20,8/20)
    outline(i+3,8/20,h/20)
    outline(i+4,w/30,h/30)
`,file],{encoding:"utf8"});
  assert.equal(run.status,0,run.stderr);
});
