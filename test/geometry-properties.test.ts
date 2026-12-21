import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { formBodies } from "../src/form.js";
import { deriveBase, type Form } from "../src/core/derive.js";
import { parse } from "../src/core/parse.js";
import { areaOf, signedArea, unionArea } from "../src/core/poly.js";
import { sectionForm } from "../src/core/section.js";
import { auditGeometry, type Audit } from "../src/geometry-audit.js";

function seeded(seed:number) {
  let n=seed;
  return (limit:number)=> {
    n=(Math.imul(1664525,n)+1013904223)>>>0;
    return Math.floor(n/2**32*limit);
  };
}
function metrics(f:Form){
  const walls=formBodies(f).filter(b=>b.of==="boundary" && b.poly.every(p=>p.x<9000));
  const rings=walls.map(b=>b.poly);
  const cuts=sectionForm(f,{axis:"X",at:1400,look:"E"}).entities
    .filter(e=>e.class==="cut"&&e.of==="boundary").map(e=>[e.ref,...e.polygon.map(q=>[q.u,q.z].join()).sort()]);
  return {refs:walls.map(b=>b.ref).sort(),area:areaOf(rings),union:unionArea(rings),cuts};
}

test("seed 3349: unrelated path and height changes preserve absolute wall coverage and vertical cuts",()=>{
  const n=seeded(3349);
  for(let i=0;i<24;i++){
    const w=3200+n(2200),h=3000+n(1500),t=100+2*n(140);
    const flat=`muro 2.0.0
grid X 0 ${w} 12000 17000
grid Y 0 ${h}
level L1 0 h:2800 slab:200
level R 4000 slab:200
space /out outside:1
space /L1/a room X1..X2 Y1..Y2
space /L1/b room X3..X4 Y1..Y2
boundary /L1/a /out t:${t}
boundary /L1/b /out edge:S`;
    const patch=i%3===0?"top L1+"+(1600+n(2000)):i%3===1?
      "line X3,Y1 arc X3+2500,Y1-"+(160+n(600))+" X4,Y1":
      "line X3,Y1 cubic 1600,-"+(120+n(600))+" 3400,-"+(120+n(600))+" X4,Y1";
    const a=deriveBase(parse(flat)),b=deriveBase(parse(flat+"\n  "+patch));
    assert.ok(!a.storeys&&b.storeys);
    const actual=metrics(a);
    assert.equal(actual.area,2*(w+h)*t);
    assert.equal(actual.area,actual.union);
    assert.deepEqual(metrics(b),actual,"case "+i);
  }
});

const study=readFileSync("conformance/cases/grid-surfaces/main.muro","utf8").replace("X3+4000","X3+14000");
test("seed 2133: arc, cubic, local fall and moving sill retain signed area and scene correspondence through rotation",()=>{
  const n=seeded(2133);
  for(let i=0;i<8;i++){
    const offset=350+n(680),fall=150+n(220),angle=n(360);
    const src=study.replace("Y1-600","Y1-"+(300+n(550))).replaceAll(",800 ",","+offset+" ")
      .replace("A2,L1+300","A2,L1+"+fall);
    const m=parse(src.replace("angle:30","angle:"+angle)),f=deriveBase(m);
    const original=deriveBase(parse(src.replace("angle:30","angle:0")));
    for (const [j,s] of f.spaces.entries()) assert.ok(Math.abs(s.areaM2!-original.spaces[j]!.areaM2!)<1e-8);
    assert.deepEqual(f.openings.map(o=>[o.w,o.z0,o.z1]).sort(),original.openings.map(o=>[o.w,o.z0,o.z1]).sort());
    assert.ok(f.openings.some(o=>o.w===1500&&o.z0===750));
    for(const b of formBodies(f)) {
      assert.ok(signedArea(b.poly)>0&&signedArea(b.cap??b.poly)>0);
      assert.ok(b.top.every((z,j)=>z>=b.bottom[j]!-1e-6));
    }
    // The third leg moves 300 mm. Neither collinear exterior segment
    // may follow it. Check both for gaps as well as the clash scan.
    const sides=formBodies(f).filter(b=>b.of==="boundary"&&b.level==="L1"&&
      /^\/L1\/(hall|back)\|\/out/.test(b.ref));
    assert.ok(sides.length>=6);
    for(const b of sides) for(const [j,p] of b.poly.entries()) {
      const q=b.cap![j]!;
      assert.ok(Math.hypot(q.x-p.x,q.y-p.y)<1e-6);
    }
    const report:Audit={errors:[],warnings:[],checks:{}};
    auditGeometry(m,f,report);
    assert.deepEqual(report.errors,[],"case "+i+" at "+angle+" degrees");
  }
});
