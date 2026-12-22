import assert from "node:assert/strict";
import {test} from "node:test";
import {parseFile} from "../src/parse-file.js";
import {parse} from "../src/core/parse.js";
import {auditDrawings,reviewProjections} from "../src/drawing-audit.js";
import {sectionForm,elevationForm} from "../src/core/section.js";
import {deriveBase} from "../src/core/derive.js";
import {horizontal} from "../src/draw/horizontal.js";
import {planSheet} from "../src/draw/plan.js";
import {sectionSheet,elevationSheet} from "../src/draw/section.js";
import {svgAxo} from "../src/draw/axo.js";

const studio=()=>parseFile("test/fixtures/drawing-contract/main.muro");
function labels(svg:string){
  return [...svg.matchAll(/<text x="([^"]+)" y="([^"]+)"[^>]*>([^<]*)<\/text>/g)]
    .map(([,x,y,value])=>[Number(x),Number(y),value]);
}
const words=(svg:string)=>labels(svg).map(r=>r[2]);
function closed(svg:string){
  // Match openings with their own closing tags, including the groups
  // enclosing replacements. A balanced count alone misses a crossed pair.
  const stack:string[]=[];
  for(const [,slash,name,end] of svg.matchAll(/<(\/?)([\w:-]+)\b[^>]*?(\/?)>/g)){
    if(slash)assert.equal(stack.pop(),name);
    else if(!end) stack.push(name!);
  }
  assert.deepEqual(stack,[]);
}

test("S18 S19 Site edge midpoints, the room centroid and the totals stay in their own coordinate systems",()=>{
  const m=studio(), f=deriveBase(m);
  for(const s of [.1,.25]){
    const site=horizontal(m,f,"site","all",s,"en");
    // A 10-unit label in a 15-unit box has its baseline 4.5 below the centre.
    const x=56+3000*s,y=76+4000*s+4.5;
    assert.deepEqual(labels(site.svg).filter(a=>a[2]==="6000"||a[2]==="8000"),[
      [x,y+4000*s,"6000"],[x+3000*s,y,"8000"],
      [x,y-4000*s,"6000"],[x-3000*s,y,"8000"],
    ]);
    assert.match(site.svg,/<g transform="translate\(38 74\) rotate\(0\)">.*>N<\/text>/);
    const areas=horizontal(m,f,"areas","L1",s,"en");
    const cx=74+2000*s,cy=94+3000*s;
    assert.deepEqual(labels(areas.svg).slice(1),[
      [18,6000*s+148,"INDOOR 24.00 m²   /   semi-outdoor 0.00 m²   /   OUTDOOR 0.00 m²"],
      [cx,cy-8.5,"Hall"],[cx,cy+4.5,"4 × 6 m"],[cx,cy+17.5,"24.00 m²"],
    ]);
  }
  assert.throws(()=>horizontal(m,{...f,site:[]},"site","all",1,"en"),{message:"The site view needs a site polygon"});
  assert.throws(()=>horizontal(m,f,"ceiling","L9",1,"en"),{message:"No ceiling surfaces for L9"});
  f.spaces.find(r=>r.path==="/L1/r")!.areaM2=25;
  assert.throws(()=>horizontal(m,f,"areas","L1",1,"en"),{message:"Area mismatch /L1/r"});
});

test("S16 The ceiling plan preserves both clear heights, the room name and both 4 m edges",()=>{
  const m=studio();
  const sheet=horizontal(m,deriveBase(m),"ceiling","L1",.1,"en");
  assert.deepEqual(words(sheet.svg).slice(1),["Hall","CH 3170","CL 3170","Hall","CH 3070","CL 3170"]);
  assert.deepEqual([...sheet.svg.matchAll(/data-of="ceiling" data-ref="\/L1\/r" d="([^"]+)"/g)].map(x=>x[1]),[
    "M56 676 L456 676 L456 176 L56 176Z","M56 176 L456 176 L456 76 L56 76Z"
  ]);
  assert.deepEqual(sheet.labelBounds?.map(b=>[b.x+b.width/2,b.y+b.height/2]),[[256,426+36],[256,126+36]]);
});

test("S08 S10 The plan reserves a centred name and area, with separate chains for the two grid directions",()=>{
  const p=planSheet(studio(),{level:"L1",scale:.1,dims:"both"});
  closed(p.svg);
  const [x,y]=[248+4000*.05,248+6000*.05];
  assert.deepEqual(p.labelBounds,[{x:x-78.3/2,y:y-19,width:78.3,height:49}]);
  assert.deepEqual(labels(p.svg).filter(t=>["Hall","room · 24 m2","/L1/r"].includes(String(t[2]))),[
    [x,y-4,"Hall"],[x,y+13,"room · 24 m2"],[x,y+27,"/L1/r"],
  ]);
  assert.deepEqual(words(p.svg).filter(s=>s==="4000"||s==="6000"),["4000","4000","6000","6000"]);
  assert.deepEqual(labels(p.svg).at(-1),[86,p.height-18,"Studio — L1 plan"]);
});

test("S11 S12 The window shows 8 mm glass in section, the whole pane in elevation and a separate room label",()=>{
  const m=studio();
  const report=()=>({errors:[] as string[],warnings:[] as string[],checks:{}});
  const host="/L1/r|/out@3", ref=host+"/0";
  const verify=(change:(form:ReturnType<typeof deriveBase>)=>void)=>{
    const form=deriveBase(m),out=report();
    change(form);
    auditDrawings(m,form,[],new Map(),out);
    return out;
  };
  // The source has one door and one 1500 by 1600 window. Its plan,
  // section and elevation each carry a dimension for the same insert.
  assert.deepEqual(verify(()=>{}),{
    errors:[],warnings:[],checks:{scheduledOpenings:2,fronts:1,detailDimensions:3,details:1},
  });
  assert.deepEqual(verify(f=>{f.detailInstances!.push({...f.detailInstances![0]!});}).errors,
    ["Duplicate opening detail"]);
  for(const missing of [false,true]) {
    const out=verify(f=>{
      if(missing)f.detailInstances=[];
      else f.detailInstances![0]!.name="Another";
    });
    assert.deepEqual(out.errors,["Missing or wrong opening detail "+ref]);
  }
  assert.deepEqual(verify(f=>{f.openings.find(o=>o.ref===ref)!.w=1510;}).errors,[
    "Schedule mismatch with source "+ref,"Incomplete front W","Detail opening mismatch "+ref,
  ]);
  for(const axis of ["width","sill","head"] as const){
    const out=verify(f=>{f.detailInstances![0]!.opening![axis]++;});
    assert.deepEqual(out.errors,["Detail opening mismatch "+ref]);
  }
  for(const view of ["plan","section","elevation"]){
    const out=verify(f=>{
      const dimension=f.detailInstances![0]!.shapes.find(p=>p.view===view && p.kind==="dim");
      assert.ok(dimension && dimension.kind==="dim");
      dimension.a={...dimension.a,y:NaN};
    });
    assert.deepEqual(out.errors,["Unresolved dimension "+ref]);
  }

  const form=deriveBase(m),control=report(),inspect=reviewProjections(m,form,control);
  const cut=sectionForm(form,{axis:"X",at:2000,look:"W"});
  const elevation=elevationForm(form,"S");
  inspect(cut,false);
  inspect(elevation,true);
  assert.deepEqual(control.errors,[]);
  // The raised platform at the north end spans the last 1000 of the room.
  const raised=cut.entities.find(p=>p.class==="cut" && p.kind==="floor" && p.polygon.some(q=>q.z===100))!;
  assert.deepEqual(raised.polygon.map(p=>[p.u,p.z]),[[5000,-200],[6000,-200],[6000,100],[5000,100]]);
  assert.throws(()=>inspect({...cut,entities:cut.entities.filter(p=>p!==raised)},false),
    {message:"Incomplete projection of slab floor /L1/r at 5000"});
  assert.throws(()=>inspect({...cut,entities:[...cut.entities,raised]},false),
    {message:"Unexpected projection of slab floor /L1/r"});
  assert.throws(()=>inspect({...elevation,entities:elevation.entities.filter(p=>p.ref!==host)},true),
    {message:"Incomplete projection of boundary "+host});
  const shifted=elevation.entities.map(e=>e.ref===host ? {...e,polygon:e.polygon.map(p=>({...p,z:p.z+1}))} : e);
  assert.throws(()=>inspect({...elevation,entities:shifted},true),{message:"Projection mismatch boundary "+host});

  const section=sectionSheet(m,{axis:"X",at:2000,look:"E",scale:.1});
  const front=elevationSheet(m,{face:"S",scale:.1});
  closed(section.svg);closed(front.svg);
  // The plan projection blocks the middle. The first free label has
  // 1.5 units of margin and a half-width of 24 at the north edge.
  const cx=737-6000*.1+1.5+24,cy=442-3170*.05+1;
  const hall=labels(section.svg).filter(a=>a[2]==="Hall");
  assert.deepEqual(hall,[[cx,cy,"Hall"]]);
  assert.deepEqual(section.labelBounds,[{x:cx-23,y:cy-12,width:46,height:27}]);
  assert.match(section.svg,/data-ref="Glass"[^>]*d="M737 392 L737 232 L736\.2 232 L736\.2 392 Z"/);
  // South face origin (137,442), opening x=1250..2750 and z=500..2100.
  assert.match(front.svg,/data-ref="\/L1\/r\|\/out@3\/0" data-front="Bay" clip-path="url\(#opening-front-0\)"/);
  assert.match(front.svg,/data-ref="Glass" d="M 262 392 L 412 392 L 412 232 L 262 232 L 262 392"/);
});

const shed=parse(`muro 2.0.0
grid X 0 4000
grid Y 0 6000
level L1 0 h:2600 slab:200
level R 4000 slab:200
space /out outside:1
space /L1/h room X1..X2 Y1..Y2
  floor X1,L1 X2,L1+200
boundary /L1/h /out edge:N
  line X1,Y2 X2,Y2 z:L1
  line X1,Y2-100 X2,Y2-100 z:R
roof /shed level:L1 type:shed rise:+Y eave-z:3400 high-z:4000 t:180
  outline X1-200,Y1-200 X2+200,Y1-200 X2+200,Y2+200 X1-200,Y2+200
`)

test("S17 The shed rises 600 over 6400 and the fall arrow points south from its centre",()=>{
  const s=horizontal(shed,deriveBase(shed),"roof","L1",.1,"en");
  assert.deepEqual(words(s.svg).slice(1),["/shed","Z 3400 – 4000","slope 9.38%"]);
  assert.match(s.svg,/data-low="3400" data-high="4000"/);
  assert.match(s.svg,/data-fall="0\.09375"[^>]+transform="translate\(276 396\) rotate\(90\)"/);
  assert.match(s.svg,/data-ref="\/shed" d="M56 716 L496 716 L496 76 L56 76Z"/);
});

test("K61 G37 The fitted axonometric contains the top, soffit and four vertical edges of the shed",()=>{
  const svg=svgAxo(shed,{dir:"NE",scale:.1});
  closed(svg);
  // For a north-east view X projects down-right, Y projects down-left.
  // The lowest eave fixes the top margin and the NW corner the left.
  const top=[[0,0,0],[4400,0,0],[4400,6400,600],[0,6400,600]] as const;
  const corners=top.map(([x,y,z])=>[40+(6400+x-y)*Math.sqrt(3)*.05,40+(x+y)*.05-z*.1]);
  const actual=[...svg.matchAll(/data-of="roof" data-ref="\/shed" d="([^"]+)Z" fill="(#[a-f0-9]+)"/g)];
  assert.equal(actual.length,6);
  const faces=actual.map(a=>a[1]);
  const ring=(indices:number[])=>indices.map((n,i)=>{
    const [x,y]=corners[n%4]!;
    return (i?"L":"M")+Number(x!.toFixed(2))+" "+(y!+(n>=4?18:0));
  }).join("");
  assert.deepEqual(faces.sort(),[[0,1,2,3],[4,5,6,7],[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7]].map(ring).sort());
  assert.equal(actual[0]![1],ring([4,5,6,7]));
  assert.equal(actual.at(-1)![1],ring([0,1,2,3]));
  assert.deepEqual(actual.map(a=>a[2]).sort(),["#252f34","#394951","#394951","#3d4e57","#3d4e57","#495e68"]);
  assert.deepEqual(labels(svg).at(-1),[16,948,"Untitled — axonometric (from NE)"]);
});
