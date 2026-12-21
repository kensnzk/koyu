import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { formBodies } from "../src/core/bodies.js";
import { derive } from "../src/core/derive.js";
import { checkDiagnostics } from "../src/core/diagnose.js";
import { slabs } from "../src/core/fabric.js";
import { envelopes } from "../src/core/height-regions.js";
import { toCanonical } from "../src/core/model.js";
import { parse } from "../src/core/parse.js";
import { areaOf, pointIn } from "../src/core/poly.js";
import { sectionForm } from "../src/core/section.js";
import { finishStairs } from "../src/core/stair-placements.js";
import { verticalRuns } from "../src/core/vertical.js";
import { parseFile } from "../src/parse-file.js";
import { auditGeometry } from "../src/geometry-audit.js";

const named = readFileSync("conformance/cases/stair-path/main.muro", "utf8");
const spiral = readFileSync("conformance/cases/stair-spiral/main.muro", "utf8");
const close = (a:number,b:number) => assert.ok(Math.abs(a-b)<1e-5, a+" != "+b);
function checked(text:string) {
  const model = parse(text);
  const before = toCanonical(model);
  assert.deepEqual(checkDiagnostics(model).filter(e=>e.severity==="error"),[]);
  const f = derive(model);
  const audit = {checks:{}, errors:[] as string[], warnings:[]};
  auditGeometry(model,f,audit);
  assert.deepEqual(audit.errors,[]);
  assert.equal(toCanonical(model), before);
  assert.deepEqual(verticalRuns(model).map(r=>[r.z0,r.z1,r.rise]),f.runs.map(r=>[r.z0,r.z1,r.rise]));
  return f;
}
const exit = (src:string,rows:string) => src.replace("space /L2/s stair X1..X2 Y1..Y2","$&\n  "+rows);
const start = (src:string) => src.replace("  flight F", "  area X1..X1+2000 Y1..Y1+1000 name:Entry floor-z:L1+100\n  flight F");
const fit = (src:string) => src.replace("boundary /L1..L2/s /out","boundary /L1/s /out\n  top L2\nboundary /L2/s /out");

test("G54 A local departure and receiving strip set the two flights and the horizontal landing in section",()=>{
  const text = exit(start(named), "area X1+4500..X2 Y1+3700..Y1+4900 name:Exit floor-z:L2+300");
  for (const source of [text,fit(text)]) for(const fixed of [true,false]){
    const f=checked(fixed?source:source.replace(" z:L1+1670",""));
    const r=f.runs[0]!, mid=fixed?1670:1900;
    assert.deepEqual([r.z0,r.z1,r.rise],[100,3700,3600]);
    assert.deepEqual(r.parts.map(p=>[p.z0,p.z1]),[[100,mid],[mid,mid],[mid,3700]]);
    const walk = formBodies(f).filter(b=>b.of==="run" && b.kind==="stair");
    const elevations=[...Array.from({length:10},(_,i)=>100+(i+1)*(mid-100)/10),
      ...Array.from({length:9},(_,i)=>mid+(i+1)*(3700-mid)/10)];
    assert.deepEqual([...new Set(walk.map(b=>b.top[0]!))].sort((a,b)=>a-b),elevations);
    const cut=sectionForm(f,{cut:{x1:0,x2:6000,y1:4300,y2:4300}}).entities.filter(b=>b.class==="cut");
    const end=(of:string,ref:string)=>Math.max(...cut.filter(b=>b.of===of && b.ref===ref &&
      ["stair","platform","floor"].includes(b.kind??"")).flatMap(b=>b.polygon.map(p=>p.z)));
    assert.equal(end("run","/L1/s"),elevations.at(-1));
    assert.equal(end("slab","/L2/s"),3700);
  }
});

test("G55 One-sided contact uses the floor beyond the last riser, its exact slope and the linked room",()=>{
  const text=exit(named, 'area X1+4500..X2 Y1+3650..Y1+4950 name:Exit floor-z:"X1+4500,L2+150 X2,L2+300"');
  const variants:[string,number][]=[
    [text,3550],[fit(text),3550],
    [text.replace('X1+4500..X2','X1+2500..X1+4500').replace('"X1+4500,L2+150 X2,L2+300"','L2+300'),3400],
    [text.replace("stack s L1..L2 type:stair","boundary /L2/s /L1/s type:stair"),3550],
    [text.replace("stack s L1..L2 type:stair","").replace(" clearance:2100",""),3400],
    [exit(named,"floor X1,L2 X2,L2+200"),3550],
    [exit(named,"area X1+4500..X2 Y1..Y2 name:Lower floor-z:L2-100"),3300],
  ];
  for(const [source,end] of variants){
    const run=checked(source).runs[0]!;
    close(run.z1,end);
    close(run.parts.at(-1)!.z1,end);
    close(run.solids.find(s=>s.component==="stair" && s.part==="G" && s.step===9)!.z1,end-(end-1670)/10);
  }
});

const short = readFileSync("conformance/cases/stair-finish-levels/main.muro", "utf8");
const compact = short.replace("muro 2.0", "muro 2.0.0");

test("G56 Return stairs resolve both sides of an intermediate floor and the guard bears on its own strip",()=>{
  // The longer finished rise requires 22 risers. The landing starts
  // at 4600 rather than 4300, leaving a 200 mm return at this station.
  for (const source of [compact,short]) {
    const auto=checked(source.replace("landing:2200 ","").replaceAll("Y1+1200","Y1+4400").replace("L2+300","L2+500"));
    const inbound=auto.runs[0]!;
    assert.deepEqual([inbound.risers,inbound.parts[1]!.t0,inbound.parts[2]!.t0],[22,4600,4400]);
  }
  const rotated = compact.replace("level L1","frame AB at:X1,Y1 angle:30 A:0,4000 B:0,8000\nlevel L1")
    .replace(/X([12])/g,"A$1").replace(/Y([12])/g,"B$1").replace("at:A1,B1","at:X1,Y1");
  for(const text of [compact,short,rotated]){
    const f=checked(text);
    const [a,b]=f.runs;
    assert.deepEqual([a!.z0,a!.z1,a!.rise,a!.risers,a!.riser],[100,3700,3600,20,180]);
    assert.deepEqual(a!.parts.map(p=>[p.z0,p.z1]),[[100,1900],[1900,1900],[3700,1900]]);
    assert.deepEqual([b!.z0,b!.z1,b!.rise,b!.risers],[3600,6800,3200,18]);
    const guard=formBodies(f).filter(q=>q.kind==="rail");
    assert.ok(guard.length>0);
    assert.deepEqual([...new Set(guard.map(g=>g.level))],["L3"]);
    for(const g of guard) assert.ok(g.bottom.every(z=>z===6880)&&g.top.every(z=>z===7980));
    close(areaOf(guard.map(q=>q.poly)),2000*70);
    close(areaOf(formBodies(f).filter(q=>q.kind==="floor" && q.level==="L2").map(q=>q.poly)),2000*(1200+1600));
  }
});

test("G57 A single flight cannot inherit two floor heights across one riser or a nonpositive rise",()=>{
  for (const row of [
    "area X1+4500..X2 Y1+4000..Y1+4400 name:Split floor-z:L2+50",
    "floor Y1,L2 Y1+3900,L2 Y1+4000,L2+100 Y1+4100,L2 Y2,L2",
  ]) assert.throws(()=>parse(exit(named,row)),/level across the .*edge/);
  const mixed=compact.replace("X1+2000..X2 Y1..Y1+1200","X1+2200..X2 Y1..Y1+1200");
  const bad=checkDiagnostics(parse(mixed)).filter(q=>q.code==="RUN05");
  assert.equal(bad.length,1);
  assert.match(bad[0]!.message,/level across the .*edge/);
  assert.equal(checkDiagnostics(parse(compact.replace("L1+100","L1+3800"))).some(q=>q.code==="RUN05"),true);
});

test("G58 Ramp and escalator arrivals remove only connected flights, with travel direction independent of slope",()=>{
  for(const device of ["ramp:N form:return landing:2200","escalator:N lane:1200","stair:N"]) {
    const back = device.includes("return");
    const text=`muro 2.0.0
grid X 0 4000
grid Y 0 8000
level L1 0 h:2900 slab:200
level L2 3400 h:2900 slab:200
space /L1/s X1..X2 Y1..Y2 ${device} entry:1600
  area X1..X2 Y1..Y1+1600 name:Start floor-z:L1+200
space /L2/s X1..X2 Y1..Y2
  area X1..X2 ${back?"Y1..Y1+1600":"Y2-1600..Y2"} name:Exit floor-z:L2+400
boundary /L2/s /L1/s type:stair
space /out outside:1
boundary /L1..L2/s /out`;
    for(const source of [text,fit(text),text.replace("muro 2.0.0","muro 2.0")]){
      const f=checked(source), r=f.runs[0]!,floor=formBodies(f).filter(b=>b.kind==="floor" && b.level==="L2");
      assert.deepEqual([r.z0,r.z1,r.rise],[200,3800,3600]);
      const width=r.device==="escalator"?3600:4000;
      close(areaOf(floor.map(b=>b.poly)),32000000-width*(back?6400:4800));
      assert.equal(floor.some(b=>pointIn({x:3000,y:4000},b.poly)),false);
      const screen = sectionForm(f,{cut:{x1:3000,x2:3000,y1:0,y2:8000}});
      assert.ok(!screen.entities.some(b=>b.class==="cut" && b.kind==="floor" && b.ref==="/L2/s" &&
        pointIn({x:4000,y:3300},b.polygon.map(p=>({x:p.u,y:p.z})))));
      if(back) assert.deepEqual(r.parts.map(p=>[p.z0,p.z1]),[[200,2000],[2000,2000],[3800,2000]]);
      if(r.device==="escalator") assert.deepEqual(r.parts.map(p=>[p.z0,p.z1,p.reversed]),
        [[200,3800,false],[200,3800,true],[200,3800,false]]);
      if(r.device==="stair") assert.deepEqual([r.riser,r.risers],[180,20]);
    }
    if (!device.startsWith("stair")) {
      const pinned = derive(parse(text.replace("2.0.0", "1.9").replace(/^  area .*$/gm, "")));
      close(areaOf(pinned.slabs.filter(b=>b.kind==="floor" && b.level==="L2").map(b=>b.outline)),32000000);
    }
    const isolated=checked(text.replace("boundary /L2/s /L1/s type:stair",""));
    close(areaOf(isolated.slabs.filter(b=>b.kind==="floor" && b.level==="L2").map(b=>b.outline)),32000000);
  }
});

test("G59 A finished spiral landing changes the rise but does not raise the upper slab underside",()=>{
  const f=checked(spiral.replace("stack coil","  area X2+2000..X3+2000 Y2+2000..Y3+2000 name:Finish floor-z:L2+200\nstack coil"));
  const run=f.runs[0]!;
  assert.deepEqual([run.z1,run.riser],[4200,168]);
  // Slab underside at 3780 gives step 10 exactly 2100. Step 11 leaves 1932.
  assert.equal(run.parts[0]!.openFrom,11);
  assert.ok(formBodies(f).some(g=>g.kind==="rail" && g.bottom[0]===4200));
});

test("G60 The receiving floors in bundled buildings retain only the entry strips and margins around each opening",()=>{
  const twoLanes = 3200*12000-2400*9800;
  const expected: Record<string,Record<string,number>> = {
    basement: {"/B1/ramp":1100*7000,"/L1/ramp":1100*7000},
    complex: {"/B1/ramp":1100*7000,"/L1/ramp":1100*7000,
      "/L2/es":twoLanes,"/L3/es":twoLanes,"/L4/es":twoLanes,"/L5/es":twoLanes},
    twin: {"/B1/ramp":2*1100*8400,"/L1/ramp":2*1100*8400,
      "/L2/es1":3200*2800-2400*2800,"/L2/es3":8400*8400-1200*900,
      "/L2/es4":8400*8400-1200*900,"/L3/es2":twoLanes,"/L4/es2":twoLanes},
  };
  for (const [name,rooms] of Object.entries(expected)) {
    const f=derive(parseFile("examples/"+name+"/main.muro"));
    for (const [room,area] of Object.entries(rooms))
      close(areaOf(f.slabs.filter(b=>b.kind==="floor" && b.space===room).map(b=>b.outline)),area);
  }
});

test("G61 A spiral opening keeps a floor at the exit and a positive inside radius at the guard",()=>{
  const turn=(width:number)=>spiral.replace(/width:[^ ]+/,"width:"+width);
  const f=checked(turn(1640));
  const radii=formBodies(f).filter(g=>g.kind==="rail")
    .flatMap(g=>g.poly.map(p=>Math.hypot(p.x-8000,p.y-8000)));
  close(Math.min(...radii),10);
  const d=checkDiagnostics(parse(turn(1660))).find(d=>d.code==="GEO03");
  assert.match(d!.message,/Folded stair opening guard/);
  assert.throws(()=>parse(turn(1000).replace("risers:25","risers:21").replace("clearance:2100","clearance:3000")),
    /Upper opening leaves no floor at the arrival/);
});

test("G62 An occupied opening fails the body audit and a clearance programming error keeps its identity",()=>{
  const model=parse(exit(start(named.replace("muro 2.0.0", "muro 2.0")),"area X1+4500..X2 Y1+3700..Y1+4900 name:Exit floor-z:L2+300"));
  const f=derive(model), base=slabs(model), complete=envelopes(model,base,f.spaces);
  assert.deepEqual([...new Set(complete.filter(s=>s.kind==="ceiling").map(s=>s.space))],["/L2/s"]);
  const floor=complete.filter(s=>s.space==="/L1/s" && s.kind==="floor");
  const at=(z:number)=>areaOf(floor.filter(s=>s.z1===z).map(s=>s.outline));
  assert.deepEqual([at(0),at(100)],[6000*6000-2000*1000,2000*1000]);
  // The departure has a run instead of a ceiling. Its ordinary receiving room still needs one.
  assert.throws(()=>envelopes(model,base.filter(s=>s.kind!=="ceiling"),f.spaces),/Missing ceiling in \/L2\/s/);
  const report=()=> {
    const audit={checks:{},errors:[] as string[],warnings:[]};
    auditGeometry(model,f,audit);
    return audit.errors;
  };
  assert.deepEqual(report(),[]);
  f.slabs.push({kind:"floor",level:"L2",space:"/L2/s",z0:3200,z1:3400,
    outline:[{x:750,y:1600},{x:1050,y:1600},{x:1050,y:2000},{x:750,y:2000}]});
  assert.ok(report().includes("Floor blocks stair opening /L1/s"));
  f.slabs.pop();
  const failure=new TypeError("Unreadable opening station");
  Object.defineProperty(f.runs[0]!.parts[0]!,"openFrom",{get(){throw failure;}});
  assert.throws(()=>finishStairs(model,f),e=>e===failure);
});
