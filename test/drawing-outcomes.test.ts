import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { deriveBase } from "../src/core/derive.js";
import type { DetailShape } from "../src/core/detail.js";
import { parse } from "../src/core/parse.js";
import { sectionForm, verticalViews, type SectionEntity } from "../src/core/section.js";
import { parseFile } from "../src/parse-file.js";
import { detailPath, detailSheet, sheetInstances, svgDetail } from "../src/draw/detail.js";
import { interior, stairDetail } from "../src/draw/developed.js";
import type { Measurements } from "../src/draw/drafting.js";
import { tagAnchors,planTags } from "../src/draw/opening-tags.js";
import { openingGroups,prepareSchedule,schedulePages } from "../src/draw/schedule.js";
import { sheetPalette,type DrawingSheet } from "../src/draw/sheet.js";
import { plot } from "../src/draw/plot.js";
import { horizontal } from "../src/draw/horizontal.js";
import { planMarks } from "../src/draw/marks.js";
import { dxfFrame } from "../src/draw/dxf-frame.js";
import { frameBackground } from "../src/draw/frame-file.js";
import type { Box } from "../src/draw/paper.js";
import { pdfFrame } from "../src/draw/pdf.js";
import { renderPlan } from "../src/draw/plan.js";
import { detailSelection,printDrawings, sectionPosition, type Drawing,type View } from "../src/draw/print.js";
import { calls,cutLine,detailHosts,links } from "../src/draw/references.js";
import { sceneOf } from "../src/draw/scene.js";
import { svgAxo } from "../src/draw/axo.js";
import { elevationSheet, renderSection, sectionSheet } from "../src/draw/section.js";
import { sectionLabel } from "../src/draw/section-labels.js";
import { visibleFaces } from "../src/draw/visible.js";
import { auditDrawings,reviewProjections } from "../src/drawing-audit.js";
import { listDrawings, loadDrawingSet, renderDrawings } from "../src/drawing-file.js";
import { checkPrintedGeometry, measuredStrokes } from "../src/printed-geometry.js";

type Stroke = Extract<DetailShape, {segments:unknown}>;
const measurements = (): Measurements => ({axes:[], contours:[]});
const near = (actual:number, expected:number, tolerance=1e-6) =>
  assert.ok(Math.abs(actual-expected)<tolerance, actual+" vs "+expected);
const room = `muro 2.0.0
grid X 0 3000 6000
grid Y 0 4500
axis D1 X1+1000,Y1+1000 X1+2000,Y1+1500
level L1 0 h:3000 slab:200
level R 4000 slab:200
space /out outside:1
space /L1/room room X1..X3 Y1..Y2
boundary /L1/room /out edge:N
boundary /L1/room /out edge:W
boundary /L1/room /out edge:E
boundary /L1/room /out edge:S
`;

function drawing(source:string, sheets:string) {
  const file=resolve("test/fixtures/drawing-contract/outcome.muro");
  return loadDrawingSet(file,p=>p===file ? `drawing 1.0.0
source ./main.muro
info project Test
frame A 420,297
  viewport 10,10 400,235
${sheets}` : source);
}

function circular(large:boolean): Stroke {
  // Both arcs lie on the radius 500 circle through (400,±300).
  return {kind:"line",view:"section",id:"Arc",material:"ink",start:{x:400,y:300},
    segments:[{kind:"arc",via:{x:large ? -500:500,y:0},end:{x:400,y:-300},
      center:{x:0,y:0},radius:500,large,ccw:large}]};
}

test("S22 the two sweeps include only their own extrema and oblique reflection changes exactly one radius and the sweep",()=>{
  function render(s:Stroke){
    const svg=svgDetail({name:"Test",points:[],shapes:[s]},{scale:1});
    assert.ok(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"'));
    return svg;
  }
  const short:Stroke={...circular(false),start:{x:500,y:0},segments:[{kind:"arc",via:{x:400,y:300},
    end:{x:300,y:400},center:{x:0,y:0},radius:500,large:false,ccw:true}]};
  assert.match(render(short),/d="M200 400 A500 500 0 0 0 0 0"/);
  // Major arc reaches x=-500 and y=±500. Minor reaches only x=500.
  assert.match(render(circular(true)), /d="M900 200 A500 500 0 1 0 900 800"/);
  assert.match(render(circular(false)), /d="M0 0 A500 500 0 0 1 0 600"/);
  for(const across of [1,-1,1.5,-1.5]){
    const xy=({x,y}:{x:number;y:number})=>[x*across/2,-y/2].join(" ");
    const u=200*across;
    for(const major of [false,true])
      assert.equal(detailPath(circular(major),xy,.5,across),
        `M${u} -150 A${Math.abs(across)*250} 250 0 ${+major} ${Number(major!==(across>0))} ${u} 150`);
  }
  const cubic:Stroke={kind:"line",id:"C",view:"plan",material:"ink",start:{x:0,y:0},
    segments:[{kind:"cubic",c1:{x:-120,y:500},c2:{x:850,y:-300},end:{x:500,y:0}}]};
  // The second control expands the box to 970 by 800 before panel margins.
  assert.match(render(cubic),/width="1034" height="948"/);
  assert.match(render(cubic),/d="M120 500 C0 0 970 800 620 500"/);
});

test("S39 a detail panel preserves a common origin, both radii, arc flags, line endpoints and the closure of each part",()=>{
  const edge=circular(true);
  const part:Stroke={kind:"part",view:"section",id:"Bar",material:"metal",start:{x:0,y:0},segments:[
    {kind:"line",end:{x:20,y:0}},{kind:"line",end:{x:0,y:50}}]};
  // Translate by (10,200) after reflection and 1/2 scaling.
  const arc="M210 50 A250 250 0 1 0 210 350", bar="M10 200 L20 200 L10 175 Z";
  const path=(s:Stroke,d:string)=>`<path data-of="${s.kind}" data-ref="${s.id}" d="${d}"/>`;
  const page=path(edge,arc)+path(part,bar);
  const measure=(svg:string)=>measuredStrokes(svg,[edge,part],.5);
  assert.equal(measure(page),undefined);
  assert.equal(measure(page.replace('data-ref="Arc"','data-ref="Other"')),"Arc");
  for(const shape of [edge,part]) {
    const tag=path(shape,shape===edge?arc:bar);
    assert.equal(measure(page.replace(tag,"")),shape.id);
    assert.equal(measure(page+tag),shape.id);
    assert.equal(measure(page.replace(tag,tag.replace(/ d="[^"]+"/,""))),shape.id);
  }
  for(const d of [arc,bar]) {
    const id=d===arc?"Arc":"Bar";
    const tokens=d.split(" ");
    for (let i=0;i<tokens.length;i++) {
      const wrong=tokens.slice();
      wrong[i]=tokens[i]!.replace(/\d+|Z/,v=>v==="Z"?"":String(Number(v)+1));
      assert.equal(measure(page.replace(d,wrong.join(" "))),id,"token "+i+" in "+d);
    }
    assert.equal(measure(page.replace(d,d+" L10 200")),id);
  }
  assert.equal(measure(page.replace(bar,"M11 201 L21 201 L11 176 Z")),"Bar");
  assert.equal(measure(page.replace("A250","C250")),"Arc");
  assert.equal(measure(page.replace("L20","M20")),"Bar");
});

test("S08 chain and overall witnesses use both axis origins and every level requires its value, sign and ordinate",()=>{
  const spatial=parse(room.replace("grid X","mode spatial\ngrid X").split("boundary")[0]!);
  const observed=measurements();
  const plan=renderPlan(spatial,deriveBase(spatial),{level:"L1",dims:"both",scale:.1,measure:observed});
  // The three vertical axes start at X=0,3000,6000. The 148-unit
  // margin leaves the dimension rows 58 units outside the grid.
  assert.deepEqual(observed.axes,[[0,3000,6000],[0,4500]]);
  assert.deepEqual([plan.width,plan.height],[896,746]);
  for(const x of [148,448,748])assert.ok(plan.svg.includes(`<line x1="${x}" y1="122" x2="${x}" y2="624"`));
  for(const y of [598,148])assert.ok(plan.svg.includes(`<line x1="122" y1="${y}" x2="774" y2="${y}"`));
  assert.ok(plan.svg.includes('<g transform="translate(0 656)"'));
  assert.ok(plan.svg.includes('<g transform="translate(806 0) rotate(-90)"'));
  assert.match(plan.svg,/<text x="86" y="708" [^>]*>Dashed: unresolved boundary<\/text>/);
  assert.deepEqual(plan.labelBounds,[{x:408.85,y:354,width:78.3,height:49}]);
  // The central anchor needs 300 mm below and 190 above its
  // baseline. Tighten the outline to make each edge decisive.
  const footprint=deriveBase(spatial);
  const space=footprint.spaces.find(q=>q.path==="/L1/room")!;
  for(const [right,bottom] of [[3392,0],[6000,1949.5]] as const){
    space.outline=[[{x:0,y:0},{x:6000,y:0},{x:6000,y:600},{x:right,y:600},
      {x:right,y:4000},{x:6000,y:4000},{x:6000,y:4500},{x:0,y:4500}]];
    if(bottom)space.outline=[[{x:0,y:0},{x:2400,y:0},{x:2400,y:bottom},{x:3600,y:bottom},
      {x:3600,y:0},{x:6000,y:0},{x:6000,y:4500},{x:0,y:4500}]];
    const bounds=renderPlan(spatial,footprint,{level:"L1",dims:"both",scale:.1}).labelBounds![0]!;
    assert.deepEqual([bounds.x,bounds.y],[408.85,354]);
  }
  // A narrow re-entrant corner leaves the centre half a millimetre
  // within the edge tolerance. No complete label fits, so the anchor matters.
  space.outline=[[{x:2950,y:2200},{x:2980,y:2200},{x:2980,y:2250.5},
    {x:2999.5,y:2250.5},{x:2999.5,y:2280},{x:3050,y:2280},{x:3050,y:2300},{x:2950,y:2300}]];
  const tiny=renderPlan(spatial,footprint,{level:"L1",dims:"both",scale:.1});
  assert.deepEqual(tiny.labelBounds,[{x:436,y:354,width:24,height:49}]);
  space.outline=[space.outline[0]!.map(({x,y})=>({x:3000+y-2250,y:2250+x-3000})).reverse()];
  const rotated=renderPlan(spatial,footprint,{level:"L1",dims:"both",scale:.1});
  assert.deepEqual(rotated.labelBounds,tiny.labelBounds);
  const measure:Measurements={origin:{x:20,y:60},axes:[[1500,0,500,0],[350,100]],contours:[],
    heights:new Map([["FL ",[-100,0]],["CL ",[320]]])};
  const view={kind:"section",target:"X1",scale:40,opts:new Map([["dims","both"]])};
  const row=(key:string,xs:number[])=>`<g data-dims="${key}">${xs.map(x=>`<path d="M${x} -2V9"/>`).join("")}</g>`;
  const mark=(label:string,y:number)=>`<g data-level="${label}"><path d="M4 ${y}h6"/><text x="2">${label}</text></g>`;
  const pieces=[row("chain",[20,70,170]),row("overall",[20,170]),row("chain",[-50,-25]),row("overall",[-50,-25]),
    mark("FL -100",70),mark("FL +0",60),mark("CL +320",28)];
  const page=pieces.join("");
  function faults(svg:string){
    const errors:string[]=[];
    checkPrintedGeometry(svg,view,measure,.1,msg=>errors.push(msg));
    return errors;
  }
  assert.deepEqual(faults(page),[]);
  // A sub-millimetre difference is still ordered by model position.
  measure.axes[0]=[.5,0,500];
  assert.deepEqual(faults(page.replace(pieces[0]!,row("chain",[20,20.05,70])).replace(pieces[1]!,row("overall",[20,70]))),[]);
  measure.axes[0]=[1500,0,500,0];
  for(const [i,p] of pieces.entries()){
    const defect=(changed:string)=>faults(page.replace(p,changed));
    if(i<4) {
      const kind=i%2?"overall":"chain";
      for(const tick of p.matchAll(/M(-?\d+) -2V/g))
        assert.deepEqual(defect(p.replace(tick[0],"M"+(Number(tick[1])+1)+" -2V")),
          ["missing or misplaced "+kind+" grid witnesses"]);
      assert.deepEqual(defect(p.replace(kind,"wrong")),["missing or misplaced "+kind+" grid witnesses"]);
    } else {
      const label=p.match(/data-level="([^"]+)"/)![1]!;
      assert.deepEqual(defect(""),["missing level "+label]);
      for(const changed of [p.replace(">"+label+"<",">FL +99<"),p.replace(/ \d+h6/," 29h6")])
        assert.deepEqual(defect(changed),["printed level mismatch "+label]);
      assert.deepEqual(defect(p+p),["printed level mismatch "+label]);
    }
  }
});

test("S14 S20 S24 a four-panel south window reverses in the interior and the segment finish retains the correct table cell",()=>{
  const source=room.replace("room X1..X3 Y1..Y2","room X1..X3 Y1..Y2 spec:General")
    .replace("edge:N","edge:N\n  seg w:900 at:0.5 spec:Belt finish.wall:Board")+
    "  window w:4800 h:1800 sill:600 style:curtain-wall panels:4\n";
  const set=drawing(source,`drawing Q A Test
  schedule all 1/50 columns:1 rows:1
drawing T A Finishes
  finishes all 1/1`);
  const page=interior(set.model,deriveBase(set.model),"/L1/room","S",.1,"en",()=>false);
  const [a,,,d,x,y]=page.modelToSheet;
  assert.equal(a,.1);
  assert.equal(d,-.1);
  const divisions=[...page.svg.matchAll(/data-of="panel"[^>]* d="M(\S+) (\S+) L(\S+) ([^"]+)"/g)];
  assert.deepEqual(divisions.map(m=>[(+m[1]!-x)/a,(+m[2]!-y)/d,(+m[3]!-x)/a,(+m[4]!-y)/d]),
    [4200,3000,1800].map(u=>[u,600,u,2400]));
  const pages=renderDrawings(set);
  const schedule=pages.get("Q")!;
  const frame=schedule.match(/<rect x="([^"]+)" y="([^"]+)" width="96" height="36"/)!;
  const bars=Array.from(schedule.matchAll(/<path d="M(\S+) (\S+)v-36"/g),m=>[+m[1]!-Number(frame[1]),+m[2]!-Number(frame[2])]);
  assert.deepEqual(bars,[[24,36],[48,36],[72,36]]);
  const plain=drawing(source.replace(" spec:Belt finish.wall:Board",""),"drawing A A Room\n  finishes all 1/1");
  assert.doesNotMatch(renderDrawings(plain).get("A")!,/data-of="cell" data-ref="2\//);
  assert.match(pages.get("T")!,/data-ref="1\/SPEC"[^>]*>General<\/text>/);
  const cells=pages.get("T")!.matchAll(/data-of="cell" data-ref="2\/([^"]+)"[^>]*>([^<]*)</g);
  assert.deepEqual(Object.fromEntries(Array.from(cells,m=>[m[1],m[2]])),{
    ROOM:"/L1/room",REGION:"/L1/room|/out@1~0",FLOOR:"","WALL FINISH":"Board","CEILING FINISH":"",SPEC:"Belt"});
});

test("S18 the printed sampled value plus the signed correction equals the analytic cubic integral",()=>{
  for(const h of [2300,-2300]){
    const source=room.replace("space /out",`path /p X1,Y1 cubic 1500,${h} 4500,${h} X3,Y1\nspace /out`)+"  line /p\n";
    const model=parse(source);
    const page=horizontal(model,deriveBase(model),"areas","L1",.1,"en");
    // y = 3h t(1-t), x' = 4500 + 9000 t(1-t). Integral y dx = 3150h.
    const area=27-3150*h/1e6;
    const values=page.svg.match(/>([\d.]+) ([+-]) ([\d.]+)</)!;
    assert.equal(values[2],h>0?"-":"+");
    near(Number(values[1])+Number(values[2]+values[3]!),area,.000101);
    assert.ok(page.svg.includes(">"+(h>0?"19.76":"34.24")+" m²<"));
  }
});

const balcony = `muro 2.0.0
grid X 0 3000 6000
grid Y 0 4000
level L1 0 h:3000 slab:200
level L2 4000 h:3000 slab:200
level R 8000 slab:200
space /out outside:1
space /L1/a room X1..X3 Y1..Y2
space /L2/a room X1..X2 Y1..Y2
space /L2/v void X2..X3 Y1..Y2 void:1
boundary /L1/a /L2/v type:void
boundary /L1/a /out
boundary /L2/a /L2/v air:1 h:1100
  line X2,Y1 arc X2+500,Y1+2000 X2,Y2
boundary /L2/a /out
boundary /L2/v /out edge:S
  top L2+1050
boundary /L2/v /out edge:E
boundary /L2/v /out edge:N
column 400 L2 at:X1+1200,Y1+1000
`;

test("G26 K65 K66 a stepped wall at a rail join leaves one continuous axis and two end posts",()=>{
  const line="  line X2,Y1 arc X2+500,Y1+2000 X2,Y2\n";
  for(const curved of [false,true]){
    const model=parse(curved?balcony:balcony.replace(line,""));
    const form=deriveBase(model);
    const above={...form,plans:form.plans.map(p=>({...p,entities:p.entities.map(e=>
      e.ref==="/L2/a|/L2/v@2"?{...e,class:"above" as const}:e)}))};
    assert.deepEqual(planMarks(above,"L2").filter(m=>m.role==="rail"),[]);
    assert.equal(planMarks(form,"L2").filter(m=>m.role==="void-hatch").length,1);
    if(curved){
      const floor=form.plans.find(p=>p.level==="L2")!;
      const entity=floor.entities.find(q=>q.ref==="/L2/v" && q.class==="cut")!;
      const split={...form,plans:[{...floor,entities:[...floor.entities,entity]}]};
      assert.equal(planMarks(split,"L2").filter(m=>m.role==="void-hatch").length,1);
    }
    const rails=planMarks(form,"L2").filter(m=>m.role==="rail");
    assert.equal(rails.length,1);
    const rail=rails[0]!;
    assert.equal(rail.class,"below");
    assert.equal(rail.ref,"/L2/a|/L2/v@2");
    // The top 50 mm of the curved rail clears the low wall at the south
    // end. The other return clips the rail at y=3950. The tangent here has
    // slope 8/15 in x per y for a radius 4250 and a 2000 half-chord.
    const start=[3000,curved?0:50], end=[3000+(curved?50*8/15:0),3950];
    const axis=rail.lines!;
    near(axis[0]!.x1,start[0]!);
    near(axis[0]!.y1,start[1]!);
    near(axis.at(-1)!.x2,end[0]!);
    near(axis.at(-1)!.y2,end[1]!);
    for(const [i,s] of axis.entries()){
      assert.ok(s.y2>s.y1);
      if(i>0){
        near(s.x1,axis[i-1]!.x2);
        near(s.y1,axis[i-1]!.y2);
      }
      if(curved && i>0) near(Math.hypot(s.x1+750,s.y1-2000),4250);
    }
    if(curved) near(Math.max(...axis.map(e=>e.x1)),3500);
    else assert.equal(axis.length,1);

    const {svg,modelToSheet:[a,,,d,x,y]}=renderPlan(model,form,{level:"L2",scale:.1});
    const posts=Array.from(svg.matchAll(/<circle class="boundary-rail-post" cx="([^"]+)" cy="([^"]+)"/g),
      m=>[(Number(m[1])-x)/a,(Number(m[2])-y)/d]);
    assert.equal(posts.length,2);
    for(const [i,p] of [start,end].entries()) for(const j of [0,1]) near(posts[i]![j]!,p[j]!);
    assert.match(svg,/>void</);
    assert.match(renderPlan(model,form,{level:"L1",scale:.1}).svg,/<text x="539" y="329"[^>]*>void above</);
    for(const [y1,y2] of [[489,89],[89,489]])
      assert.ok(svg.includes(`<line x1="389" y1="${y1}" x2="689" y2="${y2}" stroke="#747c80" stroke-width="0.8" stroke-dasharray="6 4"/>`));
    assert.match(svg,/<g data-of="column" data-ref="L2\/X1\+1200\/Y1\+1000"><path d="M 189 409 L 229 409 L 229 369 L 189 369 Z" fill="#101619"\/><\/g>/);
    if(!curved) assert.match(svg,/<path d="M 392 494 L 694 494 L 694 484 L 392 484 Z" fill="#ffffff" stroke="#101619" stroke-width="0.9"\/>/);
  }
});

test("S05 S35 frame import rejects the precise off-paper endpoint, rotated block and DXF page selection",()=>{
  const raw=Buffer.from("0\nSECTION\n2\nENTITIES\n0\nLINE\n10\n2\n20\n3\n11\n101\n21\n23\n0\nENDSEC\n0\nEOF\n");
  assert.throws(()=>dxfFrame(raw,100,60),{message:"DXF point 101,23 outside 100 × 60 mm paper"});
  assert.match(dxfFrame(raw,102,60),/2,57L101,37/);
  const path="test/fixtures/riverside-archive/templates/office.dxf";
  const rotated=readFileSync(path,"utf8").replaceAll("\r","").replace("INSERT\n8","INSERT\n50\n90\n8");
  assert.throws(()=>dxfFrame(Buffer.from(rotated),420,297),{message:"Expected a single translated DXF block without attributes"});
  assert.throws(()=>frameBackground(path,1,420,297),{message:"Expected a .dxf or .pdf frame. Only PDF takes a page."});
});

const python=process.env.KOYU_PYTHON||"python3";
const skipPdf=process.env.KOYU_REQUIRE_PDF!=="1" && spawnSync(python,["-c","import pymupdf"]).status!==0;
test("S05 S38 rotating the PDF page transforms the boxes of both filled and stroked glyphs in paper millimetres",
  {skip:skipPdf?"Install PyMuPDF to check PDF frames":false},()=>{
  const dir=mkdtempSync(join(tmpdir(),"koyu-rotated-"));
  try {
    const path=join(dir,"frame.pdf");
    execFileSync(python,["-c",`import pymupdf as pdf,sys
doc=pdf.open()
doc.new_page(width=360,height=216)
for angle in (0,90):
    page=doc.new_page(width=216,height=360)
    page.insert_text((20,50),"MMMM",fontsize=10)
    page.insert_text((100,150),"A",fontsize=10,render_mode=1)
    page.set_rotation(angle)
doc.save(sys.argv[1])`,path]);
    const base:Box[]=[], rotated:Box[]=[];
    const svg=pdfFrame(path,3,127,76.2,rotated);
    assert.equal(rotated.length,2);
    pdfFrame(path,2,76.2,127,base);
    assert.ok(svg.split(">")[0]!.includes('xmlns="http://www.w3.org/2000/svg"'));
    assert.match(svg,/^<svg [^>]*data-background="pdf" width="127" height="76.2" preserveAspectRatio="none"/);
    assert.match(svg,/<path /);
    assert.doesNotMatch(svg,/<(?:text|image)\b/);
    assert.equal(base.length,2);
    for(const [i,b] of base.entries()){
      const r=rotated[i]!;
      near(b.x*72/25.4,i?100:20,4);
      near((b.y+b.height)*72/25.4,i?150:50,4);
      near(b.width*72/25.4,i?7:33,6);
      near(b.height*72/25.4,9,5);
      near(r.x,127-b.y-b.height,.0001);
      near(r.y,b.x,.0001);
      near(r.width,b.height,.0001);
      near(r.height,b.width,.0001);
    }
  }finally{rmSync(dir,{recursive:true,force:true});}
});

test("S03 S07 S09 S25 S31 the entry reports exact source locations and the cut follows the requested side",()=>{
  const file=resolve("test/fixtures/drawing-contract/outcome.muro");
  const view="drawing D A Test\n  plan L1 1/50";
  for(const [line,text,msg] of [
    [6,"language jp\n"+view,"Declare language en or ja once in the entry"],
    [7,"drawing D A Test\n  stair /L1/stair 1/50 view:cross step:0","Invalid stair projection or selector"],
    [7,view+" box:0,0,0,10","Invalid paper dimensions or position 0,10"],
    [7,view+" tags:all tags:all","Invalid or repeated plan option tags:all"],
    [6,"  field unknown 10,10 3\n"+view,"Unknown title block field unknown"],
  ] as const) assert.throws(()=>drawing(room,text),{message:`${file}:${line}: ${msg}`});
  const set=drawing(room,"drawing D A Test\n  plan L1 1/10 crop:0,0,5000,4000");
  assert.throws(()=>renderDrawings(set),{message:"D: plan L1 at 1/10 needs 500.00 × 400.00 mm in a 400 × 235 mm viewport"});
  for(const look of ["N","S"])
    assert.deepEqual(cutLine({axis:"Y",at:3000,look}),{x1:0,y1:3000,x2:look==="N"?1:-1,y2:3000});
  assert.deepEqual(sectionPosition(set.model,"D1","left"),{cut:{x1:1000,y1:1000,x2:2000,y2:1500}});
  assert.deepEqual(sectionPosition(set.model,"D1","right"),{cut:{x1:2000,y1:1500,x2:1000,y2:1000}});
});

test("D03 S11 S22 an oblique opening projects its true thickness and a repeated detail requires its host",()=>{
  const model=parseFile("test/muro-hosts.muro");
  const form=deriveBase(model);
  assert.throws(()=>detailSheet(form,{name:"Unknown"}),{message:"No matching detail: Unknown"});
  assert.throws(()=>detailSheet(form,{name:"J"}),{
    message:"Choose one opening for detail J: W1 (/L1/a|/out@3/0), W2 (/L1/b|/out@5/0)"});
  assert.throws(()=>detailSheet(form,{name:"J",opening:"W1",view:"elevation"}),{message:"Detail J has no elevation drawing"});
  const page=sectionSheet(model,{axis:"X",at:3000,scale:.1});
  const clip=page.svg.match(/<clipPath id="profile-0"><rect [^>]*width="([^"]+)" height="([^"]+)"/)!;
  near(+clip[1]!/.1,300*Math.hypot(1,.25));
  near(+clip[2]!/.1,(2230+275)-(720-330));
});

test("S11 S28 section inserts at the midpoints of the cubic and circular walls project both limits of the clip and part",()=>{
  const source=readFileSync("conformance/cases/surfaces/main.muro","utf8")
    .replace("  section part lower","  section line seam ink -20,1800 20,1800\n  section part lower");
  const page=sectionSheet(parse(source),{axis:"Y",at:3000,scale:.1});
  const [a,,,d,x,y]=page.modelToSheet;
  const pt=(u:string,v:string)=>[Math.round((+u-x)/a),Math.round((+v-y)/d)];
  const masks=Array.from(page.svg.matchAll(/<clipPath id="profile-\d+"><polygon points="([^"]+)"/g),
    m=>m[1]!.split(" ").map(s=>pt(...s.split(",") as [string,string])));
  const parts=Array.from(page.svg.matchAll(/<path data-of="part" data-ref="lower" [^>]*d="([^"]+)"/g),m=>m[1]!);
  const lines=Array.from(page.svg.matchAll(/<path data-of="line" data-ref="seam" [^>]*d="([^"]+)"/g),m=>m[1]!);
  assert.deepEqual([masks.length,parts.length,lines.length],[4,4,4]);
  for(const floor of [0,4000]) for(const [j,[centre,half]] of ([[12000+800*.75,130],[-1000,120]] as const).entries()){
    const i=j+(floor?2:0);
    const left=centre-half,right=centre+half;
    const low=floor+450,high=floor+680,head=floor+2400,offset=j?-20:20;
    assert.deepEqual(masks[i],[[right,low],[left,low],[left,head],[right,head]]);
    assert.match(parts[i]!,/^M\S+ \S+( L\S+ \S+)+Z$/);
    const corners=Array.from(parts[i]!.slice(0,-1).matchAll(/[ML](\S+) (\S+)/g),m=>pt(m[1]!,m[2]!))
      .filter(([u,z])=>[right,left].includes(u!) && [low,high].includes(z!));
    const start=j?left:right,end=j?right:left;
    assert.deepEqual(corners,[[start,low],[end,low],[end,high],[start,high],[start,low]]);
    assert.match(lines[i]!,/^M\S+ \S+( L\S+ \S+)+$/);
    const points=Array.from(lines[i]!.matchAll(/[ML](\S+) (\S+)/g),m=>pt(m[1]!,m[2]!));
    assert.deepEqual([points[0],points.at(-1)],[[centre+offset,floor+1800],[centre-offset,floor+1800]]);
  }
});

const report=()=>({errors:[] as string[], warnings:[] as string[],checks:{}});

test("K27 S41 schedule placement errors identify either the missing declaration or the duplicate occurrence",()=>{
  const model=parse(room+"  window w:1200 h:1400 sill:600\n");
  const form=deriveBase(model);
  for(const n of [0,1,2]){
    const out=report();
    auditDrawings(model,{...form,openings:Array(n).fill(form.openings[0])},[],new Map(),out);
    assert.deepEqual(out.errors,n===0?["Missing opening at input line 13"]:n===1?[]:
      ["Unknown or duplicate opening /L1/room|/out@2/0"]);
  }
});

test("K72 K73 S41 joint masks keep each slab and roof interval separate even on a reversed cut",()=>{
  const model=parseFile("test/fixtures/joints.muro");
  const form=deriveBase(model),inspect=reviewProjections(model,form,report());
  for(const look of ["W","E"] as const){
    const s=sectionForm(form,{axis:"X",at:3000,look});
    // Floor 110..600 and ceiling 110..650 are removed. The wall
    // replacement spans -110..110 and cannot remove the slab stub.
    const spans=s.entities.filter(e=>e.class==="cut" && (e.of==="slab" || e.of==="roof"));
    const range=(e:SectionEntity)=>{
      const xs=e.polygon.map(p=>look==="E"?-p.u:p.u);
      return [Math.round(Math.min(...xs))+0,Math.round(Math.max(...xs))];
    };
    for(const [kind,edges] of [
      ["floor",[[0,110],[600,1000],[1000,5000]]],
      ["ceiling",[[0,110],[650,1000],[1000,5000]]],
      ["roof",[[500,5500]]]
    ] as const){
      const pieces=spans.filter(e=>e.kind===kind);
      assert.deepEqual(pieces.map(range).sort((a,b)=>a[0]!-b[0]!),edges);
      assert.doesNotThrow(()=>inspect(s,false));
      const subject=kind==="roof"?"roof roof /roof":"slab "+kind+" /L1/room";
      for(const part of pieces){
        for(const entities of [s.entities.filter(e=>e!==part),[...s.entities,part]])
          assert.throws(()=>inspect({...s,entities},false),{message:"Projection outside detail differs for "+subject});
      }
    }
  }
});

test("S41 the area allowance outside an opening replacement is one square millimetre per slab",()=>{
  const model=parseFile("conformance/cases/coordinated-parts/main.muro");
  const form=deriveBase(model),inspect=reviewProjections(model,form,report());
  for(const look of ["W","E"] as const){
    const section=sectionForm(form,{axis:"X",at:3000,look});
    const slab=section.entities.find(e=>e.kind==="floor" && e.class==="cut" && e.polygon.some(p=>Math.abs(p.u)===5000))!;
    const original=slab.polygon;
    assert.deepEqual(original.map(p=>Math.abs(p.u)).sort((a,b)=>a-b),[600,600,5000,5000]);
    for(const shift of [0,.004,.006,1,200]){
      slab.polygon=original.map(p=>({...p,u:Math.abs(p.u)===5000?p.u-Math.sign(p.u)*shift:p.u}));
      if(shift*200<=1)inspect(section,false);
      else assert.throws(()=>inspect(section,false),{message:"Projection outside detail differs for slab floor /L1/a"});
    }
  }
});

test("S11 S28 a crossing edge clips at its intersection and a stroke separates two faces with the same reference",()=>{
  function face(ref:string,p:[number,number][]):SectionEntity {
    return {of:"boundary",class:"beyond",depth:1,ref,polygon:p.map(([u,z])=>({u,z}))};
  }
  const back=face("wall",[[0,0],[6,0],[6,4],[0,4]]);
  const cut=(list:SectionEntity[])=>visibleFaces([back,...list],new Set()).map(([e,r])=>
    [e.ref,...r.map(poly=>poly.map(({x,y})=>[x,y]))]);
  const triangle:[number,number][]=[[0,2],[6,8],[0,8]];
  assert.deepEqual(cut([face("front",triangle)]),[
    ["front",triangle],["wall",[[0,0],[6,0],[6,4],[2,4],[0,2]]]]);
  assert.deepEqual(cut([face("line",[[0,2],[6,2]]),face("wall",[[0,0],[3,0],[3,4],[0,4]])]),[
    ["wall",[[3,0],[6,0],[6,4],[3,4]]],["line",[[3,2],[6,2]]],["wall",[[0,0],[3,0],[3,4],[0,4]]]]);
  // The rectangular label spans [36,84] by [38,62]. A box
  // intruding by 0.5 selects the first clear alternate position.
  const cell=face("office",[[0,0],[1200,0],[1200,1000],[0,1000]]);
  for(const [x,y,dx,dy,moved] of [[35,50,.5,0,945],[84,50,-.5,0,255],[60,37,0,.5,255],[60,62,0,-.5,255]] as const){
    const obstacle={x,y,width:1,height:1};
    assert.equal(sectionLabel([cell],"A",.1,[obstacle])?.u,600);
    assert.equal(sectionLabel([cell],"A",.1,[{...obstacle,x:x+dx,y:y+dy}])?.u,moved);
  }
  assert.deepEqual(sectionLabel([cell],"MMMMMMMMMMMM",.1,[]),{u:600,z:500,bottom:0,height:1000,fit:111});
  // Exercise the renderer with known projected coordinates. The first room
  // spans [0,120] by [0,100] in paper coordinates before sheet margins.
  const model=studio(),views=verticalViews(deriveBase(model));
  const options={axis:"X" as const,at:2000,look:"W" as const,scale:.1};
  const cutView=views.section(options);
  const roomCell:SectionEntity={...cell,of:"space",class:"cut",ref:"/L1/r"};
  function place(obstacle:SectionEntity){
    const section=()=>({...cutView,entities:[roomCell,obstacle],replacements:[]});
    const result=renderSection(model,{...views,section},options);
    return result.labelBounds![0]!.x+23-132;
  }
  for(const [x,y,dx,dy,want] of [[35,50,.5,0,94.5],[84,50,-.5,0,25.5],[60,37,0,.5,25.5],[60,62,0,-.5,25.5]] as const){
    const obstacle=(l:number,b:number):SectionEntity=>({...face("Other",[
      [l*10,b*10],[l*10+10,b*10],[l*10+10,b*10+10],[l*10,b*10+10]
    ]),of:"opening"});
    assert.equal(place(obstacle(x,y)),60);
    assert.equal(place(obstacle(x+dx,y+dy)),want);
  }
  // Adjacent labels reserve a box of 46 by 27 even if the first
  // name is short. A second callout touches the reserved margin or
  // moves to its first clear station.
  function neighbour(u:number,z:number){
    const other:SectionEntity={...roomCell,ref:"/out",polygon:roomCell.polygon.map(p=>({u:p.u+u,z:p.z+z}))};
    const section=()=>({...cutView,entities:[roomCell,other],replacements:[]});
    const result=renderSection(model,{...views,section},options);
    const x=result.labelBounds![1]!.x+23;
    const zPaper=result.modelToSheet[5]-result.labelBounds![1]!.y-11;
    return [x-result.modelToSheet[4]-u*.1,zPaper-z*.1];
  }
  for(const [u,z] of [[470,0],[-465,0],[0,240],[0,-265]] as const) {
    const expected=u===-465?25.5:60;
    assert.deepEqual(neighbour(u,z),[expected,z===-265?30:50]);
  }
  const short=face("shallow",[[0,0],[1200,0],[1200,205],[0,205]]);
  assert.deepEqual(sectionLabel([short],"A",.1,[]),{u:600,z:102.5,bottom:0,height:205,fit:undefined});
  assert.deepEqual(sectionLabel([cell],"A",.1,[{x:0,y:0,width:120,height:100}]),
    {u:600,z:500,bottom:0,height:1000,fit:undefined});
});

test("S21 G19 K41 every eastbound tread rises 2600/15 and covers 4400/14 in the profile, with a body on L1",()=>{
  const source=readFileSync("conformance/cases/contract-geometry-taper/main.muro","utf8");
  for(const [device,label] of [["stair:E",""],["ramp:E slope:8","slope 1/1.7"],["escalator:E lane:1200","3 units slope 1/1.7"]] as const){
    const model=parse(source.replace(/ stair:path\n  flight .+/," "+device+" entry:800"));
    const form=deriveBase(model);
    const nodes=sceneOf(form).nodes.filter(n=>n.of==="run" && n.role==="body");
    assert.ok(nodes.length);
    assert.ok(nodes.every(n=>n.level==="L1" && n.ref==="/L1/s"));
    const plan=renderPlan(model,form,{level:"L1",scale:.1});
    if(label){
      assert.ok(plan.svg.includes(">"+label+"<"));
      continue;
    }
    const data=measurements();
    stairDetail(form,"/L1/s",.1,"en",new Map(),data);
    const profiles=data.contours.filter(c=>c.subject==="tread-profile /L1/s");
    assert.equal(profiles.length,14);
    assert.equal(data.rounded,true);
    for(const [i,part] of profiles.entries()){
      const a=6700+4400*i/14,b=6700+4400*(i+1)/14,c=2600*i/15-200,d=2600*(i+1)/15;
      assert.equal(part.closed,true);
      assert.equal(part.rings[0]!.length,4);
      for(const [k,[x,y]] of ([[a,c],[b,c],[b,d],[a,d]] as const).entries()){
        near(part.rings[0]![k]!.x,x);
        near(part.rings[0]![k]!.y,y);
      }
    }
  }
});

test("S21 S30 G42 G43 reversed stair widths, the first tread insert and the uphill spiral arrow use their own stations",()=>{
  const form=deriveBase(parseFile("test/fixtures/stair-library/main.muro"));
  const plan=measurements();
  stairDetail(form,"/L1/stair",.1,"en",new Map([["view","plan"]]),plan);
  const dimensions=plan.contours.filter(c=>c.subject.startsWith("stair-dimension "));
  assert.deepEqual(dimensions.map(c=>[c.subject.slice(16),...c.rings[0]!.flatMap(p=>[p.x,p.y])]),[
    ["1700",130,1820,1830,1820],
    ["12 × 300 = 3600",-190,2200,-190,5800],
    ["2200",4240,5800,4240,8000],
    ["1700",3870,2120,2170,2120],
    ["11 × 300 = 3300",4190,5800,4190,2500],
  ]);
  const cut=measurements();
  stairDetail(form,"/L1/stair",.1,"en",new Map([["view","longitudinal"],["flight","F1"]]),cut);
  const joints=cut.contours.filter(c=>c.subject.startsWith("stair-joint ")).map(c=>c.subject);
  const finishes=Array.from({length:12},(_,i)=>["Stone","Grip","Face","Bed"].map(k=>"finish.F1."+(i+1)+"."+k)).flat();
  const expected=[...finishes,"landing.L1.13.Edge","landing.L1.13.finish",
    ...["Joint","Paving","Mortar","Angle","finish"].map(k=>"start.F1.1."+k)];
  assert.deepEqual(joints,expected.map(k=>"stair-joint /L1/stair#"+k));
  const grip=cut.contours.find(c=>c.subject==="stair-joint /L1/stair#finish.F1.1.Grip");
  assert.ok(grip,"Missing first nosing strip");
  assert.equal(grip.closed,true);
  const ring=grip.rings[0]!;
  for(const [axis,low,high] of [["x",13,48],["y",155,160]] as const){
    const values=ring.map(p=>p[axis]);
    near(Math.min(...values),low);
    near(Math.max(...values),high);
  }
  assert.throws(()=>stairDetail(form,"/L1/coil",.1,"en",new Map([["view","longitudinal"]])),
    {message:"Use a straight section cut or the developed profile for a curved flight"});
  const arrows=planMarks(form,"L2").filter(m=>m.ref==="/L1/coil" && m.role==="run-arrow");
  assert.equal(arrows.length,1);
  const arrow=arrows[0]!, segments=arrow.lines!;
  assert.equal(arrow.class,"below");
  assert.deepEqual(arrow.note,{of:"direction",up:true});
  assert.deepEqual(arrow.at,{x:segments[0]!.x1,y:segments[0]!.y1});
  near(segments.at(-1)!.x2,8000);
  near(segments.at(-1)!.y2,8900);
  for(const [i,s] of segments.entries()){
    if(i){
      near(s.x1,segments[i-1]!.x2);
      near(s.y1,segments[i-1]!.y2);
    }
    assert.ok((s.x1-8000)*(s.y2-8000)>(s.y1-8000)*(s.x2-8000));
  }
});

test("S02 S03 S04 S24 S25 invalid view selections and leader conflicts identify the affected sheet and field",()=>{
  assert.throws(()=>sectionPosition(parse(room),"X1","S"),{message:"Invalid direction S across X1"});
  const plan="  plan L1 1/50";
  const leader='  note "Across" 5,276 90,276 3', text='  text "Issue" 20,277 3';
  for(const [body,message] of [
    [plan+" crop:70000,70000,75000,75000","Crop misses view"],
    [[text,leader,plan].join("\n"),"Note leader crosses text at Across"],
    [[leader,text,plan].join("\n"),"Text crosses a note leader at Issue"],
    ["  schedule all 1/50 fields:code,code","Unknown or repeated schedule field"]
  ] as const){
    const set=drawing(room+"  window w:1200 h:1400 sill:600\n","drawing Index A Fields\n"+body);
    const errors:string[]=[];
    const pages=printDrawings(set.model,set.frames,set.drawings,"en",undefined,deriveBase(set.model),errors);
    assert.deepEqual(errors,["Index: "+message]);
    assert.equal(pages.size,0);
  }
  const page=plot([{x:0,y:0}],1,"en","West");
  assert.throws(()=>page.label({x:0,y:0},["Note","obstacle"],200),
    {message:"Overlapping labels on West for Note obstacle"});
});

test("S03 S23 S24 K34 a paginated schedule reserves its first and last numbers even when only the plan is selected",()=>{
  const source=room.replace("edge:W","edge:W\n  door w:900 h:2100")+"  window w:1200 h:1400 sill:600\n";
  const make=(id:string)=>drawing(source,`drawing Q A Schedule
  schedule all 1/50 columns:1 rows:1
drawing ${id} A Rooms
  plan L1 1/50 tags:all`);
  const set=make("Q-3");
  assert.deepEqual([...renderDrawings(set).keys()],["Q-1","Q-2","Q-3"]);
  const result=listDrawings(set);
  assert.deepEqual(result.drawings.map(d=>[d.id,d.title,d.paper,d.info,d.views[0]!.options]),[
    ["Q","Schedule",[420,297],{project:"Test"},{columns:"1",rows:"1"}],
    ["Q-3","Rooms",[420,297],{project:"Test"},{tags:"all"}]
  ]);
  for(const id of ["Q-1","q-2"]) for(const selected of [undefined,id,"Q"])
    assert.throws(()=>renderDrawings(make(id),selected),{message:"Duplicate output number "+id});
});

test("S41 S21 S22 preflight checks the stair rise and the label and witness span of the printed detail dimension",()=>{
  const stair=readFileSync("conformance/cases/contract-geometry-taper/main.muro","utf8")
    .replace(/ stair:path\n  flight .+/," stair:E entry:800");
  const bay=readFileSync("conformance/cases/coordinated-parts/main.muro","utf8")
    .replace("window detail:Bay","window name:Pane detail:Bay");
  for(const [source,view,from,to,error] of [
    [stair,"stair /L1/s 1/50","15 × 173.33","16 × 173.33","Incorrect stair rise /L1/s"],
    [bay,"detail Bay 1/20 for:Pane",">1400<",">1401<","printed dimension Bay section height"],
    [bay,"detail Bay 1/20 for:Pane"," M280 0 V"," M281 0 V","printed dimension Bay section height"],
  ] as const){
    const set=drawing(source,"drawing D A Test\n  "+view),form=deriveBase(set.model);
    const measures=new Map<View,Measurements>();
    const pages=printDrawings(set.model,set.frames,set.drawings,"en",undefined,form,undefined,undefined,measures);
    const inspect=()=>{
      const a=report();
      auditDrawings(set.model,form,set.drawings,pages,a,{...set,measurements:measures});
      return a.errors;
    };
    assert.deepEqual(inspect(),[]);
    const svg=pages.get("D")!;
    assert.ok(svg.includes(from),from);
    pages.set("D",svg.replaceAll(from,to));
    assert.deepEqual(inspect(),source===stair?["D Missing stair ink or dimensions /L1/s","D "+error]:["D "+error]);
  }
});

test("S41 opposite openings exclude separate floor intervals and arbitrary subdivisions conserve the remaining area",()=>{
  const model=parse(readFileSync("conformance/cases/coordinated-parts/main.muro","utf8")
    .replace("edge:N","edge:N t:200\n  window detail:Bay insert:right scope:both"));
  const form=deriveBase(model),inspect=reviewProjections(model,form,report());
  const section=sectionForm(form,{axis:"X",at:3000,look:"W"});
  const floors=section.entities.filter(e=>e.kind==="floor" && e.class==="cut");
  const span=(e:SectionEntity)=>e.polygon.map(p=>p.u).sort((a,b)=>a-b);
  assert.deepEqual(floors.map(span).sort((a,b)=>a[0]!-b[0]!),[
    [0,0,100,100],[600,600,4400,4400],[4900,4900,5000,5000]]);
  assert.doesNotThrow(()=>inspect(section,false));
  const main=floors.find(e=>span(e)[0]===600)!;
  const rest=section.entities.filter(e=>e!==main);
  const strip=(l:number,r:number)=>({...main,polygon:[{u:l,z:-200},{u:r,z:-200},{u:r,z:0},{u:l,z:0}]});
  const pieces=Array.from({length:10},(_,i)=>strip(600+i*380,600+(i+1)*380));
  assert.doesNotThrow(()=>inspect({...section,entities:[...rest,...pieces]},false));
  for(const shifted of [strip(601,4400),strip(600,4399)])
    assert.throws(()=>inspect({...section,entities:[...rest,shifted]},false),
      {message:"Projection outside detail differs for slab floor /L1/a"});
});

const soffit=`muro 2.0.0
grid X 0 3000 6000
grid Y 0 5000
level L1 0 h:3000 slab:200
level R 4200 slab:200
detail Soffit joint
  bind ceiling 2850
  section part Board gypsum host.half,host.ceiling 650,host.ceiling 650,host.ceilingTop host.half,host.ceilingTop
  section replace ceiling Board.p1 Board.p3
space /out outside:1
space /L1/room room X1..X3 Y1..Y2
boundary /L1/room /out edge:S t:200
  attach ceiling Soffit at:0.5 span:1200
boundary /L1/room /out edge:W
boundary /L1/room /out edge:E
boundary /L1/room /out edge:N`;

test("S41 S11 the ceiling audit follows every height station of the moving wall on both sides of the detail",()=>{
  // The ceiling board occupies z=2850..2880. The insert starts 100
  // in from the wall axis and ends 650 in. The offset peaks at 2865.
  const first="  line X1,Y1 X3,Y1 z:L1\n";
  const bend=first+"  line X1,Y1+240 X3,Y1+240 z:L1+2865\n  line X1,Y1-120 X3,Y1-120 z:R\n";
  for(const [line,l,h] of [
    ["",100,650],
    [first+"  line X1,Y1+420 X3,Y1+420 z:R\n",385,938],
    [bend,340-15*360/(4200-2865),890]
  ] as const){
    const model=parse(soffit.replace("  attach",line+"  attach"));
    const form=deriveBase(model),inspect=reviewProjections(model,form,report());
    // All three south walls meet the floor on Y1. Only the upper
    // stations move. The floor remains 6000 by 5000 with no arc area.
    assert.equal(form.spaces.find(s=>s.path==="/L1/room")!.areaM2,30);
    if(line)assert.equal(form.storeys!.rooms.find(r=>r.ref==="/L1/room")!.area,30);
    for(const look of ["W","E"] as const){
      const s=sectionForm(form,{axis:"X",at:3000,look});
      const clip=s.replacements![0]!.clip;
      near(clip.left,look==="W"?l:-h);
      near(clip.right,look==="W"?h:-l);
      assert.doesNotThrow(()=>inspect(s,false));
      if(line){
        const joint=form.joints![0]!,station=joint.station;
        joint.station=0;
        assert.throws(()=>inspect(s,false),{message:"Missing joint crossing "+joint.ref});
        joint.station=station;
      }
      const cells=s.entities.filter(e=>e.kind==="ceiling" && e.class==="cut");
      const right=cells.find(e=>e.polygon.some(p=>Math.abs(p.u)===5000))!;
      const left=cells.find(e=>e.polygon.every(p=>Math.abs(p.u)<500))!;
      for(const panel of [left,right]){
        const entities=s.entities.filter(e=>e!==panel);
        assert.throws(()=>inspect({...s,entities},false),{message:"Projection outside detail differs for slab ceiling /L1/room"});
      }
      // A duplicate 0.08 × 30 mm section immediately beyond either
      // edge must exceed the 1 mm² allowance, even for a sloping wall.
      // The same base panel area immediately inside either limit
      // belongs to the replacement. It is outside this comparison.
      for(const x of [l-.08,h,l,h-.08]){
        const sign=look==="W"?1:-1;
        const polygon=[{u:x*sign,z:2850},{u:(x+.08)*sign,z:2850},{u:(x+.08)*sign,z:2880},{u:x*sign,z:2880}];
        const inspectStrip=()=>inspect({...s,entities:[...s.entities,{...right,polygon}]},false);
        if(x===l || x===h-.08)assert.doesNotThrow(inspectStrip);
        else assert.throws(inspectStrip,{message:"Projection outside detail differs for slab ceiling /L1/room"});
      }
    }
  }
});

function contourBox(ring:{x:number;y:number}[]){
  const xs=ring.map(p=>p.x),ys=ring.map(p=>p.y);
  return [Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)];
}

const studio=()=>parseFile("test/fixtures/drawing-contract/main.muro");
const planTransform={x:(x:number)=>10+.1*x,y:(y:number)=>700-.1*y};

test("S10 S32 all tag anchors follow the edge normal and the crop contains the leader, origin and complete label",()=>{
  const model=studio(),form=deriveBase(model);
  const {x,y}=planTransform;
  const curved=parse(studioSource.split("roof ")[0]!.replace("  window W",
    "  line X1,Y1 arc X1+2000,Y1-500 X2,Y1\n  window W"));
  const curvedForm=deriveBase(curved);
  const leaf=planMarks(curvedForm,"L1").find(m=>m.role==="door-leaf")!;
  assert.deepEqual(leaf.lines,[{x1:4000,y1:2550,x2:3100,y2:2550}]);
  const fittedArc=planMarks(curvedForm,"L1").find(m=>m.role==="door-arc");
  assert.equal(fittedArc?.arc?.r,900);
  const body=measurements();
  const projected=renderPlan(curved,curvedForm,{level:"L1",scale:.1,measure:body,openingDetails:false});
  // The 900 opening has 30-wide jambs, each 100 deep, and 32 glass.
  const door="/L1/r|/out@2/0";
  assert.deepEqual(body.contours.filter(c=>c.subject===door).map(c=>contourBox(c.rings[0]!)),
    [[3950,2550,4050,2580],[3984,2580,4016,3420],[3950,3420,4050,3450]]);
  assert.ok(projected.svg.includes('<path data-of="opening" data-ref="'+door+'" d="M 589 529 L 589 526 L 579 526 L 579 529 Z"'));
  const axo=svgAxo(curved,{scale:.1});
  for(const ref of [door,"/L1/r|/out@3/0"])assert.ok(axo.includes('<path data-of="opening" data-ref="'+ref+'"'));
  assert.ok(svgAxo(model,{scale:.1}).includes('<g data-of="slab" data-ref="/L1/r">'));
  // The complete label and its origin fit a single 27 by 35
  // rectangle immediately above the south window centre.
  const crop=(l:number,b:number,r:number,t:number)=>renderPlan(model,form,
    {level:"L1",scale:.1,openingTags:"typed"},[l,b,r,t].join(","));
  assert.doesNotThrow(()=>assert.deepEqual(crop(1865,-20,2135,330).labelBounds!.at(-1),
    {x:370.5,y:751,width:27,height:20}));
  for(const c of [[1870,-20,2135,330],[1865,-15,2135,330],[1865,-20,2130,330],[1865,-20,2135,325]] as const)
    assert.throws(()=>crop(c[0],c[1],c[2],c[3]),{message:"No clear space for opening tag W (/L1/r|/out@3/0) on L1"});
  const anchors=tagAnchors(model,form,"L1","all",x,y);
  assert.deepEqual(anchors.map(a=>[a.code,a.ref]),[["U01","/L1/r|/out@2/0"],["W","/L1/r|/out@3/0"]]);
  for(const [i,a] of anchors.entries()){
    assert.equal(a.positions.length,5);
    for(const [j,f] of [.5,.25,.75,.08,.92].entries()){
      const p=a.positions[j]!;
      near(p.x,i===0?410:135+150*f);
      near(p.y,i===0?445-90*f:700);
      near(p.angle,i===0?Math.PI:-Math.PI/2);
    }
  }
  const one=[{code:"A",ref:"first",positions:[{x:100,y:100,angle:0}]}];
  const clip={x:98,y:90,width:42,height:20};
  const draw=(b:Box,occupied:Box[]=[])=>planTags(one,form,"L1",x,y,500,500,occupied,sheetPalette(),b);
  const occupied:Box[]=[];
  const tag=draw(clip,occupied);
  assert.deepEqual(occupied,[{x:113,y:90,width:27,height:20}]);
  assert.equal(tag.length,1);
  assert.ok(tag[0]!.includes('d="M100 100 L126.5 100"'));
  assert.ok(tag[0]!.includes('<rect x="115" y="92" width="23" height="16"'));
  assert.ok(tag[0]!.includes('<text x="126.5" y="103.5"'));
  const noRoom={message:"No clear space for opening tag A (first) on L1"};
  for(const b of [{...clip,x:98.5},{...clip,y:90.5},{...clip,width:41.5},{...clip,height:19.5}])
    assert.throws(()=>draw(b),noRoom);
  // Orient the same leader left, down and up. The 4 square around
  // the origin must touch each crop edge without crossing any edge.
  for(const [angle,b] of [[Math.PI,{x:60,y:90,width:42,height:20}],
      [Math.PI/2,{x:86.5,y:98,width:27,height:35}],[-Math.PI/2,{x:86.5,y:67,width:27,height:35}]] as const){
    one[0]!.positions[0]!.angle=angle;
    assert.doesNotThrow(()=>assert.equal(draw(b).length,1));
    assert.throws(()=>draw({...b,width:b.width-.5}),noRoom);
    assert.throws(()=>draw({...b,height:b.height-.5}),noRoom);
  }
});

test("S10 S32 an east door swing excludes labels over its 900 by 900 swept box",()=>{
  const model=studio(),form=deriveBase(model);
  // The swing spans 3100..4000 in X and 2550..3450 in Y.
  // Its paper bounds are x=320..410 y=355..445. Contact is allowed.
  const {x,y}=planTransform;
  const draw=(left:number,top:number)=>{
    const a={x:left-13,y:top+10,angle:0};
    const tag=[{code:"A",ref:"edge",positions:[a]}];
    return planTags(tag,form,"L1",x,y,600,600,[],sheetPalette(),{x:left-15,y:top,width:42,height:20});
  };
  for(const [l,b,dx,dy] of [[293,390,.5,0],[410,390,-.5,0],[350,335,0,.5],[350,445,0,-.5]] as const){
    assert.doesNotThrow(()=>assert.equal(draw(l,b).length,1));
    assert.throws(()=>draw(l+dx,b+dy),{message:"No clear space for opening tag A (edge) on L1"});
  }
});

test("S10 S32 anchor and leader clearances accept a tangent label and reject half a unit of intrusion",()=>{
  const form=deriveBase(studio());
  const anchor=(x:number,y:number,code="A",angle=0)=>({ref:code,code,positions:[{x,y,angle}]});
  function pair(x:number,y:number){
    return planTags([anchor(100,100),anchor(x,y,"B")],form,"L1",x=>x,y=>y,500,500,[],sheetPalette())[0]!;
  }
  // The first 23 by 16 tag with its two-unit clearance spans
  // [113,140] by [90,110]. Each opening anchor reserves four per side.
  for(const [x,y,dx,dy] of [[109,100,.5,0],[144,100,-.5,0],[126,86,0,.5],[126,114,0,-.5]] as const){
    assert.doesNotThrow(()=>assert.match(pair(x,y),/M100 100 L126\.5 100/));
    assert.match(pair(x+dx,y+dy),/M100 100 L73\.5 100/);
  }
  for(const angle of [0,Math.PI/2]){
    function leader(offset:number){
      const box=angle?{x:100+offset,y:105}:{x:105,y:100+offset};
      return planTags([anchor(100,100,"A",angle)],form,"L1",x=>x,y=>y,500,500,
        [{...box,width:.5,height:.5}],sheetPalette())[0]!;
    }
    assert.match(leader(.1),angle?/M100 100 L100 123/:/M100 100 L126\.5 100/);
    assert.match(leader(0),angle?/M100 100 L100 77/:/M100 100 L73\.5 100/);
  }
});

function view(kind:string,target:string,opts:Record<string,string>={}):View{
  return {kind,target,scale:50,opts:new Map(Object.entries(opts))};
}

test("S23 S25 plan callouts follow the crop, signed cut and actual host centre and reserve their complete labels",()=>{
  const model=studio(),form=deriveBase(model);
  const item=view("plan","L1",{refs:"A"});
  const target=view("detail","Bay",{for:"Pane"});
  const box={x:10,y:10,width:440,height:720};
  const page:Drawing={id:"A",title:"Title",frame:"F",info:{},views:[target],labels:[]};
  const sheet:DrawingSheet={svg:"",width:500,height:750,modelToSheet:[.1,0,0,-.1,30,680]};
  function render(v:View,occupied:Box[]=[],clip=box){
    return calls(model,form,item,[{...page,views:[v]}],{...sheet,labelBounds:occupied},clip,sectionPosition);
  }
  assert.deepEqual(links(item,[page]),[{id:"A",view:target}]);
  assert.throws(()=>links(item,[{...page,views:[target,item]}]),{message:"Reference needs a single view on A"});
  assert.throws(()=>detailHosts(form,view("detail","Bay",{for:"Other"})),{message:"Missing or ambiguous detail placement Other"});
  assert.deepEqual(detailHosts(form,target).map(h=>h.label),["Pane"]);
  assert.deepEqual(sectionPosition(model,"X1+2000","W"),{axis:"X",at:2000,look:"W"});
  assert.deepEqual(cutLine({axis:"Y",at:650,look:"S"}),{x1:0,y1:650,x2:-1,y2:650});
  const cut=view("section","X1+2000",{look:"W"});
  assert.match(render(cut),/M230 704 L230 36/);
  assert.match(render(cut),/translate\(230 704\) rotate\(-90\)/);
  assert.throws(()=>render(cut,[],{...box,width:219}),{message:"Cut A misses plan"});
  assert.throws(()=>render(view("elevation","S")),{message:"Invalid target A for plan"});
  // At (2000,0), the window label is 42 right and 33 up from the circle.
  const result=render(target);
  assert.ok(result.includes('<circle cx="230" cy="680" r="12"/><path d="M239 672 l33 -25"/>'));
  assert.ok(result.includes('<rect x="261.6" y="638" width="20.8" height="18"'));
  assert.ok(result.includes('<text x="272" y="651"'));
  assert.throws(()=>render(target,[box]),{message:"No space for reference A"});
  assert.throws(()=>render(target,[],{...box,height:669}),{message:"No matching placement for detail A in L1"});
  for(const [x,y,dx,dy] of [[260.6,647,.5,0],[282.41,647,-.5,0],[272,637,0,.5],[272,656,0,-.5]] as const){
    const obstacle={x,y,width:1,height:1};
    assert.equal(render(target,[obstacle]),result);
    assert.match(render(target,[{...obstacle,x:x+dx,y:y+dy}]),/M272 647 L272 669/);
  }
  const schedule=view("schedule","all");
  assert.match(render(schedule),/M404 33 L404 33/);
  // The displaced label fits the 54-unit height exactly. Reducing it
  // by half a unit leaves no position in the crop.
  const block={x:390,y:14,width:30,height:18};
  assert.match(render(schedule,[block],{...box,height:54}),/M404 33 L404 55/);
  assert.throws(()=>render(schedule,[block],{...box,height:53.5}),{message:"No space for reference A"});
});

const studioSource=readFileSync("test/fixtures/drawing-contract/main.muro","utf8");
const textCells=(svg:string)=>[...svg.matchAll(/<text [^>]+>([^<]*)<\/text>/g)].map(m=>m[1]!);

test("S02 S03 S11 S12 S24 plan cropping and section direction preserve sheet language, referenced fields and project",()=>{
  const set=drawing(studioSource,`  field project 30,260 3
drawing P A Plan
  plan L1 1/50 crop:1000,1000,3000,4000
drawing S A Section
  section X1+2000 1/50 look:W
drawing E A Elevation
  elevation S 1/50
drawing T A Schedule
  schedule all 1/50 fields:code,qty,width,height,panels,detail,levels,shop.glass rows:2 refs:D
drawing D A Detail
  detail Bay 1/20 for:Pane`);
  set.drawings[0]!.info={};
  const pages=renderDrawings(set);
  // At 1/50, 2000 by 3000 occupies 40 by 60 paper millimetres,
  // in a 400 by 235 viewport. Four output units equal a millimetre.
  assert.ok(pages.get("P")!.includes('translate(180 87.5) scale(0.25)"><svg width="160" height="240" viewBox="244 324 160 240" overflow="hidden"'));
  assert.ok(pages.get("P")!.includes('<text x="30" y="260" font-size="3" font-weight="600">Studio</text>'));
  assert.ok(pages.get("S")!.includes('>Studio — section at X1+2000 looking W<'));
  assert.ok(pages.get("E")!.includes('>Studio — S elevation<'));
  const table=pages.get("T")!;
  assert.ok(table.includes('data-references="D">Bay / D<'));
  assert.deepEqual(textCells(table),[
    "OPENING SCHEDULE    /    ALL","2 ON SHEET    /    2 SELECTED    /    mm",
    "CODE","QTY","WIDTH","HEIGHT","PANELS","DETAIL","LEVELS","SHOP.GLASS",
    "U01","1","900","2200","—","—","L1 × 1","—",
    "W","1","1500","1600","—","Bay","L1 × 1","Clear","Bay / D","Test"
  ]);
  const ja=renderDrawings({...set,language:"ja"});
  assert.match(ja.get("S")!,/\u65ad\u9762\u56f3/);
  assert.match(ja.get("E")!,/\u7acb\u9762\u56f3/);
  set.drawings[3]!.views[0]!.target="door";
  assert.throws(()=>renderDrawings(set),{message:"T: No scheduled placement for D"});
  assert.throws(()=>detailSelection(set.model,"Mystery"),{message:"Unknown opening asset Mystery"});
});

test("S23 S24 schedule pagination counts placements, preserves a four-panel front and rejects undersized cells",()=>{
  const model=studio(),form=deriveBase(model),groups=openingGroups(model,form);
  const cards=prepareSchedule(groups,"all",new Map([["columns","1"],["rows","1"]]));
  assert.deepEqual([cards.rows,cards.columns,cards.total,cards.batches.map(gs=>gs.map(g=>g.code))],
    [1,1,2,[["U01"],["W"]]]);
  const pages=(s:typeof cards,n=50)=>schedulePages(form,400,235,n,s,()=>true,"en");
  for (const card of pages(cards)) assert.match(card,/^<text [^>]*x="0" y="6"[^>]*>OPENING SCHEDULE/);
  assert.deepEqual(pages(cards).map(page=>textCells(page).slice(0,4)),["U01 / Entry","W / Pane"].map(code=>[
    "OPENING SCHEDULE    /    ALL","1 ON SHEET    /    2 SELECTED    /    mm",code,"× 1"
  ]));
  assert.throws(()=>pages(cards,2),{message:"Schedule entry /L1/r|/out@2/0 exceeds its cell at 1/2"});
  assert.throws(()=>pages(prepareSchedule([],"door",new Map())),{message:"No openings for schedule door"});
  const table=(w:string)=>prepareSchedule(groups,"door",new Map([["fields","code,front"],["widths",w]]));
  for(const widths of ["11,200","50,351","50"])
    assert.throws(()=>pages(table(widths)),{message:"Invalid schedule column widths or row height"});
  // A 900-wide door at 1/50 needs 18 mm and a 1 mm margin on each side.
  assert.throws(()=>pages(table("50,19.99")),{message:"Schedule entry U01 exceeds its cell at 1/50"});
  assert.match(pages(table("50,20"))[0]!,/<rect x="0" y="12" width="50" height="10"/);
  assert.ok(pages(table("50,20"))[0]!.includes('<rect x="1" y="84.5" width="18" height="44"'));
  const four=drawing(room+"  window w:4800 h:1800 sill:600 style:curtain-wall panels:4\n",
    "drawing T A Test\n  schedule all 1/50 fields:code,panels,width,front widths:50,50,100,200");
  const page=renderDrawings(four).get("T")!;
  assert.match(page,/<text xml:space="preserve" x="75" y="129.5" [^>]*>4<\/text>/);
  assert.ok(page.includes('<rect x="52" y="88.5" width="96" height="36"'));
});

test("S02 S03 S04 shared sheets enforce individual view limits and all four frame line contacts",()=>{
  const set=drawing(studioSource,"drawing P A Shared\n  elevation S 1/100");
  const d=set.drawings[0]!,e=d.views[0]!;
  e.box={x:0,y:0,width:200,height:110};
  const other=view("elevation","N");
  other.scale=100;
  d.views.push(other);
  assert.throws(()=>renderDrawings(set),{message:"P: Each view on a shared sheet needs a box"});
  other.box={x:200,y:0,width:200,height:110};
  assert.equal(renderDrawings(set).size,1);
  for(const [x,message] of [[200.1,"View box outside viewport"],[199.9,"View boxes overlap"]] as const){
    other.box.x=x;
    assert.throws(()=>renderDrawings(set),{message:"P: "+message});
  }
  d.views.pop();
  e.target="X";
  assert.throws(()=>renderDrawings(set),{message:"P: Invalid face X"});
  function title(fields:string){
    return renderDrawings(drawing(studioSource,fields+"\ndrawing P A Plan\n  plan L1 1/50"));
  }
  // M at size 4 occupies [20,24] by [257,262]. A line tangent to
  // this rectangle must remain possible from any of its four sides.
  const text='  text "M" 20,261 4';
  for(const [a,b] of [["20,254 20,270","20.2,254 20.2,270"],["24,270 24,254","23.8,270 23.8,254"],
    ["19,257 26,257","19,257.2 26,257.2"],["26,262 19,262","26,261.8 19,261.8"],
    ["10,260 20,260","10,260 20.2,260"],["21,250 21,257","21,250 21,257.2"]] as const){
    assert.doesNotThrow(()=>assert.equal(title("  line "+a+"\n"+text).size,1));
    assert.throws(()=>title("  line "+b+"\n"+text),{message:"P: Title text crosses a frame line: M"});
  }
  assert.throws(()=>title(text+'\n  text "Next" 23,261 4'),{message:"P: Title text overlap at Next"});
  assert.throws(()=>title('  text "M" 417,261 4'),{message:"P: Title text outside paper: M"});
});

test("S02 S04 title leaders from the tip to the final underline reject intersecting text in both declaration orders",()=>{
  // The tip is at (5,276), the bend at (90,276), and the underline
  // ends at 96. Text standing just below the underline is clear.
  const leader='  note "M" 5,276 90,276 4';
  const plan=(body:string)=>renderDrawings(drawing(room,"drawing P A Title\n"+body+"\n  plan L1 1/50")).get("P")!;
  // An optional missing revision produces no glyph or bare text node.
  const blank=renderDrawings(drawing(room,"  field revision 20,280 4\ndrawing P A Title\n  plan L1 1/50")).get("P")!;
  assert.equal(blank.replace(/>\s+</g,"><"),plan("").replace(/>\s+</g,"><"));
  assert.ok(plan(leader).includes('d="M5 276 L90 276 H96"'));
  assert.ok(plan('  note "M" 90,276 30,276 4').includes('d="M90 276 L30 276 H24"'));
  for(const [x,y,clear] of [[4.8,276,false],[89.8,276,false],[96,276,false],
    [96.1,276,true],[5,277,true],[89.8,277,true],[95.6,277,true]] as const){
    const other='  text "W" '+x+','+y+' 0.5';
    for(const first of [true,false]){
      const body=(first?[leader,other]:[other,leader]).join("\n");
      if(clear) assert.ok(plan(body).includes('>W</text>'));
      else assert.throws(()=>plan(body),{message:"P: "+(first?"Text crosses a note leader at W":"Note leader crosses text at M")});
    }
  }
});

test("S02 S03 S23 S24 imported frame text reserves the same paper bounds on each page and the index reserves its numbers",()=>{
  const set=drawing(studioSource,`  background "../riverside-archive/templates/office.dxf"
  field title 130,255 4
drawing I A Sheets
  index all 1/1 rows:1
drawing P A Plan
  plan L1 1/50`);
  const pages=renderDrawings(set);
  assert.deepEqual([...pages.keys()],["I-1","I-2","P"]);
  for(const [id,page] of pages){
    assert.match(page,/<g data-background="dxf"[^>]*stroke-width="\.25"/);
    assert.ok(page.includes('points="9,288 411,288 411,9 9,9 9,288"'));
    assert.ok(page.includes('translate(41,270)'));
    assert.ok(page.includes('>PROJECT</text>'));
    assert.ok(page.includes('font-weight="600">'+(id==="P"?"Plan":"Sheets")+'</text>'));
  }
  // MM is the last text in the imported drawing. Its lower left is 20.8, 279.5.
  set.drawings[1]!.labels.push({kind:"text",value:"MM",at:[20.8,279.5],size:2});
  assert.throws(()=>renderDrawings(set),{message:"P: Title text overlap at MM"});
  set.drawings[1]!.labels=[];
  set.drawings[1]!.labels.push({kind:"text",value:"Conflict",at:[41,270],size:4});
  assert.throws(()=>renderDrawings(set),{message:"P: Title text overlap at Conflict"});
  set.drawings[1]!.labels=[];
  set.drawings[1]!.id="i-2";
  assert.throws(()=>renderDrawings(set),{message:"I: Duplicate output number I-2"});
});

test("S05 S35 translated DXF circles and wrapped arcs keep exact endpoints and invalid entities identify the failed group",()=>{
  const section=(name:string,body:string)=>`0 SECTION 2 ${name} ${body} 0 ENDSEC`;
  const bytes=(s:string)=>Buffer.from(s.split(" ").join("\n"));
  const line="0 LINE 10 2 20 3 11 40 21 31";
  const drawing=(s:string,extra="")=>bytes(extra+section("ENTITIES",s)+" 0 EOF");
  const render=(data:Uint8Array)=>dxfFrame(data,100,60);
  const block=section("BLOCKS","0 BLOCK 2 B 10 4 20 8 0 CIRCLE 10 14 20 18 40 5 370 40 0 ENDBLK");
  const input=drawing("0 INSERT 2 B 10 20 20 30 0 ARC 10 70 20 25 40 10 50 270 51 90",block+" ");
  // Block insertion sends (14,18) to (30,40). The second semicircle
  // starts below (70,25), passes its rightmost point and ends above it.
  assert.equal(render(input),[
    '<g data-background="dxf" fill="none" stroke="#162b34" stroke-width=".25">'+
    '<path d="M35,20A5 5 0 0 0 25,20A5 5 0 0 0 35,20" stroke-width="0.4"/>',
    '<path d="M70,45A10 10 0 0 0 80,35A10 10 0 0 0 70,25"/></g>'
  ].join("\n"));
  assert.equal(render(drawing("0 LWPOLYLINE 90 2 10 2 20 3 10 40 20 31")),
    '<g data-background="dxf" fill="none" stroke="#162b34" stroke-width=".25"><polyline points="2,57 40,29"/></g>');
  const invalid=drawing("0 TEXT 1 sample 10 3 20 4 40 3");
  invalid[invalid.indexOf("sample")]=255;
  assert.throws(()=>render(invalid),TypeError);
  for(const [data,message] of [
    [bytes("0 ENDSEC 0 EOF"),"Invalid DXF section boundary"],
    [bytes(section("ENTITIES",line)),"DXF missing EOF"],
    [drawing("10 2"),"Expected a DXF entity"],
    [drawing("0 POLYLINE 0 VERTEX 10 1 20 1 0 VERTEX 10 5 20 8"),"Missing DXF SEQEND"],
    [drawing("0 LWPOLYLINE 90 2 10 2 20 3 42 1 10 40 20 31"),"DXF polyline bulges are unsupported"],
    [drawing("0 LWPOLYLINE 90 2 10 2 20 3 10 bad 20 31"),"DXF LWPOLYLINE requires numeric group 10"],
    [drawing(line,section("HEADER","9 $INSUNITS 70 1")+" "),"Expected a millimetre DXF"],
    [drawing(line,section("BLOCKS",line)+" "),"DXF entity outside block"],
    [drawing(line+" 67 1"),"Expected XY model space in DXF frame"],
    [drawing("0 TEXT 1 centre 10 15 20 15 40 4 72 1"),"Expected simple left-baseline DXF TEXT"],
    [drawing("0 INSERT 2 Gone 10 2 20 2"),"Unknown or recursive DXF block Gone"],
    [drawing("0 SPLINE 10 1 20 3"),"Unsupported DXF entity SPLINE"]
  ] as const)assert.throws(()=>render(data),{message});
});

test("S22 the same 600 by 100 part on three projections keeps its local coordinates, material keys and sheet margins",()=>{
  const form=deriveBase(studio());
  const views=["section","plan","elevation"] as const;
  // Three adjacent panels, each 600 + 64 units wide and 100 + 88
  // high, plus a 60-unit heading. The two projections stack instead.
  const shapes:DetailShape[]=views.map((view,i)=>({
    view,id:"Part"+i,kind:"part",material:i===1?"stone":"glass",start:{x:0,y:0},
    segments:[{kind:"line",end:{x:600,y:0}},{kind:"line",end:{x:600,y:100}},
      {kind:"line",end:{x:0,y:100}},{kind:"line",end:{x:0,y:0}}]
  }));
  const detail={name:"Bay",points:[],opening:{width:1500,sill:500,head:2100},ceiling:2900,shapes};
  const draw=(count:number)=>detailSheet({...form,details:[{...detail,shapes:shapes.slice(0,count)}]},
    {name:"Bay",scale:1});
  const {svg,width,height}=draw(3);
  assert.deepEqual([width,height],[1992,248]);
  const head=svg.slice(svg.indexOf("<defs>"),svg.indexOf('<g data-view='));
  for(const [index,angle] of [[0,45],[1,-45]] as const){
    assert.ok(head.includes(`<pattern id="hatch-${index}" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(${angle})">`));
  }
  assert.equal(head.match(/<rect width="5" height="5" [^>]*\/><path d="M1 0 V5" [^>]*\/><\/pattern>/g)?.length,2);
  assert.ok(head.includes('</defs>\n<g data-of="detail" data-ref="Bay" font-size="12">'));
  assert.match(head,/<text x="46" y="28" [^>]*>Bay<\/text>/);
  assert.match(head,/<text x="1974" y="27" [^>]*>WIDTH 1500&#160;&#160;&#160;SILL 500&#160;&#160;&#160;HEAD 2100&#160;&#160;&#160;CEILING 2900&#160;&#160;&#160;mm<\/text>/);
  assert.ok(head.includes('<path d="M14 45 H1978"'));
  function checkPanel(page:string,i:number,left:number,top:number){
    const v=views[i]!;
    const panel=page.split(`<g data-view="${v}" transform="translate(${left} ${top})">\n`)[1]!;
    assert.match(panel,/^<text x="332" y="24" [^>]*>/);
    assert.ok(panel.includes(`>${v.toUpperCase()}</text>\n<g transform="translate(32 56)"><path data-of="part" data-ref="Part${i}"`));
    assert.ok(panel.includes('d="M0 100 L600 100 L600 0 L0 0 L0 100 Z"'));
    if(i!==2)assert.ok(panel.includes(`fill="url(#hatch-${i})"`));
    assert.ok(panel.includes('</path></g>\n</g>'));
  }
  for(let i=0;i<3;i++)checkPanel(svg,i,664*i,46);
  assert.ok(svg.endsWith('</path></g>\n</g>\n</g></svg>'));
  const stack=draw(2);
  assert.deepEqual([stack.width,stack.height],[664,436]);
  checkPanel(stack.svg,0,0,46);
  checkPanel(stack.svg,1,0,234);
});

function localPanel(shapes:DetailShape[]){
  return svgDetail({name:"Local",points:[],shapes},{scale:1});
}
function leader(id:string,x=0,y=0,x2=40,y2=0):DetailShape {
  return {kind:"note",view:"section",id,text:"M",a:{x,y},b:{x:x2,y:y2}};
}

test("S22 S37 overlapping detail notes use both sides of the full shift range and keep the original leader tips",()=>{
  // M is twelve units wide. Its box is [53,69] by [-10,9] at
  // the first baseline and 19 units high at each further station.
  const shifts=[0,20,-20,40,-40,60,-60,80,-80,100,-100,120,-120];
  const notes=shifts.map((_,i)=>leader("N"+i));
  const svg=localPanel(notes);
  for(const [i,s] of shifts.entries()){
    const group=svg.split(`<g data-of="note" data-ref="N${i}" `)[1]!.split("</g>")[0]!;
    assert.ok(group.startsWith(`data-shift="${s}" `));
    assert.ok(group.includes(`<circle cx="0" cy="0" r="2"/>\n<path d="M0 0 L40 ${s} H50"`));
    assert.ok(group.includes(`<text x="55" y="${s+4}" text-anchor="start" `));
    assert.ok(group.endsWith(">M</text>"));
  }
  assert.ok(svg.includes('transform="translate(32 186)"'));
  // No route can leave an anchor inside the earlier label. Just
  // outside it the next note has a clear path to the right.
  for(const [x,y,inside] of [[53.5,0,true],[52.5,0,false],[69.5,0,false],[68.5,0,true],
     [60,9.5,true],[60,10.5,false],[60,-9.5,false],[60,-8.5,true]] as const){
    // An anchor to the left of the first text leads away to the left.
    const dx=x<53?-30:30;
    const render=()=>localPanel([leader("A"),leader("B",x,y,x+dx,y)]);
    if(inside)assert.throws(render,{message:"No clear space for note B"});
    else assert.doesNotThrow(()=>assert.ok(render().includes('data-ref="B" data-shift=')));
  }
  // With all thirteen vertical slots occupied, the next note
  // returns to the other side of the elbow after the diagonal clears.
  const beyond=localPanel([...notes,leader("Extra")]);
  assert.match(beyond,/data-ref="Extra" data-shift="100"[^>]*><circle [^>]+>\s*<path d="M0 0 L40 100 H29"/);
  const left=localPanel([leader("West",40,0,0)]);
  assert.ok(left.includes('d="M40 0 L0 0 H-10"'));
  assert.ok(left.includes('<text x="-15" y="4" text-anchor="end"'));
});

test("S22 S37 dimension witnesses, ticks and labels share the displaced baseline and never cross the measured segment",()=>{
  const dim=(id:string):DetailShape=>({kind:"dim",id,view:"section",a:{x:0,y:0},b:{x:100,y:0},offset:40});
  // The dimension starts 40 above the 100 segment, so shifting
  // below +40 would cross the witnesses to the opposite side.
  const shifts=[0,20,-20,40,-40,-60,-80,-100,-120];
  const dims=shifts.map((_,i)=>dim("D"+i));
  const page=localPanel(dims);
  for(const [i,delta] of shifts.entries()){
    const off=-40+delta,stop=off===0?0:off-5;
    const start=`<g data-of="dim" data-ref="D${i}" `;
    assert.ok(page.includes(start));
    const g=page.split(start)[1]!.split("</g>")[0]!;
    assert.ok(g.startsWith(`data-shift="${delta}" transform="translate(0 40) rotate(0)">`));
    assert.ok(g.includes(`d="M0 0 V${stop} M100 0 V${stop} M-5 ${off} H105"`));
    assert.ok(g.includes(`d="M-3 ${off+3} l6 -6 M97 ${off+3} l6 -6"`));
    assert.ok(g.includes(`<text transform="translate(50 ${off}) rotate(0)" y="-5"`));
    assert.ok(g.endsWith(">100</text>"));
  }
  assert.throws(()=>localPanel([...dims,dim("Excess")]),{message:"No clear space for dimension Excess"});
  // Label 100 occupies x=35.66..64.34 and y=-18.5..-1.5.
  // A separate note cannot start within this rectangle.
  for(const [x,y,inside] of [[36,50,true],[35,50,false],[64,50,true],[65,50,false],
    [50,58,true],[50,59,false],[50,42,true],[50,41,false]] as const){
    const render=()=>localPanel([leader("Tip",x,y,x+(x<50?-50:50),y),dim("Span")]);
    if(inside)assert.throws(render,{message:"No clear space for note Tip"});
    else assert.doesNotThrow(()=>assert.ok(render().includes('data-ref="Tip" data-shift="0"')));
  }
});

test("S20 all four interior walls face the centre room and preserve the opposing floor and ceiling slopes",()=>{
  const source=`muro 2.0.0
grid X 0 2000 6500 9000
grid Y 0 1000 5000 8000
level L1 0 h:3000 slab:200
level R 4000 slab:200
space /out outside:1
space /L1/a room X1..X2 Y2..Y3
space /L1/b room X2..X3 Y1..Y2
space /L1/c room X3..X4 Y2..Y3
space /L1/d room X2..X3 Y3..Y4
space /L1/r room X2..X3 Y2..Y3
  floor X2,L1 X3,L1+450
  ceiling Y2,L1+2500 Y3,L1+2900
boundary /L1/a /L1/r spec:West
boundary /L1/b /L1/r spec:South
boundary /L1/c /L1/r spec:East
boundary /L1/d /L1/r spec:North
boundary /L1/a /out
boundary /L1/b /out
boundary /L1/c /out
boundary /L1/d /out`
  const model=parse(source),form=deriveBase(model);
  // The room is the second space of all four boundaries. From inside,
  // the 450 floor rise runs left to right on the north wall. The 400
  // ceiling rise runs left to right on the west wall.
  for(const [face,side,len,path] of [
    ["N","North",4500,"M80 390 L530 345 L530 100 L80 100Z"],
    ["E","East",4000,"M80 345 L480 345 L480 140 L80 100Z"],
    ["S","South",4500,"M80 305 L530 350 L530 100 L80 100Z"],
    ["W","West",4000,"M80 390 L480 390 L480 100 L80 140Z"]
  ] as const){
    assert.doesNotThrow(()=>{
      const {svg}=interior(model,form,"/L1/r",face,.1,"en",()=>true);
      assert.ok(svg.includes('d="'+path+'"'));
      assert.ok(svg.includes('data-length="'+len+'"'));
      assert.deepEqual(textCells(svg).slice(-2),[face+"   "+len+" mm",side]);
    });
  }
  const arc=parse(source.replace("spec:North","spec:North\n  line X2,Y3 arc X2+2250,Y3+100 X3,Y3"));
  const fit=deriveBase(arc);
  const ref="/L1/d|/L1/r@6";
  const q=fit.storeys!.traces.find(t=>t.ref===ref)!;
  const north=()=>interior(arc,fit,"/L1/r","N",.1,"en",()=>true);
  assert.ok(north().svg.includes(">N   4505.92 mm<"));
  q.len+=1;
  assert.throws(north,{message:"Incomplete wall "+ref});
  q.len-=1;
  q.distances[0]=1;
  assert.throws(north,{message:"Gap in developed wall "+ref+" at 0"});
  q.distances[0]=0;
  q.ref="Other";
  assert.throws(north,{message:"Mismatched wall trace "+ref});
});

test("S22 S37 collision of detail leaders is measured on the diagonal and on the horizontal extension",()=>{
  const a=leader("A",0,40,40,0);
  // Projected leader (0,0) to (40,40) to (50,40). The three text
  // rectangles clear the diagonal and underline by half a unit.
  for(const [x,y,dx,dy] of [[29.5,20,-1,0],[15,41.5,0,-1],[35,50.5,0,-1]] as const){
    function render(left:number,base:number){
      const tip=x===29.5?left+65:left-40,bend=x===29.5?left+29:left-13;
      return localPanel([a,leader("B",tip,40-base,bend,40-base)]);
    }
    assert.ok(render(x,y).includes('data-ref="B" data-shift="0"'));
    assert.ok(!render(x+dx,y+dy).includes('data-ref="B" data-shift="0"'));
  }
});

test("S10 S22 S32 per-level detail filtering retains placed inserts and excludes unattached detail drawings",()=>{
  const model=studio(),form=deriveBase(model);
  const measure=measurements();
  renderPlan(model,form,{level:"L1",scale:.1,openingDetails:false,measure});
  const win="/L1/r|/out@3/0";
  const outline=measure.contours.find(c=>c.subject===win)!;
  assert.ok(outline);
  assert.deepEqual(outline.rings.map(contourBox),[[1250,100,2750,100],[1250,-100,2750,-100]]);
  assert.deepEqual(measure.contours.filter(c=>c.subject==="/L1/r|/out@3").map(c=>contourBox(c.rings[0]!)),
    [[-50,-100,1250,100],[2750,-100,4075,100]]);
  const plan=measurements(),section=measurements();
  const p=renderPlan(model,form,{level:"L1",scale:.1,measure:plan});
  const options={axis:"X" as const,at:2000,look:"W" as const,scale:.1,measure:section};
  const q=sectionSheet(model,options);
  assert.deepEqual(section.contours.map(c=>c.subject),[win+" Glass",win+" Lower",win+" Upper","slab /L1/r","slab /L1/r","roof /r"]);
  for(const [data,page,expected] of [[plan,p,[1250,0,2750,8]],[section,q,[0,500,8,2100]]] as const){
    const glass=data.contours.find(c=>c.subject===win+" Glass");
    assert.ok(glass?.closed);
    assert.deepEqual(contourBox(glass.rings[0]!),expected);
    assert.match(page.svg,/\n\n<g data-of="opening" data-ref="\/L1\/r\|\/out@3\/0" data-detail="Bay" stroke=/);
    const group=page.svg.split('data-detail="Bay"')[1]!.split("</g>")[0]!;
    assert.equal(group.match(/data-of="part"/g)?.length,3);
    assert.ok(group.endsWith('/>\n'));
  }
  const front=elevationSheet(model,{face:"S",scale:.1}).svg;
  assert.match(front,/data-ref="Glass" d="M 262 392 L 412 392 L 412 232 L 262 232 L 262 392"[^>]+>\n<\/g>/);
  const placed=form.detailInstances![0]!;
  assert.deepEqual(sheetInstances(form,{},"L1"),[placed]);
  const {insert,...unplaced}=placed;
  assert.equal(insert,"left");
  const catalog={...form,detailInstances:[unplaced]};
  assert.deepEqual(sheetInstances(catalog,{}),[unplaced]);
  assert.deepEqual(sheetInstances(catalog,{},"L1"),[]);
  assert.deepEqual(sheetInstances(catalog,{openingDetails:()=>true}),[]);
});

test("S21 G40 lower slab and upper arrival determine the outer limits of the stair sheet",()=>{
  // The northbound stair spans x=0..6000. Its profile starts at
  // 6700 after the 70-unit gap and ends at 10700. The lower slab
  // reaches 800 - 400 while the arrival reaches 800 + 5000.
  const source=readFileSync("conformance/cases/contract-geometry-taper/main.muro","utf8")
    .replace(/ stair:path\n  flight .+/," stair:N entry:800 riser:200\n  construction waist:180")
    .replace("2600","5000").replace("2200 slab:200","4600 slab:400");
  const form=deriveBase(parse(source));
  const page=stairDetail(form,"/L1/s",.1,"en");
  assert.deepEqual([page.width,page.height],[1222,712]);
  assert.deepEqual(page.modelToSheet,[.1,0,0,-.1,76,676]);
  assert.deepEqual([...page.svg.matchAll(/data-of="stair-floor" data-ref="\/L1\/s" d="([^"]+)"/g)].map(m=>m[1]),
    ["M746 636 L826 636 L826 596 L746 596Z","M1066 116 L1146 116 L1146 96 L1066 96Z"]);
});
