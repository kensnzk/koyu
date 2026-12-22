import assert from "node:assert/strict";
import { test } from "node:test";
import { areaSchedule } from "../src/core/area-schedule.js";
import { bodyRingAt, formBodies, type FormBody } from "../src/core/bodies.js";
import { deriveBase, type Form } from "../src/core/derive.js";
import { checkDiagnostics } from "../src/core/diagnose.js";
import { semanticDiff } from "../src/core/diff.js";
import { profilePlane, profilePoints, toCanonical, type Pt } from "../src/core/model.js";
import { parse } from "../src/core/parse.js";
import { plane, limitPlenum } from "../src/core/plenum.js";
import { areaOf, bounds, pointIn, signedArea, unionArea } from "../src/core/poly.js";
import { mapRing } from "../src/core/roof-fit.js";
import { sectionForm } from "../src/core/section.js";
import { spanOn, spline } from "../src/core/spline.js";
import { wallPath } from "../src/core/wall-path.js";
import { auditGeometry, type Audit } from "../src/geometry-audit.js";

const base = `muro 2.0.0
grid X 0 3000 6000 14000 18000
grid Y 0 2000 4000
level L1 0 h:2700 slab:200
level R 4000 slab:200
space /out outside:1
space /L1/a room X1..X3 Y1..Y3
`;
const perimeter = `boundary /L1/a /out edge:E
boundary /L1/a /out edge:N
boundary /L1/a /out edge:W
boundary /L1/a /out edge:S
`;
const far = `space /L1/extra room X4..X5 Y1..Y3
boundary /L1/extra /out edge:N
boundary /L1/extra /out edge:W
boundary /L1/extra /out edge:E
boundary /L1/extra /out edge:S
`;
const arc = "  line X4,Y1 arc X4+2000,Y1-500 X5,Y1\n";
const near = (n: number, expected: number, eps = 1e-6) =>
  assert.ok(Math.abs(n-expected)<eps, n+" differs from "+expected);
const room = (f: Form) => formBodies(f).filter(b=>b.ref==="/L1/a");
const cuts = (f: Form, of: "boundary"|"space") => f.plans[0]!.entities
  .filter(e=>e.class==="cut" && e.of===of && e.ref.startsWith("/L1/a")).map(e=>e.polygon!);
function both(input: string, cut = 1200) {
  return ["",arc].map(path=>{
    const m = parse(input+far+path);
    assert.deepEqual(checkDiagnostics(m).filter(d=>d.severity==="error"),[]);
    const f = deriveBase(m,{cut});
    assert.equal(!!f.storeys, !!path);
    return f;
  });
}
const lot = [{x:0,y:0},{x:6000,y:0},{x:6000,y:2000},{x:0,y:2000}];

test("a written door height must fit the wall even when the zero sill is implicit",()=>{
  const main=`muro 2.0.0
grid X 0 4000
grid Y 0 5000
level L1 150 h:3000 slab:200
level R 4150 slab:200
space /out outside:1
space /L1/a room X1..X2 Y1..Y2
boundary /L1/a /out edge:N
boundary /L1/a /out edge:E
boundary /L1/a /out edge:W
boundary /L1/a /out edge:S
  door w:1000 h:9100`;
  for(const source of [main,main+" sill:0",
    main.replace("boundary","asset D door w:1000 h:9100\nboundary").replace("  door w:1000 h:9100","  door D")]){
    const diagnostics=checkDiagnostics(parse(source));
    assert.deepEqual(diagnostics.map(d=>d.code),["OPN11"]);
    assert.equal(diagnostics[0]!.line,source.split("\n").length);
    assert.match(diagnostics[0]!.message,/9100 mm.*4000 mm/);
  }
  for(const source of [main.replace("9100","4000"),main.replace("2.0.0","1.9"),
    main.replace("door w:1000 h:9100","window w:1000 h:2200")])
    assert.deepEqual(checkDiagnostics(parse(source)),[]);
});

test("G01 a horizontal cut crosses both sloping rings in edge order",()=>{
  const b:FormBody={of:"slab",ref:"/s",poly:lot,cap:lot.map(p=>({x:p.x+100,y:p.y})),
    bottom:[0,600,600,0],top:[200,800,800,200]};
  for(const z of [200,350,400,600]) {
    const p=bodyRingAt(b,z);
    near(signedArea(p),1900*2000);
    near(bounds(p).x1,10*(z-200)+100);
    near(bounds(p).x2,10*z);
  }
  for(const z of [-1,801]) assert.deepEqual(bodyRingAt(b,z),[]);
});

test("G02 plane anchors are independent of order and resolve the missing corner",()=>{
  const m=parse(base);
  const refs=["X1,Y1,L1","X3,Y1,L1+300","X1,Y3,L1-80"];
  for(const tokens of [refs,[...refs].reverse()]) {
    const p=profilePlane(m,profilePoints(m,tokens,9))!;
    near(p.at({x:6000,y:4000}),220);
    near(p.at({x:1000,y:2500}),0);
  }
  assert.throws(()=>profilePoints(m,[...refs,"X3,Y3,L1"],9),/three grid intersections/);
  assert.throws(()=>profilePoints(m,[...refs.slice(0,2),"X3,L1"],9),/grid,grid,level/);
  assert.throws(()=>profilePoints(m,[...refs.slice(0,2),"X2,Y1,L1"],9),/non-collinear/);
  assert.throws(()=>plane(lot.slice(0,2),[0,1]),/Degenerate/);
});

test("G03 crossing slab undersides keep the board and select the lower limit in either order",()=>{
  const face={poly:lot,cap:lot.map(p=>({...p,y:p.y+100})),bottom:lot.map(()=>2000),top:lot.map(()=>3000)};
  const floors=[[1900,3100,3100,1900],[3100,1900,1900,3100]].map(underside=>({ring:lot,datum:4000,underside}));
  for(const order of [floors,[...floors].reverse()]){
    const pieces=limitPlenum(face,0,30,order);
    near(areaOf(pieces.map(q=>q.poly)),12e6);
    near(unionArea(pieces.map(q=>q.poly)),12e6);
    for(const x of [650,3000,5350]) assert.ok(pieces.some(q=>q.poly.some(p=>Math.abs(p.x-x)<1e-6)));
    for(const part of pieces) for(const [i,p] of part.poly.entries()){
      const top=Math.max(2030,Math.min(1900+p.x/5,3100-p.x/5));
      near(part.top[i]!,top);
      near(part.cap![i]!.y,p.y+(top-2000)/10);
    }
  }
  assert.equal(limitPlenum(face,4000,30,floors)[0],face);
});

test("G04 the moving cell maps both triangles and rejects a missing or reversed host",()=>{
  const to=lot.map(p=>({x:100+p.x/2+p.y/5,y:p.y+10}));
  for(const p of [...lot,{x:3000,y:1000},{x:5000,y:300},{x:100,y:1900}]) {
    const r=mapRing(p,lot,to);
    near(r.x,100+p.x/2+p.y/5);
    near(r.y,p.y+10);
  }
  assert.throws(()=>mapRing({x:-20,y:0},lot,to),/outside/);
  assert.throws(()=>mapRing(lot[0]!,[...lot].reverse(),to),/Reversed/);
});

test("G05 mixed paths retain exact arc integrals, interior stations and reversed normals",()=>{
  const path=(text:string)=>{
    const m=parse(base+"path /c "+text+"\n"+perimeter);
    return spline(m,m.paths![0]!);
  };
  const chain=path("X1,Y1 1200,0 arc 3000,-1800 4800,0 X3,Y1");
  const a={x:173,y:0}, b={x:5631,y:0};
  const forward=spanOn(chain,a,b), reverse=spanOn(chain,b,a);
  near(forward.len,1200-173+1800*Math.PI+5631-4800);
  near(forward.extra,Math.PI*1800**2/2,1e-4);
  near(reverse.extra,-forward.extra,1e-4);
  const d=1200-173+900*Math.PI;
  const p=forward.byDistance(d), q=reverse.byDistance(reverse.len-d);
  near(p.x,3000); near(p.y,-1800); near(p.ny,1); near(q.ny,-1);
  assert.throws(()=>spanOn(chain,{x:173,y:10},b),/meet the grid endpoints/);
  assert.throws(()=>path("X1,Y1 X2,Y1 X1,Y1"),/doubles back/);
});

test("G06 reversed wall rows translate first and then rotate about unequal end offsets",()=>{
  const input=base+perimeter+`  line X3,Y1 X1,Y1 z:L1
  line X3,Y1+300 X1,Y1+300 z:L1+1500
  line X3,Y1+500 X1,Y1-100 z:R
`;
  function run(source:string) {
    const m=parse(source), b=m.boundaries.find(q=>q.stations)!;
    return wallPath(m,b,"/edge",lot[0]!,lot[1]!,0);
  }
  const r=run(input), rows=r.table([0,1500,6000])!;
  assert.deepEqual(r.knots,[1500]);
  near(r.point(1500,750,100).y,250);
  near(r.point(1500,2750).y,175);
  near(r.point(1500,4000).y,50);
  near(rows[2]!.normals[1]!.x,-1/Math.sqrt(101));
  near(rows[2]!.normals[1]!.y,10/Math.sqrt(101));
  assert.throws(()=>run(input.replace("z:R","z:L1+1500")),/increase/);
  assert.throws(()=>run(input.replace("X1,Y1-100","X1+10,Y1-100")),/normal to/);
  assert.throws(()=>run(input.replace("z:L1\n","z:L1+20\n")),/do not span/);
});

test("G07 level finishes override a sloping room locally on ordinary and fitted storeys",()=>{
  const source=base+"  floor X1,L1 X3,L1+300\n  area X2..X3 Y1..Y2 name:landing floor-z:L1+100\n"+perimeter;
  for(const f of both(source)) {
    const slabs=room(f).filter(q=>q.of==="slab" && (q.kind==="floor" || q.kind==="platform"));
    for(const [y,end] of [[1000,100],[3000,225]] as const) {
      const p={x:4500,y};
      const layers=slabs.filter(v=>pointIn(p,v.poly)).map(v=>
        [plane(v.poly,v.bottom).at(p),plane(v.poly,v.top).at(p)] as const).sort((a,b)=>a[0]-b[0]);
      let z=-200;
      for (const [low,high] of layers) { near(low,z); assert.ok(high>low); z=high; }
      near(z,end);
    }
    near(areaOf(cuts(f,"space")),24e6);
  }
});

test("G08 a flat span of a semi-outdoor ramp retains the 200 mm slab",()=>{
  const src=base+'  area X1..X3 Y1..Y2 name:pad floor-z:"X1,L1+400 X2,L1+400 X3,L1+100"\n'+
    perimeter.replace("edge:S","edge:S air:1");
  for(const f of both(src)) {
    const slabs=room(f).filter(q=>q.kind==="floor" && q.top.some(z=>z>0));
    near(areaOf(slabs.map(q=>q.poly)),12e6);
    assert.ok(!room(f).some(q=>q.kind==="ceiling" || q.of==="space"));
    for(const q of slabs) for(const [i,p] of q.poly.entries()) {
      near(q.top[i]!,400-Math.max(0,p.x-3000)/10);
      near(q.top[i]!-q.bottom[i]!,200);
    }
  }
});

test("G09 the plan includes the room at its floor and excludes the room at its ceiling",()=>{
  const src=base+"  area X2..X3 Y1..Y2 name:landing floor-z:L1+1200 ceiling-z:L1+2300\n"+perimeter;
  for(const [cut,area] of [[1199,18],[1200,24],[2299,24],[2300,18]] as const)
    for(const f of both(src,cut)) near(areaOf(cuts(f,"space")),area*1e6);
});

test("G10 a partial void clips the ceiling and interpolates both profiles on every new edge",()=>{
  const src=base.replace("R 4000","R 4000 h:2900")+"  floor X1,L1 X3,L1+300\n  ceiling Y1,L1+2600 Y3,L1+2400\n"+
    perimeter+"space /R/void void X1+1500..X2+1500 Y1..Y2 void:1\nboundary /L1/a /R/void type:void\nboundary /R/void /out\n";
  for(const f of both(src)) {
    const volumes=room(f).filter(b=>b.of==="space");
    const opening=(b:FormBody)=>b.top.every(v=>v===4000);
    near(areaOf(volumes.filter(opening).map(b=>b.poly)),6e6);
    near(areaOf(room(f).filter(q=>q.kind==="ceiling").map(q=>q.poly)),18e6);
    near(areaOf(room(f).filter(q=>q.kind==="floor").map(q=>q.poly)),24e6);
    for(const b of volumes) for(const [i,p] of b.poly.entries()) {
      near(b.bottom[i]!,p.x/20);
      near(b.top[i]!,opening(b)?4000:2600-p.y/20);
    }
    const section=sectionForm(f,{axis:"Y",at:700,look:"N"});
    const lengths=section.entities.filter(e=>e.kind==="ceiling" && e.class==="cut" && e.ref==="/L1/a")
      .map(e=>Math.max(...e.polygon.map(p=>p.u))-Math.min(...e.polygon.map(p=>p.u)));
    near(lengths.reduce((x,y)=>x+y,0),3000);
  }
});

test("G11 rail and return exchange priority without a gap, double cut or overhang above the rail",()=>{
  for(const t of [40,100]) {
    const source=base+perimeter.replaceAll("edge:","t:"+t+" edge:").replace("t:"+t+" edge:S","air:1 h:1100 t:60 edge:S");
    for (const path of ["",arc]) for(const cut of [100,1099.5,1100,1100.5,1500]) {
      const m=parse(source+far+path), f=deriveBase(m,{cut});
      const polys=cuts(f,"boundary"), expected=t*(4000+6000+4000)+(cut<1100 ? 60*6000 : 0);
      near(areaOf(polys),expected);
      near(unionArea(polys),expected);
      const audit:Audit={checks:{},errors:[],warnings:[]};
      auditGeometry(m,f,audit);
      assert.deepEqual(audit.errors,[]);
    }
    if(t===100) {
      const legacy=deriveBase(parse(source.replace("2.0.0","1.9")),{cut:1500});
      near(areaOf(cuts(legacy,"boundary")),1406000);
    }
  }
});

const outline="  outline X1-500,Y1-500 X3+500,Y1-500 X3+500,Y3+500 X1-500,Y3+500\n";
const shed="roof /r level:L1 type:shed eave-z:3000 high-z:3900 rise:+X t:200\n"+outline;
test("G12 the roof tests a window at its own jambs and accepts exact contact",()=>{
  const source=base+perimeter+"  top L1+3900\n  window w:1000 h:2300 sill:900 from-end:400\n"+shed;
  const m=parse(source);
  assert.deepEqual(checkDiagnostics(m),[]);
  const f=deriveBase(m);
  assert.equal(f.openings[0]!.z1,3200);
  const cut=sectionForm(f,{axis:"X",at:5010,look:"W"});
  assert.ok(cut.entities.some(q=>q.of==="opening" && q.class==="cut" && q.polygon.some(p=>p.z===3200)));
  const contact=source.replace("from-end:400","from-end:600").replace("high-z:3900","high-z:3700")
    .replace("h:2300","h:2390");
  assert.deepEqual(checkDiagnostics(parse(contact)),[]);
  for(const invalid of [source.replace("from-end:400","from-start:400"),contact.replace("h:2390","h:2391")])
    assert.ok(checkDiagnostics(parse(invalid)).some(d=>d.code==="GEO03" && d.message.includes("Opening intersects roof")));
});

test("G13 a wall ending within the roof slope has separate underside and upstand breakpoints",()=>{
  const m=parse(base+perimeter+"  top L1+3300\n"+shed);
  assert.deepEqual(checkDiagnostics(m),[]);
  const f=deriveBase(m);
  const ref=f.boundaries.find(b=>b.segment.edgeOfA==="S")!.ref;
  const cells=formBodies(f).filter(b=>b.ref===ref);
  for(const x of [175,1325,2000,3200,4200,5910]){
    const p={x,y:0}, surface=3000+(x+500)*900/7000;
    const expected=Math.min(3300,surface-200)+Math.max(0,3300-surface);
    const actual=cells.filter(q=>pointIn(p,q.poly)).reduce((n,q)=>
      n+plane(q.poly,q.top).at(p)-plane(q.poly,q.bottom).at(p),0);
    near(actual,expected);
    const intervals=sectionForm(f,{axis:"X",at:x,look:"W"}).entities.filter(e=>e.ref===ref && e.class==="cut");
    near(intervals.reduce((n,q)=>n+Math.max(...q.polygon.map(p=>p.z))-Math.min(...q.polygon.map(p=>p.z)),0),expected);
  }
  const roof=areaSchedule(f).roofs[0]!;
  near(roof.projectedAreaM2,35);
  near(roof.surfaceAreaM2!,35*Math.hypot(1,900/7000));
});

test("G14 stacked roofs can touch without losing either quantity or the lower wall termination",()=>{
  const lower="roof /low level:L1 type:flat eave-z:3400 t:200\n"+outline;
  const upper="roof /high level:L1 type:flat eave-z:3550 t:150\n"+outline;
  for(const roof of [lower+upper,upper+lower]){
    const model=parse(base+perimeter+roof);
    assert.deepEqual(checkDiagnostics(model),[]);
    const f=deriveBase(model);
    assert.deepEqual(areaSchedule(f).roofs.map(q=>q.modeledProjectionM2),[35,35]);
    assert.ok(formBodies(f).filter(b=>b.of==="boundary").every(b=>b.top.every(z=>z===3200)));
    assert.ok(checkDiagnostics(parse(base+perimeter+roof.replace("3550","3549"))).some(d=>d.message.includes("intersect in height")));
  }
  assert.throws(()=>parse(base+perimeter+shed.replace("t:200","t:200 cover:off")),/cover:partial/);
});

test("G15 a void without an upper height retains its rim and roof without an invented room",()=>{
  const src=base+perimeter+"space /R/void void X1+1500..X2+1500 Y1..Y2 void:1\n"+
    "boundary /L1/a /R/void type:void\nboundary /R/void /out\n";
  for(const f of both(src)) {
    const upper=formBodies(f).filter(q=>q.ref==="/R/void");
    assert.ok(upper.every(q=>q.kind==="roof" && q.bottom.every(z=>z===4000) && q.top.every(z=>z===4200)));
    near(areaOf(upper.map(q=>q.poly)),6e6);
    near(areaOf(f.plans[0]!.entities.filter(e=>e.of==="space" && e.class==="above").map(e=>e.polygon!)),6e6);
  }
});

test("G16 a partial cover and a changed upper arc remain distinct source edits",()=>{
  const before=parse(base+perimeter+shed);
  const source=base+perimeter+shed.replace("t:200","t:200 cover:partial");
  const after=parse(source);
  assert.deepEqual(semanticDiff(before,after).members?.roofs?.changed,[
    {path:"/r",fields:[{field:"partial",to:"true"}]},
  ]);
  const canonical=toCanonical(after);
  assert.equal(JSON.parse(canonical).roofs["/r"].partial,true);
  deriveBase(after);
  assert.equal(toCanonical(after),canonical);
  const old=parse(source.replace("2.0.0","1.9")).roofs![0]!;
  assert.equal(old.partial,undefined);
  assert.equal(old.attrs.cover,"partial");
  const wall=base+perimeter+"  line X1,Y1 X3,Y1 z:L1\n  line X1,Y1 arc X2,Y1-600 X3,Y1 z:R\n";
  const diff=semanticDiff(parse(wall),parse(wall.replace("Y1-600","Y1-700")));
  assert.deepEqual(diff.spaces.changed,[]);
  assert.deepEqual(diff.boundaries.changed.map(r=>r.fields.map(f=>f.field)),[["stations"]]);
});

function displaced(path: string, upper="X1,Y1-100 X3,Y1+500") {
  const m=parse(base+perimeter+"  line X1,Y1 "+path+" z:L1\n  line "+upper+" z:R\n");
  const b=m.boundaries.find(d=>d.stations)!;
  assert.ok(b.route && typeof b.route!=="string");
  const span=spanOn(spline(m,b.route),lot[0]!,lot[1]!);
  return { m, run:wallPath(m,b,"/edge",lot[0]!,lot[1]!,0,span) };
}

test("G17 unequal offsets keep both faces normal to the displaced arc and joined at both ends",()=>{
  for(const path of ["arc X2,Y1-600 X3,Y1","1200,0 arc 3000,-600 4800,0 X3,Y1"]){
    const {m,run}=displaced(path);
    for(const s of [0,1200,run.len/4,run.len-1200,run.len]) {
      // Use one-sided differences of the centre line, independently
      // of the offset code. At a corner each face meets both tangents.
      const q=run.point(s,4000), face=run.point(s,4000,50);
      for(const step of [-0.001,0.001]) {
        if(s+step<0 || s+step>run.len) continue;
        const p=run.point(s+step,4000);
        const x=(p.x-q.x)/step, y=(p.y-q.y)/step;
        near(((face.y-q.y)*x-(face.x-q.x)*y)/Math.hypot(x,y),50,1e-5);
      }
    }
    const f=deriveBase(m), all=formBodies(f);
    for(const z of [1000,3000,4000]){
      const vertices=(edge:string)=>{
        const ref=f.boundaries.find(b=>b.segment.edgeOfA===edge)!.ref;
        return all.filter(b=>b.ref===ref).flatMap(q=>bodyRingAt(q,z));
      };
      for(const end of ["W","E"]){
        const side=vertices(end);
        assert.equal(vertices("S").filter(p=>side.some(q=>Math.hypot(p.x-q.x,p.y-q.y)<1e-6)).length,2);
      }
    }
  }
});

test("G18 displacement cannot erase a tangent or turn a valid corner into a reversal",()=>{
  const vertical=displaced("X1,Y1+3000 X3,Y1+3000 X3,Y1","X1,Y1 X3,Y1-12000");
  assert.throws(()=>vertical.run.point(1000,4000,1),/singular tangent/);
  const corner=displaced("X2,Y3 X1,Y3+4000 X3,Y3+4000 X3,Y1","X1,Y1 X3,Y1-19200");
  assert.throws(()=>corner.run.point(5000,4000,1),/doubles back/);
});

const lined="roof /lid level:L1 type:flat t:200 eave-z:3400\n"+outline+"  lining 100 50\n";
const drop="  area X1..X3 Y2..Y3 name:drop ceiling-z:L1+2300\n";
const bend=`  line X1,Y1 X3,Y1 z:L1
  line X1,Y1-200 X3,Y1-200 z:L1+1500
  line X1,Y1+300 X3,Y1+300 z:R
`;

test("G19 a local ceiling crosses a partial roof edge and the wall continues beyond the eave",()=>{
  const partial=lined.replace("t:200","t:200 cover:partial").replaceAll("X3+500","X2");
  const m=parse(base+drop+perimeter+"  top L1+3700\n"+partial);
  assert.deepEqual(checkDiagnostics(m),[]);
  const f=deriveBase(m), ref=f.boundaries.find(b=>b.segment.edgeOfA==="S")!.ref;
  const wall=formBodies(f).filter(b=>b.ref===ref);
  for(const x of [2999,3001]) {
    const spans=wall.filter(b=>pointIn({x,y:0},b.poly,.01)).map(b=>[b.bottom[0],b.top[0]]).sort((a,b)=>a[0]!-b[0]!);
    assert.deepEqual(spans,x<3000 ? [[0,3200],[3400,3700]] : [[0,3700]]);
    for(const y of [1000,3000]) {
      const ceiling=room(f).filter(b=>b.kind==="ceiling" && pointIn({x,y},b.poly,.01));
      assert.equal(ceiling.length,1);
      const board=ceiling[0]!;
      assert.ok(board.top.every(z=>z===(x<3000 ? 3100 : 2700)));
      assert.ok(board.bottom.every(z=>z===(y>2000 ? 2300 : x<3000 ? 3050 : 2670)));
    }
  }
  const east="roof /east level:L1 type:flat t:200 eave-z:3400 cover:partial\n"+
    "  outline X2,Y1-500 X3+500,Y1-500 X3+500,Y3+500 X2,Y3+500\n";
  const unlined=parse(base+drop+perimeter+partial+east);
  assert.deepEqual(checkDiagnostics(unlined),[]);
  const boards=room(deriveBase(unlined)).filter(b=>b.kind==="ceiling" && b.bottom.every(z=>z===2300));
  for(const top of [2700,3100]) near(areaOf(boards.filter(b=>b.top.every(h=>h===top)).map(b=>b.poly)),6e6);
  const invalid=parse(base.replace("h:2700","h:3300")+drop.replace("2300","3051")+perimeter+lined);
  assert.ok(checkDiagnostics(invalid).some(d=>d.code==="GEO03" && d.message.includes("Drop crosses roof lining")));
});

test("G20 an upper wall bend controls the roof lining and an open edge at each plan cut",()=>{
  const m=parse(base+perimeter+bend+lined);
  assert.deepEqual(checkDiagnostics(m),[]);
  const board=room(deriveBase(m)).find(b=>b.kind==="ceiling")!;
  // The second slope moves 500 mm over 2500 mm of rise.
  near(bounds(board.poly).y1,-200+(3050-1500)/5);
  near(bounds(board.cap!).y1,-200+(3100-1500)/5);
  const open=parse(base+perimeter.replace("edge:S","edge:S type:open")+bend);
  assert.deepEqual(checkDiagnostics(open),[]);
  for(const [cut,y] of [[1200,-160],[1500,-200],[2500,0]] as const){
    const f=deriveBase(open,{cut}), ref=f.boundaries.find(b=>b.kind==="open")!.ref;
    const edge=f.plans[0]!.entities.find(e=>e.ref===ref && e.class==="cut")!;
    assert.deepEqual(edge.lines,[{x1:0,y1:y,x2:6000,y2:y}]);
    assert.ok(!formBodies(f).some(b=>b.ref===ref));
  }
});

test("G21 a dropped ceiling beside a void retains the board above the drop and the open rim",()=>{
  const source=base+drop+perimeter+"space /R/void void X1+1500..X2+1500 Y1..Y2 void:1\n"+
    "boundary /L1/a /R/void type:void\nboundary /R/void /out\n"+far+arc;
  const m=parse(source);
  assert.deepEqual(checkDiagnostics(m),[]);
  const boards=room(deriveBase(m)).filter(b=>b.kind==="ceiling");
  near(areaOf(boards.map(b=>b.poly)),18e6);
  near(areaOf(boards.filter(b=>b.bottom.every(h=>h===2300)).map(b=>b.poly)),12e6);
  assert.ok(boards.every(b=>b.top.every(z=>z===2700) && !pointIn({x:3000,y:1000},b.poly)));
});

test("G22 two rail heights divide the opposite wall into three ordered intervals",()=>{
  const src=base+perimeter.replace("edge:E","edge:E air:1 h:1100 t:60").replace("edge:W","edge:W air:1 h:800 t:60");
  const m=parse(src);
  assert.deepEqual(checkDiagnostics(m),[]);
  const f=deriveBase(m);
  for(const edge of ["N","S"]) {
    const panels=f.boundaries.find(b=>b.segment.edgeOfA===edge)!.material!.panels;
    assert.deepEqual(panels.map(p=>{
      const {x1,x2}=bounds(p.footprint);
      return [p.z0,p.z1,x1,x2];
    }),[[0,800,-30,6030],[800,1100,0,6030],[1100,4000,0,6000]]);
  }
});

test("G23 both curved T joins retain their tangent faces and the jambs beyond them",()=>{
  const source=base.replace("X1..X3","X1..X2")+`space /L1/b room X2..X3 Y1..Y3
boundary /L1/a /out edge:N t:150
  line X1,Y3 arc X1+1500,Y3+150 X2,Y3
boundary /L1/a /out edge:W
boundary /L1/b /out edge:N t:150
boundary /L1/b /out edge:E
boundary /L1/a /L1/b t:280
  line X2,Y1 arc X2-200,Y2 X2,Y3
  window w:1000 h:1000 sill:500 from-start:100
  window w:1000 h:1000 sill:500 from-end:100
boundary /L1/b /out edge:S t:150
boundary /L1/a /out edge:S t:150
  line X1,Y1 arc X1+1500,Y1-150 X2,Y1
`;
  // The 4000 mm chord and 200 mm sag give R = 10100 and
  // an inward unit tangent (-20, +/-99) / 101 at the two ends.
  const radius=10100, length=2*radius*Math.asin(2000/radius);
  for(const first of [77,100,350]) {
    const m=parse(source.replace("from-start:100","from-start:"+first));
    assert.deepEqual(checkDiagnostics(m),[]);
    const f=deriveBase(m);
    const path=f.storeys!.traces.find(t=>t.openings.length)!;
    near(path.len,length);
    assert.equal(path.openings.length,2);
    for(const [i,o] of path.openings.entries()) {
      const start=i===0 ? first : length-1100;
      near(o.from,start); near(o.to,start+1000);
      const frames=formBodies(f).filter(b=>b.ref===o.ref && b.kind==="frame" && b.bottom[0]!<=500 && b.top[0]!>=1500);
      for(const [s,p] of [[start,o.points[0]!],[start+1000,o.points.at(-1)!]] as const){
        const angle=(s-length/2)/radius;
        near(p.x,12900-radius*Math.cos(angle),1e-5);
        near(p.y,2000+radius*Math.sin(angle),1e-5);
        assert.ok(frames.some(({poly})=>{
          const [a,b]=s===start ? [poly[0]!,poly[3]!] : [poly[1]!,poly[2]!];
          return Math.hypot((a.x+b.x)/2-p.x,(a.y+b.y)/2-p.y)<1e-5;
        }));
      }
    }
    const walls=formBodies(f).filter(b=>b.of==="boundary");
    const partition=walls.filter(b=>b.ref===path.ref);
    for(const end of [0,4000]) for(const z of [250,1200,1800]) {
      const rings=walls.map(b=>bodyRingAt(b,z))
        .filter(r=>r.some(p=>Math.abs(p.x-3000)<400 && Math.abs(p.y-end)<400));
      near(areaOf(rings),unionArea(rings),1e-4);
      for(const dy of [0,30]) for(const side of [-1,1]) for(const d of [-.01,.01]) {
        // Probe 0.01 mm on each side of the 280 mm wall's two faces.
        const p={x:3000+(side*140*101-20*dy)/99+d,y:end+(end?-dy:dy)};
        assert.equal(rings.filter(r=>pointIn(p,r,1e-5)).length,1);
        assert.equal(partition.some(b=>pointIn(p,bodyRingAt(b,z),1e-5)),d*side<0);
      }
    }
  }
  for(const first of [50,76]) {
    const blocked=parse(source.replace("from-start:100","from-start:"+first));
    assert.ok(checkDiagnostics(blocked).some(d=>d.code==="GEO03" && d.message.includes("passes an opening")));
  }
});
