import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { formBodies, type FormBody } from "../src/core/bodies.js";
import { deriveBase, type FormBoundary } from "../src/core/derive.js";
import { checkDiagnostics } from "../src/core/diagnose.js";
import type { Pt } from "../src/core/model.js";
import { parse } from "../src/core/parse.js";
import { roofFit } from "../src/core/roof-fit.js";
import { joinWalls, fittedJoins } from "../src/core/wall-joins.js";
import { auditGeometry, type Audit } from "../src/geometry-audit.js";
import { areaOf, bounds } from "../src/core/poly.js";

const read = (name:string) => readFileSync("conformance/cases/"+name+"/main.muro","utf8");
const near = (x:number,y:number,eps=1e-6) => assert.ok(Math.abs(x-y)<eps,x+" differs from "+y);
const rectangle = (l:number,b:number,r:number,t:number) => [
  {x:l,y:b},{x:r,y:b},{x:r,y:t},{x:l,y:t},
];
const levels = (q:FormBody,z0:number,z1:number) => {
  assert.equal(q.poly.length,4);
  assert.deepEqual(q.cap,q.poly);
  assert.deepEqual(q.bottom,[z0,z0,z0,z0]);
  assert.deepEqual(q.top,[z1,z1,z1,z1]);
};
function form(source:string) {
  const m = parse(source);
  assert.deepEqual(checkDiagnostics(m).filter(d=>d.severity==="error"),[]);
  return deriveBase(m,{cut:1200});
}

const base = `muro 2.0.0
grid X 0 3000 6000
grid Y 0 2000 4000
level L1 0 h:2800 slab:200
level L2 4000 h:2800 slab:200
space /out outside:1
space /L1/a room X1..X3 Y1..Y3
`;
const walls = `boundary /L1/a /out edge:N
boundary /L1/a /out edge:E
boundary /L1/a /out edge:W
boundary /L1/a /out edge:S t:200
`;

test("G36 G37 A half roof cuts only the western returns and leaves the exposed half at the upper datum",()=>{
  const hall = read("contract-geometry-bicubic").split("roof /hall")[0]!;
  const f = form(hall+`roof /low level:L1 type:flat t:200 eave-z:R cover:partial
  outline X1,Y1 X2+500,Y1 X2+500,Y4 X1,Y4
  lining 100 30
`);
  // The centre lines run 200 to 2800, and the wall is 100 thick.
  const bands = formBodies(f).filter(p=>p.of==="boundary");
  assert.equal(bands.length,6);
  const extents = bands.map(b=>{
    assert.deepEqual([b.kind,b.ref,b.level],["wall","/L1/hall|/out@0","L1"]);
    const {x1,x2,y1,y2} = bounds(b.poly);
    levels(b,0,x2<=1500 ? 3200 : 3400);
    near(areaOf([b.poly]),(x2-x1)*(y2-y1));
    return [x1,y1,x2,y2];
  });
  const order = (a:number[],b:number[]) => a[0]!-b[0]! || a[1]!-b[1]!;
  assert.deepEqual(extents.sort(order),[
    [150,150,250,2850],
    [250,150,1500,250],[250,2750,1500,2850],
    [1500,150,2850,250],[1500,2750,2850,2850],
    [2750,250,2850,2750],
  ]);
});

test("G31 G33 Complete overhead coverage projects the outer rim once and preserves the following ceiling gap",()=>{
  const f = form(read("contract-geometry-bicubic"));
  assert.deepEqual(f.plans[0]!.entities.filter(e=>e.of==="roof"),[
    {of:"roof",ref:"/hall",class:"above",polygon:rectangle(0,0,3000,3000)},
  ]);
  const boards = formBodies(f).filter(b=>b.kind==="ceiling" && b.ref==="/L1/hall");
  near(areaOf(boards.map(b=>b.poly)),2600*2600,0.001);
  for (const board of boards) for (const [i,p] of board.poly.entries()) {
    const u=p.x/3000,v=p.y/3000;
    const top=3400+1200*u*(1-u)+600*v*(1-v)-180-100;
    near(board.top[i]!,top,1);
    near(board.bottom[i]!,board.top[i]!-30);
  }
});

test("G13 G28 G42 G56 The open stair side closes the ceiling gap and guards only the first flight",()=>{
  const source = base.replace("X1..X3","X1..X2")+`space /L1/s X2..X3 Y1..Y3 stair:N form:return entry:800 landing:800
space /L2/s X2..X3 Y1..Y3
stack s L1..L2 type:stair
boundary /L1/a /L1/s type:open
boundary /L1/a /out edge:N
  top L2
boundary /L1/a /out edge:W
boundary /L1/a /out edge:S
boundary /L1/s /out edge:N
boundary /L1/s /out edge:E
boundary /L1/s /out edge:S
boundary /L2/s /out
`;
  for (const fitted of [false,true]) {
    const f = form(fitted ? source : source.replace("  top L2\n",""));
    const bodies = formBodies(f);
    const rails = bodies.filter(p=>p.kind==="rail" && p.level==="L2");
    assert.equal(rails.length,1);
    const rail = rails[0]!;
    assert.deepEqual([rail.of,rail.ref],["run","/L1/s"]);
    levels(rail,4000,5100);
    assert.deepEqual(rail.poly,rectangle(3000,730,4500,800));
    assert.deepEqual(f.plans[1]!.entities.filter(e=>e.role==="rail"),[{
      of:"run",ref:"/L1/s",class:"below",role:"rail",lines:[{x1:3000,y1:765,x2:4500,y2:765}],
    }]);
    const arrival = bodies.filter(b=>b.kind==="floor" && b.ref==="/L2/s");
    near(areaOf(arrival.map(b=>b.poly)),3000*800);
    if (!fitted) {
      const slabs = f.slabs.map(s=>[s.space,s.kind,s.z0,s.z1]);
      assert.deepEqual(slabs,[
        ["/L1/a","floor",-200,0],["/L1/a","ceiling",2770,2800],["/L1/a","roof",3800,4000],
        ["/L1/s","floor",-200,0],["/L2/s","floor",3800,4000],
        ["/L2/s","ceiling",6770,6800],["/L2/s","roof",6800,7000],
      ]);
      continue;
    }
    const ends = bodies.filter(p=>p.kind==="ceiling" && p.bottom[0]===2800);
    assert.equal(ends.length,1);
    const end = ends[0]!;
    assert.deepEqual([end.of,end.ref,end.level],["slab","/L1/a","L1"]);
    levels(end,2800,3800);
    assert.deepEqual(bounds(end.poly),{x1:2982,x2:3018,y1:0,y2:4000});
    assert.deepEqual(f.plans[0]!.entities.filter(e=>e.of==="boundary" && e.lines),[{
      of:"boundary",ref:"/L1/a|/L1/s@0",class:"cut",lines:[{x1:3000,y1:0,x2:3000,y2:4000}],
    }]);
  }
});

test("G48 G49 G59 G61 The spiral rim has a continuous 70 wide guard from step 11 with no rail across the exit",()=>{
  const source = read("stair-spiral");
  const f = form(source);
  const rail = formBodies(f).filter(b=>b.kind==="rail" && b.level==="L2");
  const plan = f.plans[1]!.entities.filter(e=>e.role==="rail");
  const run = f.runs[0]!;
  assert.equal(run.parts[0]!.openFrom,11);
  const count = run.parts[0]!.stations!.filter(s=>s.d>=10*2250*Math.PI/24-1e-6).length;
  assert.equal(rail.length,2*(count-1)+1);
  assert.equal(plan.length,rail.length);
  for (const [i,b] of rail.entries()) {
    levels(b,4000,5100);
    assert.equal(b.of,"run");
    assert.equal(b.ref,"/L1/coil");
    const [a,p,c,q] = b.poly as [Pt,Pt,Pt,Pt];
    if (i>0) {
      assert.deepEqual(rail[i-1]!.poly[3],a);
      assert.deepEqual(rail[i-1]!.poly[2],p);
    }
    if (i!==count-1 && i!==count) near(Math.hypot(p.x-a.x,p.y-a.y),70);
    const row = plan[i]!;
    assert.deepEqual([row.of,row.ref,row.class],["run","/L1/coil","below"]);
    assert.deepEqual(row.lines,[{x1:(a.x+p.x)/2,y1:(a.y+p.y)/2,x2:(c.x+q.x)/2,y2:(c.y+q.y)/2}]);
  }
  const exit = [rail[0]!.poly[0]!,rail[0]!.poly[1]!,rail.at(-1)!.poly[3]!,rail.at(-1)!.poly[2]!];
  for (const [i,r] of [350,280,1450,1520].entries()) {
    near(exit[i]!.x,8000);
    near(exit[i]!.y,8000+r);
  }
  assert.deepEqual(checkDiagnostics(parse(source.replace(/width:[^ ]+/,"width:1660"))),[{
    code:"GEO03",line:7,severity:"error",message:"Folded stair opening guard at /L1/coil",
  }]);
});

test("G03 G05 G12 G16 G17 G29 The cubic wall retains its controls, profile, segment width and local ceiling area",()=>{
  const f = form(base.replace("grid X","name Studio\ngrid X") + `  floor X1,L1 X2,L1+300 X3,L1
  ceiling Y1,L1+2600 Y3,L1+2600
  area X2..X3 Y2..Y3 name:drop ceiling-z:L1+2300
path /front X1,Y1 cubic 2000,-800 4000,-800 X3,Y1
` + walls + `  line /front
  window w:1200 h:1200 sill:500 style:curtain-wall panels:2
  seg w:500 from-start:600
column 400 L1 at:X2,Y2 d:600
`);
  const st = f.storeys!, profile = f.profile!;
  assert.equal(st.name,"Studio");
  const spans = [[{x:0,y:0},{x:2000,y:-800},{x:4000,y:-800},{x:6000,y:0}]];
  assert.ok(st.curves.length===1);
  assert.deepEqual(st.curves[0]!.spans,spans);
  // Integrate sqrt(1+s²) for dy/dx increasing from -0.4 to +0.4.
  const length = 3000*(Math.hypot(1,0.4)+Math.asinh(0.4)/0.4);
  near(st.curves[0]!.length,length,0.0001);
  const trace = st.traces.find(t=>t.curve==="/front");
  assert.ok(trace);
  assert.deepEqual(trace.cubics,spans);
  const footprints = f.segs[0]!.footprint!;
  assert.equal(footprints.length%2,0);
  const primitive = (s:number) => s*Math.hypot(1,s)+Math.asinh(s);
  for (let i=0;i<footprints.length/2;i++) {
    const a=footprints[i]!, b=footprints[footprints.length-1-i]!;
    near(Math.hypot(b.x-a.x,b.y-a.y),200);
    const x=(a.x+b.x)/2,y=(a.y+b.y)/2,t=x/6000;
    near(y,-2400*t*(1-t));
    near((b.x-a.x)+(b.y-a.y)*(0.8*t-0.4),0);
    const station=3750*(primitive(0.8*t-0.4)-primitive(-0.4));
    if(i===0) near(station,600,0.0001);
    if(i===footprints.length/2-1) near(station,1100,0.0001);
  }
  assert.deepEqual(profile.walls.map(w=>w.ref),[0,1,2,3].map(i=>"/L1/a|/out@"+i));
  const ring = rectangle(3000,2000,6000,4000);
  const box = {x1:3000,y1:2000,x2:6000,y2:4000};
  assert.deepEqual(profile.areas,[{
    ...box,ring,name:"drop",floor:0,profile:undefined,ceiling:2300,ceilingProfile:undefined,
  }]);
  const room = st.rooms[0]!;
  assert.deepEqual(room.features,[{
    name:"drop",box,ring,ceiling:2300,ceilingProfile:undefined,z:0,floorSet:false,profile:undefined,
  }]);
  near(room.area,26.4);
  const cells = st.bodies.filter(b=>b.of==="space");
  const lower = cells.filter(b=>b.top.every(z=>z===2300));
  near(areaOf(lower.map(b=>b.poly)),6e6,0.001);
  for (const b of cells) {
    assert.equal(b.kind,"room");
    for(const [i,p] of b.poly.entries()) near(b.bottom[i]!,300-Math.abs(p.x-3000)/10);
    assert.ok(b.top.every(z=>z===2300) || b.top.every(z=>z===2600));
  }
  const columns=st.bodies.filter(b=>b.of==="column");
  assert.equal(columns.length,1);
  const c=columns[0]!;
  assert.deepEqual([c.kind,c.ref,c.level],["column","L1/X2/Y2","L1"]);
  levels(c,0,4000);
  assert.deepEqual(bounds(c.poly),{x1:2800,x2:3200,y1:1700,y2:2300});
});

test("G11 G16 G33 The displaced wall meets the lining plane and keeps the independent floor datum",()=>{
  const source = base+"  floor X1,L1+300 X3,L1+300\n" + walls + `  line X1,Y1 X3,Y1 z:L1
  line X1,Y1+800 X3,Y1+800 z:L2
`;
  const shed = `roof /r level:L1 type:shed rise:+Y t:200 eave-z:3000 high-z:4200
  outline X1-1000,Y1-1000 X3+1000,Y1-1000 X3+1000,Y3+1000 X1-1000,Y3+1000
  lining 100 30
`;
  for (const roof of ["",shed]) {
    const f = form(source+roof);
    const cells = formBodies(f).filter(b=>b.of==="space");
    assert.equal(cells.length,1);
    const b = cells[0]!;
    assert.deepEqual([b.ref,b.level,b.kind],["/L1/a","L1","room"]);
    assert.deepEqual(b.datumRing,rectangle(0,0,6000,4000));
    assert.deepEqual(b.poly,rectangle(0,60,6000,4000));
    assert.deepEqual(b.bottom,[300,300,300,300]);
    // The moving end satisfies y=z/5 and z=2870+y/5.
    const front = roof ? 2870/0.96 : 2770;
    const back = roof ? 3670 : 2770;
    assert.equal(b.cap!.length,4);
    for (const [i,p] of rectangle(0,front/5,6000,4000).entries()) {
      near(b.cap![i]!.x,p.x);
      near(b.cap![i]!.y,p.y);
      near(b.top[i]!,i<2 ? front : back);
    }
    near(f.storeys!.rooms[0]!.area,24,1e-8);
    near(f.spaces[0]!.areaM2!,24,1e-8);
  }
});

test("G26 G28 A full opening retains one void symbol on each plan up to the sloping wall head",()=>{
  const f = form(base+walls+`  line X1,Y1 X3,Y1 z:L1
  line X1,Y1+800 X3,Y1+800 z:L2
space /L2/v void X1..X3 Y1..Y3 void:1
boundary /L1/a /L2/v type:void
boundary /L2/v /out
`);
  for (const [i,plan] of f.plans.entries()) {
    assert.deepEqual(plan.entities.filter(e=>e.of==="space" && (e.class==="above" || e.ref==="/L2/v")),[{
      of:"space",ref:"/L2/v",class:i===0 ? "above" : "cut",polygon:rectangle(0,0,6000,4000),
    }]);
  }
  const bodies = formBodies(f);
  assert.ok(!bodies.some(b=>b.kind==="ceiling" && b.level==="L1"));
  const room = bodies.find(b=>b.of==="space" && b.level==="L1")!;
  assert.deepEqual(room.cap,rectangle(0,800,6000,4000));
  assert.deepEqual(room.top,[4000,4000,4000,4000]);
});

test("G34 Trimming 100 from the west eave leaves a continuous rectangular rim",()=>{
  const hall = read("contract-geometry-bicubic").split("roof /hall")[0]!;
  const f = form(hall+`path /rim X1,Y1 X1,Y4
roof /low level:L1 type:flat t:200 eave-z:R
  outline X1,Y1 X4,Y1 X4,Y4 X1,Y4
  trim W /rim 100
`);
  assert.deepEqual(f.storeys!.eaves,rectangle(100,0,3000,3000));
  assert.deepEqual(f.storeys!.ridges,[]);
});

function audit(source:string,change:(f:ReturnType<typeof form>)=>void = ()=>{}) {
  const m = parse(source);
  const f = deriveBase(m,{cut:1200});
  change(f);
  const report:Audit = {errors:[],warnings:[],checks:{}};
  auditGeometry(m,f,report);
  return report.errors;
}

test("G21 G36 K41 The geometry audit identifies missing roofs and reports each bad slab kind or colliding pair once",()=>{
  const hall = read("contract-geometry-bicubic").split("roof /hall")[0]!;
  const partial = hall+`roof /low level:L1 type:flat t:200 eave-z:R cover:partial
  outline X1,Y1 X2+500,Y1 X2+500,Y4 X1,Y4
  lining 100 30
`;
  assert.deepEqual(audit(partial),[]);
  assert.deepEqual(audit(partial,f=>{ f.roofs=[]; }),[
    "Roof count mismatch","Missing roof /low","Slab elevation mismatch /L1/hall ceiling",
  ]);
  const closed=base+walls+"  top L2\n";
  assert.deepEqual(audit(closed),[]);
  // A closed room cannot have a return extending to the next slab.
  const errors=audit(closed,f=>{
    const board=formBodies(f).find(b=>b.kind==="ceiling")!;
    for(let j=0;j<3;j++) f.storeys!.bodies.push({...structuredClone(board),
      bottom:[2800,2800,2800,2800],top:[3800,3800,3800,3800]});
  });
  assert.deepEqual(errors,[
    "Ceiling coverage mismatch /L1/a","Room ceiling mismatch /L1/a","Slab elevation mismatch /L1/a ceiling",
    "Material intersection at z=3300 mm between slab /L1/a ceiling and slab /L1/a ceiling",
  ]);
});

test("G11 K41 Two moving material edges overlap only between the quadratic roots at heights 6000 and 9000",()=>{
  const errors=audit(base+walls+"  top L2\n",f=>{
    // At height 5000 + 10000t, the moving lower edge intersects x = 0
    // at y = 150(t−0.1)(t−0.4). The fixed rectangle ends at y = 0.
    const edge=(t:number)=>{
      const y=150*(0.04-0.5*t),x=-10*t;
      return [{x,y},{x:x+10,y:y+150*t},{x:x+10,y:y+150*t+100},{x,y:y+100}];
    };
    const insert=(ref:string,poly:Pt[],cap=poly)=>f.storeys!.bodies.push({
      of:"boundary",level:"L1",kind:"wall",ref,poly,cap,bottom:poly.map(()=>5000),top:poly.map(()=>15000),
    });
    insert("/fixed",rectangle(0,-50,10,0));
    insert("/moving",edge(0),edge(1));
  });
  assert.deepEqual(errors.filter(s=>s.startsWith("Material intersection")),[
    "Material intersection at z=7500 mm between boundary /fixed wall and boundary /moving wall",
  ]);
});

test("G49 G54 K41 The stair audit distinguishes a clear spiral opening and a tread raised by one",()=>{
  const spiral=read("stair-spiral");
  assert.deepEqual(audit(spiral),[]);
  // Block only the half beyond the diagonal joining vertices 0 and 2.
  const blocked=audit(spiral,f=>{
    const p=f.runs[0]!.parts[0]!;
    const cell=p.cells![p.stations!.findIndex(s=>s.d>=10*2250*Math.PI/24-1e-6)]!;
    const poly=[cell[0]!,cell[2]!,cell[3]!];
    f.slabs.push({kind:"floor",space:"/L2/coil",level:"L2",outline:poly,z0:3780,z1:4000});
  });
  assert.deepEqual(blocked.filter(e=>e.startsWith("Floor blocks")),["Floor blocks stair opening /L1/coil"]);
  const source=read("stair-path").replace("boundary /L1..L2/s /out",
    "boundary /L1/s /out edge:N\n  top L2\nboundary /L1/s /out edge:E\nboundary /L1/s /out edge:S\nboundary /L1/s /out edge:W\nboundary /L2/s /out");
  assert.deepEqual(audit(source),[]);
  const errors=audit(source,f=>{
    const step=formBodies(f).find(b=>b.kind==="stair")!;
    step.top=step.top.map(z=>z+1);
  });
  assert.deepEqual(errors,["Stair tread elevation or area mismatch /L1/s"]);
});

test("G07 G11 G37 A failed perimeter stays diagnosable and a named wall head resolves to the selected path",()=>{
  const invalid=base+walls+"  line X1,Y1 X2,Y3+6000 X3,Y1 z:L1\n  line X1,Y1 X3,Y1-12000 z:L2\n";
  assert.doesNotThrow(()=>parse(invalid));
  assert.equal(parse(invalid).curveIssue?.raw,"Curve integration disagrees with the perimeter");
  const source=base+"path /other X1,Y1 X3,Y1\npath /head X1,Y1 cubic 2000,-800 4000,-800 X3,Y1\n"+
    walls+"  line X1,Y1 X3,Y1 z:L1\n  line /head z:L2\n";
  const f=form(source);
  const rows=f.storeys!.traces.find(t=>t.rows)?.rows;
  assert.ok(rows);
  assert.equal(rows.length,2);
  near(Math.min(...rows[1]!.line.map(p=>p.y)),-600);
  const cut=base+walls+`  top L1+3300
roof /lid level:L1 type:shed eave-z:3000 high-z:3900 rise:+Y t:200
  outline X1-500,Y1-500 X3+500,Y1-500 X3+500,Y3+500 X1-500,Y3+500
`;
  assert.doesNotThrow(()=>form(cut));
  const shed=form(cut);
  const east=shed.boundaries.find(b=>b.segment.edgeOfA==="E")!;
  const parts=formBodies(shed).filter(b=>b.ref===east.ref);
  assert.equal(parts.length,3);
  for (const p of parts) assert.deepEqual(p.cap,p.poly);
});

test("G11 G37 A point just inside the projected chord keeps its interior barycentric coordinates",()=>{
  const source=base+walls+`roof /low level:L1 type:flat t:200 eave-z:3200
  outline X1-500,Y1-500 X3+500,Y1-500 X3+500,Y3+500 X1-500,Y3+500
`;
  const m=parse(source), f=form(source);
  // At z = 3000 the lower edge runs from (500,500) to (4500,900).
  // Choose a perpendicular distance just above the 1e-6 edge tolerance.
  const y=750+Math.hypot(1,0.1)*1.0001e-6;
  const panel=rectangle(3000,y,4300,2000);
  const roof={...f.roofs![0]!,faces:[{vertices:panel.map(p=>({...p,z:3200}))}],
    projectedAreaM2:1300*(2000-y)/1e6};
  const pieces=roofFit(roof,m.roofs![0]!,"L1").wall("/edge",1000,5000,rectangle(500,500,4500,2500),
    [{x:500,y:500},{x:4500,y:1300},{x:4500,y:2100},{x:500,y:2500}]);
  assert.equal(pieces.length,1);
  const b=pieces[0]!;
  const i=b.cap!.findIndex(p=>Math.abs(p.x-3000)<1e-9 && Math.abs(p.y-y)<1e-9);
  assert.ok(i>=0);
  near(b.poly[i]!.x,3000,1e-9);
  // The triangle's eastern edge spans 1400 at the cap, 2000 at its base.
  near(b.poly[i]!.y,500+(y-750)*2000/1400,1e-9);
  // A stationary wall has the same footprint at both heights, even at a
  // roof corner within the chord tolerance.
  const edgeY=750+0.9e-6;
  const wall=[{x:500,y:500},{x:4500,y:900},{x:4500,y:2500},{x:500,y:2500}];
  const fixed=roofFit({...roof,faces:[{vertices:rectangle(3000,edgeY,4300,2000).map(p=>({...p,z:3200}))}],
    projectedAreaM2:1300*(2000-edgeY)/1e6},m.roofs![0]!,"L1").wall("/fixed",1000,5000,wall,wall);
  assert.equal(fixed.length,1);
  const j=fixed[0]!.cap!.findIndex(p=>Math.abs(p.x-3000)<1e-9 && Math.abs(p.y-edgeY)<1e-9);
  assert.ok(j>=0);
  near(fixed[0]!.poly[j]!.x,3000,1e-9);
  near(fixed[0]!.poly[j]!.y,edgeY,1e-9);
});

test("G31 G32 G35 A quadratic roof meets the requested sampling tolerance and excludes a square opening",()=>{
  const source=read("contract-geometry-bicubic").replace("  lining",
    "  tolerance 5\n  hole X2,Y2 X3,Y2 X3,Y3 X2,Y3\n  lining");
  const r=form(source).roofs![0]!;
  assert.deepEqual(r.holes,[rectangle(1000,1000,2000,2000)]);
  near(r.projectedAreaM2,8);
  // |d²z/du²| = 2400 and |d²z/dv²| = 1200. Six divisions give
  // an error bound of 12.5. Twelve divisions reduce it to 3.125.
  assert.equal(r.sampling?.tolerance,5);
  assert.equal(r.sampling.divisions,12);
  near(r.sampling.bound,3.125,1e-9);
});

test("G38 The folded roof projects to a square from minus 1000 to 8000 on both axes",()=>{
  const r=form(read("folded-surface")).roofs![0]!;
  const {x1,x2,y1,y2}=bounds(r.outline.flat());
  near(x1,-1000); near(y1,-1000); near(x2,8000); near(y2,8000);
  near(areaOf(r.outline),81e6,0.01);
});

test("G33 G34 A trimmed gable keeps the western and eastern pitches and their respective projected areas",()=>{
  const hall=read("contract-geometry-bicubic").split("roof /hall")[0]!;
  const r=form(hall+`path /rim X1,Y1 X1,Y4
roof /low level:L1 type:gable ridge-axis:Y t:200 eave-z:3400 high-z:3900
  outline X1,Y1 X4,Y1 X4,Y4 X1,Y4
  trim W /rim 100
`).roofs![0]!;
  near(r.projectedAreaM2,8.7);
  near(r.modeledProjectionM2,8.7);
  near(r.surfaceAreaM2!,8.7*Math.hypot(1,1/3));
  for(const [facet,left,right] of [[0,100,1500],[1,1500,3000]] as const) {
    const faces=r.faces.filter(f=>f.facet===facet);
    near(areaOf(faces.map(f=>f.vertices)),3000*(right-left),0.001);
    for(const {x,z} of faces.flatMap(f=>f.vertices)) {
      assert.ok(x>=left && x<=right);
      near(z,3900-Math.abs(1500-x)/3);
    }
  }
});

// Give the join operation panels with independent axes, ends and heights.
// The footprint starts empty so the check can also detect an unwanted cut.
function wall(ref:string,x1:number,y1:number,x2:number,y2:number,t:number,z0=0,z1=4000):FormBoundary {
  return {ref,boundary:0,a:"/L1/a",b:"/out",kind:"wall",air:false,derived:false,level:"L1",
    segment:{x1,y1,x2,y2,horizontal:y1===y2},
    material:{t,z0,z1,panels:[{x1,y1,x2,y2,z0,z1,footprint:[]}]}};
}
const panel=(b:FormBoundary)=>b.material!.panels[0]!;

test("G13 K56 A one millimetre difference in thickness decides both corners independent of declaration order",()=>{
  const source=base+walls.replaceAll("/out edge:","/out t:199 edge:").replace("t:199 edge:S","edge:S");
  for (const text of [source,base+source.slice(base.length).trim().split("\n").reverse().join("\n")+"\n"]) {
    const edges=form(text).boundaries;
    const footprint=(edge:string)=>bounds(panel(edges.find(b=>b.segment.edgeOfA===edge)!).footprint);
    assert.deepEqual(footprint("S"),{x1:-99.5,x2:6099.5,y1:-100,y2:100});
    assert.deepEqual(footprint("W"),{x1:-99.5,x2:99.5,y1:100,y2:4099.5});
    assert.deepEqual(footprint("E"),{x1:5900.5,x2:6099.5,y1:100,y2:3900.5});
  }
});

test("G13 K56 Joined panels retain the endpoint tolerance and the full height of each cut",()=>{
  for (const [bottom,top,kept] of [[1,4000,100],[0,3999,100],[2,4000,0],[0,3998,0]] as const) {
    const beam=wall("main",0,0,4000,0,200,bottom,top);
    const leg=wall("leg",0,0,0,3000,100);
    joinWalls([beam,leg]);
    near(bounds(panel(leg).footprint).y1,kept);
  }
  for(const delta of [0,1]) {
    const beam=wall("main",0,0,4000,0,200);
    const leg=wall("near",0,0,0,3000,100);
    const other=wall("far",4000,0,4000,3000,100);
    Object.assign(panel(beam),{x1:delta,y1:delta,x2:4000+delta,y2:delta});
    joinWalls([leg,beam,other]);
    assert.deepEqual(bounds(panel(beam).footprint),{x1:delta-50,x2:delta+4050,y1:delta-100,y2:delta+100});
  }
  // Opposite thinner legs start together and end at different heights.
  // The through extension is identical in both lower bands.
  const beam=wall("main",0,0,4000,0,200);
  joinWalls([beam,wall("north",0,0,0,1000,100,0,1000),wall("south",0,0,0,-1000,100,0,3000)],true);
  assert.deepEqual(beam.material!.panels.map(p=>[p.z0,p.z1,bounds(p.footprint).x1]),[
    [0,3000,-50],[3000,4000,0],
  ]);
});

test("K56 A continuous wall cuts the leg at its face and a wall ending before the leg leaves it untouched",()=>{
  for (const swap of [true,false]) {
    const make=(ref:string,x:number,y:number,r:number,s:number,t:number)=>
      swap ? wall(ref,y,x,s,r,t) : wall(ref,x,y,r,s,t);
    const main=make("main",0,0,5000,0,100);
    const leg=make("leg",2000,0,2000,1000,300);
    joinWalls([main,leg]);
    assert.equal(panel(leg).footprint.length,4);
    const box=bounds(panel(leg).footprint);
    near(swap ? box.x1 : box.y1,50);
    // Outside the endpoint tolerance in X and just within the 0.5
    // perpendicular tolerance. The station is beyond the actual end.
    const u=Math.sqrt(15)/4,v=0.25;
    const x=1000*u+0.96*u+0.49*v, y=1000*v+0.96*v-0.49*u;
    const short=make("short",0,0,1000*u,1000*v,100);
    const free=make("free",x,y,x-1000*v,y+1000*u,300);
    joinWalls([short,free]);
    assert.deepEqual(panel(free).footprint,[]);
  }
});

test("G13 K56 Equal widths use the earlier centre line even when the end coordinates differ by one",()=>{
  const upright=wall("upright",0,0,0,4000,100);
  const oblique=wall("oblique",0,0,1,-4000,100);
  joinWalls([oblique,upright]);
  // The boundary between them is the east face of the vertical wall.
  near(bounds(panel(oblique).footprint).x1,50);
});

test("G10 G14 G15 A 62 wide slot has two 30 jambs and a two millimetre pane following the inclined wall",()=>{
  const f=form(base+walls+`  line X1,Y1 X3,Y1 z:L1
  line X1,Y1+800 X3,Y1+800 z:L2
  window w:62 h:900 sill:500
`);
  const parts=formBodies(f).filter(b=>b.of==="opening");
  assert.equal(parts.filter(b=>b.kind==="frame").length,4);
  const glass=parts.filter(b=>b.kind==="window");
  assert.equal(glass.length,1);
  assert.deepEqual(glass[0]!.poly,rectangle(2999,94,3001,126));
  assert.deepEqual(glass[0]!.cap,rectangle(2999,254,3001,286));
  assert.deepEqual(glass[0]!.bottom,[550,550,550,550]);
  assert.deepEqual(glass[0]!.top,[1350,1350,1350,1350]);
});

test("G10 G37 The wall below a window remains intact when its head crosses a pitched roof",()=>{
  const f=form(base+walls+`  top L1+3300
  window w:1000 h:1200 sill:700
roof /r level:L1 type:shed eave-z:3000 high-z:3900 rise:+X t:200
  outline X1-500,Y1-500 X3+500,Y1-500 X3+500,Y3+500 X1-500,Y3+500
`);
  const ref=f.boundaries.find(b=>b.segment.edgeOfA==="S")!.ref;
  const sill=formBodies(f).filter(b=>b.ref===ref && b.top.every(z=>z===700));
  near(areaOf(sill.map(b=>b.poly)),200000);
  assert.deepEqual(bounds(sill.flatMap(b=>b.poly)),{x1:2500,x2:3500,y1:-100,y2:100});
  for(const b of sill) levels(b,0,700);
});

test("G10 G26 A full rectangular void above an outward bow exposes the underside only over the bow",()=>{
  const f=form(base+walls+`  line X1,Y1 cubic 2000,-800 4000,-800 X3,Y1
space /L2/v void X1..X3 Y1..Y3 void:1
boundary /L1/a /L2/v type:void
boundary /L2/v /out
`);
  const parts=formBodies(f).filter(b=>b.ref==="/L1/a");
  assert.ok(parts.every(b=>b.kind!=="ceiling"));
  const cells=parts.filter(b=>b.of==="space");
  for(const [top,expected] of [[3800,2.4e6],[4000,24e6]] as const) {
    const faces=cells.filter(b=>b.top.every(z=>z===top)).map(b=>b.poly);
    near(areaOf(faces),expected,top===3800 ? 1000 : 0.001);
    if(top===3800) assert.ok(faces.flat().every(p=>p.y<=1e-7));
  }
});

test("G10 G13 G28 Two ceiling returns around a double height corner share the 18 by 18 intersection once",()=>{
  const f=form(base.replace("X1..X3 Y1..Y3","X1..X2 Y1..Y3 + X2..X3 Y1..Y2")+`space /L1/b room X2..X3 Y2..Y3
space /L2/v void X2..X3 Y2..Y3 void:1
boundary /L1/a /L1/b type:open
boundary /L1/b /L2/v type:void
boundary /L2/v /out
boundary /L1/a /out
boundary /L1/b /out edge:N
  top L2
boundary /L1/b /out edge:E
`);
  const returns=formBodies(f).filter(b=>b.kind==="ceiling" && b.bottom[0]===2800);
  near(areaOf(returns.map(b=>b.poly)),36*(2000+3000)-18*18);
  for(const b of returns) {
    assert.equal(b.ref,"/L1/a");
    levels(b,2800,3800);
  }
});

test("G10 G11 G17 The drop boundary divides the room at x = 3000 and follows the inclined wall",()=>{
  const f=form(base+"  area X1..X2 Y1..Y3 name:drop ceiling-z:L1+2300\n"+walls+`  line X1,Y1 X3,Y1 z:L1
  line X1,Y1+800 X3,Y1+800 z:L2
`);
  assert.deepEqual(f.spaces[0]!.outline,[rectangle(0,0,3000,4000),rectangle(3000,0,6000,4000)]);
  const cells=formBodies(f).filter(b=>b.of==="space");
  assert.equal(cells.length,2);
  for(const [i,b] of cells.entries()) {
    const z=i===0 ? 2300 : 2770;
    assert.deepEqual(b.top,[z,z,z,z]);
    near(bounds(b.cap!).y1,z/5);
  }
});

test("G10 G11 G16 A halfway station on a triangular wall carries half the end displacement",()=>{
  const f=form(base.replace("X1..X3 Y1..Y3","cell:X1,Y1;X3,Y1;X2,Y3")+`  floor X1,L1 X1+1500,L1+100 X3,L1+100
boundary /L1/a /out edge:S
  line X1,Y1 X3,Y1 z:L1
  line X1,Y1+800 X3,Y1+800 z:L2
boundary /L1/a /out edge:E
boundary /L1/a /out edge:W
`);
  near(f.storeys!.rooms[0]!.area,12,1e-8);
  const corner=formBodies(f).find(b=>b.of==="space" && b.poly.some(p=>p.x===0))!;
  assert.deepEqual(corner.datumRing,[{x:0,y:0},{x:1500,y:0},{x:1500,y:2000}]);
  assert.deepEqual(corner.poly,[{x:0,y:0},{x:1500,y:20},{x:1500,y:2010}]);
  assert.deepEqual(corner.cap,[{x:0,y:554},{x:1500,y:554},{x:1500,y:2277}]);
});

test("G10 G17 A drop loses plenum only where the floor of the upper storey is lowered",()=>{
  const f=form(base+`  area X1..X2 Y1..Y2 name:step floor-z:L1-150
  area X1..X2 Y1..Y2 name:drop ceiling-z:L1+2000
`+walls+`  top L2
space /L2/t room X1..X3 Y1..Y3
  area cell:X1,Y1;X2,Y1;X2,Y2 name:step floor-z:L2-1200
boundary /L2/t /out
`);
  const panels=formBodies(f).filter(b=>b.kind==="ceiling" && b.bottom.every(z=>z===2000));
  for(const h of [2600,2800]) near(areaOf(panels.filter(b=>b.top.every(z=>z===h)).map(b=>b.poly)),3e6);
});

test("K56 The fitted return stops at the end of its 1100 high neighbour",()=>{
  const main=wall("main",0,0,6000,0,200,0,1100);
  const leg=wall("leg",0,0,0,4000,100);
  const fit=fittedJoins([main,leg].map(b=>{
    const len=b===main ? 6000 : 4000;
    return {b,len,curved:false,moving:false,toRoof:false,maxZ:b.material!.z1,knots:[],z:0,
      distances:[0,len],holes:[],point:(d:number,_z:number,offset=0)=>b===main ? {x:d,y:offset} : {x:-offset,y:d}};
  }));
  const join=fit(leg);
  assert.deepEqual(join.levels,[0,1100]);
  for(const side of [-1,1]) {
    assert.deepEqual(join.vertex(0,1100,side,0),{x:-50*side,y:100});
    assert.deepEqual(join.vertex(0,1100,side,1100),{x:-50*side,y:0});
  }
});

test("K56 The final Y coordinate resolves a tie between a horizontal wall and a diagonal wall",()=>{
  for(const reverse of [true,false]) {
    const flat=wall("flat",0,0,4000,0,100);
    const slope=wall("slope",0,0,4000,3000,100);
    joinWalls(reverse ? [slope,flat] : [flat,slope]);
    near(bounds(panel(slope).footprint).y1,50);
    near(bounds(panel(flat).footprint).y1,-50);
  }
});
