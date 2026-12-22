import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { bodyRingAt, formBodies, type FormBody } from "../src/core/bodies.js";
import { areaSchedule } from "../src/core/area-schedule.js";
import { ContourEdges } from "../src/core/contours.js";
import { deriveBase } from "../src/core/derive.js";
import { placeOpening } from "../src/core/graph.js";
import { checkDiagnostics } from "../src/core/diagnose.js";
import { areaM2, type Pt, SourceError } from "../src/core/model.js";
import { parse, parseFiles } from "../src/core/parse.js";
import { limitPlenum, plane } from "../src/core/plenum.js";
import { areaOf, pointIn, signedArea } from "../src/core/poly.js";
import { height, openingFit, stations } from "../src/core/profiles.js";
import { mapRing, orderCovers, roofFit } from "../src/core/roof-fit.js";
import { roofForms, trimRoof } from "../src/core/roof.js";
import { runFloor } from "../src/core/run-floors.js";
import { roomCells } from "../src/core/room-cells.js";
import { openingFront, sectionForm, verticalViews } from "../src/core/section.js";
import { siteReport } from "../src/core/site.js";
import { spanOn, spline } from "../src/core/spline.js";
import { wallPath } from "../src/core/wall-path.js";
import { auditGeometry, type Audit } from "../src/geometry-audit.js";
import { sceneOf, type Scene } from "../src/draw/scene.js";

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
const box = (x: number, y: number, w: number, d: number) => [
  { x, y }, { x:x+w, y }, { x:x+w, y:y+d }, { x, y:y+d },
];
const near = (actual: number, expected: number, tolerance = 1e-6) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, actual+" differs from "+expected);
function form(source: string, cut = 1200) {
  const m = parse(source);
  assert.deepEqual(checkDiagnostics(m).filter(e=>e.severity === "error"), []);
  return deriveBase(m, { cut });
}

test("G34 K41 The ridge remains continuous across unequal trim fragments and stops at the eave or hole", () => {
  const roof = `roof /r level:L1 t:200
  outline X1-500,Y1-1200 X3+500,Y1-1200 X3+500,Y3+500 X1-500,Y3+500
  face X1-500,Y1-1200,L2 X2,Y1-1200,L2+1500 X2,Y3+500,L2+1500 X1-500,Y3+500,L2
  face X2,Y1-1200,L2+1500 X3+500,Y1-1200,L2 X3+500,Y3+500,L2 X2,Y3+500,L2+1500
  trim S /cut -400
`;
  // y(t) = -2400 t(1-t). At the ridge t = 1/2 and the cut adds -400.
  for (const route of ["X1,Y1 cubic 2000,-800 4000,-800 X3,Y1", "X3,Y1 cubic 2000,800 4000,800 X1,Y1"]) {
    for (const hole of ["", "  hole X2-500,Y2-500 X2+500,Y2-500 X2+500,Y2+500 X2-500,Y2+500\n"]) {
      const f = form(base + walls + "path /cut " + route + "\n" + roof + hole);
      // Rectangular area 7 × 4.9 plus the integral of the cubic bulge.
      const projection = 7*4.9 + 6*0.4 - (hole ? 1 : 0);
      const cover = f.roofs![0]!;
      near(cover.projectedAreaM2,projection,0.003);
      near(cover.modeledProjectionM2!,projection,0.003);
      near(areaOf(cover.outline),projection*1e6,3000);
      near(areaOf(cover.holes ?? []),hole ? 1e6 : 0);
      near(cover.surfaceAreaM2!,projection*Math.sqrt(58)/7,0.0035);
      for (const face of cover.faces) {
        assert.equal(face.facet,face.vertices.some(p=>p.x<3000-1e-6) ? 0 : 1);
        for (const p of face.vertices) near(p.z,5500-3*Math.abs(p.x-3000)/7);
      }
      const ranges = f.storeys!.ridges.map(edge => {
        assert.equal(edge.length, 2);
        for (const p of edge) near(p.x, 3000);
        return edge.map(p=>p.y).sort((a,b)=>a-b);
      }).sort((a,b)=>a[0]!-b[0]!);
      let y = -1000;
      for (const [a,b] of ranges) {
        if (hole && Math.abs(y - 1500) < 1e-6) y = 2500;
        near(a!, y);
        assert.ok(b! > y);
        if (hole) assert.ok(y >= 2500 - 1e-6 || b! <= 1500 + 1e-6);
        y = b!;
      }
      near(y, 4500);
    }
  }
  // Rotate the same eave into a site grid. Its local minimum remains
  // -400 - 2400/4, with no fragments at the untrimmed edge (-1200).
  const decl=parse(base+walls+"path /cut X1,Y1 cubic 2000,-800 4000,-800 X3,Y1\n"+roof);
  const rotated=roofForms(decl,false,new Map())[0]!;
  const a=23*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
  const x0=1234567,y0=1314314;
  const turn=<T extends Pt>(p:T)=>({...p,x:x0+c*p.x-s*p.y,y:y0+s*p.x+c*p.y});
  rotated.outline=rotated.outline.map(ring=>ring.map(turn));
  for(const face of rotated.faces) face.vertices=face.vertices.map(turn);
  const path=Array.from({length:65},(_,i)=>{
    const t=i/64;
    return turn({x:6000*t,y:-2400*t*(1-t)});
  });
  trimRoof(rotated,decl.roofs![0]!,path);
  near(Math.min(...rotated.outline.flat().map(p=>(p.y-y0)*c-(p.x-x0)*s)),-1000);
});

test("G29 G37 A fitted column and two returns terminate independently under a rising roof", () => {
  // Roof underside rises from 2800 at X=-500 to 3700 at X=6500.
  const f = form(base + walls + `  top L1+3300
column 400 L1 at:X2,Y2 d:600
roof /lid level:L1 type:shed eave-z:3000 high-z:3900 rise:+X t:200
  outline X1-500,Y1-500 X3+500,Y1-500 X3+500,Y3+500 X1-500,Y3+500
`);
  const solids = formBodies(f);
  const under = (x: number) => 2800 + (x+500)*900/7000;
  const members = solids.filter(b => b.of === "column");
  assert.equal(members.length, 1);
  const column = members[0]!;
  assert.equal(column.kind, "column");
  assert.equal(column.ref, "L1/X2/Y2");
  near(areaOf([column.poly]), 400*600);
  for (const [i,p] of column.poly.entries()) {
    near(Math.abs(p.x-3000), 200);
    near(Math.abs(p.y-2000), 300);
    near(column.bottom[i]!, 0);
    near(column.top[i]!, under(p.x));
  }
  near(areaSchedule(f).columns[0]!.volumeM3, 0.4 * 0.6 * 3.25);
  for (const [look, low, high] of [["E",3250,3900],["W",2800,3450]] as const) {
    const roofs = sectionForm(f, {axis:"X", at:3000, look}).entities.filter(e => e.of === "roof");
    assert.deepEqual(roofs.map(e => e.class), ["cut","beyond"]);
    for (const e of roofs) {
      const z = e.polygon.map(p => p.z);
      near(Math.min(...z), e.class === "cut" ? 3250 : low);
      near(Math.max(...z), e.class === "cut" ? 3450 : high);
    }
  }
  const along = sectionForm(f,{axis:"Y",at:2000,look:"N"});
  assert.deepEqual(along.entities.filter(e=>e.of==="roof").map(e=>e.class), ["cut"]);
  // At the east end the south wall stops before the roof. The side wall
  // fills the last 100 mm only above the end of the southern return.
  for (const side of ["E","W"]) {
    const boundary = f.boundaries.find(b=>b.segment.edgeOfA === side)!;
    near(boundary.material!.z1,under(side==="E" ? 6050 : 50));
    const ref = boundary.ref;
    const panels = solids.filter(b=>b.ref === ref);
    assert.equal(panels.length, side === "E" ? 2 : 1);
    let upper = 0;
    for (const b of panels) {
      assert.deepEqual(b.poly, b.cap);
      assert.equal(b.bottom.length, 4);
      assert.equal(b.top.length, 4);
      const start = Math.min(...b.poly.map(p=>p.y));
      const high = side === "E" && start === 0;
      if (high) upper++;
      near(start, high ? 0 : 100);
      near(areaOf([b.poly]), 100 * ((side === "E" ? 3950 : 4050) - start));
      for (const [i,p] of b.poly.entries()) {
        near(b.bottom[i]!, high ? 3300 : 0);
        near(b.top[i]!, side === "W" || high ? under(p.x) : 3300);
      }
    }
    assert.equal(upper, side === "E" ? 1 : 0);
  }
  const withPad=form(base+walls+"foundation /foot level:L1 type:pad at:X2,Y2 w:800 d:600 t:400 top:-200\n");
  const pads=formBodies(withPad).filter(b=>b.of==="foundation");
  assert.equal(pads.length,1);
  const pad=pads[0]!;
  assert.deepEqual([pad.ref,pad.kind,pad.level],["/foot","pad","L1"]);
  assert.deepEqual(pad.poly,box(2600,1700,800,600));
  assert.deepEqual(pad.top,[-200,-200,-200,-200]);
  assert.deepEqual(pad.bottom,[-600,-600,-600,-600]);
});

test("D11 D12 G11 Hinges and leaves follow the displaced wall at the chosen cut on perpendicular sides", () => {
  for (const side of ["S","E"]) for (const reversed of [false,true]) {
    const south = side === "S";
    const hinge = south ? reversed ? "E" : "W" : reversed ? "N" : "S";
    const rows = south ? "  line X1,Y1 X3,Y1 z:L1\n  line X1,Y1+800 X3,Y1+800 z:L2\n"
      : "  line X3,Y1 X3,Y3 z:L1\n  line X3-800,Y1 X3-800,Y3 z:L2\n";
    const source = base + walls.replace(south ? "edge:S t:200\n" : "edge:E\n",
      "$&" + rows + "  door w:1000 h:2100 hinge:" + hinge + "\n");
    for (const cut of [1000,1500]) {
      const f = form(source,cut);
      const center = south ? 3000 : 2000;
      const p = (d: number, inward = 0) => south
        ? { x:center + d, y:cut/5 + inward }
        : { x:6000 - cut/5 - inward, y:center + d };
      const d = reversed ? 500 : -500;
      assert.deepEqual(f.openings.map(o=>o.swing), [{
        into:"/L1/a", hinge:p(d), jamb:p(-d), leaf:p(d,1000), ccw:reversed,
      }]);
      const swing = f.plans[0]!.entities.filter(e=>e.class === "swing");
      assert.equal(swing.length, 1);
      near(swing[0]!.arc!.r,1000);
    }
  }
});

test("G19 G23 A 150 mm cut clips the ramp but preserves the outdoor floor and guard endpoints", () => {
  const ramp = '  area X1..X3 Y1..Y3 name:ramp floor-z:"X1,L1 X3,L1+300"\n';
  const edges = walls.replace("edge:W","edge:W\n  top L2").replace("edge:S t:200","edge:S type:open");
  const f = form(base + ramp + edges,150);
  const room = f.spaces.find(s=>s.path === "/L1/a")!;
  assert.equal(room.semiOutdoor, true);
  const profile = { poly:box(0,0,6000,4000), floor:[0,300,300,0], floorArea:"ramp" };
  assert.deepEqual(room.heightRegions,[profile]);
  assert.deepEqual(f.plans[0]!.heights,[{ ...profile, space:room.path }]);
  assert.deepEqual(f.plans[0]!.entities.filter(e=>e.of === "space"),[
    {of:"space",ref:room.path,class:"cut",polygon:box(0,0,3000,4000)},
  ]);
  const flat = form(base + ramp.replace('"X1,L1 X3,L1+300"',"L1+200") + edges,150);
  assert.deepEqual(flat.spaces[0]!.heightRegions,[{...profile,floor:200}]);
  assert.deepEqual(flat.plans[0]!.entities.filter(e=>e.of === "space"),[]);
  const decided = form(base + `detail Foot joint
  bind floor 125
  section part Base concrete -50,0 50,0 50,500 -50,500
` + edges.replace("edge:N","edge:N\n  attach Q Foot at:0.25"),150);
  const finish = {poly:box(0,0,6000,4000), floor:125, floorArea:"Q"};
  assert.deepEqual(decided.spaces.find(s=>s.path===room.path)!.heightRegions,[finish]);
  assert.deepEqual(decided.plans[0]!.heights,[{...finish,space:room.path}]);
  const rail = form(base + edges.replace("type:open","t:60 air:1 h:1100"),1000);
  const ref = rail.boundaries.find(b=>b.segment.edgeOfA === "S")!.ref;
  const cut = rail.plans[0]!.entities.filter(e=>e.ref === ref);
  assert.deepEqual(cut,[{ of:"boundary",ref,class:"cut",polygon:box(50,-30,5900,60),
    lines:[{x1:50,y1:0,x2:5950,y2:0}] }]);
});

test("G19 Two inclined rings intersect the horizontal cut between the bottom and top vertices", () => {
  // A 200 mm slab rises at 1:5. Its intersection at z=450 covers x=1250..2250.
  const body: FormBody = { of:"slab", ref:"/floor", poly:box(0,200,3000,2500),
    bottom:[0,600,600,0], top:[200,800,800,200] };
  assert.deepEqual(bodyRingAt(body,450),box(1250,200,1000,2500));
  const f = form(base + "  floor Y1,L1 Y3,L1+400\n" + walls + "  top L2\n",150);
  const regions = f.plans[0]!.entities.filter(e=>e.of === "space");
  assert.deepEqual(regions.map(r=>r.polygon),[box(0,0,6000,1500)]);
});

test("G21 The diagonal where a falling slab meets the ceiling board partitions both slopes", () => {
  const ring = box(1000,2000,4000,2000);
  // 0.05(x−1000) + 0.1(y−2000) = 100 cuts a triangle with 2000 and 1000 legs.
  const face = plane(ring,[2200,2400,2600,2400]);
  const unit = box(0,0,1,1);
  const sliver = plane(unit,[0,1,2,1]).split(unit,0.0001);
  assert.equal(sliver.length,1);
  near(signedArea(sliver[0]!),1-5e-9,1e-11);
  assert.throws(()=>plane(unit.slice(0,2),[0,1]),{message:"Degenerate ceiling panel"});
  const split = face.split(ring,2300);
  assert.deepEqual(split.map(p=>Math.round(signedArea(p))).sort((a,b)=>a-b),[1e6,7e6]);
  for (const cell of split) {
    const edge = cell.filter(p=>Math.abs(face.at(p)-2300)<1e-6);
    assert.equal(edge.length,2);
    for (const [p,q] of edge.sort((a,b)=>a.x-b.x).map((p,i)=>[p, [{x:1000,y:3000},{x:3000,y:2000}][i]!] as const)) {
      near(p.x,q.x); near(p.y,q.y);
    }
  }
  const parts = limitPlenum({poly:ring,bottom:[2200,2400,2600,2400],top:ring.map(()=>2800)},0,30,
    [{ring,datum:4000,underside:2330}]);
  near(areaOf(parts.map(b=>b.poly)),8e6);
  assert.equal(parts.length,2);
  for (const b of parts) for (const [i,p] of b.poly.entries()) {
    const bottom = 2200+(p.x-1000)/20+(p.y-2000)/10;
    near(b.bottom[i]!,bottom);
    near(b.top[i]!,Math.max(2330,bottom+30));
  }
  for(const b of parts) assert.deepEqual(b.cap,b.poly);
  for(const n of [0,1,2]) assert.equal(signedArea(ring.slice(0,n)),0);
  // Top vertices move horizontally at 1/5 of the vertical distance.
  const cap=ring.map((p,i)=>({x:p.x+(2800-[2200,2400,2600,2400][i]!)/5,y:p.y}));
  const shifted=limitPlenum({poly:ring,cap,bottom:[2200,2400,2600,2400],top:ring.map(()=>2800)},0,30,
    [{ring,datum:4000,underside:2330}]);
  for(const b of shifted) {
    assert.equal(b.cap!.length,b.poly.length);
    for(const [i,p] of b.poly.entries()) {
      near(b.cap![i]!.x,p.x+(b.top[i]!-b.bottom[i]!)/5);
      near(b.cap![i]!.y,p.y);
    }
  }
});

test("G27 G28 Two separate voids cut the board only over their own combined footprint", () => {
  const sky = `space /L2/void void X2..X3 Y2..Y3 void:1
boundary /L2/void /L1/a type:void
boundary /L2/void /out
`;
  const other = `space /L2/well void X1..X2 Y1..Y2 void:1
boundary /L1/a /L2/well type:void
boundary /L2/well /out
`;
  const f = form(base + walls + sky + other);
  const cells = f.spaces[0]!.heightRegions!;
  assert.equal(cells.filter(c=>c.openAbove).length,2);
  for (const open of [false,true]) {
    const pieces = cells.filter(c=>!!c.openAbove === open);
    near(areaOf(pieces.map(c=>c.poly)),12e6);
    for (const c of pieces) {
      assert.equal(c.floor,0);
      assert.equal(c.ceiling,open ? 4000 : 2770);
    }
  }
  const ceiling = formBodies(f).filter(b=>b.ref === "/L1/a" && b.kind === "ceiling");
  near(areaOf(ceiling.map(c=>c.poly)),12e6);
  const full = form(base.replace("2800","5000") + walls + sky.replace("X2..X3 Y2..Y3","X1..X3 Y1..Y3"));
  assert.equal(full.spaces[0]!.z1,5000);
  assert.equal(full.spaces[0]!.heightRegions,undefined);
});

test("K30 S16 Interior stations combine only matching upper and lower rings and levels", () => {
  const cell = (x:number,z:number): FormBody => ({
    of:"space", ref:"/room", poly:box(x,0,2000,1000), cap:box(x+50,0,2000,1000),
    bottom:[z,z,z,z], top:[z+800,z+800,z+800,z+800],
  });
  const a = cell(0,0), b = cell(50,800), c = cell(100,1600);
  const above = cell(150,2401), adjacent = cell(5000,800);
  assert.deepEqual(roomCells([c,b,above,a,adjacent]),[
    {base:above,head:above},{base:a,head:c},{base:adjacent,head:adjacent},
  ]);
});

test("D16 D17 Both faces of a straight aperture must intersect an oblique cut on a fitted storey", () => {
  const bay = readFileSync("conformance/cases/coordinated-parts/main.muro","utf8");
  for (const east of [false,true]) {
    const room = east ? bay.replace("edge:E\n","edge:S\n").replace("edge:S t:200","edge:E t:200") : bay;
    const f = form(room.replace("edge:N","edge:N\n  top R"));
    // The two face crossings lie 75 mm either side of the centre-line intersection.
    const cut = (d:number) => sectionForm(f,{cut:east
      ? {x1:5000,y1:1750+d,x2:7000,y2:3250+d}
      : {x1:2250+d,y1:-1000,x2:3750+d,y2:1000}});
    for (const d of [-525,0,525]) {
      const items = cut(d).replacements;
      assert.ok(items);
      assert.equal(items.length,1);
      assert.deepEqual(items[0]!.clip,{left:1125,right:1375,bottom:0,top:2400});
      const record = items[0]!;
      assert.equal(record.ref,"/L1/a|/out@3/0");
      assert.equal(record.boundaryRef,"/L1/a|/out@3");
      assert.equal(record.detail,"Bay");
      assert.equal(record.floor,0);
      assert.deepEqual(record.paths.map(p=>p.id),["Glass","Lower","Upper","Threshold","Board"]);
      near(record.centre,1250);
      near(items[0]!.across,east ? -1.25 : 1.25);
    }
    for (const d of [-526,526]) assert.equal(cut(d).replacements,undefined);
  }
});

test("G01 G16 Sloping Y stations share one projection from the first X grid line", () => {
  const source = base.replace("0 3000 6000","1500 4500 7500")
    .replace("0 2000 4000","2000 4000 6000 slope:1/5") + "  floor Y1,L1 Y2,L1+200 Y3,L1\n" + walls;
  const m = parse(source);
  const room = m.spaces.get("/L1/a")!;
  const outline = form(source).spaces[0]!.outline;
  const knots = stations(m,room.profiles!.floor,outline,0);
  const projection = { family:"Y", normal:{x:-0.2,y:1}, offset:300 };
  assert.deepEqual(knots,[{y:2000,z:0,projection},{y:4000,z:200,projection},{y:6000,z:0,projection}]);
  for (const x of [1500,4500,7500]) {
    const y = 4000 + (x-1500)/5;
    assert.deepEqual([-1000,0,1000].map((d): number => height(knots,{x,y:y+d})),[100,200,100]);
  }
  const mixed = room.profiles!.floor!.map((s,i)=>i === 1 ? { ...s,grid:"X2" } : s);
  assert.throws(()=>stations(m,mixed,outline,0),{line:8,raw:"Use one grid axis per profile"});
});

test("G07 K46 Inconsistent curved area blocks the room, form and site measurements", () => {
  const m = parse(base+walls+"  line X1,Y1 X2,Y3+6000 X3,Y1 z:L1\n  line X1,Y1 X3,Y1-12000 z:L2\n");
  const message = "Curve integration disagrees with the perimeter";
  assert.deepEqual(checkDiagnostics(m),[{code:"GEO03",severity:"error",message,line:7}]);
  const reads: Array<() => unknown> = [()=>areaM2(m.spaces.get("/L1/a")!),()=>deriveBase(m),()=>siteReport(m)];
  for (const read of reads) {
    assert.throws(read,{line:7,raw:message});
  }
});

test("G19 G21 Height errors identify the rejected surface and the source line", () => {
  const below = base+"  floor X1,L1-200 X3,L1\n"+walls;
  const outside = base+"  area X2..X3 Y2..Y3 name:drop ceiling-z:L1+1000\n"+walls.replace("edge:S","edge:S type:open");
  for (const [source,line,message] of [
    [below,7,"Floor profile crosses the slab underside"],
    [outside,8,"A local ceiling needs an indoor ceiling"],
  ] as const) assert.deepEqual(checkDiagnostics(parse(source)),[{code:"GEO03",severity:"error",line,message}]);
});

test("G03 G40 G43 K21 G57 Partial path, stair and attachment rows identify the missing input", () => {
  const rejects = (source:string, raw:string) =>
    assert.throws(()=>parse(source),(e:unknown)=>e instanceof SourceError && e.line === 8 && e.raw === raw);
  rejects(base+"path /broken X1,Y1 arc X2,Y1\n"+walls,"Expected a path point at position 4");
  for (const [row,error] of [
    ["attach X","Expected attach <label> <detail> [options]"],
    ["flight F /path width:1=1200,7=1100 risers:10","Width stations must increase from 1 to 10"],
    ["flight F /path width:1200 risers:1","Expected 2..10000 risers per flight"],
  ] as const) rejects(base.replace("room","stair stair:path")+"  "+row+"\n"+walls,error+" at /L1/a");
  const invalid = parse(readFileSync("conformance/cases/diagnostic-run05/main.muro","utf8"));
  assert.deepEqual(checkDiagnostics(invalid).filter(d=>d.code === "RUN05"),[{
    code:"RUN05",severity:"error",line:5,path:["/L1/s"],
    message:"form is straight / return: form:spiral (for a spiral stair use stair:path with a flight in muro 2.0.0)",
  }]);
  const file="room.muro";
  assert.throws(()=>parseFiles({[file]:base+walls+"  window w:900 h:-800"},file),
    {file,line:12,raw:"h is written as a positive number: h:-800"});
  const named=readFileSync("conformance/cases/stair-path/main.muro","utf8");
  assert.throws(()=>parse(named.replace("stair:path","stair:path entry:300")),
    {line:9,raw:"stair:path conflicts with entry at /L1/s"});
  const unequal=`muro 2.0.0
grid X 0 4000
grid Y 0 8000
level L1 0 h:2900 slab:200
level L2 3400 h:2900 slab:200
space /L1/s X1..X2 Y1..Y2 stair:N form:return entry:1600 landing:2200 arrival-at:Y1+1200
space /L2/s X1..X2 Y1..Y2
  area X1+2200..X2 Y1..Y1+1200 name:Return floor-z:L2+300
stack s L1..L2 type:stair
space /out outside:1
boundary /L1..L2/s /out`;
  assert.deepEqual(checkDiagnostics(parse(unequal)).filter(d=>d.code==="RUN05"),[{
    code:"RUN05",severity:"error",line:6,path:["/L1/s"],
    message:"The finish must be level across the arrival edge at /L2/s",
  }]);
});

test("K45 The site counts its yard and the union of floors while gross area counts each floor", () => {
  const source = base.replace("space /out","zone /site site:1\nspace /site/yard yard X1..X2 Y3..Y3+2000 level:L1 outside:1\nspace /out")
    + walls + "space /L2/b room X1..X2 Y1..Y3\nboundary /L2/b /out\n";
  assert.deepEqual(siteReport(parse(source)),{
    siteZone:{path:"/site",attrs:{site:1},line:6}, derivedArea:30,footprint:24,totalFloor:36,
    areaBasis:30,coveragePercent:80,floorAreaRatioPercent:120,roads:[],
  });
});

test("G03 G05 The subspan of a mixed chain keeps its arc length, signed segment area and endpoints", () => {
  const m = parse(base+"path /c X1,Y1 1200,0 arc 3000,-1800 4800,0 X3,Y1\n"+walls);
  const c = spline(m,m.paths![0]!);
  const a = {x:0.25,y:0}, b = {x:5999.875,y:0};
  near(c.at(0.25).x,0.25);
  near(c.length,2400+1800*Math.PI);
  assert.equal(c.name,"/c");
  assert.equal(c.spans.length,2);
  assert.doesNotThrow(()=>spanOn(c,a,b));
  const span = spanOn(c,a,b);
  near(span.len,2400-0.375+1800*Math.PI);
  near(span.extra,Math.PI*1800**2/2);
  near(span.spans[0]![0].x,a.x);
  near(span.spans.at(-1)![3].x,b.x);
  const p = {x:1920,y:-1440}, q = {x:4080,y:-1440};
  const half = Math.asin(3/5);
  for (const sign of [1,-1]) {
    const arc = sign === 1 ? spanOn(c,p,q) : spanOn(c,q,p);
    near(arc.len,3600*half);
    near(arc.extra,sign*1800**2*(half-0.48));
    near(arc.byDistance(arc.len/2).x,3000);
    near(arc.byDistance(arc.len/2).y,-1800);
  }
  assert.throws(()=>spanOn(c,{...p,y:p.y+1},q),{message:"Curve must meet the grid endpoints of /c"});
  for (const knot of c.samples) {
    const t=knot.d<=1200 ? knot.d/1200 : knot.d<1200+1800*Math.PI
      ? 1+(knot.d-1200)/(1800*Math.PI) : 3-(c.length-knot.d)/1200;
    near(knot.t,t);
  }
  const curves=parse(base+`path /arc X1,Y1 arc X2,Y1-1000 X3,Y1
path /arch X1,Y1 cubic 2000,-800 4000,-800 X3,Y1
path /reversed X1,Y1 cubic -1000,0 5000,0 X3,Y1
`+walls);
  const round=spline(curves,curves.paths![0]!);
  assert.equal(round.name,"/arc");
  assert.equal(spline(curves,curves.paths![1]!).name,"/arch");
  for(const p of round.samples) near(p.t,p.d/(10000*Math.asin(0.6)),1e-10);
  assert.throws(()=>spline(curves,curves.paths![2]!),{line:10,raw:"/reversed a handle reverses at a span endpoint"});
});

test("G09 G11 G12 Faces stay normal to a displaced trace and meet both legs of its miter", () => {
  const east = parse(base + walls.replace("edge:E","edge:E\n  line X3,Y1 X3,Y3 z:L1\n  line X3-200,Y1 X3+600,Y3 z:L2"));
  const run = wallPath(east,east.boundaries.find(b=>b.stations)!,"/east",{x:6000,y:0},{x:6000,y:4000},0);
  const side = run.point(1500,4000,75);
  near(side.x,6100-375/Math.sqrt(26));
  near(side.y,1500+75/Math.sqrt(26));
  const m = parse(base+walls+"  line X1,Y1 3000,-4000 X3,Y1 z:L1\n  line X1,Y1-100 X3,Y1+900 z:L2\n");
  const b = m.boundaries.find(v=>v.stations)!;
  assert.ok(b.route && typeof b.route !== "string");
  const start = {x:0,y:0}, end = {x:6000,y:0};
  const corner = wallPath(m,b,"/south",start,end,0,spanOn(spline(m,b.route),start,end));
  near(corner.len,10000);
  const face = corner.point(5000,4000,100);
  // The two tangents (0.6, ±0.8) each gain 0.1 along Y.
  for (const dy of [-0.7,0.9]) near((0.6*(face.y+3600)-dy*(face.x-3000))/Math.hypot(0.6,dy),100);
  const top = parse(base+"path /crown X1,Y1 cubic 2000,-800 4000,-800 X3,Y1\n"+walls+
    "  line X1,Y1 X3,Y1 z:L1\n  line /crown z:L2\n");
  const trace = wallPath(top,top.boundaries.find(v=>v.stations)!,"/south",start,end,0);
  assert.equal(trace.tx,1);
  assert.equal(trace.ty,0);
  assert.equal(trace.custom,true);
  const stops = trace.stops.sort((a,b)=>a-b);
  assert.ok(stops.length > 3);
  for (const [i,d] of stops.entries()) near(d+stops[stops.length-1-i]!,6000);
  const q = trace.point(0,4000,100);
  near(q.x,200/Math.sqrt(29));
  near(q.y,500/Math.sqrt(29));
  const rows=run.table([0,1500,4000])!;
  assert.deepEqual(rows.map(r=>r.z),[0,4000]);
  assert.deepEqual(rows.map(r=>r.line),[
    [{x:6000,y:0},{x:6000,y:1500},{x:6000,y:4000}],
    [{x:5800,y:0},{x:6100,y:1500},{x:6600,y:4000}],
  ]);
});

test("G12 G13 At each curved T the partition keeps two tangent faces until the return clears", () => {
  const tee=base.replace("X1..X3","X1..X2")+`space /L1/b room X2..X3 Y1..Y3
boundary /L1/a /out edge:N t:150
  line X1,Y3 arc X1+1500,Y3+150 X2,Y3
boundary /L1/a /out edge:W
boundary /L1/b /out edge:N t:150
boundary /L1/b /out edge:E
boundary /L1/a /L1/b t:100
  line X2,Y1 arc X2-200,Y2 X2,Y3
  window w:1000 h:1000 sill:500 from-start:100
  window w:1000 h:1000 sill:500 from-end:100
boundary /L1/b /out edge:S t:150
boundary /L1/a /out edge:S t:150
  line X1,Y1 arc X1+1500,Y1-150 X2,Y1
`;
  const curve = (offset:number) => tee.replace("from-start:100","from-start:"+offset).replace("from-end:100","from-end:"+offset);
  // A 4000 chord and 200 sagitta give radius 10100. At either end the
  // tangent in local coordinates towards the room is (-20,99)/101.
  const length = 20200*Math.asin(20/101);
  for (const offset of [75.95,100,350]) {
    const f = form(curve(offset));
    const ref = "/L1/a|/L1/b@0";
    const pieces = formBodies(f).filter(b=>b.of === "boundary" && b.ref === ref);
    const polys = pieces.map(b=>bodyRingAt(b,1200)).filter(p=>p.length);
    const trace = f.storeys!.traces.find(t=>t.ref === ref)!;
    near(trace.openings[0]!.from,offset);
    near(trace.openings[1]!.to,length-offset);
    for (const up of [true,false]) for (const sign of [-1,1]) {
      for (const y of [0,30]) for (const delta of [-0.01,0.01]) {
        const x = 3000+(sign*(50+delta)*101-20*y)/99;
        assert.equal(polys.some(poly=>pointIn({x,y:up ? y : 4000-y},poly,1e-5)),delta<0);
      }
      // With a jamb before the next sample the tangent ends at the
      // contact distance. Otherwise it reaches the next intact sample.
      const d = offset < 200 ? 75 : trace.distances[1]!;
      const stop = { x:3000+(-20*d+sign*50*99)/101, y:(99*d+sign*50*20)/101 };
      if (!up) stop.y = 4000 - stop.y;
      assert.ok(polys.flat().some(p=>Math.hypot(p.x-stop.x,p.y-stop.y)<1e-5));
      const cap = polys.flat().filter(p=>up ? p.y<0 : p.y>4000);
      assert.equal(cap.length,2);
      for (const p of cap) {
        const local = up ? p.y : 4000-p.y;
        const along = (-20*(p.x-3000)+99*local)/101;
        near(along,-(75*101+20*50)/99);
      }
    }
  }
  assert.deepEqual(checkDiagnostics(parse(curve(50))),[{
    code:"GEO03",line:9,severity:"error",message:"Wall join passes an opening or the opposite end on /L1/a|/L1/b@0",
  }]);
});

test("G37 A wall widening in X and narrowing in Y meets the roof halfway up its authored rise", () => {
  const input = base + walls + `roof /r level:L1 type:flat eave-z:3400 t:200
  outline X1-500,Y1-500 X3+500,Y1-500 X3+500,Y3+500 X1-500,Y3+500
`;
  const m = parse(input), f = form(input);
  const roof = roofFit(f.roofs![0]!,m.roofs![0]!,"L1");
  const lower = box(500,500,3000,2000);
  const pieces = roof.wall("/edge",1000,5400,lower,box(700,700,3800,1600));
  assert.equal(pieces.length,1);
  const body = pieces[0]!;
  assert.deepEqual(body.poly,lower);
  assert.deepEqual(body.bottom,[1000,1000,1000,1000]);
  assert.deepEqual(body.top,[3200,3200,3200,3200]);
  for (const [i,p] of box(600,600,3400,1800).entries()) {
    near(body.cap![i]!.x,p.x);
    near(body.cap![i]!.y,p.y);
  }
});

test("G14 G21 Only the foot of an inclined frame meets a raised floor and only its head meets the board", () => {
  const f = form(base+walls+"  line X1,Y1 X3,Y1 z:L1\n  line X1,Y1+800 X3,Y1+800 z:L2\n  door w:1000 h:2100\n");
  const door = f.openings[0]!;
  const at = (y:number) => box(2501,y,1,2);
  // The lower rail is at y = -50..50. The head lies at y = 370..470.
  f.storeys!.bodies.push(
    {of:"slab",kind:"floor",ref:"/r",poly:at(45),bottom:[-100,-100,-100,-100],top:[70,90,90,70]},
    {of:"slab",kind:"ceiling",ref:"/r",poly:at(465),bottom:[2050,2020,2020,2050],top:[2080,2050,2050,2080]},
  );
  assert.deepEqual(openingFit(f)(door,"/r"),{floor:90,ceiling:2020});
});

test("G27 K30 Two pieces touching at both ends keep separate contours at every orientation", () => {
  // These strips enclose a gap of area 8. At the two contacts a wrong
  // continuation encloses that gap in an outer loop and emits a hole.
  for (const scale of [1,0.01]) for (const angle of [0,0.37,1.05,1.9,2.82,3.7,4.8,5.7]) for (const reverse of [true,false]) {
    const edges = new ContourEdges();
    const point = (x:number,y:number): Pt => ({
      x:20+scale*(x*Math.cos(angle)-y*Math.sin(angle)),y:-8+scale*(x*Math.sin(angle)+y*Math.cos(angle)),
    });
    const a = point(0,0), b = point(8,0);
    const upper = [a,point(4,1),b,point(4,4)];
    const lower = [a,point(4,-3),b,point(4,-1)];
    for (const face of reverse ? [upper,lower] : [lower,upper])
      face.forEach((p,i)=>edges.add(p,face[(i+1)%4]!));
    const loops = edges.loops();
    assert.deepEqual(loops.map(q=>Math.round(signedArea(q)/scale**2)).sort((x,y)=>x-y),[8,12]);
    for (const loop of loops) {
      assert.equal(loop.length,4);
      assert.ok([upper,lower].some(q=>loop.every(p=>q.includes(p))));
    }
  }
});

test("G31 G38 G39 The surface definition identifies missing controls, missing thickness and crossing branches", () => {
  const fold = readFileSync("conformance/cases/folded-surface/main.muro","utf8");
  assert.throws(()=>parse(fold.replace(" X3-1000,Y1-1000,R+3000","")),{
    line:9,raw:"/fold: A surface needs a rectangular grid with 3n+1 controls in each direction",
  });
  assert.throws(()=>parse(fold.replace(" t:200","")),{
    line:9,raw:"/fold: A surface supplies its own footprint and elevations and requires t",
  });
  assert.deepEqual(checkDiagnostics(parse(fold.replaceAll("R+3000","R-2000"))),[{
    line:9,code:"GEO03",severity:"error",message:"/fold has crossing or coincident surface branches",
  }]);
});

test("G46 G48 A repeated landing and a stair wider than its arc diameter fail on the responsible row", () => {
  const stairs = readFileSync("conformance/cases/stair-path/main.muro","utf8");
  assert.throws(()=>parse(stairs.replace("flight G","landing G")),{
    line:12,raw:"Alternate named flights and landings under stair:path at /L1/s",
  });
  const arc = stairs.slice(0,stairs.indexOf("path /one")) + `path /curve X1+1000,Y1+2000 arc X1+3000,Y1+4000 X1+5000,Y1+2000
space /L1/s stair X1..X2 Y1..Y2 stair:path
  flight Loop /curve width:4200 risers:18
  construction waist:180 rail:900 side:left
space /L2/s stair X1..X2 Y1..Y2
stack s L1..L2 type:stair`;
  assert.throws(()=>parse(arc),{line:8,raw:"Folded or collapsed stair offset on /L1/s/Loop"});
});

test("D17 A sloping floor 50 above the threshold identifies the misplaced connection in section", () => {
  const bay = readFileSync("conformance/cases/coordinated-parts/main.muro","utf8");
  const f = deriveBase(parse(bay.replace("room X1..X2 Y1..Y2","room X1..X2 Y1..Y2\n  floor X1,L1 X2,L1+100")));
  assert.throws(()=>sectionForm(f,{axis:"X",at:3000,look:"W"}),{
    message:"Detail /L1/a|/out@3/0 at line 35 misses floor finish on /L1/a",
  });
});

test("G06 G07 A component must lie wholly behind the inward arc at the room edge", () => {
  const room = (d:number) => parseFiles({
    "main.muro":base.replace("space /out","asset WM component w:600 d:600 plan-svg:./wm.svg\nspace /out")+
      "  area X1+2500..X1+3500 Y1+"+d+"..Y1+"+(d+1000)+" name:desk asset:WM\n"+walls+
      "  line X1,Y1 arc X2,Y1+1000 X3,Y1\n",
    "wm.svg":'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600"><rect width="600" height="600"/></svg>',
  },"main.muro");
  assert.throws(()=>deriveBase(room(0)),{message:"Component crosses the deformed edge: desk"});
  const m = room(1200);
  assert.deepEqual(checkDiagnostics(m),[]);
  assert.deepEqual(deriveBase(m).components![0]!.footprint,box(2700,1400,600,600));
  const desks=parseFiles({
    "main.muro":base.replace("space /out","asset WM component w:600 d:600 plan-svg:./wm.svg\nspace /out")+
      "  area X2..X3 Y2..Y3 name:desk9 asset:WM\n  area X1..X2 Y2..Y3 name:desk1 asset:WM\n"+
      walls+"  line X1,Y1 arc X2,Y1+1000 X3,Y1\n",
    "wm.svg":'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600"><rect width="600" height="600"/></svg>',
  },"main.muro");
  assert.deepEqual(deriveBase(desks).components!.map(d=>[d.area,d.footprint]),[
    ["desk1",box(1200,2700,600,600)],["desk9",box(4200,2700,600,600)],
  ]);
});

test("G20 G21 A lowered upper floor leaves exactly one board on each side of its step", () => {
  const source = base + "  area X1..X3 Y1..Y3 name:drop ceiling-z:L1+2400\n" + walls + `  top L2
space /L2/b room X1..X3 Y1..Y3
  area X1..X2 Y1..Y3 name:low floor-z:L2-1300
boundary /L2/b /out
`;
  const f = form(source);
  const pieces = Array.from(formBodies(f));
  assert.ok(pieces.every(Boolean));
  assert.equal(pieces.filter(p=>p.of==="boundary" && p.ref==="/L1/a|/out@0").length,1);
  const boards = pieces.filter(p=>p.ref==="/L1/a" && p.kind==="ceiling");
  near(areaOf(boards.map(b=>b.poly)),24e6);
  for (const b of boards) {
    const left = b.poly.every(p=>p.x<=3000);
    assert.ok(left || b.poly.every(p=>p.x>=3000));
    assert.deepEqual(b.bottom,b.poly.map(()=>2400));
    assert.deepEqual(b.top,b.poly.map(()=>left ? 2500 : 2800));
    assert.deepEqual(b.cap,b.poly);
  }
});

test("G13 G37 A return meeting a slope is divided where the underside reaches its neighbour's head", () => {
  const f = form(base + walls + `  top L1+3300
roof /lid level:L1 type:shed eave-z:3000 high-z:3900 rise:+Y t:200
  outline X1-500,Y1-500 X3+500,Y1-500 X3+500,Y3+500 X1-500,Y3+500
`);
  const b = f.boundaries.find(b=>b.segment.edgeOfA === "E")!;
  near(b.material!.z1,3601);
  const split = 500*5000/900-500;
  const panels = formBodies(f).filter(p=>p.ref === b.ref);
  assert.equal(panels.length,3);
  const spans = panels.map(p=>[Math.min(...p.poly.map(v=>v.y)),Math.max(...p.poly.map(v=>v.y)),
    Math.min(...p.bottom),Math.min(...p.top),Math.max(...p.top)]).sort((a,b)=>a[0]!-b[0]! || a[2]!-b[2]!);
  for (const [i,row] of [[100,split,0,2908,3300],[split,3950,0,3300,3300],[split,3950,3300,3300,3601]].entries())
    row.forEach((v,j)=>near(spans[i]![j]!,v));
});

test("G13 G37 A changing wall tilt cannot duplicate its projected material across a ridge", () => {
  const input = base+walls+`  line X1,Y1 X3,Y1 z:L1
  line X1,Y1-200 X3,Y1+600 z:L2
roof /r level:L1 type:gable eave-z:3200 high-z:3900 ridge-axis:Y t:200
  outline X1-500,Y1-1000 X3+500,Y1-1000 X3+500,Y3+500 X1-500,Y3+500
`;
  assert.doesNotThrow(()=>checkDiagnostics(parse(input)));
  assert.deepEqual(checkDiagnostics(parse(input)),[{
    line:11,code:"GEO03",severity:"error",message:"A projected roof covers material twice at /L1/a|/out@3",
  }]);
});

test("G04 G06 G08 G12 G16 A named arc supplies one radius and station system to the room, segment, opening and profile", () => {
  const source = base.replace("room","room name:Lab") +
    `  floor X1,L1 X3,L1+200
  ceiling Y1,L1+2500 Y3,L1+2700
path /edge X1,Y1 arc X2,Y1-1000 X3,Y1
` + walls + `  line /edge
  window w:1200 h:1100 sill:900
  seg w:200 from-start:500
`;
  // The arc through (0,0), (3000,-1000), (6000,0) has centre (3000,4000).
  const m = parse(source), f = form(source);
  const half = Math.asin(3/5), length = 10000*half;
  const area = 24 + 25*(half-0.48);
  const at = (s:number,r=5000) => ({
    x:3000+r*Math.sin(s/5000-half),y:4000-r*Math.cos(s/5000-half),
  });
  const point = (p:Pt,q:Pt) => {
    near(p.x,q.x);
    near(p.y,q.y);
  };
  const resolved = m.spaces.get("/L1/a")!.curvedRegion!;
  near(resolved.areaM2,area);
  near(areaOf(resolved.pieces),signedArea(resolved.outline),0.001);
  const boundary = m.boundaries.find(b=>b.route === "/edge")!;
  const placed = placeOpening(m,boundary,boundary.openings[0]!);
  assert.ok("path" in placed && placed.path);
  near(placed.path.station,length/2);
  near(placed.cx,3000);
  near(placed.cy,-1000);
  const g = f.segs[0]!;
  assert.deepEqual(g.stations,[500,700]);
  point({x:g.cx,y:g.cy},at(600));
  const footprint = g.footprint!;
  point(footprint[0]!,at(500,5100));
  point(footprint[footprint.length/2-1]!,at(700,5100));
  point(footprint[footprint.length/2]!,at(700,4900));
  point(footprint.at(-1)!,at(500,4900));
  const storeys = f.storeys!;
  assert.equal(storeys.tolerance,0.45);
  assert.deepEqual(storeys.eaves,[]);
  assert.deepEqual(storeys.ridges,[]);
  assert.equal(storeys.curves.length,1);
  assert.equal(storeys.curves[0]!.name,"/edge");
  assert.deepEqual(storeys.curves[0]!.spans,[]);
  near(storeys.curves[0]!.length,length);
  assert.equal(storeys.rooms.length,1);
  const room = storeys.rooms[0]!;
  assert.deepEqual([room.ref,room.name,room.level,room.use,room.floor,room.void],["/L1/a","Lab","L1","room",0,false]);
  assert.deepEqual(room.features,[]);
  near(room.area,area);
  const floor = [{x:0,z:0},{x:6000,z:200}], ceiling = [{y:0,z:2500},{y:4000,z:2700}];
  assert.deepEqual(room.floorProfile,floor);
  assert.deepEqual(room.ceilingProfile,ceiling);
  near(signedArea(room.outline),area*1e6,length*0.45);
  const profile = f.profile!;
  assert.equal(profile.level,"L1");
  assert.equal(profile.tolerance,0.45);
  assert.deepEqual(profile.floor,floor);
  assert.deepEqual(profile.ceiling,ceiling);
  assert.deepEqual(profile.areas,[]);
  assert.deepEqual(profile.bodies,storeys.bodies);
  near(profile.centreArea,area);
  assert.equal(profile.walls.length,4);
  const wall = profile.walls.find(w=>w.ref === "/L1/a|/out@3")!;
  near(wall.length,length);
  assert.equal(wall.dy,0);
  for (const arc of [wall.arc!,spline(m,m.paths![0]!).circle!]) {
    near(arc.cx,3000);
    near(arc.cy,4000);
    near(arc.r,5000);
    near(arc.a,-Math.PI/2-half);
    near(arc.turn,2*half);
  }
  assert.equal(storeys.traces.length,4);
  const trace = storeys.traces.find(t=>t.ref === "/L1/a|/out@3")!;
  assert.deepEqual([trace.level,trace.curve,trace.k,trace.datum],["L1","/edge",0,0]);
  assert.deepEqual(trace.cubics,[]);
  near(trace.len,length);
  assert.equal(trace.normals.length,trace.distances.length);
  assert.equal(trace.line.length,trace.distances.length);
  const interval:Pt[] = [];
  for (const [i,s] of trace.distances.entries()) {
    point(trace.line[i]!,at(s));
    point(trace.normals[i]!,{x:-Math.sin(s/5000-half),y:Math.cos(s/5000-half)});
    if (Math.abs(s-length/2)<=600.00001) interval.push(at(s));
  }
  assert.equal(trace.openings.length,1);
  const opening = trace.openings[0]!;
  near(opening.from,length/2-600);
  near(opening.to,length/2+600);
  assert.equal(opening.points.length,interval.length);
  interval.forEach((p,i)=>point(opening.points[i]!,p));
  const withCourt=parse(base.replace("X1..X3 Y1..Y3","cell:X1,Y1;X3,Y1;X3,Y3;X1,Y3")+
    "  hole X1+1000,Y1+1000 X2,Y1+1000 X2,Y2 X1+1000,Y2\n"+walls+
    "  line X1,Y1 arc X2,Y1-1000 X3,Y1\nspace /L1/b room X1+1000..X2 Y1+1000..Y2\nboundary /L1/a /L1/b\n");
  assert.deepEqual(checkDiagnostics(withCourt),[]);
  const court=withCourt.spaces.get("/L1/a")!.curvedRegion!;
  assert.equal(court.rings!.length,2);
  const inner=court.rings!.find(q=>signedArea(q)<0)!;
  near(signedArea(inner),-2e6);
  assert.deepEqual(new Set(inner),new Set(box(1000,1000,2000,1000)));
  near(court.areaM2,22+25*(Math.asin(0.6)-0.48));
});

test("G40 G44 G54 Two named flights turn at 1670 with independent rise counts, rail stations and plan arrows", () => {
  const source = readFileSync("conformance/cases/stair-path/main.muro","utf8");
  const m = parse(source);
  assert.deepEqual(m.spaces.get("/L1/s")!.stair!.parts,[
    {kind:"flight",name:"F",path:"/one",line:10,width:1200,risers:10},
    {kind:"landing",name:"M",path:"/pad",line:11,z:"L1+1670"},
    {kind:"flight",name:"G",path:"/two",line:12,width:1200,risers:10},
  ]);
  const f = form(source);
  const run = f.runs[0]!;
  assert.deepEqual([run.path,run.device,run.form,run.level,run.upper,run.up,run.turn,run.entry,run.lanes],
    ["/L1/s","stair","path","L1","L2","N","R",0,1]);
  near(run.length,5400);
  near(run.going,5400);
  near(run.slope,1730/2700);
  near(run.tread!,300);
  assert.equal(run.risers,20);
  assert.equal(run.riser,173);
  assert.equal(run.width,1200);
  assert.deepEqual(run.parts.map(p=>[p.name,p.z0,p.z1]),[["F",0,1670],["M",1670,1670],["G",1670,3400]]);
  const body = run.solids.filter(q=>q.component === "stair");
  assert.equal(body.length,19);
  const platform = body[9]!;
  assert.deepEqual([platform.part,platform.step,platform.z1],["M",undefined,1670]);
  for (const [i,p] of run.parts.entries()) {
    near(p.t0,0);
    near(p.t1,i===1 ? 1200 : 2700);
    near(p.s0,0);
    near(p.s1,1200);
    assert.equal(p.reversed,false);
    near(Math.abs(signedArea(p.outline!)),1200*(i===1 ? 1200 : 2700),0.001);
    if (i===1) continue;
    assert.equal(p.stations!.length,10);
    for (const [j,q] of p.stations!.entries()) {
      near(q.d,j*300);
      near(q.left.x,i===0 ? 600 : 1800+j*300);
      near(q.left.y,i===0 ? 1000+j*300 : 4900);
      near(q.right.x,i===0 ? 1800 : 1800+j*300);
      near(q.right.y,i===0 ? 1000+j*300 : 3700);
      if (j===9) continue;
      const step = body[(i===0 ? 0 : 10)+j]!;
      assert.equal(step.part,i===0 ? "F" : "G");
      assert.equal(step.step,j+1);
      near(step.z1,i===0 ? 167*(j+1) : 1670+173*(j+1));
    }
  }
  // Seven completed treads lie below the 1200 cut. The landing view
  // traces both flights in reverse from their upper ends.
  for (const [i,plan] of f.plans.entries()) {
    const arrows = plan.entities.filter(e=>e.role === "arrow");
    assert.equal(arrows.length,i===0 ? 1 : 2);
    for (const [j,a] of arrows.entries()) {
      assert.deepEqual([a.of,a.ref,a.class,a.anchor!.up],["run","/L1/s",i===0 ? "cut" : "below",i===0]);
      assert.equal(a.lines!.length,i===0 ? 7 : 9);
      for (const [k,e] of a.lines!.entries()) {
        near(e.x1,j===0 ? 1200 : 4500-k*300);
        near(e.x2,j===0 ? 1200 : 4200-k*300);
        near(e.y1,j===1 ? 4300 : i===0 ? 1000+k*300 : 3700-k*300);
        near(e.y2,j===1 ? 4300 : i===0 ? 1300+k*300 : 3400-k*300);
      }
    }
  }
  // The arrival contacts the north side of the 1500 wide edge.
  // An adjacent patch touching only the left endpoint contributes no span.
  const edge={left:{x:3000,y:2000},right:{x:4500,y:2000}};
  for(const [row,h] of [["area X1..X2 Y1..Y3 name:step floor-z:L1+200",0],
    ["floor Y1,L1 Y3,L1+400",200]] as const) {
    const landing=parse(base+"  "+row+"\n"+walls);
    assert.doesNotThrow(()=>runFloor(landing,[landing.spaces.get("/L1/a")!],edge,0,true));
    near(runFloor(landing,[landing.spaces.get("/L1/a")!],edge,0,true),h);
  }
});

const windowRow="  window w:1000 h:1200 sill:700\n";
const leanWindow=base+walls+"  line X1,Y1 X3,Y1 z:L1\n  line X1,Y1+800 X3,Y1+800 z:L2\n"+windowRow;
const gable=base+walls+`  top L2
roof /g level:L1 type:gable ridge-axis:Y eave-z:3300 high-z:4000 t:200
  outline X1-500,Y1-500 X3+500,Y1-500 X3+500,Y3+500 X1-500,Y3+500
`;
type Fitted=ReturnType<typeof form>;
function inspect(source:string,change?:(f:Fitted)=>Scene|void) {
  const f=form(source);
  const scene=change?.(f);
  const a:Audit={checks:{},errors:[],warnings:[]};
  auditGeometry(parse(source),f,a,scene||undefined);
  return a.errors;
}

test("K41 G11 The audit distinguishes a missing, duplicated, shifted and nonfinite room cut",()=>{
  const cell=(f:Fitted)=>f.plans[0]!.entities.find(e=>e.class==="cut" && e.of==="space")!;
  assert.deepEqual(cell(form(leanWindow)).polygon,box(0,240,6000,3760));
  assert.deepEqual(inspect(leanWindow),[]);
  const absent="Missing plan cut on L1 space /L1/a";
  assert.deepEqual(inspect(leanWindow,f=>{ cell(f).polygon=[]; }),[absent]);
  assert.deepEqual(inspect(leanWindow,f=>{ f.plans[0]!.entities.push(structuredClone(cell(f))); }),
    ["Duplicate plan cut on L1 space /L1/a"]);
  assert.deepEqual(inspect(leanWindow,f=>{ cell(f).polygon=box(20,240,6000,3760); }),
    [absent,"L1 cut disagrees with scene space /L1/a"]);
  assert.deepEqual(inspect(leanWindow,f=>{ cell(f).polygon=box(NaN,240,6000,3760); }),
    ["Invalid plan cut on L1 space /L1/a",absent]);
  assert.deepEqual(inspect(leanWindow,f=>{ f.plans.pop(); }),["Missing plan on L2"]);
  assert.deepEqual(inspect(leanWindow,f=>{ f.spaces[0]!.areaM2=25; }),
    ["Area disagrees with plan /L1/a","Area schedule mismatch L1"]);
});

test("K41 G11 G14 The opening audit checks the host, wall station, fitted trace and both vertical limits",()=>{
  const ref="/L1/a|/out@3/0";
  const bad="Opening position mismatch "+ref;
  assert.deepEqual(inspect(leanWindow,f=>{ f.openings[0]!.boundary=-1; }),["Unknown opening host "+ref]);
  assert.deepEqual(inspect(leanWindow,f=>{ f.storeys!.traces=[]; }),["Missing opening trace "+ref]);
  assert.deepEqual(inspect(leanWindow,f=>{ f.openings[0]!.cx+=1; }),[bad]);
  assert.deepEqual(inspect(base+walls+windowRow,f=>{ f.openings[0]!.cx+=1; }),
    [bad,"Missing plan cut on L1 opening "+ref,"L1 cut disagrees with scene opening "+ref]);
  const errors=inspect(leanWindow,f=>{
    for(const b of f.storeys!.bodies.filter(b=>b.of==="opening")) b.top=b.top.map(z=>z===1900 ? 1890 : z);
  });
  assert.deepEqual(errors.filter(s=>s.startsWith("Opening ")),["Opening height mismatch "+ref,"Opening body mismatch "+ref]);
});

test("K41 G17 G26 The audit rejects a shifted room floor, absent or inverted ceiling and slab in a void",()=>{
  assert.deepEqual(inspect(leanWindow,f=>{
    const b=f.storeys!.bodies.find(b=>b.of==="space")!;
    b.bottom=b.bottom.map(()=>1);
  }),["Room floor mismatch /L1/a","Missing plan cut on L1 space /L1/a"]);
  assert.deepEqual(inspect(leanWindow,f=>{
    f.storeys!.bodies=f.storeys!.bodies.filter(b=>b.kind!=="ceiling");
  }),["Missing ceiling /L1/a"]);
  assert.deepEqual(inspect(leanWindow,f=>{
    const b=f.storeys!.bodies.find(b=>b.kind==="ceiling")!;
    b.top=b.top.map(()=>1000);
  }),["Invalid or inverted body slab /L1/a ceiling","Slab elevation mismatch /L1/a ceiling"]);
  const well=base+walls+`  top L2
space /L2/void void X2..X3 Y2..Y3 void:1
boundary /L2/void /L1/a type:void
boundary /L2/void /out
`;
  assert.deepEqual(inspect(well),[]);
  assert.deepEqual(inspect(well,f=>{
    const poly=box(3200,2200,100,100);
    f.storeys!.bodies.push({of:"slab",kind:"floor",ref:"/L2/void",level:"L2",poly,cap:poly,
      bottom:poly.map(()=>3800),top:poly.map(()=>4000)});
  }),["Slab elevation mismatch /L2/void floor","Floor in void /L2/void"]);
});

test("K41 G37 The scene inventory, room cap, roof face and roof solid are independently observable",()=>{
  assert.deepEqual(inspect(leanWindow,f=>{
    const s=structuredClone(sceneOf(f));
    s.nodes.push(s.nodes.find(n=>n.role==="volume")!);
    return s;
  }),["Scene body count mismatch"]);
  assert.deepEqual(inspect(leanWindow,f=>{
    const s=structuredClone(sceneOf(f)), volume=s.nodes.find(n=>n.role==="volume")!;
    volume.solid!.top=volume.solid!.top.map(z=>z+1);
    return s;
  }),["Scene mismatch at space /L1/a room"]);
  assert.deepEqual(inspect(gable),[]);
  assert.deepEqual(inspect(gable,f=>{ f.roofs![0]!.faces[0]!.vertices[0]!.z+=1; }),["Roof face mismatch /g"]);
  assert.deepEqual(inspect(gable,f=>{ f.storeys!.bodies.find(b=>b.of==="roof")!.top[0]!+=1; }),["Roof body mismatch /g"]);
});

test("G11 G37 Roof fitting preserves the two planes, facet numbers and source of every invalid joint",()=>{
  const decl=parse(gable).roofs![0]!;
  const roof=form(gable).roofs![0]!;
  roof.faces.forEach((face,i)=>{ face.facet=i; });
  const fit=roofFit(roof,decl,"L1");
  assert.equal(fit.ref,"/g");
  assert.deepEqual(fit.bodies.map(b=>b.facet),[0,1]);
  for(const [i,p] of fit.panels.entries()) {
    near(p.a,i===0 ? 0.2 : -0.2);
    near(p.b,0);
    near(p.c,i===0 ? 3200 : 4400);
    near(p.z({x:3000,y:1000}),3800);
  }
  const invalid=(change:Partial<typeof roof>,reason:string)=>{
    assert.throws(()=>roofFit({...roof,...change},decl,"L1"),{line:13,raw:"/g "+reason});
  };
  invalid({thickness:0},"requires complete, explicit panels, a positive thickness and the room level");
  invalid({faces:roof.faces.slice(0,1)},"requires complete panels within the perimeter");
  const shifted=structuredClone(roof.faces);
  for(const p of shifted[1]!.vertices) p.z+=1;
  invalid({faces:shifted},"has a discontinuity at a panel joint");
  assert.throws(()=>orderCovers(fit,roofFit({...roof,ref:"/second"},decl,"L1")),
    {message:"Overlapping roofs /g and /second intersect in height"});
  const ring=box(100,200,300,400);
  assert.deepEqual(mapRing({x:250,y:400},ring,box(0,0,400,100)),{x:200,y:50});
  assert.throws(()=>mapRing(ring[0]!,[...ring].reverse(),ring),{message:"Reversed moving room cell"});
  assert.throws(()=>mapRing({x:99,y:200},ring,ring),{message:"Point outside moving room cell"});
});

test("G38 G39 The overlapping skins of a folded roof keep matched cap vertices on every clipped cell",()=>{
  const f=form(readFileSync("conformance/cases/folded-surface/main.muro","utf8"));
  const parts=formBodies(f).filter(b=>b.of==="roof");
  near(areaOf(parts.map(b=>b.poly)),108e6,0.1);
  for(const b of parts) {
    assert.deepEqual(b.cap,b.poly);
    for(const [i,p] of b.poly.entries()) {
      const z=b.top[i]!;
      near(z,b.top.some(v=>v>4000.000001) ? 12000-p.x : 4000);
      near(b.bottom[i]!,b.top.some(v=>v>4000.000001) ? Math.max(4000,z-200) : 3800);
    }
  }
});

const baySample=readFileSync("conformance/cases/coordinated-parts/main.muro","utf8");
const sectionCut={axis:"X",at:3000,look:"W"} as const;

test("D05 D06 The front diagonal uses the 1200 width, 1400 rise and floor elevation in either view",()=>{
  const source=baySample.replace("  section dim","  elevation line Mark fine 0,700 1200,2100\n  section dim")
    .replace("L1 0","L1 100");
  const f=form(source);
  for(const look of ["N","S"] as const) {
    const view=sectionForm(f,{axis:"Y",at:look==="N" ? -1000 : 6000,look});
    const front=openingFront(f,view,f.openings[0]!,f.detailInstances![0]!);
    assert.deepEqual(front.map(p=>[p.id,p.kind,p.material]),[["Mark","line","fine"]]);
    const line=front[0]!.points, sign=look==="N" ? 1 : -1;
    assert.deepEqual(line[0],{x:sign*2400,y:800});
    assert.deepEqual(line.at(-1),{x:sign*3600,y:2200});
    for(const p of line) near((p.x*sign-2400)*7,(p.y-800)*6);
  }
});

test("G11 G17 Section depths and finish marks resolve separately on a crossing and on a coincident edge",()=>{
  const v=verticalViews(form(leanWindow));
  for(const at of [3000,6000,7000]) {
    const sheet=v.section({...sectionCut,at});
    const slabs=sheet.entities.filter(e=>e.of==="slab");
    assert.equal(slabs.length,3);
    for(const e of slabs) {
      const finish=e.kind==="ceiling" ? 2770 : e.kind==="roof" ? 4000 : 0;
      assert.equal(e.depth,Math.max(0,at-6000));
      assert.equal(e.class,at===7000 ? "beyond" : "cut");
      assert.deepEqual(v.levels.get(e),Array(at===7000 ? 4 : 2).fill(finish));
    }
  }
});

test("D17 D18 All four projected profiles and the clip follow the opening depth and the intermediate wall bend",()=>{
  for(const bent of [false,true]) {
    const line="  line X1,Y1 X2,Y1 z:L1\n"+
      (bent ? "  line X1,Y1+400 X2,Y1+400 z:L1+1513\n  line X1,Y1 X2,Y1 z:R\n"
        : "  line X1,Y1+400 X2,Y1+400 z:R\n");
    const source=baySample.replace("  window",line+"  window")
      .replace("scope:both","scope:opening").replace(/  section replace floor .*/,"");
    const f=form(source);
    const offset=(z:number)=>bent ? (z<=1513 ? 400*z/1513 : 400*(4000-z)/2487) : z/10;
    for(const look of ["W","E"] as const) {
      const sign=look==="W" ? 1 : -1;
      const view=sectionForm(f,{...sectionCut,look});
      assert.equal(view.replacements?.length,1);
      const r=view.replacements![0]!;
      assert.deepEqual([r.ref,r.boundaryRef,r.detail,r.centre,r.across,r.floor,r.fullPaths],
        ["/L1/a|/out@3/0","/L1/a|/out@3","Bay",0,sign,0,true]);
      const max=bent ? 500 : 340;
      assert.deepEqual(r.clip,{left:sign===1 ? -100 : -max,right:sign===1 ? max : 100,bottom:0,top:2400});
      near(Math.abs(signedArea(r.outline!)),200*2400);
      const rectangles=[
        ["Glass",0,700,8,1400],["Lower",-100,0,200,700],
        ["Upper",-100,2100,200,300],["Threshold",100,-25,500,25],
      ] as const;
      assert.deepEqual(r.paths.map(p=>p.id),rectangles.map(row=>row[0]));
      assert.deepEqual(r.projected?.map(p=>p.id),rectangles.map(row=>row[0]));
      for(const [i,[,x,y,w,h]] of rectangles.entries()) {
        const points=r.projected![i]!.points;
        const local=points.map(p=>({x:sign*p.x-offset(p.y),y:p.y}));
        near(Math.abs(signedArea(local)),w*h);
        for(const corner of box(x,y,w,h))
          assert.ok(local.some(p=>Math.hypot(p.x-corner.x,p.y-corner.y)<1e-6));
      }
    }
    if(bent) {
      const spec={cut:{x1:3000,y1:0,x2:4500,y2:1000}};
      assert.doesNotThrow(()=>sectionForm(f,spec));
      assert.equal(sectionForm(f,spec).replacements,undefined);
    }
  }
});

test("D17 D18 Replacement conflicts identify the owner, exact source and wall or slab at the same cut",()=>{
  for(const [kind,shape,region,owner] of [
    ["wall","-100,200 -80,200 -80,500 -100,500","-100,100 100,500","/L1/a|/out@3"],
    ["floor","200,-180 400,-180 400,-150 200,-150","Pad.p1 Pad.p3","/L1/a"],
    ["ceiling","200,2980 400,2980 400,2990 200,2990","Pad.p1 Pad.p3","/L1/a"],
  ]) {
    const input=baySample.replace("detail Bay",`detail Patch joint
  section part Pad finish ${shape}
  section replace ${kind} ${region}
detail Bay`).replace("  window","  attach P Patch at:0.5 span:500\n  window");
    const f=form(input);
    assert.throws(()=>sectionForm(f,sectionCut),{
      message:"Overlapping replacements of "+owner+" by /L1/a|/out@3/0 at line 38 and /L1/a|/out@3#P at line 37"});
  }
  const triangle=form(base+`detail Patch joint
  section part Corner wood -80,0 80,0 -80,800
  section replace wall -100,0 100,900
`+walls+"  attach P Patch at:0.5 span:600\n");
  assert.doesNotThrow(()=>sectionForm(triangle,sectionCut));
  const selected=sectionForm(triangle,sectionCut).replacements!;
  assert.equal(selected.length,1);
  assert.deepEqual(selected[0]!.clip,{left:-100,right:100,bottom:0,top:900});
  assert.deepEqual(selected[0]!.paths.map(p=>p.id),["Corner"]);
});

test("D18 The slab connections must span the complete 500 threshold and 580 lining",()=>{
  const f=form(baySample);
  const s=sectionForm(f,sectionCut);
  assert.deepEqual(s.replacements![0]!.joins,[
    {kind:"ceiling",ref:"/L1/a",from:100,to:680,z:2970},
    {kind:"floor",ref:"/L1/a",from:100,to:600,z:0},
  ]);
  const remains=(kind:string)=>areaOf(s.entities.filter(e=>e.class==="cut" && e.kind===kind)
    .map(e=>e.polygon.map(({u:x,z:y})=>({x,y}))));
  near(remains("ceiling"),(5000-580)*30);
  near(remains("floor"),(5000-500)*200);
  for(const kind of ["ceiling","floor"]) {
    const broken=form(baySample);
    broken.slabs.find(b=>b.kind===kind)!.outline=box(0,0,6000,400);
    assert.throws(()=>sectionForm(broken,sectionCut),{
      message:"Incomplete "+kind+" connection at /L1/a|/out@3/0 at line 34"});
  }
});

test("K41 G17 Narrow, flush and raised local floors select their own finish at the centre of the cell",()=>{
  for(const patch of [
    "X1..X1+1 Y1..Y3 name:west floor-z:L1+200",
    "X1..X3 Y1..Y1+1 name:south floor-z:L1+200",
    "X1..X2 Y1..Y2 name:flush floor-z:L1",
  ]) {
    const source=base+"  area "+patch+"\n"+walls+"  top L2\n";
    assert.deepEqual(inspect(source),[]);
    const platforms=formBodies(form(source)).filter(b=>b.kind==="platform");
    near(areaOf(platforms.map(b=>b.poly)),patch.includes("west") ? 4000 : patch.includes("south") ? 6000 : 0);
  }
});

test("K41 G11 A translating wall intersects the fixed block between the two contact elevations",()=>{
  for(const d of [100,500]) {
    const errors=inspect(leanWindow,f=>{
      const add=(ref:string,poly:Pt[],cap:Pt[])=>f.storeys!.bodies.push({
        of:"boundary",kind:"wall",ref,poly,cap,level:"L1",
        bottom:poly.map(()=>5000),top:poly.map(()=>6000),
      });
      add("/moving",box(0,0,50,100),box(1000,0,50,100));
      add("/fixed",box(d,0,100,100),box(d,0,100,100));
    });
    // The moving east edge first reaches x=d after d−50 mm of rise.
    // The west edge passes the fixed east edge after d+100 mm of rise.
    const z=d===500 ? 5500 : 5000+d-25;
    assert.deepEqual(errors.filter(s=>s.startsWith("Material intersection")),[
      "Material intersection at z="+z+" mm between boundary /fixed wall and boundary /moving wall",
    ]);
  }
});

test("D17 A line through a jamb without both host faces at the sill preserves all four ordinary opening cuts",()=>{
  const source=baySample.replace("  window",`  line X1,Y1 X2,Y1 z:L1
  line X1,Y1+400 X2,Y1+400 z:L1+1513
  line X1,Y1 X2,Y1 z:R
  window`).replace("scope:both","scope:opening").replace(/  section replace floor .*/,"");
  const f=form(source);
  const spec={cut:{x1:2450,y1:0,x2:3450,y2:1000}};
  assert.doesNotThrow(()=>sectionForm(f,spec));
  const view=sectionForm(f,spec);
  assert.equal(view.replacements,undefined);
  assert.equal(view.entities.filter(e=>e.of==="opening" && e.class==="cut").length,4);
  assert.deepEqual(view,sectionForm({...f,detailInstances:undefined},spec));
});

test("D17 A two millimetre extension outside the section clip remains along the sill and lintel",()=>{
  const f=form(baySample);
  const wall=f.boundaries.find(b=>b.ref==="/L1/a|/out@3")!;
  for(const b of wall.material!.panels) for(const p of b.footprint) if(p.y===100)p.y+=2;
  const s=sectionForm(f,sectionCut);
  const polygons=s.entities.filter(e=>e.ref===wall.ref && e.class==="cut")
    .map(e=>e.polygon.map(p=>({x:p.u,y:p.z})));
  near(areaOf(polygons),200*1600+2*(700+1900));
});

test("K41 G16 G17 The last ceiling vertex and an extra platform on a flush area remain subject to the audit",()=>{
  const slope=base+"  ceiling Y1,L1+2400 Y3,L1+3100\n"+walls+"  top L2\n";
  assert.deepEqual(inspect(slope),[]);
  assert.deepEqual(inspect(slope,f=>{
    const b=f.storeys!.bodies.find(b=>b.kind==="ceiling")!;
    const air=f.storeys!.bodies.find(b=>b.of==="space")!;
    b.bottom=b.bottom.map((z,i)=>i===3 ? z+1 : z);
    b.top=b.top.map((z,i)=>i===3 ? z+1 : z);
    air.top=b.bottom.slice();
  }),["Slab elevation mismatch /L1/a ceiling"]);
  const flush=base+"  area X1..X2 Y1..Y2 name:flush floor-z:L1\n"+walls+"  top L2\n";
  assert.deepEqual(inspect(flush,f=>{
    const poly=box(0,0,3000,2000);
    f.storeys!.bodies.push({kind:"platform",ref:"/L1/a",of:"slab",level:"L1",
      poly,cap:poly,bottom:poly.map(()=>0),top:poly.map(()=>0)});
  }),["Slab elevation mismatch /L1/a platform"]);
});
