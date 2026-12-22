import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { check } from "../src/core/diagnose.js";
import { deriveBase } from "../src/core/derive.js";
import { parse } from "../src/core/parse.js";
import { sectionForm,type SectionEntity } from "../src/core/section.js";
import { interior } from "../src/draw/developed.js";
import { sceneOf } from "../src/draw/scene.js";
import { area } from "../src/core/poly.js";
import { horizontal } from "../src/draw/horizontal.js";
import { svgSection, svgElevation } from "../src/draw/section.js";
import { loadDrawingSet, renderDrawings, checkDrawings } from "../src/parse-file.js";
import { tagInCrop } from "../src/draw/opening-tags.js";
import { planSheet } from "../src/draw/plan.js";
import { cutInk, dimensionRows, gridStroke, outlineTouchesCrop, levelMarks, surfaceLevels } from "../src/draw/drafting.js";
import { sheetPalette } from "../src/draw/sheet.js";
import { crosses, textWidth } from "../src/draw/paper.js";
import { table } from "../src/draw/tables.js";
import { visibleFaces } from "../src/draw/visible.js";
import { cutLine } from "../src/draw/references.js";
import { roomCells } from "../src/core/room-cells.js";
import type { FormBody } from "../src/core/bodies.js";
import { svgDetail } from "../src/draw/detail.js";
import type { DetailShape } from "../src/core/detail.js";
import { largestCentre, plot } from "../src/draw/plot.js";
import { openingGroups } from "../src/draw/schedule.js";

const room = `muro 2.0.0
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
`;
const start = "  line X1,Y1 X3,Y1 z:L1\n";
const middle = "  line X1,Y1+300 X3,Y1+300 z:L1+1500\n";
const end = "  line X1,Y1+800 X3,Y1+800 z:R\n";
const door = "  door w:1000 h:2200\n";
const cut = {axis:"X",at:3000,look:"W"} as const;

function views(input:string) {
  const model=parse(input);
  assert.deepEqual(check(model).errors,[]);
  const form=deriveBase(model);
  return {
    section:sectionForm(form,cut),
    develop:()=>interior(model,form,"/L1/room","S",.08,"en",()=>true),
    ceiling:()=>horizontal(model,form,"ceiling","L1",.08,"en").svg,
    caption:()=>svgSection(model,{...cut,scale:.08,language:"ja"}),
  };
}

function ordinates(sheet:ReturnType<typeof interior>, subject:string) {
  const path=sheet.svg.split('data-of="'+subject+'"')[1]!.match(/ d="([^"]+)"/)![1]!;
  const [, , , scale, , origin]=sheet.modelToSheet;
  return [...path.matchAll(/[ML][\d.-]+ ([\d.-]+)/g)].map(m=>Math.round((Number(m[1])-origin)/scale)+0);
}

test("V01 adding a collinear station preserves both the inside wall height and the door clearance",()=>{
  const two=views(room+start+end+door), three=views(room+start+middle+end+door);
  for(const v of [two,three]){
    const z=(of:string,kind?:string)=>v.section.entities.filter(e=>e.class==="cut" && e.of===of &&
      (!kind || e.kind===kind)).flatMap(e=>e.polygon.map(p=>p.z));
    const head=Math.max(...z("opening")), soffit=Math.min(...z("slab","ceiling"));
    assert.equal(soffit-head,770);
    const sheet=v.develop();
    const wall=ordinates(sheet,"wall"),opening=ordinates(sheet,"opening");
    assert.equal(Math.min(...wall),0);
    assert.equal(Math.max(...wall),soffit);
    assert.equal(Math.max(...opening),head);
    assert.match(v.ceiling(),/>CH 2970</);
  }
  assert.equal(three.develop().svg,two.develop().svg);
});

test("V02 an inclined room develops the actual raised and sloping lower edges at the original wall stations",()=>{
  const withFloor=(line:string)=>views(room.replace("Y1..Y2\n","Y1..Y2\n  "+line+"\n")+start+middle+end);
  const plates=(source:string)=>sceneOf(deriveBase(parse(source))).nodes
    .filter(n=>n.role==="plate"&&n.ref==="/L1/room")
    .map(n=>n.solid!);
  const measure=(source:string)=>{
    const totals=new Map<number,number>();
    for(const plate of plates(source)){
      const z=plate.bottom[0]!;
      assert.equal(plate.bottom.length,plate.ring.length);
      assert.deepEqual(plate.top,plate.bottom);
      assert.ok(plate.bottom.every(h=>h===z));
      totals.set(z,(totals.get(z)??0)+area(plate.ring));
    }
    return totals;
  };
  assert.deepEqual(measure(room),new Map([[0,27000000]]));
  const platform=room.replace("Y1..Y2\n","Y1..Y2\n  area X1..X2 Y1..Y2 name:platform floor-z:L1+250\n");
  assert.deepEqual(measure(platform),new Map([[0,13500000],[250,13500000]]));
  const edges=sceneOf(deriveBase(parse(room+start+middle+end))).nodes.filter(n=>n.role==="edge");
  const south=edges.find(e=>e.line?.points.every(p=>p.y===0));
  assert.deepEqual(south?.line?.points.map(p=>p.x).sort((a,b)=>a-b),[0,6000]);
  const step=withFloor("area X1..X2 Y1..Y2 name:platform floor-z:L1+250").develop();
  assert.deepEqual(new Set(ordinates(step,"wall")),new Set([0,250,2970]));
  const slope=withFloor("floor Y1,L1+100 Y2,L1+300").develop();
  assert.deepEqual(new Set(ordinates(slope,"wall")),new Set([100,2970]));
});

test("V03 a flared wall does not turn the intermediate station into a floor on the ceiling plan",()=>{
  const flared=room.replace("4500","500")+start+middle.replaceAll("+300","-100")+end.replaceAll("+800","-2000");
  const v=views(flared);
  // At the ceiling underside, the wall has moved 100 + 1900 * 1470/2500 mm.
  const ceiling=v.ceiling();
  const pieces=Array.from(ceiling.matchAll(/data-of="ceiling"[^>]+ d="([^"]+)"/g),m=>m[1]);
  const outer=116+Math.round((100+1900*1470/2500)*8)/100;
  assert.deepEqual(pieces.sort(),["M56 "+outer+" L536 "+outer+" L536 116 L56 116Z","M56 116 L536 116 L536 76 L56 76Z"].sort());
  assert.match(ceiling,/>CH 2970</);
  assert.doesNotMatch(v.ceiling(),/>CH 1470</);
});

test("V04 the ordinary and fitted elevations and section captions use the ceiling underside, ignoring the board",()=>{
  for(const shape of ["",start+end,start+middle+end]){
    const v=views(room+shape);
    assert.equal(Math.max(...ordinates(v.develop(),"wall")),2970);
    assert.match(v.caption(),/>CH=2970</);
  }
  const bare=views(room.replace("Y1..Y2\n","Y1..Y2 ceiling:0\n"));
  assert.equal(Math.max(...ordinates(bare.develop(),"wall")),3000);
  assert.doesNotMatch(bare.caption(),/>CH=/);
});

test("V05 a floor above a kink keeps its original wall stations after a Form round trip",()=>{
  const text=room.replace("Y1..Y2\n","Y1..Y2\n  area X1..X2 Y1..Y2 name:step floor-z:L1+1650\n")
    +start+middle.replaceAll("+300","+100")+end;
  const model=parse(text);
  assert.deepEqual(check(model).errors,[]);
  const form=JSON.parse(JSON.stringify(deriveBase(model))) as ReturnType<typeof deriveBase>;
  const shifted=form.storeys!.bodies.filter(b=>b.datumRing);
  assert.ok(shifted.length);
  for(const b of shifted) {
    assert.equal(b.ref,"/L1/room");
    assert.equal(Math.min(...b.datumRing!.map(p=>p.y)),0);
    assert.equal(Math.min(...b.poly.map(p=>p.y)),142);
  }
  for (const face of ["N","W","E","S"]) {
    const wall=interior(model,form,"/L1/room",face,.08,"en",()=>true);
    const levels=new Set(ordinates(wall,"wall"));
    assert.deepEqual(levels,new Set(face==="W"?[1650,2970]:face==="E"?[0,2970]:[0,1650,2970]));
  }
  assert.match(horizontal(model,form,"ceiling","L1",.08,"en").svg,/>CH 1320</);
  const trace=form.storeys!.traces.at(-1)!;
  trace.ref+="-broken";
  assert.throws(()=>interior(model,form,"/L1/room",undefined,.08,"en",()=>true),/Mismatched wall trace/);
});

test("V06 a ceiling measures vertically at the overlap with the sloping floor in world coordinates",()=>{
  const v=views(room.replace("Y1..Y2\n","Y1..Y2\n  floor Y1,L1+100 Y2,L1+300\n")+start+middle+end);
  // Floor endpoints (20,100), (4500,300). The underside starts at Y=594.
  const upper=2970-(100+(594-20)*200/(4500-20));
  assert.ok(v.ceiling().includes(">CH 2670 – "+upper.toFixed(2)+"<"));
  assert.doesNotMatch(v.caption(),/>CH=/);
});

function set(commands:string,building=room+door) {
  const source=`drawing 1.0.0
source ./building.muro
frame A3 420,297
  viewport 10,10 400,250
  field number 20,275 4
drawing P A3 "View"
  ${commands}
`;
  return loadDrawingSet("review-drawings.muro",p=>p.endsWith("review-drawings.muro")?source:
    p.endsWith("/building.muro")?building:undefined);
}

test("V07 cropped plan and local views count only visible tag centres and fit both leader ends",()=>{
  for(const kind of ["plan","local"]){
    const page=(crop:string)=>set(kind+" L1 1/10 crop:"+crop+" tags:all");
    const outside=page("3100,-200,4500,500"); // The opening intersects, the centre does not.
    assert.doesNotMatch(renderDrawings(outside).get("P")!,/data-tag=/);
    const result=checkDrawings(outside);
    assert.deepEqual(result.errors,[]);
    assert.equal(result.checks.planTags??0,0);
    const inside=page("2999,-200,3500,500");
    assert.equal(checkDrawings(inside).checks.planTags,1);
    const svg=renderDrawings(inside).get("P")!;
    const [x,y,w,h]=svg.match(/viewBox="([^"]+)" overflow="hidden"/)![1]!.split(" ").map(Number) as number[];
    const group=svg.match(/data-tag="U01">(.+?)<\/g>/)![1]!;
    const [,a,b,c,d]=group.match(/<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/)!.map(Number);
    const [,u,v]=group.match(/<circle cx="([\d.]+)" cy="([\d.]+)"/)!.map(Number);
    assert.ok(a!>x! && a!+c!<x!+w! && b!>y! && b!+d!<y!+h!);
    assert.ok(u!-2>=x! && u!+2<=x!+w! && v!-2>=y! && v!+2<=y!+h!);
    assert.throws(()=>renderDrawings(page("2999,-10,3001,10")),/No clear space for opening tag U01/);
  }
});

test("V08 a moving tag follows the actual cut and clamps to the head above the door",()=>{
  const form=deriveBase(parse(room+start+middle+end+door));
  const opening=form.openings[0]!;
  const plan=form.plans.find(p=>p.level===opening.level)!;
  assert.ok(!tagInCrop(form,opening,"2500,-50,3500,50"));
  plan.cutZ=3100;
  assert.ok(tagInCrop(form,opening,"2500,439,3500,441"));
  plan.cutZ=-20;
  assert.ok(tagInCrop(form,opening,"2500,-1,3500,1"));
  assert.ok(tagInCrop(form,opening));
});

const palette=sheetPalette();

test("V09 paper widths, leader intersections and cut style preserve drawing units",()=>{
  assert.equal(textWidth("\uff71\uff72\u3099",10),10);
  const label={x:10,y:10,width:4,height:5};
  assert.ok(crosses({x:20,y:4},{x:6,y:18},label));
  assert.ok(!crosses({x:10,y:9},{x:16,y:9},label));
  assert.ok(!crosses({x:15,y:15},{x:15,y:5},label));
  assert.ok(crosses({x:10,y:10},{x:10,y:10},label));
  assert.match(gridStroke({gridLine:"solid"},palette)(0,0,100,0), /stroke-dasharray="none"/);
  const patterns:string[]=[];
  cutInk({hatch:"diagonal"},palette,patterns);
  assert.match(patterns.join(""),/<pattern [^>]*width="6" height="6"[^>]*>.*M0 6L6 0/);
  const clear=cutInk({hatch:"none",cutWidth:.25},palette,[])(palette.ink);
  assert.ok(clear.includes('fill="'+palette.paper+'"'));
  assert.match(clear,/stroke-width="1"/);
});

test("V10 dimension rows use model intervals and refuse a third overlapping label",()=>{
  const row=(values:number[])=>dimensionRows({dims:"chain"},palette,values,x=>x/10,0);
  assert.equal(row([10,10]),"");
  assert.match(row([0,99.86,200]),/y="28".*data-mm="100.14"/);
  assert.throws(()=>row([0,10,20,30]),/^Error: Dimension text overlaps at 10 mm\./);
  const cut=views(room).section.entities.filter(e=>e.class==="cut");
  const chain=row([0,100,300]);
  assert.match(chain,/^<g transform="translate\(0 0\)"/);
  const panel={...cut[0]!,of:"slab" as const,polygon:[{u:0,z:600},{u:50,z:700},{u:50,z:800},{u:0,z:750}]};
  assert.deepEqual(surfaceLevels({...panel,kind:"floor"}),[750,800]);
  assert.deepEqual(surfaceLevels({...panel,kind:"ceiling"}),[600,700]);
  const lowered=cut.map(e=>({...e,polygon:e.polygon.map(p=>({...p,z:p.z-4000}))}));
  assert.match(levelMarks(lowered,20,z=>-z,300,palette),/data-level="FL -4000"/);
  assert.throws(()=>levelMarks(lowered,20,z=>-z,45,palette),/^Error: Too many level marks\./);
});

test("V11 table rows paginate with their headings and fail before producing unreadable cells",()=>{
  const view={kind:"index",target:"all",scale:1,opts:new Map([["rows","1"]])};
  const pages=(width:number,height=24)=>table(["A"],[1],[["MMMM"],["B"]],width,height,view,"en");
  const output=pages(14);
  assert.equal(output.length,2);
  assert.match(output[0]!,/textLength="10"/);
  for(const text of output) {
    assert.match(text,/>A<\/text>/);
    assert.match(text,/^<rect width="14" height="9"/);
    assert.match(text,/<rect width="14" height="18"/);
  }
  assert.throws(()=>pages(10),/^Error: Narrow column A$/);
  assert.throws(()=>pages(24,17),/^Error: Empty selection or insufficient paper for index$/);
  assert.throws(()=>table(["A"],[1],[["MMMMMMMMMM"]],14,24,view,"en"),/^Error: Widen A for M{10}$/);
});

test("V12 the section references stay directed and an off-crop cut cannot point into a plan",()=>{
  for(const [axis,look,x2,y2] of [["X","E",2,-1],["X","W",2,1],["Y","N",1,2],["Y","S",-1,2]] as const){
    const cut=cutLine({axis,look,at:2});
    assert.deepEqual([cut.x2,cut.y2],[x2,y2]);
  }
  const miss=set("local L1 1/10 crop:0,0,1500,1000 refs:S\ndrawing S A3 Section\n  section X2 1/50");
  assert.throws(()=>renderDrawings(miss),/Cut S misses plan/);
});

test("V13 edge-on clipping handles reversed vertical segments, complete occlusion and zero length",()=>{
  const edge=(ref:string,...pairs:[number,number][]):SectionEntity=>({
    of:"roof",class:"beyond",depth:1,ref,polygon:pairs.map(([u,z])=>({u,z})),
  });
  const result=visibleFaces([
    edge("outside",[0,15],[3,15]),edge("lower",[5,10],[5,0]),edge("hidden",[5,4],[5,5]),
    edge("near",[5,7],[5,8]),edge("zero",[3,4],[3,4]),
    edge("cover",[3,3],[6,3],[6,6],[3,6]),edge("far",[12,0],[14,0],[14,2],[12,2]),
  ],new Set());
  assert.deepEqual(result.find(([e])=>e.ref==="lower")![1].map(run=>run.map(p=>p.y)),[[10,8],[7,6],[3,0]]);
  assert.ok(!result.some(([e])=>["zero","hidden"].includes(e.ref)));
  assert.deepEqual(result.find(([e])=>e.ref==="outside")![1],[[{x:0,y:15},{x:3,y:15}]]);
});

test("V14 room cells follow matching rings in either order and reject zero-height and reversed links",()=>{
  const cell=(low:number,high:number):FormBody=>{
    const ring=(x:number)=>[{x,y:0},{x:x+2,y:0},{x,y:1}];
    return {of:"space",ref:"A",poly:ring(low),cap:ring(high),bottom:[low,low,low],top:[high,high,high]};
  };
  const base=cell(0,10),mid=cell(10,20),top=cell(20,40);
  assert.deepEqual(roomCells([top,base,mid]),[{base,head:top}]);
  assert.deepEqual(roomCells([base,cell(10,10),cell(20,20)]).map(x=>x.head.top[0]),[10,10,20]);
  assert.deepEqual(roomCells([base,cell(10,0)]).map(x=>x.head.top[0]),[10,0]);
  const empty={...mid,poly:[],cap:[],bottom:[],top:[]};
  assert.equal(roomCells([base,empty]).length,2);
  const shifted=cell(10,20);
  shifted.poly[0]!.x+=1;
  assert.equal(roomCells([base,shifted]).length,2);
});

test("V15 a single selected drawing cannot overwrite an index, finish or parts continuation",()=>{
  const pair=room.replace("edge:N\n","edge:N\n  window w:900 h:1500\n")
    .replace("Y1..Y2\n","Y1..Y2\n  area X1..X2 Y1..Y2 name:patch\n")+door;
  for(const kind of ["index","finishes","parts"]) {
    const data=set(kind+" all 1/1 rows:1\ndrawing p-2 A3 Other\n  plan L1 1/50",pair);
    for (const id of ["p-2","P",undefined])
      assert.throws(()=>renderDrawings(data,id),/Duplicate output number/);
  }
});

test("V16 a short canopy above a slope remains visible when their mean heights tie",()=>{
  const m=parse(room);
  const f=deriveBase(m);
  function panel(ref:string,w:number,low:number,high:number):FormBody {
    const poly=[{x:0,y:0},{x:w,y:0},{x:w,y:2000},{x:0,y:2000}];
    const top=[low,high,high,low];
    return {of:"roof",ref,level:"L1",poly,cap:poly,top,bottom:top.map(z=>z-100)};
  }
  const canopy=panel("canopy",1000,3500,3500),slope=panel("slope",4000,3000,4000);
  const roof=(...bodies:FormBody[])=>horizontal(m,{...f,storeys:{bodies,rooms:[],traces:[],curves:[],
    eaves:[],ridges:[],tolerance:.45}},"roof","all",.1,"en").svg;
  for(const svg of [roof(canopy,slope),roof(slope,canopy)]){
    assert.match(svg,/data-of="roof" data-ref="canopy"/);
    assert.match(svg,/data-of="roof" data-ref="slope"/);
  }
  // At the NW corner the plane z=3500 - x/8 + y/4 reaches its only maximum.
  const pitched=panel("pitched",4000,3500,3000);
  pitched.top=[3500,3000,3500,4000];
  pitched.bottom=pitched.top.map(h=>h-100);
  assert.match(roof(pitched),/data-ref="pitched"[^>]+data-low="3000" data-high="4000"/);
  assert.throws(()=>roof(panel("crossing",4000,3500,3500),slope),/^Error: Intersecting roof faces slope and crossing$/);
});

test("V17 detail dimensions keep their requested side and exhausted annotation slots give errors",()=>{
  const details=(kind:"note"|"dim",n:number)=>{
    const shapes=Array.from({length:n},(_,i):DetailShape=>{
      const common={view:"plan" as const,id:"a"+i,a:{x:0,y:0},b:{x:150,y:0}};
      return kind==="dim"?{...common,kind,offset:10}:{...common,kind,text:"Repeated note"};
    });
    return svgDetail({name:"A",shapes,points:[]},{scale:1});
  };
  assert.match(details("dim",2),/data-shift="-\d+"/);
  assert.throws(()=>details("dim",20),/No clear space for dimension/);
  assert.throws(()=>details("note",100),/No clear space for note/);
});

test("V18 space and site views reject absent geometry, inconsistent areas and oversized labels",()=>{
  const m=parse(room),form=deriveBase(m);
  assert.throws(()=>horizontal(m,form,"site","all",.1,"en"),/needs a site polygon/);
  assert.throws(()=>horizontal(m,form,"areas","missing",.1,"en"),/^Error: No geometry for AREAS PLAN +missing$/);
  form.spaces.find(s=>s.path==="/L1/room")!.areaM2=1;
  assert.throws(()=>horizontal(m,form,"areas","L1",.1,"en"),/Area mismatch/);
  const p={x:0,y:0};
  const measure:import("../src/draw/drafting.js").Measurements={axes:[],contours:[]};
  const graph=plot([p,{x:2000,y:1000}],.1,"en","Top",56,measure);
  const centre={x:1000,y:500};
  graph.label(centre,["A"]);
  graph.label(centre,["B"]);
  const page=graph.sheet();
  assert.match(page.svg,/^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" width="312" height="232"/);
  const leader=page.svg.match(/<path d="M([\d.]+) ([\d.]+) L([\d.]+) ([\d.]+)" stroke="#4d6873"/);
  const label=page.labelBounds![1]!;
  assert.deepEqual(leader?.slice(1).map(Number),[156,126,label.x+label.width/2,label.y+label.height/2]);
  assert.deepEqual(measure.stairText?.map(t=>t.match(/>([^<>]*)<\/text>/)?.[1]),["Top","A","B"]);
  assert.match(page.svg,/<text x="46" y="27"[^>]*>Top<\/text>/);
  assert.throws(()=>plot([p],.1,"en","Test").label(p,["M".repeat(120)]),/Overlapping labels/);
  assert.deepEqual(largestCentre([[p,{x:2,y:0},{x:1,y:1}],[p,{x:10,y:0},{x:10,y:10},{x:0,y:10}]]),{x:5,y:5});
});

test("V19 finishes include the segment and namespaced schedule data determines group identity independently of key order",()=>{
  const window="  window w:800 h:1500 ";
  const model=room.replace("edge:S\n","edge:S\n  seg w:900 at:0.5 spec:Belt\n")
    .replace("edge:E\n","edge:E\n"+window+"shop.glass:Dark shop.trim:Steel\n")
    .replace("edge:W\n","edge:W\n"+window+"shop.trim:Steel shop.glass:Dark\n")
    .replace("edge:N\n","edge:N\n"+window+"shop.trim:Steel shop.glass:Clear\n");
  const data=set("finishes all 1/1",model),form=deriveBase(data.model);
  const groups=openingGroups(data.model,form);
  assert.deepEqual(Object.fromEntries(groups.map(g=>[g.values["shop.glass"],g.members.length])),{Dark:2,Clear:1});
  const printed=renderDrawings(data).get("P")!;
  assert.ok(printed.includes(form.segs[0]!.ref));
  assert.match(printed,/>Belt</);
  assert.throws(()=>renderDrawings(set("parts R 1/1",model)),/Empty selection/);
});

test("V20 level marks name the occupied side of displaced panels and the implicit roof",()=>{
  for(const source of [room,room+start+middle+end]){
    const model=parse(source);
    const sheets=[svgSection(model,{...cut,levels:"all"}),svgElevation(model,{face:"W",levels:"all"})];
    for(const svg of sheets){
      const labels=[...svg.matchAll(/data-level="([^"]+)"/g)].map(m=>m[1]);
      assert.deepEqual(labels,["RF +4000","CL +2970","FL +0"]);
    }
  }
  const slope=parse(room.replace("Y1..Y2\n","Y1..Y2\n  floor Y1,L1+100 Y2,L1+300\n")+start+middle+end);
  const svg=svgSection(slope,{...cut,levels:"all"});
  assert.deepEqual([...svg.matchAll(/data-level="FL ([^"]+)"/g)].map(m=>m[1]),["+300","+100"]);
});

test("V21 a missing wall or room interval stops development before the strip is printed",()=>{
  const model=parse(room);
  function develop(from:number,to:number) {
    const form=deriveBase(model);
    const space=form.spaces.find(s=>s.path==="/L1/room")!;
    space.outline=[[{x:from,y:0},{x:to,y:0},{x:to,y:4500},{x:from,y:4500}]];
    return interior(model,form,space.path,"S",.08,"en",()=>true);
  }
  assert.throws(()=>develop(40,6000),/Gap in developed wall/);
  assert.throws(()=>develop(0,5990),/Incomplete wall/);
  const f=deriveBase(model);
  f.boundaries=[];
  assert.throws(()=>interior(model,f,"/L1/room","N",.08,"en",()=>true),/No wall/);
});

test("V22 a view can align to either paper edge and later text avoids a previously placed note",()=>{
  const left=renderDrawings(set("plan L1 1/50 align:left")).get("P")!;
  const right=renderDrawings(set("plan L1 1/50 align:right")).get("P")!;
  assert.match(left,/translate\(0 [\d.]+\) scale\(0\.25\)/);
  assert.match(right,/translate\([1-9][\d.]* [\d.]+\) scale\(0\.25\)/);
  const note='note "Label" 350,270 300,282 3\n  plan L1 1/50';
  assert.match(renderDrawings(set(note)).get("P")!,/text-anchor="end"[^>]*>Label</);
  assert.throws(()=>renderDrawings(set(note+'\n  text "Across" 323,277 4')),/Text crosses a note leader/);
});

function surfacePlan(name:string) {
  const model=parse(readFileSync("conformance/cases/"+name+"/main.muro","utf8"));
  assert.deepEqual(check(model).errors,[]);
  const form=deriveBase(model),sheet=horizontal(model,form,"roof","all",.1,"en");
  const paths=[...sheet.svg.matchAll(/<path data-of="roof" data-ref="([^"]+)" d="([^"]+)"[^>]*data-low="([^"]+)" data-high="([^"]+)"/g)];
  assert.equal(paths.length,1);
  const [,ref,d,low,high]=paths[0]!;
  const [a,,,b,x,y]=sheet.modelToSheet;
  const corners=[...d!.matchAll(/[ML]([\d.-]+) ([\d.-]+)/g)].map(([,u,v])=>
    [Math.round((Number(u)-x)/a),Math.round((Number(v)-y)/b)]);
  assert.doesNotMatch(sheet.svg,/data-fall=/);
  return {ref,corners,low:Number(low),high:Number(high),folded:form.roofs![0]!.folded};
}

test("V23 a returning roof has one perimeter and includes the upper skin in its range",()=>{
  const roof=surfacePlan("folded-surface");
  assert.equal(roof.folded,true);
  assert.equal(roof.ref,"/fold");
  assert.deepEqual(roof.corners,[[-1000,-1000],[8000,-1000],[8000,8000],[-1000,8000]]);
  assert.deepEqual([roof.low,roof.high],[4000,7000]);
});

test("V24 a doubly curved roof shows the computed crown and no internal triangles",()=>{
  const roof=surfacePlan("surfaces");
  assert.equal(roof.ref,"/r");
  assert.deepEqual(roof.corners,[[-1500,-1500],[13500,-1500],[13500,7500],[-1500,7500]]);
  // At u=v=1/2 each cubic row has weights [1,3,3,1]/8.
  const edge=6*500/8,centre=(2*200+6*1800)/8;
  assert.deepEqual([roof.low,roof.high],[8000,8000+(2*edge+6*centre)/8]);
});

test("V25 the parts table counts each room using a ceiling detail and excludes the unused definition",()=>{
  const data=set("parts L1 1/1",`muro 2.0.0
grid X 0 3000 6000
grid Y 0 4500
level L1 0 h:3000 slab:200
level R 4000 slab:200
detail A
  section point datum 0,2460
  bind ceiling height:datum.y
  section part spare steel datum 0,2480 30,2480 30,2460
detail C
  section point datum 0,2460
  bind ceiling height:datum.y
  section part channel metal datum 0,2480 30,2480 30,2460
space /L1/a room X1..X2 Y1..Y2 detail:C
space /L1/b room X2..X3 Y1..Y2 detail:C
`);
  const svg=renderDrawings(data).get("P")!;
  const row=[...svg.matchAll(/<text data-of="cell" data-ref="1\/[^"]+"[^>]*>([^<]*)<\/text>/g)].map(m=>m[1]);
  assert.deepEqual(row,["PART","channel","metal","C","2","/L1/a, /L1/b"]);
  assert.doesNotMatch(svg,/>spare<|>steel</);
});

test("V26 an L-shaped sloping room moves its label out of the empty quadrant",()=>{
  const m=parse(`muro 2.0.0
grid X 0 1500 6000
grid Y 0 1500 6000
level L1 0 h:3000 slab:200
level R 4100 slab:200
space /out outside:1
space /L1/ell room X1..X3 Y1..Y2 + X1..X2 Y2..Y3 name:Studio
  floor X1,L1 X3,L1+300
boundary /L1/ell /out edge:S
  line X1,Y1 X3,Y1 z:L1
  line X1,Y1+100 X3,Y1+100 z:R`);
  assert.deepEqual(check(m).errors,[]);
  const {svg,labelBounds,modelToSheet:[a,,,d,x,y]}=planSheet(m,{level:"L1",scale:.08});
  const match=svg.match(/<text x="([^"]+)" y="([^"]+)"[^>]*>Studio<\/text>/);
  assert.ok(match);
  const u=(Number(match[1])-x)/a, v=(Number(match[2])+4-y)/d;
  const box=labelBounds![0]!;
  assert.ok(u>0 && v>0 && u<6000 && v<6000 && (u<1500 || v<1500),u+", "+v);
  assert.ok((box.x+box.width-x)/a<=1500 || (box.y-y)/d<=1500,JSON.stringify(box));
});

test("V27 component counts and references stay on the requested storey",()=>{
  const data=`muro 2.0.0
grid X 0 3000
grid Y 0 4500
level L1 0 h:3000 slab:200
level L2 4000 h:3000 slab:200
asset WC component w:600 d:600 plan-svg:./test/fixtures/component-layers/art/base.svg
space /L1/room X1..X2 Y1..Y2
  area X1..X2 Y1..Y2 name:base asset:WC
space /L2/room X1..X2 Y1..Y2
  area X1..X2 Y1..Y2 name:upper asset:WC`;
  const rows=(level:string)=>renderDrawings(set("parts "+level+" 1/1",data)).get("P")!;
  const one=rows("L2"), both=rows("all");
  assert.match(one,/>WC</);
  assert.match(one,/>1<\/text>/);
  assert.ok(one.includes("/L2/room/upper") && !one.includes("/L1/room/base"));
  assert.match(both,/>2<\/text>/);
  assert.ok(both.includes("/L2/room/upper") && both.includes("/L1/room/base"));
});

test("V28 a reference requires one target view and a matching placement in the visible source view",()=>{
  const path="examples/joined-library/drawings.muro";
  const source=readFileSync(path,"utf8");
  const modified=(a:string,b:string)=>loadDrawingSet(path,p=>p.endsWith("drawings.muro")?source.replace(a,b):undefined);
  for(const [from,to,id] of [
    ["refs:A-202,A-501","refs:A-401","A-102"],
    ["section B1+3000 1/100","section B1+3000 1/100 refs:A-401","A-202"],
    ["100,10800,3900,13000","100,8000,3900,10200","A-402"]
  ] as const) {
    assert.throws(()=>renderDrawings(modified(from,to),id),/No matching placement for detail A-401/);
  }
  assert.throws(()=>set("plan L1 1/50 refs:D"),/invalid reference to D/);
  const lost=set("plan L1 1/50 refs:D\ndrawing D A3 Cut\n  section X2 1/50");
  lost.drawings.pop();
  assert.throws(()=>renderDrawings(lost),/single view on D/);
});

test("cropped views share the general projection and preserve the alias in source metadata", () => {
  for (const [alias, view, target] of [["local", "plan", "L1"], ["wall-section", "section", "X2"]] as const) {
    const opts = " " + target + " 1/50 crop:0,0,2000,2500";
    const legacy = set(alias + opts);
    const general = set(view + opts);
    assert.equal(legacy.drawings[0]!.views[0]!.kind, alias);
    assert.deepEqual(checkDrawings(legacy).errors, []);
    assert.deepEqual(checkDrawings(general).checks, checkDrawings(legacy).checks);
    const svg = renderDrawings(legacy).get("P")!;
    assert.equal(svg.replace('data-of="' + alias + '"', 'data-of="' + view + '"'),
      renderDrawings(general).get("P")!);
    assert.throws(() => set(alias + " " + target + " 1/50"), /requires a crop/);
    assert.throws(() => set(alias + opts + " dims:overall"), /Invalid/);
    assert.doesNotThrow(() => set(view + opts + " dims:overall"));
  }
});

test("cropped grid strokes preserve dash phase and bound diagonal and reversed lines", () => {
  const clip = {x:100, y:100, width:20, height:20};
  const points = [{x:0,y:0},{x:200,y:0},{x:200,y:200},{x:0,y:200}];
  assert.equal(outlineTouchesCrop(points,clip,1.1),false);
  assert.equal(outlineTouchesCrop(points,{...clip,x:-10},1.1),true);
  assert.equal(outlineTouchesCrop(points,{...clip,y:200.2},1.1),true);
  const centre = gridStroke({},palette,clip);
  assert.equal(centre(0,95,100000,95),"");
  assert.equal(centre(10,110,90,110),"");
  assert.match(centre(0,110,100000,110), /x1="87" y1="110" x2="120.8/);
  const dash = gridStroke({gridLine:"dash"},palette,clip);
  assert.match(dash(110,200,110,0), /x1="110" y1="123" x2="110" y2="99.2/);
  const line = centre(0,0,300000,300000);
  const [x,y,u,v] = Array.from(line.matchAll(/[xy][12]="([^"]+)"/g), m => Number(m[1])) as [number,number,number,number];
  assert.ok(Math.abs(Math.hypot(x,y) - 9*14.5) < 1e-8);
  assert.ok(x === y && u === v && Math.abs(u-120.8) < 1e-8);
  assert.match(centre(0,99.7,200,99.7), /<line /);
  assert.equal(centre(105,105,110,110),gridStroke({},palette)(105,105,110,110));
});
