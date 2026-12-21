import assert from "node:assert/strict";
import { test } from "node:test";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadDrawingSet, checkDrawings } from "../src/drawing-file.js";
import { printDrawings, type View } from "../src/draw/print.js";
import { sheetPdf } from "../src/draw/pdf.js";
import type { Measurements } from "../src/draw/drafting.js";
import { deriveBase } from "../src/core/derive.js";
import { auditDrawings } from "../src/drawing-audit.js";

const file="test/fixtures/stair-library/drawings.muro";
const text=readFileSync(file,"utf8");
const set=loadDrawingSet(file),form=deriveBase(set.model);
const measurements=new Map<View,Measurements>();
const pages=printDrawings(set.model,set.frames,set.drawings,set.language,undefined,form,undefined,undefined,measurements);
const svg=(n:number)=>pages.get("A-"+n)!;
function inspect(changes:Map<string,string>){
  const a={errors:[] as string[],warnings:[],checks:{}};
  auditDrawings(set.model,form,set.drawings,changes,a,{...set,measurements});
  return a.errors;
}
test("the same building supplies plan, longitudinal and transverse cuts and independently selectable connections",()=>{
  const q=checkDrawings(set);
  assert.deepEqual(q.errors,[]);
  assert.equal(q.checks.stairRisers,75);
  assert.equal(q.checks.printedStairs,12);
  assert.deepEqual(inspect(pages),[]);
  assert.equal(svg(416).match(/data-of="stair-band"/g)?.length,2);
  assert.equal(svg(416).match(/data-of="stair-nose"/g)?.length,26);
  assert.equal(svg(416).match(/data-of="stair-width"/g)?.length,5);
  assert.ok(svg(416).includes("Z 0 → 1600") && svg(416).includes("Z 1600 → 4000"));
  assert.ok(svg(417).includes("1116.67") && svg(417).includes("1237.5"));
  assert.ok(svg(418).includes("7068.58") && svg(418).includes("25 × 160"));
  assert.match(svg(415),/data-of="stair-joint"/);
  assert.match(svg(410),/25 × 160/);
  assert.doesNotMatch(svg(410),/stair-joint|stair-rail|stair-dimension/);
  assert.equal(svg(411).match(/data-of="stair-nose"/g)?.length,25);
  assert.equal(svg(411).match(/data-of="stair-rail"/g)?.length,6);
  assert.ok(svg(411).includes("12 × 300 = 3600") && svg(411).includes("11 × 300 = 3300"));
  assert.match(svg(411),/data-of="stair-cut" data-ref="post"/);
  assert.match(svg(412),/13 × 160 = 2080/);
  assert.match(svg(412),/12 × 160 = 1920/);
  assert.equal(svg(412).match(/data-of="stair-joint" data-ref="[^"]+\.Grip"/g)?.length,23);
  assert.ok(svg(201).includes('/L1/stair#finish.F1.1') && svg(201).includes('/L2/stair#finish.F1.1'));
  assert.ok(!svg(201).includes('#support.'));
  assert.ok(svg(413).includes("2-M12") && svg(414).includes("Rail H 900"));
});
test("empty ink, moved tread, false count, lost grip and changed chain dimensions each fail preflight",()=>{
  const faults:[number,RegExp,string][]=[
    [416,/data-of="stair-width"[^>]+>/,""],
    [416,/Z 1600 → 4000/,"Z 1600 → 3840"],
    [410,/<path [^>]*data-of="tread-[^>]+>/g,""],
    [410,/25 × 160/,"26 × 160"],
    [410,/(data-of="tread-plan"[^>]+d="M)[0-9.]+/,"$1"+"9999"],
    [411,/12 × 300 = 3600/g,"12 × 300 = 3500"],
    [412,/<path data-of="stair-joint" data-ref="[^"]+\.Grip"[^>]*>/,""],
    [412,/13 × 160 = 2080/g,"12 × 160 = 2080"],
  ];
  for(const [sheet,pattern,replacement] of faults) {
    const changed=new Map(pages);
    const page=svg(sheet).replace(pattern,replacement);
    assert.notEqual(page,svg(sheet));
    changed.set("A-"+sheet,page);
    assert.match(inspect(changed).join("\n"),/stair|tread/i);
  }
});
test("refuse stale flight and step selectors, ambiguous repeating details and unrelated options",()=>{
  for(const [a,b] of [
    ["step:4","step:20"],["step:4","step:0"],["flight:F2","flight:Missing"],
    ["side:right","side:middle"],["view:plan","view:plan flight:F1"],
    ["#finish.F1.3","#finish.F1.999"],['"/L1/stair#finish.F1.3"',"finish"],
    ["view:cross","view:iso"]
  ] as const) {
    const read=()=>loadDrawingSet(file,key=>key.endsWith("drawings.muro")?text.replace(a,b):undefined);
    assert.throws(()=>{const result=checkDrawings(read());if(!result.ok) throw Error(result.errors.join("\n"));},Error,b);
  }
});
const python=process.env.KOYU_PYTHON??"python3";
const pdfReady=!!process.env.KOYU_CHROME && spawnSync(python,["-c","import pymupdf"]).status===0;
test("issued PDF vectors preserve the actual riser, flight, tread finish and handrail dimensions",{
  skip:!pdfReady && process.env.KOYU_REQUIRE_PDF!=="1"?"Install PyMuPDF and set KOYU_CHROME":false
},t=>{
  const dir=mkdtempSync(join(tmpdir(),"koyu-stair-paper-"));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const file=join(dir,"issued.pdf");
  writeFileSync(file,sheetPdf(new Map([...pages].filter(([id])=>id.startsWith("A-4")))));
  const r=spawnSync(python,["-c",`
import sys,pymupdf as pdf
doc=pdf.open(sys.argv[1])
assert len(doc)==9
for page in doc:
    assert not page.get_images()
    assert abs(page.rect.width*25.4/72-420)<.3
def vectors(i,w,h,n):
    shapes=[s['rect'] for s in doc[i].get_drawings() if s['type'] in ('s','fs')]
    observed=[s for s in shapes if abs(s.width*25.4/72-w)<.02 and abs(s.height*25.4/72-h)<.02]
    assert len(observed)==n,(i,w,h,n,len(observed))
    return observed
vectors(0,1700/50,300/50,23)
vectors(0,300/50,(180+160)/50,23)
edges=vectors(1,1700/30,0,25)
for x,n in [(min(e.x0 for e in edges),13),(max(e.x0 for e in edges),12)]:
    y=sorted(e.y0 for e in edges if abs(e.x0-x)<.01)
    assert len(y)==n
    for a,b in zip(y,y[1:]):
        assert abs((b-a)*25.4/72-300/30)<.02
vectors(2,300/50,24/50,23)
vectors(2,35/50,5/50,23)
vectors(3,300/5,24/5,1)
vectors(3,35/5,5/5,1)
vectors(3,128/2,10/2,1)
vectors(4,40/2,34/2,1)
vectors(4,40/2,6/2,1)
import math
radial = []
for q in doc[6].get_drawings():
    if q['type']!='s' or len(q['items'])>2 or q['items'][0][0]!='l': continue
    a,b=q['items'][0][1:]
    mm=math.dist(a,b)*25.4/72*20
    if 900<mm<1300:
        radial.append((mm,math.degrees(math.atan2(a.y-b.y,b.x-a.x))))
assert len(radial)==26, radial
# Two plans share the line at the eleventh riser.
widths=[1000,1200,950,1250,1100]
for i,(w,theta) in zip([*range(11),*range(10,25)],radial):
    j=min(i//6,3)
    target=widths[j]+(widths[j+1]-widths[j])*(i-j*6)/6
    assert abs(w-target)<.1, (i,w,target)
    assert abs((theta-i*18.75+180)%360-180)<.01, (i,theta)
`,file],{encoding:"utf8"});
  assert.equal(r.status,0,r.stderr);
});
