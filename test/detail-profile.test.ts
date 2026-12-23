import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { formBodies } from "../src/core/bodies.js";
import { derive, deriveBase } from "../src/core/derive.js";
import { semanticDiff } from "../src/core/diff.js";
import { SourceError, toCanonical } from "../src/core/model.js";
import { parse, parseFiles } from "../src/core/parse.js";
import { checkDiagnostics } from "../src/core/diagnose.js";
import { auditGeometry } from "../src/geometry-audit.js";
import { sectionContacts, sectionForm } from "../src/core/section.js";
import { checkDrawings, loadDrawingSet, renderDrawings } from "../src/drawing-file.js";

const read = (file: string) => readFileSync(file, "utf8");
const src = read("conformance/cases/detail-profile/main.muro");
const stock = src.split("detail Bay")[0]!;
const bay = (s: string) => derive(parse(s)).details!.find(d => d.name === "Bay")!;
const museum = "examples/underground-museum/";

test("D44 standalone parts have their own marks and sheets with no building or host", () => {
  const set = loadDrawingSet(museum+"sash/drawings.muro");
  const f = derive(set.model);
  assert.deepEqual([f.levels,f.spaces,f.openings,f.boundaries,formBodies(f)], [[],[],[],[],[]]);
  assert.deepEqual(f.details!.map(d=>d.name),["GlazingBead","InnerRail"]);
  const report = checkDrawings(set);
  assert.deepEqual([report.errors,report.warnings,report.checks.printedDimensions],[[],[],9]);
  const page = renderDrawings(set).get("W1-01")!;
  assert.ok(page.includes("Retaining lip") && page.includes("Metal, t = 3 mm"));
  const multi = derive(parse(stock+"  elevation part Face metal 0,0 10,0 10,5 0,5\n"));
  assert.equal(multi.details![0]!.shapes.at(-1)!.view,"elevation");
  assert.throws(()=>parse(stock.replace("2.1.0","2.0.0")), /declare an opening or a ceiling/);
  assert.throws(()=>parse(stock.replace("section part","section line")), /requires a part/);
  assert.throws(()=>parse(stock.replace("2,-4","host.t,-4")), /requires an opening/);
  assert.throws(()=>parse(stock+"asset W window detail:Bead\n"), /Unknown opening detail/);
});

test("D45 four anchors orient a local section, curves and dimension endpoints without new projections", () => {
  const d = bay(src);
  assert.deepEqual(d.shapes.map(p=>p.id), ["width","height","west","east","lower","upper","span"]);
  assert.equal(d.sweeps, undefined);
  const shape = "2,-4 8,-4 8,6 2,6";
  const curved = bay(src.replace(shape,"0,0 arc 5,5 10,0 cubic 9,-4 1,-4 0,-1"));
  const actual = curved.shapes.slice(2,6).map(p=>{
    assert.ok(p.kind==="part");
    const [arc,cubic] = p.segments;
    assert.ok(arc?.kind==="arc" && cubic?.kind==="cubic");
    assert.deepEqual([p.material,arc.radius,arc.large],["metal",5,false]);
    return [p.view,arc.ccw,...[arc.center,arc.via,cubic.c1,cubic.c2].map(q=>[q.x,q.y])];
  });
  assert.deepEqual(actual, [
    ["plan",true,[40,15],[45,15],[36,19],[36,11]],
    ["plan",false,[1440,15],[1435,15],[1444,19],[1444,11]],
    ["section",false,[15,650],[15,655],[19,646],[11,646]],
    ["section",true,[15,2200],[15,2195],[19,2204],[11,2204]],
  ]);
  assert.deepEqual(curved.shapes.at(-1),{kind:"dim",view:"section",id:"span",
    a:{x:10,y:649},b:{x:10,y:2201},offset:-100});
  const nested = derive(parse(src+"  plan part Pad metal west.p1 46,12 46,18 36,18\n"+
    "detail Copy\n  use Foot Bay Pad\n  use Side Bay east\n"));
  const copy = nested.details!.find(d=>d.name==="Copy")!;
  assert.deepEqual(copy.shapes.map(p=>p.kind==="part" && p.start),[{x:36,y:12},{x:1444,y:12}]);
});

test("D45 use at rejects an unbound point, bad option, incompatible source or receiving view on its own line", () => {
  for (const to of ["at:none","at:A at:B","at:","at:A.x","other:A","at:1"]) {
    const bad = src.replace("at:A",to);
    assert.throws(()=>parseFiles({main:"muro 2.1.0\nimport lib",lib:bad.slice(bad.indexOf("detail Bead"))},"main"),
      (e:unknown)=>e instanceof SourceError && e.file==="lib" && e.line===13 && /anchor|option/.test(e.raw));
  }
  assert.throws(()=>parse(src.replace("section part P","plan part P").replace("section dim","plan dim")
    .replace("section note","plan note")), /Missing section part/);
  assert.throws(()=>parse(src.replace("detail Bead","detail Bead joint")), /standalone detail/);
  assert.throws(()=>parse(src.replace("detail Bead","detail Bead joint").replace("2.1.0","2.0.0")),/2\.1\.0/);
  assert.throws(()=>parse(src.replace("detail Bead","detail Bead\n  let size 5")
    .replace("Bead P at:A","Bead size at:A")), /section part/);
  const early=bay(src.replace("  bind opening","  use early Bead P at:A\n  bind opening")).shapes[2]!;
  assert.ok(early.kind==="part");
  assert.deepEqual(early.start,{x:42,y:6});
});

test("D45 free placements transform all views, vertices, marks and nested imports",()=>{
  const s=stock+`detail Layout
  plan point A 30,40
  use side Bead P at:A angle:-90 mirror:x
  section point B 100,50
  use head Bead P at:B angle:30
  elevation point C 2,6
  use face Bead P at:C
  plan dim mark side.p1 side.p2 -4
detail Copy
  use nested Layout side
`;
  const a=parse(s), b=parse(s.replace("-90","180"));
  const same=parse(s.replace("at:A angle:-90 mirror:x","mirror:x angle:-450.00 at:A"));
  assert.equal(toCanonical(a),toCanonical(same));
  assert.deepEqual(derive(a),derive(same));
  const forms=derive(a).details!;
  const [side,head,face,mark]=forms.find(d=>d.name==="Layout")!.shapes;
  assert.ok(side?.kind==="part" && head?.kind==="part" && face?.kind==="part" && mark?.kind==="dim");
  assert.deepEqual([side.view,side.start,mark.a,mark.b],["plan",{x:26,y:42},{x:26,y:42},{x:26,y:48}]);
  assert.deepEqual([face.view,face.start],["elevation",{x:4,y:2}]);
  assert.equal(head.view,"section");
  assert.ok(Math.abs(head.start.x-102-Math.sqrt(3))<1e-8 && Math.abs(head.start.y-51+2*Math.sqrt(3))<1e-8);
  assert.deepEqual(forms.find(d=>d.name==="Copy")!.shapes[0],{...side,id:"nested"});
  for(const [left,right] of [[a,b],[b,a]] as const){
    const rows=(m:typeof a)=>JSON.parse(toCanonical(m)).details.Layout.rows;
    assert.deepEqual(semanticDiff(left,right).members!.details!.changed,
      [{path:"Layout",fields:[{field:"rows",from:JSON.stringify(rows(left)),to:JSON.stringify(rows(right))}]}]);
  }
  const override=bay(src.replace("at:A","at:A angle:0")).shapes[2]!;
  assert.ok(override.kind==="part");
  assert.deepEqual(override.start,{x:42,y:6});
  for(const field of ["angle:30","mirror:x","at:A angle:NaN","at:A angle:30 angle:90","at:A mirror:z"])
    assert.throws(()=>parse(s.replace("at:A angle:-90 mirror:x",field)),/option|requires at/);
});

function museumWindow() {
  const library=read(museum+"sash/profiles.muro");
  const details=read(museum+"details.muro");
  return `muro 2.1.0
grid X 0 12000
grid Y 0 9000
level L1 0 h:4800 slab:550
level R 6000 slab:400
`+library+"\n"+details.slice(details.indexOf("detail CourtWindow")).split("detail Tread")[0]+`
asset W1 window w:4200 sill:450 detail:CourtWindow
space /out outside:1
space /L1/room room X1..X2 Y1..Y2
  area X1+5600..X2 Y1..Y1+2400 name:Platform floor-z:L1+430
boundary /L1/room /out edge:S t:300
  window W1 insert:left at:0.5 name:Probe
boundary /L1/room /out edge:N
boundary /L1/room /out edge:E
boundary /L1/room /out edge:W
`;
}
test("D63 the cut selects the museum pane at its actual station on each wall",()=>{
  const source=museumWindow().replace(/  area .*Platform.*\n/,"");
  const tilt="X1,Y1 X2,Y1 z:L1\n  line X1,Y1+600 X2,Y1+600 z:R";
  const cubic="X1,Y1 cubic 4000,-1000 8000,-1000 X2,Y1";
  const panes=(cut:Pick<ReturnType<typeof sectionForm>,"replacements">)=>cut.replacements?.[0]?.paths
    .filter(p=>p.id.startsWith("pane")).map(p=>p.id).sort();
  const inside=["paneA","paneB"],outside=["paneB"];
  for(const profile of ["section -16,base -8,base -8,H.y -16,H.y\n    extend 0..1600",
    "plan 0,-16 1600,-16 1600,-8 0,-8"]){
    const s=source.replace("section -16,base -8,base -8,H.y -16,H.y",profile);
    for(const line of ["","X1,Y1 arc X1+6000,Y1-900 X2,Y1",cubic,tilt,tilt.replace("X1,Y1 X2,Y1",cubic)]){
      const f=derive(parse(line?s.replace("  window W1","  line "+line+"\n  window W1"):s));
      for(const look of ["E","W"] as const){
        for(const at of [4700,6000,7300]){
          const cut=sectionForm(f,{axis:"X",at,look});
          assert.deepEqual(panes(cut),at===4700?inside:outside,line+" "+at+" "+look);
        }
      }
      if(line!==tilt) continue;
      // The centre line moves 0.1 mm per mm of rise. At x=5400+y/2
      // the crossing passes x=5500, the end of paneA, at z=2000.
      const oblique=(x:number)=>sectionForm(f,{cut:{x1:x,y1:0,x2:x+1000,y2:2000}});
      assert.deepEqual(panes(oblique(4800)),inside);
      assert.deepEqual(panes(oblique(5700)),outside);
      const warnings:string[]=[];
      const changing=sectionForm(f,{cut:{x1:5400,y1:0,x2:6400,y2:2000},onWarning:m=>warnings.push(m)});
      assert.equal(warnings.length,1);
      assert.match(warnings[0]!,/\(5400,0\) to \(6400,2000\).*CourtWindow.*paneA/);
      assert.deepEqual(changing,oblique(5400));
      assert.equal(changing.replacements?.length??0,0);
      assert.ok(changing.entities.some(e=>e.of==="opening" && e.class==="cut"));
    }
  }
});

test("D66 only the visible section that cannot insert the selected museum profile warns",()=>{
  const building=museumWindow().replace(/  area .*Platform.*\n/,"")
    .replace("level L1","axis D1 X1+5400,Y1 X1+6400,Y1+2000\nlevel L1")
    .replace("  window W1","  line X1,Y1 X2,Y1 z:L1\n  line X1,Y1+600 X2,Y1+600 z:R\n  window W1")
    .replace("  part paneB","    extend 0..1600\n  part paneB");
  const sheets=`drawing 1.0.0
source ./room.muro
frame A 594,420
  viewport 10,10 574,400
drawing P1 A Crossing
  section D1 1/100 details:W1
drawing P2 A Hidden
  section D1 1/100 details:none
drawing P3 A Outside
  section X1+6000 1/100
drawing P4 A Cropped
  section D1 1/50 crop:1800,0,4000,5000
drawing P5 A Visible
  section D1 1/50 crop:-1000,0,1000,5000
drawing P6 A Reversed
  section D1 1/100 look:right
drawing P7 A Miss
  section X1+1000 1/100
`;
  const set=loadDrawingSet("probe.muro",file=>file.endsWith("probe.muro")?sheets:building);
  const issue="Section D1: kept the ordinary opening at Probe (/L1/room|/out@3/0). "+
    "Could not insert CourtWindow because the cut crosses an end or a depth change of paneA as height varies.";
  const expected=["P1","P5","P6"].map(id=>id+": "+issue);
  const report=checkDrawings(set);
  assert.deepEqual(report.errors,[]);
  assert.equal(report.ok,true);
  assert.deepEqual(report.warnings.filter(w=>w.includes("Section ")),expected);
  const emitted:string[]=[];
  const pages=renderDrawings(set,undefined,m=>emitted.push(m));
  assert.deepEqual(emitted,expected);
  assert.deepEqual(pages,renderDrawings(set));
  assert.doesNotMatch(pages.get("P1")!,/data-detail="CourtWindow"|ordinary opening/);
  assert.match(pages.get("P3")!,/data-detail="CourtWindow"/);
  const selected:string[]=[];
  renderDrawings(set,"P5",m=>selected.push(m));
  assert.deepEqual(selected,["P5: "+issue]);
  const dir=mkdtempSync(join(tmpdir(),"koyu-sheet-warning-"));
  try {
    const file=join(dir,"probe.muro");
    writeFileSync(file,sheets);
    writeFileSync(join(dir,"room.muro"),building);
    const ids=[...pages.keys()];
    const input=ids.map(id=>JSON.stringify({jsonrpc:"2.0",id,method:"tools/call",
      params:{name:"sheet",arguments:{file,id}}})).join("\n");
    const mcp=spawnSync(process.execPath,["--import","tsx","src/mcp.ts"],
      {input,encoding:"utf8",maxBuffer:8*1024*1024,timeout:30000});
    assert.equal(mcp.status,0,mcp.stderr);
    const replies=mcp.stdout.trimEnd().split("\n").map(line=>JSON.parse(line));
    assert.deepEqual(replies.map(r=>r.id),ids);
    for(const {id,result} of replies){
      assert.deepEqual(result.content,[{type:"text",text:pages.get(id)}]);
      const warning=expected.find(w=>w.startsWith(id+": "));
      assert.deepEqual(result.structuredContent,warning?{warnings:[warning]}:undefined);
    }
  } finally { rmSync(dir,{recursive:true,force:true}); }
  const full={...set,model:parse(building.replace("    extend 0..1600\n",""))};
  const revised=checkDrawings(full);
  assert.deepEqual([revised.errors,revised.warnings],[[],[]]);
  assert.match(renderDrawings(full,"P1").get("P1")!,/data-detail="CourtWindow"/);
});

test("D45 wall limits and finish contacts use the actual inserted section and its cut station",()=>{
  const s=museumWindow();
  const contacts=(text:string,at:number)=>{
    const f=derive(parse(text));
    return sectionContacts(f,sectionForm(f,{axis:"X",at,look:"W"}));
  };
  assert.equal(contacts(s,5000).size,0);
  assert.equal(contacts(s,6000).get("/L1/room|/out@3/0 CourtWindow.ledge overlaps floor of /L1/room in section"),false);
  const drop=contacts(s.replace("floor-z:L1+430","ceiling-z:L1+3900"),6000);
  assert.equal(drop.get("/L1/room|/out@3/0 CourtWindow.pinH overlaps ceiling of /L1/room in section"),false);
  assert.equal(drop.get("/L1/room|/out@3/0 CourtWindow.finishH overlaps ceiling of /L1/room in section"),true);
  for(const [limit,count] of [["top L1+3850",1],["bottom L1+250",1],["top L1+4060",0],["bottom L1+190",0]] as const){
    const report=checkDiagnostics(parse(s.replace("  window W1","  "+limit+"\n  window W1")));
    assert.equal(report.filter(d=>d.code==="OPN12" && /section seam/.test(d.message)).length,count);
  }
  const platform=s.replace("asset W1","path /platform X1,Y1 arc X1+6000,Y1-900 X2,Y1 X2,Y1+1800 X1,Y1+1800\nasset W1")
    .replace("X1+5600..X2 Y1..Y1+2400","path:/platform").replace("L1+430","L1+300")
    .replace("  window W1","  line X1,Y1 arc X1+6000,Y1-900 X2,Y1\n  window W1");
  const m=parse(platform), f=deriveBase(m);
  const audit=()=>{const a={errors:[] as string[],warnings:[],checks:{}};auditGeometry(m,f,a);return a.errors;};
  assert.deepEqual(audit(),[]);
  const cell=f.storeys!.bodies.find(b=>b.of==="space" && b.bottom[0]===300)!;
  cell.bottom[0]=299;
  assert.ok(audit().includes("Room floor mismatch /L1/room"));
});

test("D45 canonical rows and both difference directions retain the reference and anchor", () => {
  const a = parse(src), b = parse(src.replace("at:A","at:B"));
  const equivalent = parse(src.replace("width:B.x-A.x bottom:C.y top:D.y","top:D.y bottom:C.y width:B.x-A.x"));
  assert.equal(toCanonical(a),toCanonical(equivalent));
  assert.equal(semanticDiff(a,equivalent).members,undefined);
  assert.deepEqual(derive(a),derive(equivalent));
  const rows = JSON.parse(toCanonical(a)).details.Bay.rows;
  assert.deepEqual(rows[7],["use","west","Bead","P","at:A"]);
  const next = rows.with(7,["use","west","Bead","P","at:B"]);
  assert.deepEqual(JSON.parse(toCanonical(b)).details.Bay.rows,next);
  for (const [left,right,from,to] of [[a,b,rows,next],[b,a,next,rows]] as const)
    assert.deepEqual(semanticDiff(left,right).members!.details!.changed,
      [{path:"Bay",fields:[{field:"rows",from:JSON.stringify(from),to:JSON.stringify(to)}]}]);
  const moved = bay(src.replace("at:A","at:B")).shapes[2]!;
  assert.ok(moved.kind==="part");
  assert.deepEqual(moved.start,{x:1444,y:12});
});

test("D46 one bead edit changes its own sheet and all eight placed sections while preserving the rails and glass", () => {
  const run = (t:number) => {
    const edit = (file:string) => file.endsWith("/sash/profiles.muro") ?
      read(file).replace("let t 3","let t "+t) : undefined;
    const standalone = loadDrawingSet(museum+"sash/drawings.muro",edit);
    const cuts = loadDrawingSet(museum+"cuts.muro",edit);
    const f = derive(cuts.model);
    const page = renderDrawings(standalone).get("W1-01")!;
    assert.equal(page.match(/Metal, t = 3 mm/g)?.length,t===3?2:1);
    assert.ok(page.includes("Metal, t = "+t+" mm"));
    const sheet = renderDrawings(cuts).get("A-404")!;
    const plan = f.plans.find(p=>p.level==="B3")!;
    assert.equal(plan.cut,1200);
    const d = 60-t, h = 20-t;
    for (const [label,x] of [["N31",14100],["N32",33900]] as const) {
      const win = f.detailInstances!.find(w=>w.label===label)!;
      assert.deepEqual(win.opening,{width:4200,sill:450,head:3800});
      assert.ok(!win.shapes.some(s=>s.kind==="note" && s.text==="Retaining lip"));
      const jambs = plan.replacements!.find(r=>r.ref===win.ref)!;
      const section = sectionForm(f,{axis:"X",at:x,look:"W"}).replacements!.find(r=>r.ref===win.ref)!;
      for (const [id,u] of [["stopL",x-2100+h],["stopR",x+2100-h]] as const)
        assert.ok(jambs.paths.find(p=>p.id===id)!.points.some(p=>Math.abs(p.x-u)<1e-6 && p.y===19200+d));
      for (const [id,z] of [["stopS",-17550+h],["stopH",-14200-h]] as const) {
        const p = section.paths.find(p=>p.id===id)!.segments[4]!.end;
        assert.deepEqual([section.centre+section.across*p.x,section.floor+p.y],[19200+d,z]);
      }
    }
    return {sheet,model:cuts.model,f};
  };
  const a = run(3), b = run(4);
  assert.deepEqual(semanticDiff(a.model,b.model).members!.details!.changed.map(c=>c.path),["GlazingBead"]);
  assert.deepEqual(a.f.openings,b.f.openings);
  for (const label of ["N31","N32"]) {
    const shapes = (f:typeof a.f) => f.detailInstances!.find(w=>w.label===label)!.shapes;
    const after = shapes(b.f);
    assert.deepEqual(shapes(a.f).filter((s,i)=>JSON.stringify(s)!==JSON.stringify(after[i])).map(s=>s.id),
      ["stopL","stopR","stopS","stopH"]);
  }
  const paths = /<path [^>]*data-ref="stop([LRSH])"[^>]*>/g;
  const prev = [...a.sheet.matchAll(paths)], next = [...b.sheet.matchAll(paths)];
  assert.deepEqual([...new Set(prev.map(p=>p[1]))].sort(),["H","L","R","S"]);
  assert.deepEqual(prev.map(p=>p[1]),next.map(p=>p[1]));
  assert.ok(prev.every((p,i)=>p[0]!==next[i]![0]));
  assert.ok(a.sheet.replace(paths,"")===b.sheet.replace(paths,""));
});
