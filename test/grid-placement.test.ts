import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { derive } from "../src/core/derive.js";
import { parse } from "../src/core/parse.js";
import { toCanonical } from "../src/core/model.js";
import { semanticDiff } from "../src/core/diff.js";
import { sectionContacts, sectionForm } from "../src/core/section.js";
import { horizontal } from "../src/draw/horizontal.js";
import { interior } from "../src/draw/developed.js";
import { elevationSheet } from "../src/draw/section.js";
import { stairView } from "../src/draw/stair.js";
import { planSheet } from "../src/draw/plan.js";
import { loadDrawingSet, renderDrawings } from "../src/drawing-file.js";

const source=readFileSync("conformance/cases/detail-grid/main.muro","utf8");
const room=source.split("detail Trim")[0]!;

test("D47 grid stations retain their written source and both difference directions",()=>{
  const model=parse(source);
  const doc=JSON.parse(toCanonical(model));
  assert.deepEqual(doc.placements.side,{at:"X1+600,Y1+1800,L1",on:"/L1/r",detail:"Trim",angle:"90"});
  assert.equal(toCanonical(parse(source.replace("angle:90","angle:-270").replace("L1 on:/L1/r","L1+0 on:/L1/r"))),toCanonical(model));
  const edit=parse(source.replace("count:3","count:4"));
  for(const [before,after,from,to] of [[model,edit,"3","4"],[edit,model,"4","3"]] as const)
    assert.deepEqual(semanticDiff(before,after).members?.placements?.changed,[{path:"row",fields:[{field:"count",from,to}]}]);
  const dropped=parse(source+"drop attach side\n");
  assert.deepEqual(semanticDiff(model,dropped).members?.placements?.removed,["side"]);
  assert.deepEqual(semanticDiff(dropped,model).members?.placements?.added,["side"]);
  const form=derive(model);
  assert.deepEqual(form.joints!.map(d=>[d.ref,d.origin.x,d.origin.y,d.span]),[
    ["#row.1",400,800,80],["#row.2",2000,800,80],["#row.3",3600,800,80],["#side",600,1800,1]]);
  const at=(x:number)=>sectionForm(form,{axis:"X",at:x,look:"W"}).replacements??[];
  assert.deepEqual(at(2000)[0]!.clip,{left:790,right:810,bottom:0,top:4});
  assert.deepEqual(at(2041),[]);
  assert.throws(()=>parse(source.replace("2.1.0","2.0.0")),/requires muro/);
  assert.throws(()=>parse(source.replace("angle:90","count:2")),/count requires/);
  assert.throws(()=>parse(source.replace("count:3","angle:0")),/Choose to/);
  assert.throws(()=>parse(source.replace("count:3","count:1")),/Expected/);
  assert.throws(()=>parse(source.replace("attach side","attach row")),/Duplicate/);
  assert.throws(()=>derive(parse(source.replace("X2-400","X2+400"))),/misses area/);
  assert.throws(()=>derive(parse(source.replace("side Trim","side Missing"))),/unknown detail/);
  assert.throws(()=>derive(parse(source.replace("side Trim at:X1+600","side Trim at:X1-600"))),/misses/);
});

test("D48 reflected ceiling and floor plans plot all vertices in the same world axes",()=>{
  const m=parse(room+`detail Tee joint
  plan line mark metal -110,0 190,0 190,70 40,90
  section part hanger metal 0,0 10,0 10,15 0,15
attach trim Tee on:/L1/r face:ceiling at:X1+1300,Y1+700,L1 angle:90 span:120
`);
  const f=derive(m);
  for(const scale of [.1,.2]) {
    const ceiling=horizontal(m,f,"ceiling","L1",scale,"en");
    const plan=planSheet(m,{level:"L1",scale});
    const vertices=[plan,ceiling].map(sheet=>{
      const [a,b,c,d,x,y]=sheet.modelToSheet;
      assert.deepEqual([a,b,c,d],[scale,0,0,-scale]);
      const path=sheet.svg.split('data-ref="#trim"')[1]!.match(/ d="([^"]+)"/)![1]!;
      const points=[...path.matchAll(/[ML]([\d.-]+) ([\d.-]+)/g)].map(([,u,v])=>
        [Math.round((Number(u)-x)/scale), Math.round((y-Number(v))/scale)]);
      // Turning +90 maps (s,t) to (1300-t,700+s). Check each corner
      // against the grid coordinates, independently of either renderer.
      const corners=[[1300,590],[1300,890],[1230,890],[1210,740]];
      const order=corners.map(([x,y])=>points.findIndex(([p,q])=>p===x && q===y));
      assert.equal(order[0],0);
      assert.ok(order.every((k,i)=>i===0||k>order[i-1]!));
      assert.equal(order.at(-1),points.length-1);
      return points;
    });
    assert.deepEqual(vertices[0],vertices[1]);
    assert.ok(!horizontal(m,f,"ceiling","L1",scale,"en",()=>false).svg.includes("#trim"));
    assert.ok(!horizontal(m,f,"roof","all",scale,"en").svg.includes("#trim"));
  }
});

test("D49 remaining cut material is distinguishable from a missing or competing replacement",()=>{
  const joint=room+`detail Bar joint
  section part strip metal -20,-10 20,-10 20,0 -20,0
`;
  const placement="attach rail Bar on:/L1/r at:X1+400,Y1+800,L1 to:X2-400,Y1+800\n";
  const replace="  section replace floor -20,-10 20,0\n";
  const contacts=(src:string)=>{
    const f=derive(parse(src));
    const s=sectionForm(f,{axis:"X",look:"W",at:400});
    assert.deepEqual(s.replacements![0]!.clip,{left:780,right:820,bottom:-10,top:0});
    return [...sectionContacts(f,s)];
  };
  assert.deepEqual(contacts(joint+placement),[["#rail Bar.strip overlaps floor of /L1/r in section",true]]);
  assert.deepEqual(contacts(joint+replace+placement),[]);
  assert.throws(()=>contacts(joint+replace+placement+placement.replace("rail","rail2")),/overlap|intersect|competing/i);
  assert.throws(()=>contacts(joint+replace+placement.replace("on:/L1/r ","")),/no floor/);
  const free=derive(parse(joint+placement.replace("on:/L1/r ","").replace(",L1 ",",L1+700 "))).joints![0]!;
  assert.deepEqual([free.datum,free.origin,free.span],[700,{x:2000,y:800},3200]);
});

test("D50 museum sheets carry each selected insert in the building cut and the matching plan",()=>{
  const set=loadDrawingSet("examples/underground-museum/connections-drawings.muro");
  const f=derive(set.model);
  const actual=Object.fromEntries(f.joints!.map(j=>[j.label,j]));
  const ceiling=actual.lobby!;
  assert.deepEqual([ceiling.origin,ceiling.values.ceiling,ceiling.values.ceilingTop],[{x:-23000,y:1501},4050,4800]);
  assert.equal(actual.fold!.values.ceiling,4375);
  assert.equal(actual.reading!.values.floor,150);
  assert.equal(actual.ramp!.values.memberTop,1500);
  assert.equal(actual.raft!.values.memberBase,-1650);
  assert.equal(actual.support!.values.memberBase,-1700);
  assert.equal(actual.base!.values.memberDepth,800);
  assert.deepEqual([actual.desk!.values.memberWidth,actual.desk!.values.memberDepth],[2800,840]);
  assert.equal(actual.slot!.span,2400);
  assert.equal(actual.pit!.values.memberBase,-1890);
  assert.equal(actual.stairlight!.hosts.roof!.ref,"/roof/west");
  assert.ok(Math.abs(actual.link!.origin.x-75051.6173)<.001);
  const pages=renderDrawings(set);
  const labels=["light","rim","gravel","lobby","fold","ramp","walk","support","raft","link","reading","base","desk","slot","stairlight","pit"];
  for(const [i,id] of labels.entries()) {
    const svg=pages.get("A-"+(601+i))!;
    const mark='data-of="joint" data-ref="#'+id+'"';
    assert.ok(svg.split(mark).length>=3,id);
    assert.ok(svg.includes(mark+' data-detail="'+actual[id]!.name+'"'),id);
  }
  for(const [id,wanted,excluded] of [["A-610C","lobby","light"],["A-610R","light","lobby"]] as const){
    assert.ok(pages.get(id)!.includes('data-ref="#'+wanted+'"'));
    assert.ok(!pages.get(id)!.includes('data-ref="#'+excluded+'"'));
  }
});

test("D51 named paths and area perimeters supply arc lengths and oriented stations",()=>{
  const draw=(at:string)=>derive(parse(room+`path /guide X1+1000,Y1+1500 arc 1000,1000 X2-1000,Y1+1500
detail Bar joint
  section part strip metal -10,0 10,0 10,4 -10,4
attach rail Bar on:/L1/r `+at)).joints!;
  const round=(n:number)=>Math.round(n*1e6)/1e6 || 0;
  const knots=draw("at:/guide,0,L1 count:3");
  assert.deepEqual(knots.map(j=>[j.origin.x,j.origin.y,j.tangent.x,j.tangent.y].map(round)),
    [[1000,1500,0,1],[2000,2500,1,0],[3000,1500,0,-1]]);
  assert.ok(Math.abs(knots[1]!.station-500*Math.PI)<1e-6);
  assert.ok(Math.abs(draw("at:/guide,0.5,L1 angle:90")[0]!.tangent.y-1)<1e-6);
  assert.deepEqual(draw("at:0,L1 area:strip count:4").map(j=>[j.origin.x,j.origin.y]),
    [[0,0],[3500,0],[4000,3000],[500,3000]]);
  assert.throws(()=>draw("at:/missing,0,L1"),/unknown path/);
  assert.throws(()=>draw("at:/guide,1.1,L1"),/fraction/);
  assert.throws(()=>draw("at:/guide,1,L1 count:2"),/interval/);
});

test("D52 grid and boundary attachments share dimension ownership and host checks",()=>{
  function input(row:string,options="",base=room) {
    return base+`detail Bar joint
  ${row}
  section part strip metal -10,0 10,0 10,4 -10,4
attach rail Bar on:/L1/r at:X1+400,Y1+800,L1 `+options;
  }
  const m=parse(input("bind floor 160\n  match slab 200","area:strip",room.replace("area X1..X2","area X1..X1+1000")));
  const before=toCanonical(m);
  const f=derive(m);
  assert.equal(f.joints![0]!.values.floor,160);
  assert.equal(toCanonical(m),before);
  assert.equal(derive(parse(input("bind ceiling 2400","face:ceiling"))).joints![0]!.values.ceiling,2400);
  assert.equal(derive(parse(input("bind slab 240","",room.replace(" slab:200","")))).joints![0]!.values.floorBase,-240);
  const roof=input("bind roof 3400\n  bind roofT 100","",room+"roof /r level:L1 type:flat\n  outline X1,Y1 X2,Y1 X2,Y2 X1,Y2\n").replace("on:/L1/r","on:/r");
  assert.equal(derive(parse(roof)).joints![0]!.values.roofBase,3300);
  assert.throws(()=>derive(parse(input("bind slab 180"))),/Competing slab/);
  assert.throws(()=>derive(parse(input("match floor 50"))),/expected 50/);
  assert.throws(()=>derive(parse(input("bind floor 150","scope:local"))),/local detail/);
  assert.throws(()=>derive(parse(input("bind floor 150")+"\nattach second Bar on:/L1/r at:X1+700,Y1+800,L1")),/Competing floor/);
});

test("D53 elevation, room development and stair plan respect the selected detail",()=>{
  const model=parse(room+`detail Trim joint
  elevation line mark metal -200,300 100,300 100,700
space /out outside:1
boundary /L1/r /out edge:S t:200
  attach rail Trim at:0.5 span:800
`);
  const f=derive(model);
  const front=(show:boolean)=>elevationSheet(model,{face:"S",scale:.1,jointDetails:show}).svg;
  const inside=(show:boolean)=>interior(model,f,"/L1/r","S",.1,"en",()=>false,()=>show).svg;
  for(const render of [front,inside]){
    assert.match(render(true),/data-of="joint" data-ref="[^"]+#rail"/);
    assert.doesNotMatch(render(false),/#rail/);
  }
  const path=readFileSync("conformance/cases/stair-path/main.muro","utf8")
    .replace("muro 2.0.0","muro 2.1.0\ndetail Band joint\n  plan line strip metal -200,0 200,0")
    .replace("clearance:2100","clearance:2100\n  attach band Band at:step");
  const stair=derive(parse(path));
  const plan=(name:string)=>stairView(stair,stair.runs[0]!,.1,"en",new Map([["details",name],["view","plan"]])).svg;
  assert.equal(plan("Band").match(/data-of="stair-joint"/g)?.length,18);
  assert.doesNotMatch(plan("none"),/stair-joint/);
});
