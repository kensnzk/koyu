import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { parse } from "../src/core/parse.js";
import { parseFile } from "../src/parse-file.js";
import { toCanonical } from "../src/core/model.js";
import { semanticDiff } from "../src/core/diff.js";
import { checkDiagnostics } from "../src/core/diagnose.js";
import { derive } from "../src/core/derive.js";
import { formBodies } from "../src/core/bodies.js";
import { sectionForm } from "../src/core/section.js";
import { areaOf, rectToPoly, unionArea, pointIn, overlaps } from "../src/core/poly.js";
import { auditGeometry } from "../src/geometry-audit.js";
import { verticalRuns } from "../src/core/vertical.js";
import { planMarks } from "../src/draw/marks.js";
import { stairDetail } from "../src/draw/developed.js";

const source=readFileSync("conformance/cases/stair-path/main.muro","utf8");
const library="test/fixtures/stair-library/main.muro";
const close=(x:number,y:number)=>assert.ok(Math.abs(x-y)<1e-5,x+" != "+y);
const errors=(src:string)=>checkDiagnostics(parse(src)).filter(q=>q.severity==="error");

test("stair rows preserve names, canonical identity, semantic edits and source exceptions",()=>{
  const a=parse(source),b=parse("\n"+source.replace("width:1200 risers:10","risers:10 width:1200"));
  assert.equal(toCanonical(a),toCanonical(b));
  assert.deepEqual(semanticDiff(a,b).spaces.changed,[]);
  const c=parse(source.replace("rail:900","rail:875"));
  assert.equal(semanticDiff(a,c).spaces.changed[0]!.fields[0]!.field,"stair");
  assert.equal(JSON.parse(toCanonical(a)).spaces["/L1/s"].stair.parts[1].z,"L1+1670");
  const before=toCanonical(a);
  derive(a);
  assert.equal(toCanonical(a),before);
  for(const [from,to] of [
    ["2.0.0","1.9"],["stair:path","stair:N"],["stair:path","stair:path entry:500"],
    ["risers:10","risers:1"],["width:1200","width:1200 width:1000"],["width:1200","width:NaN"],
    ["width:1200","width:1200 bogus:1"],["flight G","flight F"],["flight G","landing G"],
    ["landing M /pad","landing M /missing"],["X1+600,Y1+4900 X1+600,Y1+3700","X1+600,Y1+4900"],
    ["L1+1670","L1-12"],["L1+1670","L2"],["Y1+4300","Y1+4301"],
    ["X1+4500","X1+6500"],["curb:60","wall:400 curb:60"],["rail:900",""],
    ["post:900","side:bad"],["clearance:2100","clearance:2100\n  construction rail:900"],
  ] as const) assert.throws(()=>parse(source.replace(from,to)),Error,from+" => "+to);
});

test("orthogonal flights meet the specified landing and the upper floor cut has the independent area",()=>{
  const m=parse(source),f=derive(m),r=f.runs[0]!;
  assert.deepEqual(errors(source),[]);
  assert.equal(r.form,"path");
  assert.deepEqual(r.parts.map(p=>[p.z0,p.z1]),[[0,1670],[1670,1670],[1670,3400]]);
  for(const p of r.parts.filter(p=>p.kind==="flight")) close(p.tread!,300);
  const b=formBodies(f);
  close(areaOf(b.filter(q=>q.kind==="floor" && q.ref==="/L2/s").map(q=>q.poly)),
    6000**2-1200**2-2*1200*2700);
  const t=b.filter(q=>q.kind==="stair" && q.of==="run");
  assert.deepEqual(t.map(q=>q.top[0]),[...Array.from({length:10},(_,i)=>(i+1)*167),
    ...Array.from({length:9},(_,i)=>1670+(i+1)*173)]);
  assert.deepEqual(t[0]!.bottom,[-200,-200,-33,-33]);
  assert.equal(Math.max(...t.at(-1)!.top)+173,3400);
  assert.ok(b.some(q=>q.kind==="handrail" && q.poly.every(p=>p.y>4800)));
  const uniform=verticalRuns(parse(source.replace(" z:L1+1670","")))[0]!;
  close(uniform.parts[1]!.z0,1700);
  const three=source.replace("space /L1",`path /pad2 X1+4500,Y1+3700 X1+5700,Y1+3700 X1+5700,Y1+4900 X1+4500,Y1+4900 X1+4500,Y1+3700
path /three X1+5100,Y1+3700 X1+5100,Y1+1000
space /L1`).replace("  construction",`  landing N /pad2
  flight H /three width:1200 risers:10
  construction`);
  const multiple=derive(parse(three)).runs[0]!;
  assert.deepEqual(multiple.parts.map(p=>p.name),["F","M","G","N","H"]);
  assert.equal(multiple.parts[3]!.z0,2535);
  assert.throws(()=>parse(three.replace("X1+5100,Y1+1000","X1+200,Y1+3800")));
});

const curved=(path:string,width=1200)=>source.slice(0,source.indexOf("path /one"))+
  `path /curve ${path}
space /L1/s stair X1..X2 Y1..Y2 stair:path
  flight Loop /curve width:${width} risers:18
  construction waist:180 rail:900 side:left
space /L2/s stair X1..X2 Y1..Y2
stack s L1..L2 type:stair`;
const half="X1+1000,Y1+2000 arc X1+3000,Y1+4000 X1+5000,Y1+2000";
test("every tread centre cuts through the complete width at a shared subdivision",()=>{
  for(const path of [half,"X1+5100,Y1+1400 cubic 1400,550 2600,-440 X1+1000,Y1+4600"]){
    const f=derive(parse(curved(path)));
    for(let step=1;step<=17;step++){
      const opts=new Map([["view","cross"],["step",String(step)]]);
      const svg=stairDetail(f,"/L1/s",.04,"en",opts,undefined,section=>{
        const hits=section.entities.filter(e=>e.of==="run" && e.class==="cut" && e.kind==="stair" &&
          Math.abs(Math.max(...e.polygon.map(p=>p.z))-3400*step/18)<1e-5);
        assert.equal(hits.length,1);
        const us=hits[0]!.polygon.map(p=>p.u);
        close(Math.min(...us),0);
        close(Math.max(...us),1200);
      }).svg;
      assert.match(svg,/data-of="stair-cut" data-ref="stair"/);
    }
  }
});

test("a taper tangent at one corner does not place a joint on the adjacent transverse cut",()=>{
  const s=source.replace("2.0.0","2.1.0").replace("space /L1",`detail Grip
  section part P rubber 0,0 0,-34 4,-34 4,0
detail Tread joint
  section point A 18,-4
  use nosing Grip P at:A angle:90
  section replace stair 18,-4 52,0
space /L1`).replace("width:1200","width:1=900,4=1500,10=1200")
    .replace("  construction","  attach finish Tread at:step\n  construction");
  const f=derive(parse(s));
  const grip=f.joints![0]!.shapes[0]!;
  assert.ok(grip.kind==="part");
  assert.deepEqual([grip.start,...grip.segments.map(q=>q.end)],[{x:18,y:-4},{x:52,y:-4},{x:52,y:0},{x:18,y:0}]);
  const opts=new Map([["view","cross"],["flight","G"],["step","1"]]);
  const adjacent="/L1/s#finish.F.4";
  let refs:string[]|undefined;
  const cross=stairDetail(f,"/L1/s",.04,"en",opts,undefined,section=>{
    refs=(section.replacements??[]).map(r=>r.ref);
  });
  assert.match(cross.svg,/data-of="stair-cut" data-ref="stair"/);
  assert.ok(refs && !refs.includes(adjacent));
  const section=sectionForm(f,{axis:"X",at:1200,look:"W"});
  assert.ok(section.replacements?.some(r=>r.ref===adjacent));
});

test("a semicircular winder uses walking-line arc length, varying normals and a curved plan arrow",()=>{
  const f=derive(parse(curved(half))),r=f.runs[0]!,p=r.parts[0]!;
  close(r.going,2000*Math.PI);
  close(p.tread!,2000*Math.PI/17);
  const e=p.stations!;
  assert.ok(e.length>18);
  for(const station of e) {
    const radii=[station.left,station.right].map(q=>Math.hypot(q.x-3000,q.y-2000)).sort();
    close(radii[0]!,1400);close(radii[1]!,2600);
  }
  const posts=r.solids.filter(q=>q.component==="post");
  assert.ok(posts.length>2);
  for(const post of posts) {
    const pts=post.outline!;
    const x=pts.reduce((s,q)=>s+q.x,0)/pts.length;
    const y=pts.reduce((s,q)=>s+q.y,0)/pts.length;
    close(Math.hypot(x-3000,y-2000),2540);
  }
  const trace=f.plans[0]!.entities.find(e=>e.role==="arrow")!.lines!;
  assert.ok(trace.length>2);
  const down=f.plans[1]!.entities.find(e=>e.role==="arrow")!;
  assert.equal(down.anchor!.up,false);
  close(down.lines![0]!.x1,5000);
  const arrow=planMarks(f,"L2").find(m=>m.role==="run-arrow")!;
  close(arrow.lines![0]!.x1,1000);
  close(arrow.lines!.at(-1)!.x2,5000);
  assert.ok(trace.some(s=>s.x1!==s.x2 && s.y1!==s.y2));
  assert.ok(r.solids.some(q=>q.outline!.length===3));
  assert.match(stairDetail(f,r.path,.04,"en").svg,/DEVELOPED PROFILE/);
  assert.throws(()=>stairDetail(f,r.path,.04,"en",new Map([["view","longitudinal"]])),/curved flight/);
  assert.throws(()=>parse(curved(half,4200)),/collapsed stair offset|outside/);
});
test("a cubic walking line keeps uphill order when the global X coordinate decreases",()=>{
  const m=parse(curved("X1+5100,Y1+1400 cubic 1400,550 2600,-440 X1+1000,Y1+4600"));
  const f=derive(m),p=f.runs[0]!.parts[0]!,e=p.stations!;
  assert.ok(p.t1>Math.hypot(4100,3200));
  assert.equal(e[0]!.d,0);
  close(e.at(-1)!.d,p.t1);
  const a={errors:[] as string[],warnings:[],checks:{}};
  auditGeometry(m,f,a);
  assert.deepEqual(a.errors,[]);
});

test("a written clearance compares the actual overhead beam underside with the tread, including the exact limit",()=>{
  const beam="\nbeam /b level:L1 from:X1,Y1+1150 to:X2,Y1+1150 w:120 d:250 top:";
  assert.deepEqual(errors(source+beam+"2517"),[]);
  const [failure]=errors(source+beam+"2516");
  assert.equal(failure!.line,source.split("\n").findIndex(line=>line.includes("construction"))+1);
  assert.equal(failure!.code,"GEO03");
  assert.match(failure!.message,/2099.*2100.*under \/b/);
  assert.deepEqual(errors(source.replace(" clearance:2100","")+beam+"2516"),[]);
  assert.deepEqual(errors(source+beam.replaceAll("Y1+1150","Y1+500")+"1000"),[]);
});

test("a side connection uses the written wall height and rejects missing hosts or unmatched parts",()=>{
  const wall=source.replace("space /L1",`detail Edge joint
  section part Strip concrete 0,0 40,0 40,host.wall 0,host.wall
space /L1`).replace("curb:60 clearance:2100",`wall:560 side:right
  attach endcap Edge at:side side:right on:G scope:local`);
  const f=derive(parse(wall)),j=f.joints!;
  assert.deepEqual(j.map(d=>d.ref),["/L1/s#endcap.G.1"]);
  assert.equal(j[0]!.values.wall,560);
  assert.equal(j[0]!.datum,1843);
  assert.ok(f.runs[0]!.solids.some(s=>s.component==="sidewall" && s.part==="G" && s.step===1 && s.z1===2403+173));
  for(const [a,b,reason] of [
    ["side:right on:G","side:left on:G",/Missing stair side/],
    ["on:G","on:Absent",/No matching stair part/],
    ["endcap Edge","endcap Unknown",/Unknown stair joint/],
    ["wall:560 ","",/Missing stair wall/],
    ["rail:900 post:900 ","",/Missing stair rail/],
  ] as const) {
    const src=wall.replace(a,b);
    const e=errors(b==="" && a.startsWith("rail")?src.replace("at:side","at:post"):src);
    assert.ok(e.some(d=>reason.test(d.message)),JSON.stringify(e));
  }
  assert.throws(()=>parse(wall.replace("at:side","at:start")),/Invalid stair attachment/);
  assert.throws(()=>parse(wall.replace("scope:local","scope:local\n  attach endcap Edge at:end")),/Invalid stair attachment/);
});

test("the compact default cuts a plain floor, clears the shared entrance and retains a partial guard",()=>{
  const s=`muro 2.0.0
grid X 0 4000
grid Y 0 8000
level L1 0 h:3000 slab:220
level L2 4000 h:3000 slab:220
level L3 8000 h:3000 slab:220
space /L1/s X1..X2 Y1..Y2 stair:N form:return entry:2200 landing:2200
space /L2/s X1..X2 Y1..Y2 stair:N form:return entry:2200 landing:2200
space /L3/s X1..X2 Y1..Y2
stack s L1..L3 type:stair`;
  const f=derive(parse(s)),b=formBodies(f);
  assert.equal(f.storeys,undefined);
  assert.equal(f.joints,undefined);
  assert.deepEqual(b.filter(q=>q.kind==="rail").map(q=>q.level),["L3"]);
  assert.ok(f.runs.every(r=>r.solids.every(s=>s.component===undefined)));
  close(areaOf(b.filter(q=>q.kind==="floor" && q.level==="L2").map(q=>q.poly)),4000*2200);
  const narrow=derive(parse(s.replace("space /L2/s X1..X2 Y1..Y2 stair:N","$& flights:X1+200..X1+1700,X1+2300..X2")));
  const rails=formBodies(narrow).filter(b=>b.level==="L2" && b.kind==="rail");
  assert.deepEqual(rails.map(q=>q.poly[1]!.x-q.poly[0]!.x),[200,300]);
  const old=derive(parse(s.replace("2.0.0","1.9")));
  close(areaOf(old.slabs.filter(q=>q.kind==="floor" && q.level==="L2").map(q=>q.outline)),4000*8000);
});

test("all ordinary sample arrivals retain the floor outside the union of incoming flights",()=>{
  for(const name of ["basement","complex","twin"]){
    const model=parseFile("examples/"+name+"/main.muro"),form=derive(model);
    const rooms=new Map<string,ReturnType<typeof rectToPoly>[]>();
    for(const r of form.runs.filter(r=>r.device==="stair")){
      for(const d of model.boundaries.filter(b=>b.kind==="stair" && [b.a,b.b].includes(r.path))){
        const ref=d.a===r.path?d.b:d.a;
        if(model.spaces.get(ref)?.level!==r.upper) continue;
        rooms.set(ref,[...rooms.get(ref)??[],...r.parts.map(q=>q.outline??rectToPoly(q.rect))]);
      }
    }
    assert.ok(rooms.size>0);
    for(const [room,poly] of rooms) {
      const floors=form.slabs.filter(q=>q.kind==="floor" && q.space===room);
      close(areaOf(form.spaces.find(s=>s.path===room)!.outline)-areaOf(floors.map(q=>q.outline)),unionArea(poly));
    }
  }
});

test("every finish is placed at its nosing and replacement removes only the top layer on that flight",()=>{
  const m=parseFile(library), f=derive(m);
  const finish=f.joints!.filter(d=>d.label==="finish" && d.level==="L1");
  assert.equal(finish.length,23);
  assert.deepEqual(finish.map(d=>d.datum),[...Array.from({length:12},(_,i)=>160*(i+1)),...Array.from({length:11},(_,i)=>2240+160*i)]);
  assert.deepEqual(finish[2]!.origin,{x:980,y:2800});
  assert.deepEqual(finish[12]!.origin,{x:3020,y:5800});
  assert.equal(finish[12]!.inward.y,-1);
  const cut={x1:980,y1:0,x2:980,y2:5800};
  const selected=sectionForm(f,{cut}),plain=sectionForm({...f,joints:undefined},{cut});
  const area=(sec:typeof plain)=>areaOf(sec.entities.filter(e=>e.of==="run" && e.kind==="stair" &&
    e.ref==="/L1/stair" && e.class==="cut").map(e=>e.polygon.map(q=>({x:q.u,y:q.z}))));
  close(area(plain)-area(selected),12*300*40);
  assert.equal(selected.replacements!.filter(d=>d.ref.startsWith("/L1/stair#finish.")).length,12);
  assert.ok(!selected.replacements!.some(d=>d.detail==="Fixing"));
  assert.ok(!sectionForm(f,{cut:{...cut,x1:2000,x2:2000}}).replacements?.some(d=>d.detail==="Tread"));
  const a={errors:[] as string[],warnings:[],checks:{}};
  f.storeys!.bodies.find(q=>q.kind==="stair" && q.of==="run")!.top.fill(171);
  auditGeometry(m,f,a);
  assert.match(a.errors.join("\n"),/Stair tread elevation or area/);
});

const spiral=readFileSync("conformance/cases/stair-spiral/main.muro","utf8");
const varying="1=1000,7=1200,13=950,19=1250,25=1100";

test("a 450 degree walk has true radial widths and a landing over the low part of the flight",()=>{
  const m=parse(spiral),f=derive(m),r=f.runs[0]!,p=r.parts[0]!;
  close(r.going,2250*Math.PI);
  close(r.tread,2250*Math.PI/24);
  assert.equal(p.openFrom,11);
  assert.equal(r.width,950);
  const stops=[1000,1200,950,1250,1100];
  const at=(i:number,radius:number)=>({x:8000+radius*Math.cos(i*Math.PI*5/48),y:8000+radius*Math.sin(i*Math.PI*5/48)});
  const rows=p.stations!.filter(q=>Math.abs(q.d/r.tread-Math.round(q.d/r.tread))<1e-6);
  assert.equal(rows.length,25);
  rows.forEach((s,i)=>{
    const slot=Math.min(3,Math.floor(i/6));
    const width=stops[slot]!+(stops[slot+1]!-stops[slot]!)*(i-slot*6)/6;
    for(const [point,radius] of [[s.left,900-width/2],[s.right,900+width/2]] as const) {
      const q=at(i,radius);
      close(q.x,point.x); close(q.y,point.y);
    }
  });
  const b=formBodies(f);
  const floors=b.filter(q=>q.kind==="floor" && q.level==="L2");
  const guards=b.filter(q=>q.kind==="rail" && q.level==="L2");
  assert.ok(guards.length>3);
  const above=(i:number)=>floors.some(q=>pointIn(at(i,900),q.poly,.01));
  // Step 10 retains the floor. Step 11 needs an opening. Arrival faces intact floor.
  assert.equal(above(9.5),true);
  assert.equal(above(10.5),false);
  assert.equal(above(23.5),false);
  assert.equal(above(24.5),true);
  assert.ok(!guards.some(g=>pointIn(at(24.1,900),g.poly,.01)));
  assert.ok(guards.some(g=>pointIn(at(9.9,900),g.poly,.01)));
  assert.ok(!guards.some(g=>overlaps([g.poly],p.cells!.filter((_,i)=>p.stations![i]!.d>=r.tread*10-.001))));
  const up=f.plans.find(q=>q.level==="L2")!.entities;
  assert.equal(up.find(q=>q.role==="tread")!.lines!.length,15);
  const bad=parse(spiral.replace("waist:160","waist:990"));
  const e=checkDiagnostics(bad).find(q=>q.code==="GEO03")!;
  assert.match(e.message,/clearance .*under \/L1\/coil/);
  assert.equal(e.line,9);
  assert.equal(derive(parse(spiral.replace("clearance:2100","clearance:2180"))).runs[0]!.parts[0]!.openFrom,11);
  assert.equal(derive(parse(spiral.replace("clearance:2100","clearance:2181"))).runs[0]!.parts[0]!.openFrom,10);
});

test("a closed turn still reserves its landing and width profiles reject missing, reversed or folded stations",()=>{
  const invalid=readFileSync("conformance/cases/diagnostic-run05/main.muro","utf8");
  assert.match(errors(invalid).find(q=>q.code==="RUN05")!.message,/stair:path with a flight/);
  assert.doesNotMatch(errors(invalid.replace("stair:N","ramp:N")).find(q=>q.code==="RUN05")!.message,/stair:path/);
  const closed=spiral.replace(" arc X3+540,Y3+720 X3,Y3+900","");
  const run=derive(parse(closed)).runs[0]!;
  close(run.going,1800*Math.PI);
  assert.equal(run.parts[0]!.openFrom,11);
  assert.throws(()=>parse(spiral.replace(" clearance:2100","")),/requires clearance/);
  assert.throws(()=>parse(spiral.replace("clearance:2100","clearance:3200")),/opening would overlap/);
  for(const w of ["2=950,25=950","1=950,22=950","1=950,9=900,9=800,25=950",
    "1=950,10=900,4=940,25=980","1=950,7=0,25=1000","1=1000,25=2100","1.5=1000,25=950"])
    assert.throws(()=>parse(spiral.replace(varying,w)),Error,w);
  const reversed=closed.replace("Y3+900 X3-900","Y3-900 X3-900").replace("Y3-900 X3+900","Y3+900 X3+900");
  close(derive(parse(reversed)).runs[0]!.going,1800*Math.PI);
});

test("width at a placement follows its own station, including a taper, a cubic and the final edge",()=>{
  const taper=source.replace("space /L1",`detail Size joint
  section line axis steel 0,0 host.width,0
space /L1`).replace("width:1200","width:1=900,4=1500,10=1200")
    .replace("  construction",`  attach width Size at:step on:F scope:local
  attach exit Size at:end on:F scope:local
  construction`);
  const m=parse(taper),r=derive(m);
  assert.deepEqual(r.joints!.map(q=>Math.round(q.values.width!)),[900,1100,1300,1500,1450,1400,1350,1300,1250,1200]);
  assert.ok(semanticDiff(m,parse(taper.replace("4=1500","4=1480"))).spaces.changed.some(d=>d.fields.some(f=>f.field==="stair")));
  const cubic=curved("X1+5100,Y1+1400 cubic 1400,550 2600,-440 X1+1000,Y1+4600")
    .replace("width:1200","width:1=940,9=1300,18=1100");
  const flight=derive(parse(cubic)).runs[0]!.parts[0]!;
  for(const s of flight.stations!){
    const i=s.d/flight.tread!;
    const expected=i<=8?940+360*i/8:1300-200*(i-8)/9;
    close(Math.hypot(s.left.x-s.right.x,s.left.y-s.right.y),expected);
  }
});

const shared = readFileSync("conformance/cases/shared-joint-length/main.muro", "utf8");

test("a shared let supplies unrelated projections without adding a host field or changing basic solids", () => {
  const shape = (text: string) => derive(parse(text));
  const before = shape(shared);
  const after = shape(shared.replace("thickness 20", "thickness 35"));
  assert.deepEqual(formBodies(before), formBodies(after));
  for (const [f, mm] of [[before, 20], [after, 35]] as const) {
    const [wall, stair] = f.joints!;
    const trim = wall!.shapes[0]!, finish = stair!.shapes[0]!;
    assert.ok(trim.kind === "part" && finish.kind === "part");
    assert.equal(trim.segments[0]!.end.x, mm);
    assert.equal(finish.start.y, -mm);
    assert.equal(finish.segments[0]!.end.x, stair!.values.tread);
    assert.deepEqual(stair!.shapes.map(s => s.id), ["Facing"]);
    assert.ok(!("finish" in stair!.values));
    assert.ok(!("thickness" in wall!.values));
  }
  for (const [from, to, error] of [
    ["thickness 20", "thickness host.t", /shared length cannot read its host/],
    ["use finish Base thickness", "use finish Base Trim.p1", /No shared part/],
    ["use finish", "use Facing", /duplicate detail identifier/],
    ["use finish Base", "use finish Tread", /previously defined/],
    ["scope:section", "scope:plan", /no plan projection/],
    ["scope:local", "scope:plan", /no plan projection/],
    ["let thickness 20", "bind t 100\n  let thickness 20", /cannot bind/],
    ["let thickness 20", "let thickness 20\n  section replace wall 0,0 20,20", /cannot replace/],
  ] as const) {
    assert.throws(() => shape(shared.replace(from, to)), error, to);
  }
});

test("projection selection works independently of the host and the default stair stays simple", () => {
  const both = shared.replace("  section part Trim", "  plan line edge ink 0,0 10,0\n  section part Trim")
    .replace("  section part Facing", "  plan line edge ink 0,0 10,0\n  section part Facing");
  const cut = { axis: "X", at: 1000, look: "W" } as const;
  for (const scope of ["plan", "section", "both", "local"]) {
    const f = derive(parse(both.replace(/scope:\w+/g, "scope:" + scope)));
    const refs = f.joints!.map(d => d.ref).sort();
    const plan = f.plans.find(p => p.level === "L1")!;
    const ids = (items?: {ref:string}[]) => (items ?? []).map(r => r.ref).sort();
    assert.deepEqual(ids(plan.replacements), ["both", "plan"].includes(scope) ? refs : [], scope);
    assert.deepEqual(ids(sectionForm(f, cut).replacements), ["both", "section"].includes(scope) ? refs : [], scope);
  }
  const bare = parse(shared.replace(/^  attach .*\n/gm, ""));
  assert.equal(bare.spaces.get("/L1/s")!.stair, undefined);
  assert.deepEqual(formBodies(derive(bare)), formBodies(derive(parse(shared))));
});
