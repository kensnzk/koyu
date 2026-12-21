import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { loadDrawingSet,renderDrawings,checkDrawings,diffDrawings } from "../src/parse-file.js";
import { areaSchedule } from "../src/core/area-schedule.js";
import { deriveBase } from "../src/core/derive.js";
import { textWidth } from "../src/draw/paper.js";

const entry="examples/joined-library/drawings.muro",set=loadDrawingSet(entry),pages=renderDrawings(set);
const svg=(n:string)=>pages.get("A-"+n)!;
const f=deriveBase(set.model);
function changed(a:string,b:string){
  return loadDrawingSet(entry,p=>p.endsWith("/drawings.muro")?readFileSync(entry,"utf8").replace(a,b):undefined);
}
test("one entry prints the joined building at declared scales and every linked view passes preflight",()=>{
  const result=checkDrawings(set);
  assert.deepEqual(result.errors,[]);
  assert.deepEqual(result.warnings,[]);
  assert.equal(result.checks.scheduledOpenings,f.openings.length);
  assert.equal(result.checks.details,f.detailInstances!.length+f.joints!.length);
  assert.equal(pages.size,set.drawings.length+2);
  for(const s of pages.values()){
    assert.match(s,/width="420mm" height="297mm"/);
    assert.doesNotMatch(s,/NaN|Infinity|undefined/);
  }
  assert.match(svg("001"),/data-of="site" data-ref="\/site"/);
  assert.match(svg("001"),/711\.29 m²/);
  assert.equal(textWidth("\u30ab\u3099",10),10);
});

test("a ceiling distinguishes the platform, the suspended patch and the two falls",()=>{
  assert.match(svg("111"),/CH 2550/);
  assert.match(svg("112"),/CH 2720/);
  assert.match(svg("112"),/CH 3070/);
  assert.equal(svg("112").match(/CH 2850 – 3350/g)?.length,2);
  assert.match(svg("112"),/CL 6850 – 7350/);
  for(const r of f.roofs!) assert.ok(svg("120").includes('data-of="roof" data-ref="'+r.ref+'"'));
  assert.equal(svg("120").match(/data-fall=/g)?.length,3);
  assert.match(svg("120"),/data-high="13700"/);
});

test("a developed arc has one continuous face and uses stations, fronts and divisions from the model",()=>{
  const length=f.storeys!.traces.find(t=>t.level==="L2" && t.curve==="/arc")!.len;
  assert.ok(length>8000);
  const wall=svg("311").split("<path ").find(line=>line.includes('data-length="'+length+'"'))!;
  assert.equal(wall.match(/\bM\d/g)?.length,1);
  assert.match(svg("311"),/data-width="5600"/);
  assert.ok(svg("311").match(/data-of="panel"/g)!.length>=3);
  assert.match(svg("310"),/data-of="part" data-ref="frame"/);
  assert.match(svg("310"),/Paint/);
  assert.deepEqual(diffDrawings(set,changed("office 1/50","office 1/50 details:none")).affected,["A-310"]);
  const r=f.runs[0]!;
  assert.equal(svg("410").match(/data-of="tread-profile"/g)?.length,r.solids.length);
  assert.equal(svg("410").match(/data-of="stair-level"/g)?.length,2);
  assert.equal(svg("410").match(/data-of="stair-up"/g)?.length,2);
  assert.ok(svg("410").includes("L2  FL 4000"));
  assert.equal(svg("410").match(/data-of="tread-plan"/g)?.length,r.solids.length);
  assert.match(svg("410"),/23 × 173\.91/);
});

test("plan and full-height crops show the same base insert and lists carry the actual materials and finish overrides",()=>{
  assert.match(svg("402"),/viewBox="[^"]+ 1520 880"/);
  assert.match(svg("402"),/data-material="stone"/);
  assert.equal(svg("403").match(/data-detail="Joint"/g)?.length,3);
  assert.match(svg("401"),/>110</);
  for(const value of ["Acoustic","Gypsum","Carpet","RC"]) assert.ok(svg("502").includes(">"+value+"<"));
  for(const v of ["Trim","stone","Leaf","frame","metal","D"]) assert.ok(svg("503").includes(">"+v+"<"));
});

test("the area sheet includes the analytic correction and omits the area of a cubic void",()=>{
  const values=[...svg("601").matchAll(/data-area="([\d.]+)" data-outline="([^"]+)" data-curve="([^"]+)"/g)];
  const east=values.find(v=>v[1]==="71.68")!;
  assert.ok(Math.abs(Number(east[2])+Number(east[3])-71.68)<.000001);
  assert.ok(Number(east[3])>.001);
  const sum=areaSchedule(f).levels.find(l=>l.level==="L2")!;
  assert.equal(Math.round(values.reduce((s,v)=>s+Number(v[1]),0)*100),Math.round(sum.indoorM2*100));
  assert.equal(values.length,f.spaces.filter(s=>s.level==="L2" && !s.void).length);
  assert.ok(svg("601").includes("\u7b97\u5165\u5916"));
});

test("an unavailable view fails, including a floor with no roof and a crop outside the model",()=>{
  for(const [a,b] of [["roof all","roof L1"],["stair /L1/stair","stair /L1/hall"],
    ["interior /L1/office","interior /absent"],["ceiling L1","ceiling R"],
    ["crop:100,10800,3900,13000","crop:100000,0,100400,1000"]]){
    assert.throws(()=>renderDrawings(changed(a!,b!)));
  }
  const local = "plan L1 1/10 crop:100,10800,3900,13000";
  assert.doesNotThrow(() => changed(local, "plan L1 1/10"));
  assert.throws(() => changed(local, "local L1 1/10"), /requires a crop/);
  assert.throws(()=>changed("finishes all 1/1","finishes all 1/2"),/Tables/);
});

import { parse } from "../src/core/parse.js";
import { horizontal } from "../src/draw/horizontal.js";
test("a short canopy above the eave stays visible below the mean height of a long slope",()=>{
  const m=parse(`muro 2.0.0
grid X 0 3000 6000
grid Y 0 2000 4000
level L1 0 h:3000 slab:180
level R 4000 slab:200
space /out outside:1
space /L1/a room X1..X3 Y1..Y3
boundary /L1/a /out
roof /lower level:L1 type:gable t:200 eave-z:3700 high-z:6700 ridge-axis:X
  outline X1-500,Y1-500 X3+500,Y1-500 X3+500,Y3+500 X1-500,Y3+500
  lining 100 50
roof /upper level:L1 type:flat t:150 eave-z:4800
  outline X1,Y1-500 X3,Y1-500 X3,Y1+150 X1,Y1+150
  lining 100 50`);
  const svg=horizontal(m,deriveBase(m),"roof","all",.1,"en").svg;
  assert.match(svg,/data-of="roof" data-ref="\/upper"/);
  assert.match(svg,/data-of="roof" data-ref="\/lower"/);
});
