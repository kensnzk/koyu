import assert from "node:assert/strict";
import {test} from "node:test";
import {mkdtempSync,writeFileSync,readFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {parse} from "../src/core/parse.js";
import {deriveBase} from "../src/core/derive.js";
import {sectionForm,elevationForm} from "../src/core/section.js";
import {auditGeometry,type Audit} from "../src/geometry-audit.js";
import {auditDrawings,reviewProjections} from "../src/drawing-audit.js";
import {checkDrawings,loadDrawingSet,renderDrawings} from "../src/drawing-file.js";

const building=`muro 2.0.0
grid X 0 3000 6000
grid Y 0 4500
level L1 0 h:3000 slab:200
level R 4000 slab:200
space /out outside:1
space /L1/room room X1..X3 Y1..Y2
boundary /L1/room /out edge:N
boundary /L1/room /out edge:W
boundary /L1/room /out edge:E
boundary /L1/room /out edge:S
  door w:1000 h:2200 edge:S
`;
const model=parse(building);
const audit=():Audit=>({errors:[],warnings:[],checks:{}});
function review(m=model) {
  const form=deriveBase(m), report=audit();
  auditGeometry(m,form,report);
  return report;
}
test("reverse checks reject a missing ceiling or wall cut even when every remaining polygon fits",()=>{
  for(const loss of ["ceiling","boundary","opening"]){
    const f=deriveBase(model), result=audit();
    if(loss==="ceiling") f.slabs=f.slabs.filter(s=>s.kind!=="ceiling");
    else for(const p of f.plans) p.entities=p.entities.filter(e=>e.class!=="cut" || e.of!==loss);
    auditGeometry(model,f,result);
    assert.match(result.errors.join(" "),new RegExp("Missing .*"+loss,"i"));
  }
  assert.deepEqual(review().errors,[]);
  assert.deepEqual(review(parse(building.replace("Y1..Y2","Y1..Y2 ceiling:0"))).errors,[]);
});
test("a lost floor strip cannot hide behind an adjacent floor at another height",()=>{
  const room=building.replace("Y1..Y2\n","Y1..Y2\n  area X1..X2 Y1+1000..Y2 name:sill floor-z:L1+250\n");
  for(const input of [room,room.replace("  door","  line X1,Y1 X3,Y1 z:L1\n  line X1,Y1+200 X3,Y1+200 z:R\n  door")]) {
    const m=parse(input), f=deriveBase(m), out=audit();
    assert.deepEqual(review(m).errors,[]);
    if(f.storeys) {
      const cells=f.storeys.bodies;
      assert.ok(cells.filter(b=>b.kind==="floor").length>1);
      cells.splice(cells.findIndex(b=>b.kind==="floor"),1);
    } else {
      assert.ok(f.slabs.filter(b=>b.kind==="floor").length>1);
      f.slabs.splice(f.slabs.findIndex(b=>b.kind==="floor"),1);
    }
    auditGeometry(m,f,out);
    assert.ok(out.errors.includes("Floor coverage mismatch /L1/room"),JSON.stringify(out.errors));
  }
});
test("a roof filling the floor layer exempts only the area it occupies",()=>{
  const m=parse(building.substring(0,building.indexOf("space /out"))+
    "space /L1/a room X1..X3 Y1..Y2\n"+
    "space /R/top room X1..X2 Y1..Y2 h:3000\n"+
    "space /R/other room X2..X3 Y1..Y2 h:3000\n"+
    "roof /r level:L1 type:flat eave-z:4000 t:200\n"+
    "  outline X1,Y1 X2,Y1 X2,Y2 X1,Y2");
  assert.deepEqual(review(m).errors,[]);
  const f=deriveBase(m), result=audit();
  assert.deepEqual(f.slabs.filter(s=>s.level==="R" && s.kind==="floor").map(s=>s.space),["/R/other"]);
  f.slabs=f.slabs.filter(s=>s.level!=="R" || s.kind!=="floor");
  auditGeometry(m,f,result);
  assert.deepEqual(result.errors,["Missing floor /R/other"]);
});
test("an identical cut cannot count twice",()=>{
  const f=deriveBase(model),result=audit();
  const p=f.plans[0]!,wall=p.entities.find(e=>e.of==="boundary"&&e.class==="cut")!;
  p.entities.push(wall);
  auditGeometry(model,f,result);
  assert.match(result.errors.join(" "),/Duplicate.*cut/);
});
test("an opening does not excuse a missing host and a roof hole does not excuse a missing ceiling",()=>{
  const input=building.replace("  door","  line X1,Y1 X3,Y1 z:L1\n  line X1,Y1+200 X3,Y1+200 z:R\n  door");
  const m=parse(input), f=deriveBase(m);
  const id=f.boundaries.find(b=>b.boundary===f.openings[0]!.boundary)!.ref;
  const out=audit();
  f.storeys!.bodies=f.storeys!.bodies.filter(b=>b.of!=="boundary" || b.ref!==id);
  for(const plan of f.plans)plan.entities=plan.entities.filter(e=>!(e.of==="boundary" && e.ref===id));
  auditGeometry(m,f,out);
  assert.ok(out.errors.includes("Missing wall "+id),JSON.stringify(out.errors));

  const roof=parse(building+"roof /r level:L1 type:flat eave-z:3800 t:100\n"+
    "  outline X1,Y1 X3,Y1 X3,Y2 X1,Y2\n"+
    "  hole X1+1000,Y1+1000 X2,Y1+1000 X2,Y1+2000 X1+1000,Y1+2000");
  const form=deriveBase(roof), missing=audit();
  assert.deepEqual(review(roof).errors,[]);
  form.slabs=form.slabs.filter(s=>s.kind!=="ceiling");
  if(form.storeys) form.storeys.bodies=form.storeys.bodies.filter(b=>b.kind!=="ceiling");
  auditGeometry(roof,form,missing);
  assert.ok(missing.errors.includes("Missing ceiling /L1/room"),JSON.stringify(missing.errors));
});
test("a lost projection or an opening reduced inside its true envelope fails on either view",()=>{
  for(const elevation of [false,true])for(const change of ["lose","shorten","control"]){
    const f=deriveBase(model), result=audit(), inspect=reviewProjections(model,f,result);
    const s=elevation?elevationForm(f,"S"):sectionForm(f,{axis:"X",at:3000,look:"W"});
    const update=()=>{
      assert.ok(s.entities.some(e=>e.of==="opening"));
      if(change==="lose") s.entities=s.entities.filter(e=>e.of!=="opening");
      if(change==="shorten") for(const e of s.entities) if(e.of==="opening")
        e.polygon=e.polygon.map(p=>({...p,z:p.z/2}));
      inspect(s,elevation);
    };
    if(change==="control")assert.doesNotThrow(update);
    else assert.throws(update,/opening/);
  }
});
test("material review checks beams and columns against openings and allows contact at the head",()=>{
  const beam="beam /beam level:L1 from:X2,Y1-1000 to:X2,Y2 w:400 d:500 top:";
  for(const [source,kind] of [[beam+"2100","beam"],["column 400 L1 at:X2,Y1","column"]] as const){
    const result=review(parse(building+source));
    assert.ok(result.warnings.some(w=>w.includes(kind)&&w.includes("opening")),JSON.stringify(result));
  }
  assert.deepEqual(review(parse(building+beam+"2700")).warnings,[]);
});
test("a short penetration between fixed samples is detectable on either inclination",()=>{
  for(const sign of ["+","-"]){
    const slope=building.replace("  door","  line X1,Y1 X3,Y1 z:L1\n  line X1,Y1"+sign+"800 X3,Y1"+sign+"800 z:R\n  door");
    // At z=650 the door centre is 130 mm off its base line.
    // At one eighth, half and seven eighths the narrow post is clear.
    const inspect=(offset:number)=>review(parse(slope+"column 20 L1 at:X2,Y1"+sign+offset));
    assert.ok(inspect(130).warnings.some(m=>m.includes("column")&&m.includes("opening")));
    assert.deepEqual(inspect(600).warnings,[]);
  }
});
function set(plan="plan L1 1/50 tags:all",opts=""){
  const dir=mkdtempSync(join(tmpdir(),"koyu-review-"));
  const entry=join(dir,"set.muro");
  writeFileSync(join(dir,"main.muro"),building);
  writeFileSync(entry,`drawing 1.0.0
source ./main.muro
frame A3 420,297
  viewport 10,10 400,250
drawing P A3 "Plan"
  ${plan} refs:T
drawing T A3 "Openings"
  schedule all 1/50 ${opts}
`);
  return loadDrawingSet(entry);
}
test("a tagged local plan only counts placements in its printed crop",()=>{
  const outside=set("local L1 1/10 crop:100,1500,1000,2000 tags:all");
  const check=checkDrawings(outside);
  assert.deepEqual(check.errors,[]);
  assert.equal(check.checks.planTags??0,0);
  assert.doesNotMatch(renderDrawings(outside).get("P")!,/data-tag=/);
  const inside=checkDrawings(set("local L1 1/10 crop:2000,-500,4000,500 tags:all"));
  assert.deepEqual(inside.errors,[]);
  assert.equal(inside.checks.planTags,1);
});
test("checking the visible tag, count and schedule dimensions does not rely on metadata alone",()=>{
  for(const options of ["","fields:code,qty,width,height"]){
    const s=set(undefined,options);
    const original=renderDrawings(s);
    for(const [page,from,to] of [["P","U01","Wrong"],["T",options?"1":"× 1","2"],["T","1000","900"],["T","2200","2300"]] as const){
      const pages=new Map(original);
      const svg=pages.get(page)!;
      const line=svg.lastIndexOf(page==="P"?"data-tag=":"data-code=");
      const modified=svg.slice(0,line)+svg.slice(line).replace(">"+from+"</text>",">"+to+"</text>");
      assert.notEqual(modified,svg);
      pages.set(page,modified);
      const out=audit();
      auditDrawings(s.model,deriveBase(s.model),s.drawings,pages,out);
      assert.ok(out.errors.length>0,page+" "+from);
    }
    assert.deepEqual(checkDrawings(s).errors,[]);
  }
});

test("the building area, opening height and material orientation each have an independent check",()=>{
  const m=parse(building.replace("  door","  line X1,Y1 X3,Y1 z:L1\n  line X1,Y1+200 X3,Y1+200 z:R\n  door"));
  for(const [fault,message] of [
    ["area",/Area disagrees with plan/],["missing",/Area disagrees with plan/],
    ["void",/Floor in void/],["height",/Opening height mismatch/],["orientation",/Invalid or inverted body/]
  ] as const){
    const f=deriveBase(m),out=audit();
    const s=f.spaces.find(s=>s.path==="/L1/room")!;
    const o=f.storeys!.bodies.find(b=>b.of==="opening")!;
    switch(fault){
      case "area": s.areaM2=100;break;
      case "missing": delete s.areaM2;break;
      case "void": s.void=true;break;
      case "height": f.openings[0]!.z1+=1;break;
      case "orientation": o.cap=[...o.cap??o.poly].reverse();break;
    }
    auditGeometry(m,f,out);
    assert.match(out.errors.join(" "),message);
  }
});

test("the schedule and the opening in its wall must retain the same width as the detailed opening",()=>{
  const m=parse(readFileSync("test/muro-detail.muro","utf8")),f=deriveBase(m);
  const d=f.detailInstances!.find(d=>d.opening)!;
  const o=f.openings.find(o=>o.ref===d.ref)!;
  const control=audit();
  auditDrawings(m,f,[],new Map(),control);
  assert.deepEqual(control.errors,[]);
  o.w+=1;
  const dim=d.shapes.find(s=>s.kind==="dim")!;
  if(dim.kind==="dim")dim.a={...dim.a,y:Number.NaN};
  const result=audit();
  auditDrawings(m,f,[],new Map(),result);
  for(const message of [/Schedule mismatch/,/Detail opening mismatch/,/Unresolved dimension/])
    assert.match(result.errors.join(" "),message);
});

test("a dropped or duplicated placement cannot be hidden by an unchanged opening count",()=>{
  const m=parse(building.replace("  door w:1000 h:2200","  window w:900 at:0.7\n  window w:900 at:0.3"));
  for(const [fault,reason] of [
    ["control",""],["drop","Missing opening"],["duplicate","duplicate opening"],
    ["index","Unknown"],["sill","Schedule mismatch"],["kind","Schedule mismatch"]
  ] as const){
    const f=deriveBase(m),out=audit();
    assert.equal(f.openings.length,2);
    const o=f.openings[0]!;
    if(fault==="drop")f.openings.pop();
    if(fault==="duplicate")f.openings[1]={...o};
    if(fault==="index")o.index=7;
    if(fault==="sill"){o.z0+=1;o.z1+=1;}
    if(fault==="kind")o.kind="door";
    auditDrawings(m,f,[],new Map(),out);
    if(reason)assert.match(out.errors.join(" "),new RegExp(reason));
    else assert.deepEqual(out.errors,[]);
  }
});

test("a fitted opening needs its own measured interval in the wall trace",()=>{
  const m=parse(building.replace("  door","  line X1,Y1 X3,Y1 z:L1\n  line X1,Y1+200 X3,Y1+200 z:R\n  door"));
  for(const drop of [true,false]){
    const f=deriveBase(m),out=audit();
    const t=f.storeys!.traces.find(t=>t.openings.length)!;
    if(drop)t.openings.pop();
    else t.openings[0]!.from+=1;
    auditDrawings(m,f,[],new Map(),out);
    assert.match(out.errors.join(" "),/Schedule mismatch/);
  }
});
