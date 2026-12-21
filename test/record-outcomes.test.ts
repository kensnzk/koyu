import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { derive } from "../src/core/derive.js";
import { checkDiagnostics } from "../src/core/diagnose.js";
import { semanticDiff } from "../src/core/diff.js";
import { toCanonical } from "../src/core/model.js";
import { parseFiles } from "../src/core/parse.js";
import { landingRail, stairPlan } from "../src/core/stairs.js";

const source = readFileSync("conformance/cases/contract-detail-stair/main.muro", "utf8");
const read = (text: string) => parseFiles({ "main.muro": text }, "main.muro");
const stair = () => derive(read(source)).runs[0]!;
const point = (x: number, y: number) => ({ x, y });
const line = (x1: number, y1: number, x2: number, y2: number) => ({ x1, y1, x2, y2 });
const steps = (n: number) => Array.from({ length: n }, (_,i) => i);

// The input uses exact multiples of 300. Path interpolation can leave a
// few billionths of a millimetre of error at an intermediate station.
function coordinates(value: unknown): unknown {
  if (typeof value === "number") {
    assert.ok(Number.isFinite(value), "Expected a finite coordinate");
    const rounded = Math.round(value * 1e7) / 1e7;
    return rounded === 0 ? 0 : rounded;
  }
  if (Array.isArray(value)) return value.map(coordinates);
  if (value && typeof value === "object")
    return Object.fromEntries(Object.entries(value).map(([k,v]) => [k,coordinates(v)]));
  return value;
}

test("G43 G44 a north flight turns east at 1670 and retains the two distinct slopes", () => {
  const model = read(source);
  assert.deepEqual(checkDiagnostics(model), []);
  const r = derive(model).runs[0]!;
  assert.deepEqual([r.path,r.level,r.upper,r.device,r.form,r.up,r.turn,r.entry,r.lanes],
    ["/L1/s","L1","L2","stair","path","N","R",0,1]);
  assert.deepEqual(coordinates([r.z0,r.z1,r.rise,r.going,r.length,r.width,r.risers,r.riser,r.tread]),
    [0,3400,3400,5400,5400,1200,20,173,300]);
  assert.ok(Math.abs(r.slope - 1730/2700) < 1e-12);
  assert.deepEqual(coordinates(r.parts.map(p => [p.name,p.kind,p.t0,p.t1,p.s0,p.s1,p.z0,p.z1,p.reversed])), [
    ["F","flight",0,2700,0,1200,0,1670,false],
    ["M","landing",0,1200,0,1200,1670,1670,false],
    ["G","flight",0,2700,0,1200,1670,3400,false],
  ]);
  const landing = [point(600,3700),point(1800,3700),point(1800,4900),point(600,4900)];
  assert.deepEqual(r.parts[1]!.outline, landing);
  const pad = r.solids.filter(p => p.component === "stair" && p.part === "M");
  assert.deepEqual(pad.map(p => [p.outline,p.bottom,p.top]), [[landing,Array(4).fill(1470),Array(4).fill(1670)]]);
  for (const [k,id,base,rise] of [[0,"F",0,167],[2,"G",1670,173]] as const) {
    const flight = r.parts[k]!;
    const edges = steps(10).map(i => {
      const d = 300*i;
      return id === "F"
        ? { d, left: point(600,1000+d), right: point(1800,1000+d) }
        : { d, left: point(1800+d,4900), right: point(1800+d,3700) };
    });
    assert.deepEqual(coordinates(flight.stations), edges);
    assert.deepEqual(coordinates(flight.outline), [...edges.map(p => p.left), ...edges.map(p => p.right).reverse()]);
    const treads = r.solids.filter(p => p.component === "stair" && p.part === id);
    assert.deepEqual(coordinates(treads.map(t => [t.step,t.z0,t.z1,t.outline])), steps(9).map(i => [
      i+1, base+i*rise-200, base+(i+1)*rise,
      [edges[i]!.left, edges[i]!.right, edges[i+1]!.right, edges[i+1]!.left],
    ]));
  }
});

test("G43 G48 ascent stops at the fifth riser while descent follows each reversed flight", () => {
  // With 167 rises, the 700 cut sees 4 complete treads.
  const r = stair(), up = stairPlan(r,"up",700);
  assert.deepEqual([up.path,up.device,up.dir,up.anchor], ["/L1/s","stair","up",point(1200,1000)]);
  const north = (i: number) => 1000+i*300, east = (i: number) => 1800+i*300;
  assert.deepEqual(coordinates(up.breaks), [line(600,2200,1800,2200)]);
  assert.deepEqual(coordinates(up.treads), steps(4).map(i => line(600,north(i),1800,north(i))));
  assert.deepEqual(coordinates(up.arrows), [{
    ...line(1200,1000,1200,2200), up: true, trace: steps(4).map(i => line(1200,north(i),1200,north(i+1))),
  }]);
  const down = stairPlan(r,"down",700);
  assert.deepEqual([down.path,down.device,down.dir,down.anchor], ["/L1/s","stair","down",undefined]);
  assert.deepEqual(coordinates(down.arrows), [
    { ...line(1200,3700,1200,1000), up: false, trace: steps(9).map(i => line(1200,north(9-i),1200,north(8-i))) },
    { ...line(4500,4300,1800,4300), up: false, trace: steps(9).map(i => line(east(9-i),4300,east(8-i),4300)) },
  ]);
  // The upper run is shifted east by 200. The incoming centreline is
  // still inside each complete tread, west of the cell diagonal.
  const upper = source.replaceAll("X1+1200","X1+1400").replaceAll("X1+600","X1+800")
    .replaceAll("X1+1800","X1+2000").replaceAll("X1+4500","X1+4700");
  const covered = stairPlan(r,"down",700,derive(read(upper)).runs[0]!);
  assert.deepEqual(coordinates(covered.arrows[0]), {
    ...line(1200,3700,1200,2200), up: false, trace: steps(5).map(i => line(1200,north(9-i),1200,north(8-i))),
  });
});

test("G44 D27 S33 the two rail offsets and four landing posts follow the exposed landing edges", () => {
  const f = derive(read(source)), r = f.runs[0]!, m = r.parts[1]!;
  const plan = f.plans.find(q => q.level === "L1")!;
  assert.equal(plan.cutZ, 1200);
  // 7 × 167 = 1169 is below the cut. The eighth tread is at 1336.
  assert.deepEqual(coordinates(plan.entities.filter(e => e.role === "rail")), [660,1740].map(x => ({
    of: "run", ref: "/L1/s", role: "rail", class: "cut",
    lines: steps(7).map(i => line(x,1000+300*i,x,1300+300*i)),
  })));
  assert.deepEqual(landingRail(r,m,"left"), [
    point(660,3700), point(660,3760), point(660,4840), point(1740,4840), point(1800,4840),
  ]);
  assert.deepEqual(landingRail(r,m,"right"), [point(1740,3700),point(1740,3760),point(1800,3760)]);
  const posts = r.solids.filter(q => q.part === "M" && q.component === "post");
  // Split the 1080 free runs into equal 540 intervals. The last post is
  // halfway up the 173 transition. Its top meets the centre of the 40 rail.
  const centres = [[660,3760,2550],[660,4300,2550],[660,4840,2550],[1200,4840,2636.5]] as const;
  assert.deepEqual(posts.map(p => [p.rect,p.z0,p.z1,p.outline]), centres.map(([x,y,top]) => [
    { x1:x-15, y1:y-15, x2:x+15, y2:y+15 },1670,top,
    [point(x-15,y-15),point(x+15,y-15),point(x+15,y+15),point(x-15,y+15)],
  ]));
});

test("D26 D27 G50 stair joint records locate a full width start, post centres, rail and curb on their own source lines", () => {
  const text = source.replace("  attach edge", `  attach start Edge at:start on:F scope:local
  attach post Edge at:post on:G side:left scope:local
  attach rail Edge at:rail on:G side:right scope:local
  attach edge`);
  const model = read(text), f = derive(model);
  assert.deepEqual(JSON.parse(toCanonical(model)).details, { Edge: { joint: true, rows: [
    ["plan","line","Mark","steel","0,0","0,host.tread"],
    ["section","part","Strip","steel","0,0","35,0","35,host.curb","0,host.curb"],
  ] } });
  const records = (label: string, code: string, line: number, step: number, station: number, z: number, x: number, y: number) => {
    const first = code === "F";
    return {
      ref: "/L1/s#" + label + "." + code + "." + step, boundaryRef: "/L1/s", room: "/L1/s", level: "L1",
      station, span: first ? 1200 : 30, datum: z, source: "main.muro:line " + line,
      tangent: first ? point(1,0) : point(0,-1), inward: first ? point(0,1) : point(1,0),
      origin: point(x,y), hosts: {stair:{of:"run",kind:"stair",ref:"/L1/s"}},
    };
  };
  const along = (rail: boolean) => [1,4,7,9].map(i => {
    const d = 300*(i-0.5), height = 1670 + 173*i + (rail ? 900+173/2 : 0);
    return records(rail?"rail":"post","G",rail?19:18,i,d,height,1800+d,rail?3760:4840);
  });
  const expected = [
    records("start","F",17,1,0,0,1200,1000), ...along(false), ...along(true),
    records("edge","G",20,1,0,1843,1800,3720),
  ];
  const joints = f.joints!;
  assert.equal(joints.length,expected.length);
  for (const row of expected) {
    const j = joints.find(q => q.ref === row.ref);
    assert.ok(j,row.ref);
    const {ref,boundaryRef,room,level,station,span,datum,source,tangent,inward,origin,hosts} = j;
    assert.deepEqual(coordinates({ref,boundaryRef,room,level,station,span,datum,source,tangent,inward,origin,hosts}),row);
    assert.equal(j.values.floor,row.datum);
    assert.equal(j.values.width,1200);
    assert.equal(j.values.riser,j.label === "start" ? 167 : 173);
    assert.equal(j.scope,"local");
  }
});

test("K03 K09 G12 named routes and unequal segment widths retain their canonical owners across permutations", () => {
  const base = `muro 2.0.0
grid X 0 6000
grid Y 0 6000
level L8 0 h:3000 slab:200
level L9 4000 h:3000 slab:200
level R 8000 slab:200
space /out outside:1
space /L8..L9/h room X1..X2 Y1..Y2
path /p9 X1,Y1 arc X1+3000,Y1-200 X2,Y1
boundary /L9/h /out edge:S
  line /p9
  seg w:900 at:0.75 name:Wide
  seg w:800 at:0.25 name:Small
boundary /L8/h /out edge:S
  line /p9
boundary /L8..L9/h /out edge:N
boundary /L8..L9/h /out edge:E
boundary /L8..L9/h /out edge:W`;
  const permuted = base.replace(/(  seg w:900.*)\n(  seg w:800.*)/,"$2\n$1")
    .replace(/(boundary .*edge:N)\n(boundary .*edge:E)/,"$2\n$1");
  const a = read(base), b = read(permuted);
  assert.equal(toCanonical(a),toCanonical(b));
  for (const [m,n] of [[a,b],[b,a]] as const) {
    assert.deepEqual(checkDiagnostics(m), []);
    const canonical = JSON.parse(toCanonical(m));
    assert.deepEqual(canonical.boundaries[6], {
      between: ["/L9/h","/out"], a: "/L9/h", kind: "wall", edge: "S", route: "/p9",
      segs: [{ w:800, at:0.25, attrs:{ name:"Small" } }, { w:900, at:0.75, attrs:{ name:"Wide" } }],
    });
    assert.deepEqual(semanticDiff(m,n).boundaries, { added:[], removed:[], changed:[] });
    const f = derive(m);
    assert.deepEqual(f.boundaries.map(q => [q.ref,q.segment.edgeOfA]), ["E","N","S","W","E","N","S","W"].map((edge,i) =>
      ["/L"+(i<4 ? 8 : 9)+"/h|/out@"+i,edge]));
    assert.deepEqual(f.segs.map(q => [q.ref,q.w]), [["/L9/h|/out@6~0",800],["/L9/h|/out@6~1",900]]);
  }
});

test("G47 G48 a straight walk joins a circular flight between riser and half-going stations", () => {
  const text = readFileSync("conformance/cases/contract-geometry-taper/main.muro", "utf8")
    .replace("X1+1000,Y1+2000 X1+4600,Y1+2000",
      "X1+500,Y1+1000 X1+2000,Y1+1000 arc X1+2600,Y1+1200 X1+3000,Y1+2000")
    .replace("width:1=1000,13=1600 risers:13", "width:600 risers:11");
  const m = read(text);
  assert.deepEqual(checkDiagnostics(m), []);
  const run = derive(m).runs[0]!;
  const edges = run.parts[0]!.stations!;
  // A 1500 horizontal segment is tangent to the quarter circle centred
  // at (2000,2000). The junction must stay in the footprint even though
  // its length is not a multiple of half the going.
  const length = 1500 + 500*Math.PI;
  assert.ok(Math.abs(run.going-length) < 1e-7);
  assert.deepEqual(coordinates(edges.filter(s => Math.abs(s.d-1500)<1e-7)), [
    { d:1500, left:point(2000,1300), right:point(2000,700) },
  ]);
  for (const d of steps(21).map(i => i*length/20))
    assert.ok(edges.some(s => Math.abs(s.d-d) < 1e-7), "Missing half-going at " + d);
  for (const { d, left, right } of edges) {
    const offset = (r: number) => {
      if (d<=1500) return point(500+d,2000-r);
      const angle = (d-1500)/1000;
      return point(2000+r*Math.sin(angle),2000-r*Math.cos(angle));
    };
    for (const [actual,expected] of [[left,offset(700)],[right,offset(1300)]] as const)
      assert.ok(Math.hypot(actual.x-expected.x,actual.y-expected.y) < 1e-7);
  }
});

import { allocatedPieces, SourceError } from "../src/core/model.js";
import { placeOpening } from "../src/core/graph.js";
import { heightsWithin, perimeter, stations } from "../src/core/profiles.js";
import { voidRegions } from "../src/core/height-regions.js";

const fixture = (name:string) => readFileSync("conformance/cases/"+name+"/main.muro","utf8");

function rowNumber(text:string,row:string) {
  const rows = text.split("\n").flatMap((s,i)=>s.includes(row)?[i+1]:[]);
  assert.equal(rows.length,1,row);
  return rows[0]!;
}

function refusedStair(text:string,row:string,reason:RegExp,owner="/L1/s") {
  assert.throws(()=>read(text),(error:unknown)=>{
    assert.ok(error instanceof SourceError);
    assert.deepEqual([error.file,error.line],["main.muro",rowNumber(text,row)]);
    assert.match(error.raw,reason);
    assert.ok(error.raw.endsWith(owner),error.raw);
    return true;
  });
}

test("G40 G42 return stair arrows occupy the departing and arriving lanes at their own levels", () => {
  const simple = `muro 2.0.0
grid X 0 4000
grid Y 0 5700
level L1 0 h:2800 slab:180
level L2 3400 h:2800 slab:180
space /L1/s stair X1..X2 Y1..Y2 stair:N form:return entry:1500 landing:1500
space /L2/s stair X1..X2 Y1..Y2
stack s L1..L2 type:stair
space /out outside:1
boundary /L1..L2/s /out`;
  // A cut at 2000 clears the first flight. Allow 150 at each end of its 2700 run.
  const f = derive(read(simple),{cut:2000});
  assert.deepEqual(f.plans.flatMap(p=>p.entities.filter(e=>e.role==="arrow").map(e=>
    [p.level,e.of,e.class,e.ref,e.lines,e.anchor])),[
    ["L1","run","cut","/L1/s",[line(1000,1650,1000,4050)],{x:1000,y:1650,up:true}],
    ["L2","run","below","/L1/s",[line(3000,1650,3000,4050)],{x:3000,y:1650,up:false}],
  ]);
});

test("G43 G48 G54 a variable flight and fixed landing retain the authored stations and their height", () => {
  const text = source.replace("width:1200","width:1=1000,4=1400,10=1200");
  const model = read(text);
  assert.deepEqual(checkDiagnostics(model),[]);
  const width = [{riser:1,mm:1000},{riser:4,mm:1400},{riser:10,mm:1200}];
  const parts = [
    {kind:"flight",name:"F",path:"/one",width,risers:10},
    {kind:"landing",name:"M",path:"/pad",z:"L1+1670"},
    {kind:"flight",name:"G",path:"/two",width:1200,risers:10},
  ];
  assert.deepEqual(JSON.parse(toCanonical(model)).spaces["/L1/s"].stair.parts,parts);
  assert.deepEqual(model.spaces.get("/L1/s")!.stair!.parts,parts.map(p=>({...p,line:rowNumber(text,p.kind+" "+p.name)})));
  const first = derive(model).runs[0]!.parts[0]!;
  assert.deepEqual(first.widths,width);
  assert.deepEqual(coordinates(first.stations),coordinates(steps(10).map(i=>{
    const w = i<=3 ? 1000+400*i/3 : 1400-200*(i-3)/6;
    return {d:i*300,left:point(1200-w/2,1000+i*300),right:point(1200+w/2,1000+i*300)};
  })));
});

test("G43 G44 G48 D26 construction and width constraints identify the stair and the authored row", () => {
  for(const [from,to,row,reason] of [
    ["width:1200","width:9.5=1000","flight F",/^Expected riser=width/],
    ["width:1200","width:11=1000","flight F",/^Invalid width station 11=1000/],
    ["width:1200","width:0","flight F",/^Expected a positive width/],
    ["curb:60","curb:60 wall:340","construction",/^Choose one .*wall and curb/],
    ["rail:900 ","","construction",/^post spacing requires rail/],
    ["curb:60","curb:60\n  construction rail:450","construction rail:450",/^Expected one nonempty construction/],
    ["at:side","at:start","attach edge",/^Invalid stair attachment edge/],
    ["scope:local","scope:local\n  attach edge Edge at:end","attach edge Edge at:end",/^Invalid stair attachment edge/],
  ] as const) refusedStair(source.replace(from,to),row,reason);
});

test("D26 D27 G44 stair attachment faults distinguish the selected rail, side, joint and flight", () => {
  for(const [text,reason] of [
    [source.replace("edge Edge","edge Lost"),/^Unknown stair joint Lost/],
    [source.replace("curb:60","curb:60 side:left"),/^Missing stair side/],
    [source.replace("rail:900 post:900 ","").replace("at:side","at:post"),/^Missing stair rail/],
    [source.replace("curb:60",""),/^Missing stair wall or curb/],
    [source.replace("on:G","on:Absent"),/^No matching stair part/],
  ] as const) {
    const issues = checkDiagnostics(read(text));
    assert.equal(issues.length,1);
    const {message,...fields} = issues[0]!;
    assert.deepEqual(fields,{severity:"error",code:"GEO03",file:"main.muro",line:rowNumber(text,"attach edge")});
    assert.match(message,reason);
    assert.ok(message.endsWith("/L1/s#edge"),message);
  }
});

test("G43 G54 G57 a landing needs a closed perimeter and the full end of each adjoining flight", () => {
  for(const [from,to,row,reason,part] of [
    ["X1+600,Y1+4900 X1+600,Y1+3700","X1+600,Y1+4900","landing M",/^Close .*landing path/,"M"],
    ["L1+1670","L1-1","flight F",/^Landing must rise/,"F"],
    ["Y1+4300","Y1+4301","flight G",/^The whole flight edge .*landing edge/,"G"],
    ["Y1+4300","Y1+4299","flight G",/^The whole flight edge .*landing edge/,"G"],
    ["X1+4500","X1+6500","flight G",/^Stair outside .*room/,"G"],
  ] as const) refusedStair(source.replace(from,to),row,reason,"/L1/s/"+part);
});

test("G50 G61 spiral clearance and an obstructed exit identify the flight and the distinct causes", () => {
  const spiral = fixture("stair-spiral");
  const turn = spiral.replace(/width:[^ ]+/,"width:1000").replace("risers:25","risers:21");
  const rotated = turn.replace(/^path .*/m,
    "path /coil X3,Y3+900 arc X3-900,Y3 X3,Y3-900 arc X3+900,Y3 X3,Y3+900 arc X3-720,Y3+540 X3-900,Y3");
  for(const [text,reason] of [
    [rotated.replace("clearance:2100","clearance:3000"),/^Upper opening .*no floor .*arrival/],
    [spiral.replace(" clearance:2100",""),/^A flight .*requires clearance/],
    [spiral.replace("clearance:2100","clearance:3200"),/^The upper opening .*overlap .*arrival/],
    [turn.replace("clearance:2100","clearance:3000"),/^Upper opening .*no floor .*arrival/],
  ] as const) refusedStair(text,"flight Coil",reason,"/L1/coil/Coil");
});

const survey = `muro 2.0.0
grid X 100 3100
grid Y 500 4500
level L1 100 h:3000 slab:150
level L2 4100 slab:180
space /L1/a room X1..X2 Y1..Y2
`;
const rect = (x1:number,y1:number,x2:number,y2:number) =>
  [point(x1,y1),point(x2,y1),point(x2,y2),point(x1,y2)];

test("D21 G19 a bound floor identifies its room and deciding attachment on the plan", () => {
  const m = read(survey + `detail Walk joint
  bind floor 275
  section line A steel 0,0 100,0
space /out outside:1
boundary /L1/a /out
  attach Raised Walk edge:S`);
  assert.deepEqual(checkDiagnostics(m),[]);
  const plan = derive(m).plans.find(p=>p.level==="L1")!;
  assert.deepEqual(plan.heights,[{
    space:"/L1/a",floorArea:"Raised",floor:375,ceiling:3070,poly:rect(100,500,3100,4500),
  }]);
});

test("G04 G08 G12 a window wider than its chord fits by measured arc length", () => {
  const text = survey + `space /out outside:1
boundary /L1/a /out edge:S
  line X1,Y1 arc X1+1500,Y1-500 X2,Y1
  window w:3100 h:1200 sill:800`;
  const model = read(text), wall = model.boundaries[0]!;
  // A chord of 3000 and sagitta of 500 give R = 2500. The apex is at half the arc length.
  let value:ReturnType<typeof placeOpening> | undefined;
  assert.doesNotThrow(()=>{value=placeOpening(model,wall,wall.openings[0]!);});
  assert.ok(value && "path" in value && value.path);
  const half = 2500*Math.asin(1500/2500);
  assert.deepEqual(coordinates([value.cx,value.cy,value.path.station,value.path.centre.x,value.path.centre.y]),
    coordinates([1600,0,half,1600,0]));
});

test("G01 G02 G16 parallel axes, a sloping plane and a rotated frame retain their projection coordinates", () => {
  const projected = (text:string,path:string,face:"floor"|"ceiling") => {
    const m=read(text), s=m.spaces.get(path)!;
    return coordinates(stations(m,s.profiles![face],allocatedPieces(s),100));
  };
  const poly = rect(100,500,3100,4500);
  assert.deepEqual(stations(read(survey),undefined,[poly],375),[{x:100,z:375},{x:3100,z:375}]);
  assert.deepEqual(perimeter([poly],[]).measured,12000000);
  const plane = survey+"  floor X1,Y1,L1 X2,Y1,L1+300 X1,Y2,L1+320";
  // Gradient (0.10,0.08) points along (5,4). The first corner contributes (500 + 2000)/sqrt(41).
  const d = Math.sqrt(41);
  const basis = {family:"plane",normal:point(5/d,4/d),offset:-2500/d};
  assert.deepEqual(projected(plane,"/L1/a","floor"),coordinates([
    {x:0,z:100,projection:basis},{x:31000/d,z:720,projection:basis},
  ]));
  const axes=fixture("axis-areas").replace("X 0 4000","X 100 4100");
  const n = Math.SQRT1_2;
  assert.deepEqual(projected(axes,"/L1/a","ceiling"),coordinates([3000,2700,3000].map((z,i)=>({
    x:i*4000*n,z,projection:{family:"D1",normal:point(n,n),offset:-100*n},
  }))));
  const c = Math.sqrt(3)/2;
  assert.deepEqual(projected(fixture("grid-surfaces"),"/L1/hall","floor"),coordinates([0,300,0].map((z,i)=>({
    x:i*3000,z,projection:{family:"A",normal:point(c,0.5),offset:-11000*c-2000*0.5},
  }))));
  // Corner heights of the common 1000 by 2000 footprint on z = 100 + 0.10 dx + 0.08 dy.
  for(const footprint of [rect(600,1500,1600,3500),rect(600,1500,1600,3500).reverse()]) {
    assert.deepEqual(heightsWithin(poly,[100,400,720,420],footprint).sort((a,b)=>a-b),[230,330,390,490]);
  }
});

const lower = `muro 2.0.0
grid X 0 3000 6000
grid Y 0 4000
level L1 200 h:3000 slab:150
level L2 4200 slab:180
`;
test("G17 G26 a void clips both faces of a sloping ceiling and leaves the far bay intact", () => {
  const model = read(lower + `space /L1/a room X1..X3 Y1..Y2
  ceiling X1,L1+2700 X3,L1+2100
space /L2/b room X1..X1+1500 Y1..Y2`);
  const cell = (a:number,b:number) => ({
    poly:rect(a,0,b,4000),floor:200,
    ceiling:[a,b,b,a].map(x=>2900-x/10),
    ceilingTop:[a,b,b,a].map(x=>2930-x/10),
  });
  const regions = voidRegions(model.spaces.get("/L1/a")!,[cell(0,3000),cell(3000,6000)],
    200,3170,6200,[model.spaces.get("/L2/b")!]);
  assert.deepEqual(regions.sort((a,b)=>Math.min(...a.poly.map(p=>p.x))-Math.min(...b.poly.map(p=>p.x))),[
    {poly:rect(0,0,1500,4000),floor:200,ceiling:6200,openAbove:true},
    cell(1500,3000),cell(3000,6000),
  ]);
});

test("G20 G21 G22 the plenum is limited only by a higher floor with an overlapping footprint", () => {
  const host = lower + "space /L1/a room X1..X2 Y1..Y2\n";
  const boundary = "space /out outside:1\nboundary /L1/a /out";
  const ceilings = (text:string)=>{
    const m = read(text);
    assert.deepEqual(checkDiagnostics(m),[]);
    return derive(m).slabs.filter(s=>s.kind==="ceiling");
  };
  const panel = {kind:"ceiling",space:"/L1/a",level:"L1",outline:rect(0,0,3000,4000)};
  const local = host + "  area X1..X2 Y1..Y2 name:drop ceiling-z:L1+2500 floor-z:L1-100\n" + boundary;
  assert.deepEqual(ceilings(local),[{...panel,z0:2700,z1:3200}]);
  const deck = host + `  area X1..X2 Y1..Y2 name:drop ceiling-z:"Y1,L1+2450 Y2,L1+2300"
space /L2/b terrace X1..X2 Y1..Y2 outside:1
  area X1..X2 Y1..Y2 name:ramp floor-z:"Y1,L2-1340 Y2,L2-1490"
` + boundary;
  // Subtracting the 180 slab from the upper floor leaves exactly 30 above each finish.
  assert.deepEqual(ceilings(deck),[{
    ...panel,z0:2500,z1:2680,bottom:[2650,2650,2500,2500],top:[2680,2680,2530,2530],
  }]);
  const diagonal = deck.replaceAll("area X1..X2 Y1..Y2","area cell:X1,Y1;X2,Y1;X1,Y2");
  assert.deepEqual(ceilings(diagonal),[
    {...panel,outline:[point(0,0),point(3000,0),point(0,4000)],z0:2500,z1:2680,
      bottom:[2650,2650,2500],top:[2680,2680,2530]},
    {...panel,outline:[point(3000,0),point(3000,4000),point(0,4000)],z0:3170,z1:3200},
  ]);
});

test("G43 G57 a return flight overlapping only the top left corner of the previous flight is refused", () => {
  // Flight F ends at x = 600..1800. G starts at x = 0..800. Both touch the landing,
  // but their last and first treads share a 200 by 100 rectangle.
  const text = fixture("stair-path").replaceAll("X1+600,Y1+","X1,Y1+")
    .replace("X1+1800,Y1+4300 X1+4500,Y1+4300","X1+400,Y1+3700 X1+400,Y1+3600")
    .replace("G /two width:1200 risers:10","G /two width:800 risers:2");
  refusedStair(text,"flight G",/^Overlapping flights or landings/,"/L1/s/G");
});
