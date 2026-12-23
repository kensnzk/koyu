import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { checkDiagnostics } from "../src/core/diagnose.js";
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
attach trim Tee on:/L1/r face:ceiling at:1300,700,0 angle:90 span:120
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
  assert.equal(set.model.placements!.length,16);
  assert.deepEqual(Object.fromEntries(set.model.placements!.map(a=>[a.path,a.at])),{
    light:"/glass/band",stairlight:"/glass/stair",gravel:"/B3/gravel",link:"/B1/bridge",support:"B3/X6/Y8",
    rim:"/rimN,0.5,B1",walk:"/north,0.5,B2",slot:"X1-3200,Y5+8400",raft:"X6,Y7+1800",
    lobby:"1200,1,0",fold:"5100,4500,0",ramp:"23700,5400,0",reading:"4200,1,0",
    desk:"0,-420,0",base:"0,-400,0",pit:"6000,2300,0",
  });
  assert.deepEqual(actual.light!.origin,{x:1500,y:33000});
  assert.deepEqual(actual.stairlight!.origin,{x:-7100,y:7200});
  assert.deepEqual(actual.gravel!.origin,{x:15600,y:7200});
  assert.deepEqual(actual.raft!.origin,{x:24000,y:27000});
  assert.deepEqual(actual.slot!.origin,{x:-28400,y:7200});
  assert.deepEqual(actual.walk!.origin,{x:24000,y:17560.3375});
  assert.deepEqual(actual.rim!.origin,{x:24000,y:17000.044});
  assert.ok(Math.abs(actual.link!.tangent.x-Math.sin(23*Math.PI/180))<1e-9);
  assert.ok(Math.abs(actual.link!.tangent.y+Math.cos(23*Math.PI/180))<1e-9);
  assert.deepEqual([ceiling.origin,ceiling.datum,ceiling.values.ceiling,ceiling.values.ceilingTop],[{x:-23000,y:1501},-1950,0,750]);
  assert.equal(actual.fold!.datum,-1625);
  assert.equal(actual.reading!.datum,-5850);
  assert.equal(actual.ramp!.datum,-16500);
  assert.equal(actual.raft!.datum,-19650);
  assert.deepEqual([actual.support!.origin,actual.support!.datum],[{x:24000,y:36800},-13700]);
  assert.equal(actual.base!.values.memberDepth,800);
  assert.deepEqual([actual.desk!.values.memberWidth,actual.desk!.values.memberDepth],[2800,840]);
  assert.equal(actual.slot!.span,2400);
  assert.equal(actual.pit!.datum,-13890);
  assert.ok(Math.abs(actual.pit!.tangent.x-Math.cos(23*Math.PI/180))<1e-10);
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

test("D54 a connection follows a translated, turned and lowered beam in the plan and cut",()=>{
  const text=readFileSync("conformance/cases/detail-host/main.muro","utf8");
  const placed=(s:string)=>derive(parse(s)).joints![0]!;
  const xyz=(s:string)=>{ const j=placed(s);return [j.origin.x,j.origin.y,j.datum,j.tangent.x,j.tangent.y]; };
  assert.deepEqual(xyz(text),[1300,650,190,1,0]);
  for(const delta of [100,600]){
    const shift=text.replaceAll("Y1+600","Y1+"+(600+delta));
    assert.deepEqual(xyz(shift),[1300,650+delta,190,1,0]);
    assert.deepEqual(placed(shift).values.memberBase,-20);
  }
  const turn=text.replace("X1+3500,Y1+600","X1+500,Y1+2600").replace("top:-30","top:-130");
  assert.deepEqual(xyz(turn),[450,1400,90,0,1]);
  const model=parse(turn),form=derive(model);
  const sheet=planSheet(model,{level:"L1",scale:.1});
  const [,,,,dx,dy]=sheet.modelToSheet;
  const path=sheet.svg.split('data-ref="#clip"')[1]!.match(/ d="([^"]+)"/)![1]!;
  const ends=[...path.matchAll(/[ML]([\d.-]+) ([\d.-]+)/g)].map(([,x,y])=>[Math.round((Number(x)-dx)*10),Math.round((dy-Number(y))*10)]);
  assert.deepEqual([ends[0],ends.at(-1)],[[450,1400],[450,1500]]);
  const cuts=(at:number)=>sectionForm(form,{axis:"Y",at,look:"N"}).replacements??[];
  assert.deepEqual(cuts(1400)[0]!.clip,{left:440,right:460,bottom:90,top:94});
  assert.deepEqual(cuts(1500),[]);
});

test("D55 host coordinates retain intent in canonical data, edits and repeated stations",()=>{
  const src=room+`detail Foot joint
  section part strip metal -10,0 10,0 10,4 -10,4
attach row Foot on:/L1/r at:400,500,10 to:3400,500 count:3
`;
  const model=parse(src);
  const equivalent=parse(src.replace("400,500,10","0400,+500,10.0").replace("3400,500","3400.0,500"));
  assert.equal(toCanonical(equivalent),toCanonical(model));
  assert.deepEqual(JSON.parse(toCanonical(model)).placements.row,{detail:"Foot",on:"/L1/r",at:"400,500,10",to:"3400,500",count:3});
  for(const [field,from,to] of [["at","400,500,10","500,500,20"],["to","3400,500","3200,600"]] as const){
    const edit=parse(src.replace(from,to));
    assert.equal(JSON.parse(toCanonical(edit)).placements.row[field],to);
    assert.deepEqual(semanticDiff(model,edit).members!.placements!.changed,[{path:"row",fields:[{field,from:JSON.stringify(from),to:JSON.stringify(to)}]}]);
    assert.deepEqual(semanticDiff(edit,model).members!.placements!.changed,[{path:"row",fields:[{field,from:JSON.stringify(to),to:JSON.stringify(from)}]}]);
  }
  const moved=derive(parse(src.replace("X 0 4000","X 900 4900")));
  assert.deepEqual(moved.joints!.map(j=>[j.origin.x,j.origin.y,j.datum]),[[1300,500,10],[2800,500,10],[4300,500,10]]);
  assert.throws(()=>parse(src.replace("on:/L1/r ","")),/require on/);
  assert.throws(()=>parse(src.replace("3400,500","X2,Y1")),/same coordinate/);
  assert.throws(()=>parse(src.replace("400,500,10","X1,Y1,L1")),/same coordinate/);
  assert.throws(()=>derive(parse(src.replace("3400,500","4400,500"))),/misses/);
});

test("D56 local profiles follow a bound underside and the named area independently of the room",()=>{
  const source=room.replace("area X1..X2","area X1+400..X2")+`detail Tee joint
  bind ceiling 2400
  section part strip metal 0,0 12,0 12,4 0,4
attach soffit Tee on:/L1/r face:ceiling area:strip at:200,500,-10
`;
  const pose=(s:string)=>{ const j=derive(parse(s)).joints![0]!; return [j.origin.x,j.origin.y,j.datum,j.values.ceiling]; };
  assert.deepEqual(pose(source),[600,500,2390,10]);
  assert.deepEqual(pose(source.replace("X1+400","X1+600").replace("2400","2500")),[800,500,2490,10]);
  assert.throws(()=>derive(parse(source.replace("at:200","at:-100"))),/misses area/);
});

test("D57 a fixed component carries its detail while loose components need no attachment",()=>{
  const src=room.replace("space /L1/r","asset Desk component w:800 d:400 plan-svg:./desk.svg\nspace /L1/r")
    .replace("name:strip","name:strip asset:Desk rotate:90 offset-x:100");
  assert.equal(derive(parse(src)).joints?.length??0,0);
  const f=derive(parse(src+`detail Trim joint
  section part strip metal 0,0 10,0 10,4 0,4
attach edge Trim on:/L1/r area:strip at:200,-50,0
`));
  const j=f.joints![0]!;
  assert.deepEqual(j.origin,{x:2150,y:1700});
  assert.ok(Math.abs(j.tangent.x)<1e-10 && j.tangent.y===1);
  assert.deepEqual([j.values.memberWidth,j.values.memberDepth].map(n=>Math.round(n!)),[800,400]);
});

test("D58 a rotated pad uses its centre and a strip uses its start",()=>{
  const text=room+`frame AB at:X1+1000,Y1+1000 angle:90 A:0,1000 B:0,1000
foundation /pad level:L1 type:pad at:A1,B1 w:800 d:600 t:400 top:-200
foundation /strip level:L1 type:strip from:X2,Y1 to:X2,Y2 w:500 t:300
detail Trim joint
  section part strip metal 0,0 10,0 10,4 0,4
attach pad Trim on:/pad at:200,50,0
attach strip Trim on:/strip at:200,50,0
`;
  const joints=derive(parse(text)).joints!;
  assert.deepEqual(joints.map(j=>[Math.round(j.origin.x),Math.round(j.origin.y),j.datum]),
    [[950,1200,-600],[3950,200,-300]]);
  assert.ok(joints.every(j=>Math.abs(j.tangent.x)<1e-10 && j.tangent.y===1));
});

const girder=`muro 2.1.0
grid X 0 1500 4000
grid Y 0 1200 3000
level L1 500 h:2800 slab:200
space /L1/r X1..X3 Y1..Y3
column 400 L1 at:X2,Y2
beam /girder level:L1 from:X1+500,Y2 to:X3-500,Y2 w:400 d:300 top:0
detail Clip joint
  plan line mark metal 0,0 100,0
  section part plate metal -10,0 10,0 10,4 -10,4
`;

test("D59 a grid station, an end distance and a column contact respond to different edits",()=>{
  function locate(text:string,at:string){
    const j=derive(parse(text+"attach clip Clip on:/girder at:"+at)).joints![0]!;
    return [j.origin.x,j.origin.y,j.datum];
  }
  const shortened=girder.replace("from:X1+500","from:X1+700");
  const moved=shortened.replace("at:X2,Y2","at:X2+100,Y2");
  for(const at of ["X2,Y2","1000,0,0","L1/X2/Y2"]) assert.deepEqual(locate(girder,at),[1500,1200,200]);
  assert.deepEqual(locate(shortened,"1000,0,0"),[1700,1200,200]);
  assert.deepEqual(locate(shortened,"L1/X2/Y2"),[1500,1200,200]);
  assert.deepEqual(locate(moved,"X2,Y2"),[1500,1200,200]);
  assert.deepEqual(locate(moved,"L1/X2+100/Y2 offset:50,10 angle:90"),[1650,1210,200]);
  assert.deepEqual(locate(girder,"X2,Y2,L1"),[1500,1200,500]);
  assert.throws(()=>locate(moved,"L1/X2/Y2"),/host frame/);
  assert.throws(()=>locate(girder.replace("top:0","top:-1"),"L1/X2/Y2"),/no contact/);
  assert.throws(()=>locate(girder.replace("at:X2,Y2","at:X2,Y2+1"),"L1/X2/Y2+1"),/misses the axis/);
  assert.throws(()=>locate(girder,"L1/X2/Y2 offset:0,201"),/misses/);
});

const contact=readFileSync("conformance/cases/detail-contact/main.muro","utf8");

test("D60 the named side belongs to the second floor and the offset precedes rotation",()=>{
  const locate=(s:string)=>derive(parse(s)).joints![0]!;
  for(const [edge,x,y] of [["W",1000,1900],["E",3000,2100],["N",1900,3000],["S",2100,1000]] as const){
    assert.deepEqual(locate(contact.replace("edge:W","edge:"+edge)).origin,{x,y});
  }
  const j=locate(contact.replace("100,0","100,-20 angle:90"));
  assert.deepEqual(j.origin,{x:980,y:1900});
  assert.ok(Math.abs(j.tangent.x-1)<1e-12);
  assert.deepEqual(locate(contact.replace("X 0 1000","X 0 1100")).origin,{x:1100,y:1900});
  assert.throws(()=>locate(contact.replace("edge:W","")),/found 4/);
  assert.throws(()=>locate(contact.replace("100,0","1001,0")),/exceeds the shared edge/);
  assert.throws(()=>locate(contact.replace("i X2..","i X2+1..")),/found 0/);
  assert.throws(()=>locate(contact.replace("100,0","100,10")),/misses/);
  assert.equal(toCanonical(parse(contact)),toCanonical(parse(contact.replace("100,0","+0100.00,-0"))));
  assert.equal(toCanonical(parse(contact.replace("offset:100,0",""))),toCanonical(parse(contact.replace("100,0","0,0"))));
});

test("D61 axis contacts require a single crossing on both members",()=>{
  const cross=girder+`beam /cross level:L1 from:X2,Y1 to:X2,Y3 w:200 d:350 top:0
attach clip Clip on:/girder at:/cross`;
  const locate=(s:string)=>derive(parse(s)).joints![0]!;
  assert.deepEqual(locate(cross).origin,{x:1500,y:1200});
  assert.deepEqual(locate(cross.replace("from:X2,Y1","from:X2+500,Y1")).origin,{x:1800,y:1200});
  assert.throws(()=>locate(cross.replace("X2,Y1 to:X2,Y3","X1,Y2 to:X3,Y2")),/no unique axis/);
  assert.throws(()=>locate(cross.replace("from:X2,Y1","from:X2,Y2+200")),/no contact/);
  assert.throws(()=>locate(cross+" edge:N"),/edge requires/);
  for(const extra of [" to:X2,Y2"," count:2"," offset:0"," offset:NaN,0"])
    assert.throws(()=>parse(cross+extra),/one station|Expected offset/);
  assert.throws(()=>parse(cross.replace("at:/cross","at:/girder")),/second element/);
});

test("D62 the grid pair follows the selected finish and retains its own reference",()=>{
  const src=room+`detail Rail joint
  bind floor 160
  section part p metal -5,0 5,0 5,5 -5,5
attach bar Rail on:/L1/r at:X1+400,Y1+800`;
  const m=parse(src);
  const j=derive(m).joints![0]!;
  assert.deepEqual([j.datum,j.values.floor],[160,0]);
  const explicit=parse(src+",L1");
  assert.equal(derive(explicit).joints![0]!.datum,0);
  const from="X1+400,Y1+800",to=from+",L1";
  for(const [a,b,start,end] of [[m,explicit,from,to],[explicit,m,to,from]] as const){
    assert.equal(JSON.parse(toCanonical(a)).placements.bar.at,start);
    assert.deepEqual(semanticDiff(a,b).members!.placements!.changed,[{path:"bar",fields:[{field:"at",from:JSON.stringify(start),to:JSON.stringify(end)}]}]);
  }
  assert.throws(()=>parse(src.replace("on:/L1/r ","")),/require on/);
  assert.throws(()=>parse(src+" edge:N"),/edge requires/);
  assert.throws(()=>parse(src+" offset:10,0"),/offset requires/);
  assert.throws(()=>parse(src.replace("on:/L1/r at:X1+400,Y1+800","at:/L1/r")),/require on/);
});

const museumSet="examples/underground-museum/connections-drawings.muro";

test("D64 another basis at each museum connection locates the same building detail",()=>{
  // Each alternative changes the reference while holding the intended
  // station fixed. A grid pair samples height from the receiving element.
  const alternatives:Record<string,string>={
    light:"X4+1500,Y8-3000 angle:270",rim:"24500,3150.044,0",
    gravel:"11400,12000,0 angle:270",lobby:"X1+2200,Y5+1501",
    fold:"X4+5100,Y3+4950 angle:270",ramp:"X6-300,Y3+5850 angle:270",
    walk:"24000,3160.3375,0",support:"11600,0,0 angle:270",
    raft:"-8400,21300,0",link:"A1,Y5+1800 angle:293",
    reading:"X2+4200,Y8+1",base:"X6,Y8-400",desk:"X2+3500,Y5+7380",
    slot:"32800,6900,0 to:32800,4500",stairlight:"18380,36500,0 angle:270",pit:"A3,B2+5000 angle:23",
  };
  const alt=loadDrawingSet(museumSet,file=>file.endsWith("/connections.muro")
    ? readFileSync(file,"utf8").replace(/^attach (\w+) (.*) at:[^\n]*?(?= span:|$)/gm,
      (_,id:string,host:string)=>"attach "+id+" "+host+" at:"+alternatives[id])
    : undefined);
  const baseSet=loadDrawingSet(museumSet);
  const ids=Object.keys(alternatives).sort();
  assert.deepEqual(semanticDiff(baseSet.model,alt.model).members!.placements!.changed.map(p=>p.path).sort(),ids);
  const original=derive(baseSet.model), other=derive(alt.model);
  for(const id of ids){
    const find=(f:typeof original)=>f.joints!.find(j=>j.ref==="#"+id)!;
    const a=find(original),b=find(other);
    assert.deepEqual(b.hosts,a.hosts,id);
    assert.equal(b.span,a.span,id);
    assert.ok(Math.hypot(a.origin.x-b.origin.x,a.origin.y-b.origin.y)<1e-6,id);
    assert.ok(Math.hypot(a.tangent.x-b.tangent.x,a.tangent.y-b.tangent.y)<1e-9,id);
    // An explicit level and a sampled host can have different local zeros.
    const vertices=(j:typeof a)=>j.shapes.flatMap(s=>"segments" in s
      ? [s.start,...s.segments.map(t=>t.end)].map(p=>[s.view,s.id,p.x,p.y+(s.view==="section"?j.datum:0)])
      : []);
    assert.deepEqual(vertices(b),vertices(a),id);
  }
});

test("D65 one museum revision moves the selected surfaces and preserves unrelated stations",()=>{
  const edit=(file:string)=>{
    if(file.endsWith("/main.muro"))return readFileSync(file,"utf8").replace("angle:23","angle:24");
    if(file.endsWith("/structure.muro"))return readFileSync(file,"utf8")
      .replace("from:X6,Y7 to:X6,Y9 w:900 d:1620 top:-80","from:X6,Y7+200 to:X6,Y9 w:900 d:1620 top:-180")
      .replace("/main/east level:B3 type:mat top:-550 t:1100","/main/east level:B3 type:mat top:-550 t:1200");
    if(file.endsWith("/west.muro"))return readFileSync(file,"utf8")
      .replace("X2+2100..X2+4900","X2+2200..X2+5000")
      .replace("X1+1000..X1+3900","X1+1100..X1+4000")
      .replace("ceiling-z:B1+4050","ceiling-z:B1+4150")
      .replace("floor-z:B1+150","floor-z:B1+200");
    if(file.endsWith("/south.muro"))return readFileSync(file,"utf8").replace("X6-3600,B1+4900","X6-3600,B1+4700");
    if(file.endsWith("/roofs.muro"))return readFileSync(file,"utf8")
      .replaceAll("X4+1500,Y8-","X4+1600,Y8-")
      .replace("3817.392 17511.564,3817.392","3857.392 17511.564,3857.392");
  };
  const set=loadDrawingSet(museumSet,edit),f=derive(set.model);
  const joint=(id:string)=>f.joints!.find(j=>j.ref==="#"+id)!;
  const check=(id:string,x:number,y:number,z:number)=>{
    const j=joint(id);
    assert.ok(Math.hypot(j.origin.x-x,j.origin.y-y,j.datum-z)<1e-5,id);
  };
  check("support",24000,36800,-13800);
  check("raft",24000,27000,-19750);
  check("base",24000,35600,-18000);
  check("lobby",-22900,1501,-1850);
  check("desk",-13200,7380,-6000);
  check("reading",-12600,36001,-5800);
  check("fold",5100,-13500,-6000+4200+(4700-4200)/4);
  check("ramp",23700,-12600,-16500);
  check("light",1600,33000,0);
  check("stairlight",-7100,7200,0);
  // At t=1/2 each control point of the symmetric cubic has weight 3/8.
  check("rim",24000,17000.044+40*3/4,-6000);
  const r=24*Math.PI/180,c=Math.cos(r),s=Math.sin(r);
  check("link",80400-12600*Math.tan(r),1800,-6000);
  check("pit",80400+20400*c-5000*s,-10800+20400*s+5000*c,-13890);
  assert.ok(Math.hypot(joint("link").tangent.x-s,joint("link").tangent.y+c)<1e-9);
  const cut=sectionForm(f,{axis:"X",at:24000,look:"W"});
  const clip=(id:string)=>cut.replacements!.find(q=>q.ref==="#"+id)!.clip;
  assert.deepEqual(clip("support"),{left:36400,right:37200,bottom:-13800,top:-13550});
  assert.deepEqual(clip("raft"),{left:26520,right:27480,bottom:-19750,top:-19560});
});

test("D48 room offsets and directions follow the declared frame, even when both points lie in the room",()=>{
  const base=room.split("space /L1/r")[0]+
    "frame AB at:X1+3500,Y1 angle:90 A:0,2000,4000 B:0,3000\n"+
    "space /L1/r A1..A3 B1..B2\nspace /out outside:1\nboundary /L1/r /out\n"+
    "detail Tee joint\n  plan line mark metal 0,0 100,0\n"+
    "attach trim Tee on:/L1/r face:ceiling at:1000,700,0";
  const locate=(s:string)=>{
    const m=parse(s);
    assert.deepEqual(checkDiagnostics(m).filter(d=>d.severity==="error"),[]);
    return derive(m).joints!.map(j=>[j.origin.x,j.origin.y,j.tangent.x,j.tangent.y].map(n=>Math.round(n)||0));
  };
  assert.deepEqual(locate(base),[[2800,1000,0,1]]);
  assert.deepEqual(locate(base.replace("1000,700,0","X1+1000,Y1+700,L1")),[[1000,700,1,0]]);
  const moved=base.replace("X1+3500,Y1","X1+10000,Y1+20000").replace("1000,700,0","500,500,0");
  assert.deepEqual(locate(moved+" angle:90"),[[9500,20500,-1,0]]);
  const split=moved.replace("A1..A3 B1..B2","A2..A3 B1..B2 + A1..A2 B1..B2");
  assert.deepEqual(locate(split+" to:2500,500 count:2"),[[9500,20500,0,1],[9500,22500,0,1]]);
  const mixed=moved.replace("A1..A3 B1..B2","A1..A3 B1..B2 + X1..X2 Y1..Y2");
  assert.throws(()=>derive(parse(mixed)),/one grid frame/);
  assert.deepEqual(locate(mixed.replace("500,500,0","X1+500,Y1+500,L1")),[[500,500,1,0]]);
});

function checkMarkBounds(sheet:ReturnType<typeof horizontal>, expected:number) {
  const paths=[...sheet.svg.matchAll(/<path data-of="(?:stair-)?joint" [^>]*? d="([^"]+)"/g)];
  assert.equal(paths.length,expected);
  for(const [,d] of paths){
    const points=[...d!.matchAll(/[ML]([-\d.]+) ([-\d.]+)/g)];
    assert.ok(points.length>=2);
    for(const [,x,y] of points)
      assert.ok(+x!>0 && +x!<sheet.width && +y!>0 && +y!<sheet.height,
        `Joint point (${x},${y}) outside ${sheet.width} by ${sheet.height}`);
  }
}

for(const face of ["ceiling","roof"]) test("D48 "+face+" fits visible joint paths in the viewport",()=>{
  const roof=face==="roof";
  const m=parse(room+(roof?"roof /cover level:L1 type:flat\n  outline X1,Y1 X2,Y1 X2,Y2 X1,Y2\n":"")+
    "detail Tee joint\n  plan line mark metal 0,0 1000,0\n"+
    "attach trim Tee on:"+(roof?"/cover":"/L1/r face:ceiling")+" at:3900,700,0");
  const f=derive(m);
  const sheet=(visible:boolean)=>horizontal(m,f,face,"L1",.2,"en",()=>visible);
  const on=sheet(true),off=sheet(false);
  checkMarkBounds(on,1);
  checkMarkBounds(off,0);
  assert.equal(on.width-off.width,900*.2);
  assert.deepEqual(on.modelToSheet!.slice(0,4),[.2,0,0,-.2]);
});

test("D53 developed wall bounds include the visible elevation marks",()=>{
  const m=parse(room+"detail Trim joint\n  elevation line mark metal 0,300 0,3900\n"+
    "space /out outside:1\nboundary /L1/r /out edge:S t:200\n  attach rail Trim at:0.5 span:800");
  const f=derive(m);
  const sheet=(show:boolean)=>interior(m,f,"/L1/r","S",.2,"en",()=>false,()=>show);
  checkMarkBounds(sheet(true),1);
  checkMarkBounds(sheet(false),0);
  assert.ok(sheet(true).height>sheet(false).height);
});

for(const [kind,count] of [["path",18],["spiral",24]] as const)
  test("D53 "+kind+" stair plans include the translated tread marks in their bounds",()=>{
    const src=readFileSync("conformance/cases/stair-"+kind+"/main.muro","utf8")
      .replace("muro 2.0.0","muro 2.1.0\ndetail Band joint\n  plan line strip metal -4000,0 4000,0")
      .replace("clearance:2100","clearance:2100\n  attach band Band at:step");
    const f=derive(parse(src));
    for(const compact of [false,true]){
      const opts=new Map<string,string>();
      if(!compact) opts.set("view","plan");
      const sheet=()=>stairView(f,f.runs[0]!,.1,"en",opts);
      checkMarkBounds(sheet(),count);
      opts.set("details","none");
      checkMarkBounds(sheet(),0);
    }
  });

test("D60 a shared edge locates a room with ranges in different grid frames on either side",()=>{
  const mixed=`muro 2.1.0
grid X 0 2000 4000 6000
grid Y 0 3000
frame AB at:X3,Y1 angle:90 A:0,3000 B:0,2000
level L1 0 h:2700 slab:200
space /L1/r X1..X2 Y1..Y2 + A1..A2 B1..B2
space /L1/i X3..X4 Y1..Y2
space /out outside:1
boundary /L1/r /L1/i type:open
boundary /L1/r /out t:160
detail Strip joint
  section part p metal -5,0 5,0 5,5 -5,5
attach trim Strip on:/L1/r at:/L1/i`;
  for(const [s,sign] of [[mixed,-1],[mixed.replace("/r at:/L1/i","/i at:/L1/r"),1]] as const){
    const m=parse(s);
    assert.deepEqual(checkDiagnostics(m).filter(d=>d.severity==="error"),[]);
    assert.deepEqual(derive(m).joints![0]!.origin,{x:4000,y:1500});
    const j=derive(parse(s+" offset:100,0")).joints![0]!;
    assert.deepEqual(j.origin,{x:4000,y:1500+sign*100});
    assert.equal(j.tangent.y,sign);
    assert.throws(()=>derive(parse(s+" edge:N")),/found 0/);
  }
  assert.throws(()=>derive(parse(mixed.replace("at:/L1/i","at:100,200,0"))),/one grid frame/);
});
