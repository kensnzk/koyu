import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { deriveBase, type Form } from "../src/core/derive.js";
import { parse } from "../src/core/parse.js";
import { parseFile } from "../src/parse-file.js";
import type { Measurements } from "../src/draw/drafting.js";
import { planMarks } from "../src/draw/marks.js";
import { interior, stairDetail } from "../src/draw/developed.js";

const near=(actual:number,expected:number,epsilon=1e-5)=>
  assert.ok(Math.abs(actual-expected)<epsilon,actual+" expected "+expected);
type Pair=[number,number];

function stair(form:Form, target:string, options:Record<string,string>={}){
  const data:Measurements={axes:[],contours:[]};
  const page=stairDetail(form,target,.1,"en",new Map(Object.entries(options)),data);
  const many=(subject:string)=>data.contours.filter(c=>c.subject===subject).map(c=>c.rings[0]!);
  function points(subject:string,expected:Pair[],index=0){
    const row=many(subject)[index];
    assert.ok(row,subject+" "+index);
    assert.equal(row.length,expected.length,subject);
    for(const [i,p] of row.entries()){
      near(p.x,expected[i]![0]);
      near(p.y,expected[i]![1]);
    }
  }
  return {page,many,points,data};
}

const library=()=>deriveBase(parseFile("test/fixtures/stair-library/main.muro"));
const straight=readFileSync("conformance/cases/contract-geometry-taper/main.muro","utf8")
  .replace(/path \/walk .+\n/,"")
  .replace("level L1","frame AB at:X2,Y1 angle:30 A:0,6000 B:0,4000\nlevel L1");

test("G40 G44 S21 the absolute positions of both floors, datum strokes and every nosing survive frame rotation",()=>{
  for(const up of ["N","S","W","E"]) for(const local of [false,true]){
    const vertical=up==="N"||up==="S",length=vertical?4000:6000;
    const source=straight.replace(/ stair:path\n  flight .+/,
      " stair:"+up+" entry:800 riser:200\n  construction waist:180");
    const form=deriveBase(parse(local?source.replaceAll("X1..X2 Y1..Y2","A1..A2 B1..B2"):source));
    const {points,many}=stair(form,"/L1/s");
    // At 1/10 the profile starts 700 beyond the rightmost point of
    // the flight. The occupied rectangle excludes both 800 entries.
    const c=Math.sqrt(3)/2;
    const right=local?6000+(vertical?6000*c-800*.5:5200*c):vertical?6000:5200;
    const base=local?(vertical?800*c:800*.5):vertical?800:0;
    const x=right+700,span=length-1600;
    for(const i of [0,1]){
      const left=x+i*(length-800),top=base+i*2600;
      points("stair-floor /L1/s",[[left,top-200],[left+800,top-200],[left+800,top],[left,top]],i);
      points("stair-level /L1/s",i?[[left,top],[left+800,top]]:[[left+800,top],[left,top]],i);
    }
    assert.equal(many("tread-profile /L1/s").length,12);
    for(let i=0;i<12;i++){
      const a=x+800+span*i/12,b=x+800+span*(i+1)/12,z=base+200*i;
      points("tread-profile /L1/s",[[a,z-180],[b,z+20],[b,z+200],[a,z+200]],i);
    }
  }
});

function label(svg:string,text:string,x:number,y:number){
  const labels=[...svg.matchAll(/<text x="([^"]+)" y="([^"]+)"[^>]*>([^<]*)<\/text>/g)].filter(m=>m[3]===text);
  assert.equal(labels.length,1,text);
  near(Number(labels[0]![1]),x,.0051);
  near(Number(labels[0]![2]),y,.0051);
}

test("G40 S21 the return stair shows separate 2200 and 2500 entries, its landing, both rises and the upper datum",()=>{
  const {points,page}=stair(library(),"/L1/stair");
  // 3870 is the outside edge of the second flight. Baseline is Y=2200.
  for(const [index,right,top] of [[0,6770,2200],[1,7070,6200]] as const){
    points("stair-floor /L1/stair",[[4570,top-220],[right,top-220],[right,top],[4570,top]],index);
    points("stair-level /L1/stair",[[right,top],[4570,top]],index);
  }
  assert.deepEqual(page.modelToSheet,[.1,0,0,-.1,63,896]);
  label(page.svg,"L1  FL 0",707,671);
  label(page.svg,"L2  FL 4000",737,271);
  label(page.svg,"LANDING 3740 × 2200",263,204);
  label(page.svg,"Z 2080",263,217);
  label(page.svg,"13 × 160 = 2080",920,632.5);
  label(page.svg,"12 × 160 = 1920",935,320.5);
});

test("G43 S21 two developed flights with unequal rises join at the 1670 level across an 800 landing break",()=>{
  const form=deriveBase(parseFile("conformance/cases/stair-path/main.muro"));
  const {page,points}=stair(form,"/L1/s");
  const marks=planMarks(form,"L1").filter(m=>m.ref==="/L1/s" && (m.role==="rail"||m.role==="run-outline"));
  assert.deepEqual(marks.map(m=>[m.role,m.class,m.lines?.length]),
    [["run-outline","cut",14],["rail","cut",7],["rail","cut",7]]);
  // Seven visible 300 treads start at Y=1000. The two rails are
  // inset 60 from the 1200-wide flight centred on X=1200.
  for(const [i,m] of marks.entries()){
    const lines=m.lines!.map(q=>[q.x1,q.y1,q.x2,q.y2].map(Math.round).join(",")).sort();
    const sides=[[600,1800],[660],[1740]][i]!;
    assert.deepEqual(lines,sides.flatMap(x=>Array.from({length:7},(_,j)=>[x,1000+j*300,x,1300+j*300].join(","))).sort());
  }
  const cross=stair(form,"/L1/s",{view:"cross",flight:"F",step:"3"});
  cross.points("stair-dimension 1200",[[0,-730],[1200,-730]]);
  // Raise the arrival above the northern landing. It now sets the
  // top of the compact profile at 1000 + 4000 instead of 4900.
  const taller=readFileSync("conformance/cases/stair-path/main.muro","utf8").replace("L2 3400","L2 4000");
  const tall=stair(deriveBase(parse(taller)),"/L1/s");
  near(tall.page.height,560);
  for(const [id,x,z,rise] of [["F",5300,1000,167],["G",8800,2670,173]] as const){
    const edge:Pair[]=[];
    for(let i=0;i<10;i++)edge.push([x+300*i,z+rise*i],[x+300*i,z+rise*(i+1)]);
    points("stair-development "+id,edge);
  }
  points("stair-landing-break M",[[8000,2670],[8800,2670]]);
  near(page.width,1230);
  near(page.height,550);
  label(page.svg,"DEVELOPED PROFILE",850,122.5);
  label(page.svg,"M   LANDING  ·  10 R",130,148);
  label(page.svg,"FL 1670",130,162);
});

test("S21 S30 S33 the two longitudinal cuts preserve opposing run origins, waist and rail positions",()=>{
  const form=library();
  for(const [flight,side,l,h,dx,length,from,to] of [
    ["F1","right",-1050,6850,171,3600,0,2080],
    ["F2","left",-3250,4650,391,3300,2080,4000]
  ] as const){
    const {page,points}=stair(form,"/L1/stair",{view:"longitudinal",flight,side});
    assert.deepEqual([page.width,page.height],[922,722]);
    assert.deepEqual(page.modelToSheet,[.1,0,0,-.1,dx,606]);
    points("stair-level L1",[[l,0],[h,0]]);
    points("stair-level L2",[[l,4000],[h,4000]]);
    points("stair-dimension 4000",[[l-460,0],[l-460,4000]]);
    points("stair-dimension "+length/300+" × 300 = "+length,[[0,-750],[length,-750]]);
    points("stair-dimension "+(to-from)/160+" × 160 = "+(to-from),[[h+280,from],[h+280,to]]);
    label(page.svg,"L1 FL 0",830,599.5);
    label(page.svg,"L2 FL 4000",830,199.5);
    label(page.svg,"LANDING  2080",flight==="F1"?583:339,389.5);
    label(page.svg,"WAIST  180",dx+length*.062,606-(from+(to-from)*.62)*.1+55.5);
    label(page.svg,"HANDRAIL  H 900",dx+length*.05,606-((from+to)/2+900)*.1-23.5);
    assert.ok(page.svg.includes(`translate(${dx+length*.05} 681) rotate(0)`));
  }
  const attached=stair(form,"/L1/stair",{view:"longitudinal",flight:"F1",side:"right"});
  const baseOnly=stair(form,"/L1/stair",{view:"longitudinal",flight:"F1",side:"right",details:"Base"});
  assert.equal(baseOnly.many("stair-joint /L1/stair#start.F1.1.Angle").length,1);
  const angle=attached.many("stair-joint /L1/stair#start.F1.1.Angle");
  assert.equal(angle.length,1);
  const xs=angle[0]!.map(p=>p.x),ys=angle[0]!.map(p=>p.y);
  assert.deepEqual([Math.min(...xs),Math.max(...xs),Math.min(...ys),Math.max(...ys)],[-25,-20,-40,0]);
  const plain=stair(form,"/L1/stair",{view:"longitudinal",flight:"F1",side:"right",details:"none"});
  assert.equal(plain.many("stair-joint /L1/stair#start.F1.1.Angle").length,0);
  const {points,page}=stair(form,"/L1/stair",{view:"cross",flight:"F1",step:"6"});
  points("stair-level L1",[[-200,0],[3940,0]]);
  points("stair-level L2",[[-200,4000],[3940,4000]]);
  points("stair-dimension 4000",[[-660,0],[-660,4000]]);
  points("stair-dimension 1700",[[0,-730],[1700,-730]],0);
  points("stair-dimension 1700",[[2040,-730],[3740,-730]],1);
  points("stair-dimension 900",[[400,1040],[400,1940]]);
  label(page.svg,"L2 FL 4000",478.2,199.5);
  assert.throws(()=>stair(form,"/L1/stair",{view:"cross",flight:"F1",step:"13"}),{message:"Invalid tread number 13 on F1"});
  assert.throws(()=>stair(form,"/L1/stair",{view:"cross",flight:"F3"}),{message:"Unknown flight F3 on /L1/stair"});
  assert.throws(()=>stair(form,"/L1/other"),{message:"Unknown stair run /L1/other"});
});

test("S21 S26 G42 the spiral transfers at the eleventh riser and develops the entire 450 degree centre line",()=>{
  const form=library(),{page,points,many,data}=stair(form,"/L1/coil");
  // 4000 - 220 - 10 × 160 leaves 2180 clearance. One more rise
  // leaves only 2020. The transfer therefore shares nose 11.
  const stops=[1000,1200,950,1250,1100];
  const width=(n:number)=>{
    const a=Math.min(3,Math.floor(n/6));
    return stops[a]!+(stops[a+1]!-stops[a]!)*(n-a*6)/6;
  };
  const radial=(degrees:number,dr:number,shift=0):Pair=>{
    const r=900+dr;
    return [8000+r*Math.cos(degrees*Math.PI/180)+shift,8000+r*Math.sin(degrees*Math.PI/180)];
  };
  const rim=(deg:number)=>radial(deg,width(deg/18.75)/2);
  // The outer vertices controlling the frame lie at the half station
  // before 187.5 degrees and at the arc samples adjacent to the poles.
  const left=rim(178.125)[0],right=rim(360)[0],bottom=rim(273.6)[1],top=rim(93.6)[1];
  const pitch=right-left+640;
  // The plan-only layout has no profile to widen the page.
  const only=stairDetail(form,"/L1/coil",.2,"en",new Map([["view","plan"]]));
  near(only.width,2*(right-left)*.2+64+144);
  near(only.height,(top-bottom)*.2+164);
  assert.deepEqual(data.contours.filter(c=>c.subject.startsWith("stair-band ")).map(c=>c.subject),
    ["stair-band Coil.1","stair-band Coil.11"]);
  assert.equal(data.contours.filter(c=>c.subject.startsWith("stair-nose ")).length,26);
  for(let n=0;n<=24;n++){
    const nose="stair-nose Coil."+(n+1),a=n*18.75,half=width(n)/2;
    const shifts=n===10?[0,pitch]:[n>10?pitch:0];
    assert.equal(many(nose).length,shifts.length);
    for(const [j,shift] of shifts.entries())
      points(nose,[radial(a,-half,shift),radial(a,half,shift)],j);
    if(n%6===0){
      const s=shifts[0]!;
      points("stair-width Coil."+(n+1),[radial(a,half,s),radial(a,half+220,s)]);
    }
  }
  const going=900*2.5*Math.PI,x=right+320-going/2,y=bottom-960-4000;
  const profile:Pair[]=[];
  for(let i=0;i<=24;i++)profile.push([x+i*going/24,y+i*160],[x+i*going/24,y+(i+1)*160]);
  points("stair-development Coil",profile);
  points("stair-dimension 7068.58",[[x,y-240],[x+going,y-240]]);
  points("stair-dimension 4000",[[x-280,y],[x-280,y+4000]]);
  near(page.height,(top-y)*.1+164);
  const mid=page.width/2;
  label(page.svg,"1 – 10 R       Z 0 → 1600",mid-.05*pitch,92+(top-bottom)*.1+52+5);
  label(page.svg,"11 – 25 R       Z 1600 → 4000",mid+.05*pitch,92+(top-bottom)*.1+52+5);
  label(page.svg,"DEVELOPED PROFILE",mid-.025*going,92+(top-y-3200)*.1-2);
});

test("S20 interior stations project the front and both ends of the opening onto the south wall",()=>{
  const model=parseFile("test/fixtures/drawing-contract/main.muro");
  const form=deriveBase(model);
  const view=interior(model,form,"/L1/r","S",.1,"en",()=>true);
  assert.deepEqual(view.modelToSheet,[.1,0,0,-.1,80,417]);
  // The wall extends to the underside at 3170. Its centre is 2000.
  // The 1500 opening is reversed in this view and runs from 500 to 2100.
  const {svg}=view;
  assert.match(svg,/<path data-of="wall" data-ref="\/L1\/r\|\/out@3" d="M80 417 L480 417 L480 100 L80 100Z"[^>]*data-length="4000"/);
  assert.match(svg,/<path data-of="opening" data-ref="\/L1\/r\|\/out@3\/0" d="M355 207 L205 207 L205 367 L355 367Z"/);
  assert.match(svg,/<path data-of="part" data-ref="Glass"[^>]* d="M355 367 L205 367 L205 207 L355 207 Z"/);
  label(svg,"S   4000 mm",280,447);
  label(svg,"Paint",280,460);
  label(svg,"W",280,285);
  label(svg,"1500 × 1600",280,298);
  assert.throws(()=>interior(model,form,"/out","S",.1,"en",()=>true),{message:"Missing room volume /out"});
  assert.throws(()=>interior(model,form,"/L1/r","NE",.1,"en",()=>true),{message:"No wall for /L1/r NE"});
});
