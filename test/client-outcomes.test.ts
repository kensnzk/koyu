import { deriveBase, type Form } from "../src/core/derive.js";
import { auditDrawings } from "../src/drawing-audit.js";
import { auditGeometry, type Audit } from "../src/geometry-audit.js";
import type { FormBody } from "../src/core/bodies.js";

import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, symlinkSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { parse } from "../src/core/parse.js";
import { designSummary, geometry, details } from "../src/mcp-form.js";
import { writeLayer } from "../src/mcp-files.js";
import { listDrawings, renderDrawings, loadDrawingSet, checkDrawings } from "../src/drawing-file.js";
import { compareOpenings, migration, migrateCommand } from "../src/migrate.js";

const room = `muro 2.0.0
grid X 0 4000
grid Y 0 6000
level L1 100 h:3000 slab:180
level R 4100 slab:180
space /out outside:1
space /L1/h room X1..X2 Y1..Y2
asset W window w:1200 h:1300 sill:750
boundary /L1/h /out edge:S t:200
  window W name:Here at:0.25
`;
const sheets = `drawing 1.0.0
source ./main.muro
language ja
frame A 420,297
  viewport 10,10 395,240
drawing P A "Plan"
  plan L1 1/50 dims:both
`;

function files(t:TestContext, building=room) {
  const dir = realpathSync.native(mkdtempSync(join(tmpdir(),"muro-outputs-")));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const main=join(dir,"main.muro"), set=join(dir,"set.muro");
  writeFileSync(main,building);
  writeFileSync(set,sheets);
  return {dir,main,set};
}

// Compare the wire record. Optional members with undefined values disappear in JSON.
const wire = (x:unknown) => JSON.parse(JSON.stringify(x));
const rectangle = [{x:0,y:0},{x:4000,y:0},{x:4000,y:6000},{x:0,y:6000}];
const layer = (z:number) => [z,z,z,z];
const ref="/L1/h", level="L1", wall=ref+"|/out@0";
const segment={x1:0,y1:0,x2:4000,y2:0,horizontal:true,edgeOfA:"S"};
const air = {ref,level,areaM2:4*6,void:false,outside:false,semiOutdoor:false,pieces:1,z:[100,3100]};
const point={x:512,y:3500};
const sample={kind:"space",unit:"mm",point,items:[{...air,floor:[100],ceiling:[100+3000-30]}]};

test("K30 The room, opening, wall and roof records retain their own quantities and references",()=>{
  const model=parse(room);
  const query=(kind:string,id:string,includeBodies=false)=>wire(geometry(model,{kind,ref:id,includeBodies}));
  assert.deepEqual(designSummary(model),{version:"2.0.0",frames:[],paths:[],shapedBoundaries:0,profiledSpaces:[],
    roofs:[],details:[],attachments:0,doors:0,windows:1,placementsByType:{W:1}});
  assert.deepEqual(query("space",ref,true),{kind:"space",unit:"mm",items:[
    {...air,floor:[100,100],ceiling:[3070,3070],bodies:[
      {of:"space",ref,kind:"room",poly:rectangle,bottom:layer(100),top:layer(3100)}]}]});
  assert.deepEqual(query("roof",ref,true),{kind:"roof",unit:"mm",items:[
    {ref,level,inferred:true,pieces:1,z:[4100-180,4100],bodies:[
      {of:"slab",ref,level,kind:"roof",poly:rectangle,bottom:layer(4100-180),top:layer(4100)}]}]});
  // The opening centre is at a quarter of the span. The two jambs plus
  // the sill and head divide the wall into four panels.
  assert.deepEqual(query("wall",wall),{kind:"wall",unit:"mm",items:[
    {ref:wall,level,a:ref,b:"/out",t:200,segment,pieces:4,z:[100,4100]}]});
  assert.deepEqual(query("opening",wall+"/0"),{kind:"opening",unit:"mm",items:[
    {ref:wall+"/0",boundary:0,index:0,a:ref,b:"/out",kind:"window",asset:"W",name:"Here",level,
      segment,cx:4000*.25,cy:0,w:1200,z0:100+750,z1:100+750+1300,t:200,sliding:false,pieces:1,z:[850,2150]}]});
  const slope=parse(room.replace("asset W","  floor X1,L1 X2,L1+400\nasset W"));
  for(const x of [0,1000,3000,4000]){
    const p={x,y:3000};
    const result=geometry(slope,{kind:"space",ref,point:p,includeBodies:true});
    assert.deepEqual(wire(result),{kind:"space",unit:"mm",point:p,items:[{...air,
      z:[100,3070],floor:[100+x/10],ceiling:[3070],bodies:[
        {of:"space",ref,kind:"room",poly:rectangle,bottom:[100,500,500,100],top:layer(3070)}]}]});
  }
  // On the triangle x/4000 + y/6000 <= 1 the floor rises 300 and
  // the ceiling falls 300. The north vertex supplies both extrema.
  const tri=parse(room.replace("asset W",
    '  area cell:X1,Y1;X2,Y1;X1,Y2 name:rise floor-z:"Y1,L1+100 Y2,L1+400" ceiling-z:"Y1,L1+2900 Y2,L1+2600"\nasset W'));
  const triangle={...air,pieces:2,z:[100,3070]};
  assert.deepEqual(wire(geometry(tri,{kind:"space",ref})),{kind:"space",unit:"mm",
    items:[{...triangle,floor:[100,500],ceiling:[2700,3070]}]});
  for(const [x,y,floor,ceiling] of [
    [1000,1500,[275],[2925]], [1000,3000,[350],[2850]],
    [2000,3000,[100,350],[2850,3070]], [3000,3000,[100],[3070]],
  ] as const){
    const point={x,y};
    assert.deepEqual(wire(geometry(tri,{kind:"space",ref,point})),{
      kind:"space",unit:"mm",point,items:[{...triangle,floor,ceiling}],
    });
  }
  // On the fitted floor the north-west corner is the sole minimum.
  // All four values follow 300 + x/20 - y/60.
  const fitted=parse(room.replace("asset W","  floor X1,Y1,L1+200 X2,Y1,L1+400 X1,Y2,L1+100\nasset W")
    .replace("  window W","  top R\n  window W"));
  assert.deepEqual(wire(geometry(fitted,{kind:"space",ref,includeBodies:true})),{
    kind:"space",unit:"mm",items:[{...air,floor:[200,500],ceiling:[3070,3070],z:[200,3070],
      bodies:[{of:"space",ref,level,kind:"room",poly:rectangle,cap:rectangle,
        bottom:[300,500,400,200],top:layer(3070)}]}],
  });
  assert.throws(()=>query("wall","/absent"),{message:"No matching wall /absent"});
  assert.throws(()=>details(model,"Missing",ref),{message:"No matching detail for the supplied name or ref"});
});

test("K15 K30 The requested ceiling owns exactly its definition, space and level",()=>{
  const m=parse(room.replace("space /out",`detail Ceiling
  section point H 0,3000
  section part B board H 300,3000 300,3030 0,3030
  bind ceiling height:H.y
detail Spare
  section point S 0,2000
  section part P board S 300,2000 300,2030 0,2030
  bind ceiling height:S.y
space /out`).replace("room X1..X2 Y1..Y2","room X1..X2 Y1..Y2 detail:Ceiling"));
  const all=details(m);
  assert.deepEqual(all.definitions.map(d=>d.path),["Ceiling","Spare"]);
  assert.deepEqual(all.ceilings,[{ref,name:"Ceiling",level}]);
  const byName=details(m,"Ceiling");
  assert.deepEqual(byName.ceilings,[{ref,name:"Ceiling",level}]);
  // A valid host query must return the same definition, with no error.
  let selected:ReturnType<typeof details> | undefined;
  try { selected=details(m,undefined,ref); }
  catch (e) { assert.fail("The attached ceiling must resolve by its host. "+String(e)); }

  assert.deepEqual(byName,selected);
  assert.deepEqual(details(m,"Spare").ceilings,[]);
  assert.deepEqual(selected.definitions.map(d=>d.path),["Ceiling"]);
  assert.deepEqual(selected.ceilings,[{ref,name:"Ceiling",level}]);
  assert.deepEqual([selected.openings,selected.joints],[[],[]]);
  assert.throws(()=>details(m,"Spare",ref),{message:"No matching detail for the supplied name or ref"});
});

test("K16 K43 The sheet index retains language, ordered imports, scale and the view options",t=>{
  const {main,set,dir}=files(t);
  const frame=join(dir,"frame.muro");
  const body="frame A 420,297\n  viewport 10,10 395,240";
  writeFileSync(frame,"drawing 1.0.0\n"+body+"\n");
  writeFileSync(set,sheets.replace(body,"import ./frame.muro"));
  assert.deepEqual(listDrawings(set),{source:main,language:"ja",files:[frame,set],drawings:[
    {id:"P",title:"Plan",frame:"A",paper:[420,297],info:{},
      views:[{kind:"plan",target:"L1",scale:50,options:{dims:"both"}}]}]});
});

test("K17 K42 A drawing edit reports its target and refuses each incompatible layer before writing",t=>{
  const {dir,main,set}=files(t);
  const other=join(dir,"other.muro");
  writeFileSync(other,room);
  function refused(entry:string,name:string,content:string,parseError:string){
    const target=join(dir,name);
    const prior=readFileSync(target,"utf8");
    assert.deepEqual(writeLayer(entry,name,content,false),{written:false,ok:false,target,parseError});
    assert.equal(readFileSync(target,"utf8"),prior);
  }
  refused(main,"other.muro",sheets,"Keep building and drawing entries separate");
  refused(main,"set.muro",sheets.replace("main.","other."),"Drawing source differs from the building entry");
  refused(set,"other.muro",room,"Layer is outside this drawing set");
  refused(main,"other.muro",room,"Layer is outside this building composition");
  const saved=writeLayer(set,"main.muro",room.replace("sill:750","sill:800"),false);
  assert.deepEqual([saved.written,saved.ok,"spaces" in saved && saved.spaces],[main,true,2]);
  assert.equal(readFileSync(main,"utf8"),room.replace("sill:750","sill:800"));
  const single=writeLayer(main,"main.muro",room,false);
  assert.deepEqual([single.written,single.ok,"spaces" in single && single.spaces],[main,true,2]);
  assert.deepEqual(readdirSync(dir).sort(),["main.muro","other.muro","set.muro"]);
});

test("K11 K12 A migration reports the type, host, line, both endpoints and counts in both modes",t=>{
  const legacy=room.replace("2.0.0","1.9");
  const {main,set}=files(t,legacy);
  const before={width:1200,bottom:700,head:700+1300,at:.25};
  const attrs={w:1200,h:1300,sill:750};
  for(const keep of [true,false]){
    const {report:r,edits}=migration(main,keep,set);
    const after=keep?before:{...before,bottom:750,head:750+1300};
    const changed=keep?0:1,mode=keep?"keep-positions":"adopt";
    const next=room.replace("sill:750",keep?"legacy.sill:750":"sill:750");
    assert.deepEqual(edits,[{path:main,src:legacy,next}]);
    assert.deepEqual([r.entry,r.mode,r.files,r.ok,r.total,r.changed,r.errors],[main,mode,[main],true,1,changed,0]);
    assert.deepEqual(r.pages?.affected,[]);
    assert.deepEqual(wire(r.types),[{type:"W",kind:"window",file:main,line:8,before:attrs,
      after:keep?{w:1200,h:1300,"legacy.sill":750}:attrs,placements:1,changed}]);
    assert.deepEqual(wire(r.placements),[{boundary:[ref,"/out"],boundaryFile:main,line:10,
      kind:"window",type:"W",name:"Here",sill:750,before,after,changed:!keep}]);
    assert.deepEqual(r.diagnostics.map(d=>[d.severity,d.code,d.file,d.line]),[["warning","BND08",main,7]]);
    const log=t.mock.method(console,"log",()=>{});
    try{
      assert.equal(migrateCommand([main,"--drawings",set,...(keep?["--keep-positions"]:[])]),0);
      const calls=log.mock.calls.map(c=>c.arguments);
      assert.deepEqual(calls,[[main,mode,changed+" of 1 placements changed,","0 errors"],["W",changed+"/1","changed"],
        ...(keep?[]:[[ref+" /out","window","W","Here","line",10,JSON.stringify(before),"->",JSON.stringify(after)]]),
        ["warning","BND08",main,7,r.diagnostics[0]!.message],["Affected pages","none"]]);
    }finally{log.mock.restore();}
    assert.equal(readFileSync(main,"utf8"),legacy);
  }
  const errors=t.mock.method(console,"error",()=>{});
  try {
    assert.equal(migrateCommand([main,"--patch"]),1);
    const blocked=legacy.replace("sill:750","sill:3900");
    writeFileSync(main,blocked);
    const result=migration(main);
    assert.equal(result.report.ok,false);
    assert.deepEqual(result.report.diagnostics.filter(d=>d.severity==="error").map(d=>[d.code,d.file,d.line]),
      [["OPN11",main,10]]);
    assert.equal(migrateCommand([main,"--patch"]),1);
    assert.equal(readFileSync(main,"utf8"),blocked);
    const conflict=legacy.replace("sill:750","legacy.sill:750");
    writeFileSync(main,conflict);
    assert.equal(migrateCommand([main,"--keep-positions"]),1);
    assert.deepEqual(errors.mock.calls.map(c=>c.arguments),[
      [main,"Run --patch from a common project root with plain paths"],
      [main,"Resolve diagnostics or changed placements before creating a patch"],
      [main,"The migration key legacy.sill is already in use at line 8"],
    ]);
    assert.equal(readFileSync(main,"utf8"),conflict);
  } finally {errors.mock.restore();}
});

test("K30 K43 MCP reports the actual query point and a specific reason for each invalid selector",t=>{
  const {main:file,set}=files(t);
  const calls=[
    ["geometry",{file,kind:"space",point,ref}],
    ["plan_svg",{file,level,openingDetails:[]}],
    ["plan_svg",{file,level,openingDetails:["W","Ghost"]}],
    ["plan_svg",{file,level,scale:0}],
    ["sheet",{file:set,id:"P",page:0}],
    ["diff",{file,after:set}],
  ];
  calls.push(["sheet",{file:set,id:"P",page:1}]);
  const input=calls.map(([name,args],id)=>JSON.stringify({jsonrpc:"2.0",id,method:"tools/call",
    params:{name,arguments:args}})).join("\n");
  const res=spawnSync(process.execPath,["--import","tsx","src/mcp.ts"],{input,encoding:"utf8"});
  assert.equal(res.status,0,res.stderr);
  const rows=res.stdout.trim().split("\n").map(x=>JSON.parse(x));
  assert.deepEqual(rows.map(r=>r.id),[0,1,2,3,4,5,6]);
  const published=rows.pop().result.content[0].text;
  assert.match(published,namespace);
  assert.match(published,/width="420mm" height="297mm"/);
  assert.deepEqual(JSON.parse(rows[0].result.content[0].text),sample);
  assert.deepEqual(rows.slice(1).map(r=>r.result),[
    "Select at least one opening type","Unknown opening asset Ghost",
    "scale must be a positive number of SVG units per millimetre","Invalid page","Compare two buildings or two drawing sets",
  ].map(text=>({content:[{type:"text",text}],isError:true})));
});

test("K17 Staging structural errors is opt in for 2.0 and remains the legacy default",t=>{
  const {main}=files(t);
  for(const version of ["2.0.0","1.9"]){
    const input=room.replace("2.0.0",version);
    const high=input+"boundary /L1/h /L1/missing\n";
    for(const allow of [false,true,undefined]){
      writeFileSync(main,input);
      const answer=writeLayer(main,"main.muro",high,allow);
      const staged=allow??version==="1.9";
      assert.deepEqual([answer.ok,answer.written],[false,staged?main:false]);
      assert.ok("errors" in answer && answer.errors.length>0);
      assert.equal(readFileSync(main,"utf8"),staged?high:input);
    }
  }
});

test("K43 CLI identifies the incompatible selector and writes only the requested SVG",t=>{
  const {dir,main,set}=files(t);
  const cli=(...args:string[])=>spawnSync(process.execPath,["--import","tsx","src/cli.ts",...args],{encoding:"utf8"});
  for (const [args,message] of [
    [["section",main,"--detail","Bay"],"No matching detail: Bay"],
    [["section",main,"--detail","Bay","--look","S"],"section --detail does not take --look"],
    [["section",main,"--detail","Bay","--scale","1","-s","1"],"Repeated option: -s"],
    [["axo",main,"--opening-details","all"],"--opening-details applies to a plan, section or elevation"],
    [["plan",main,"--opening-details"],"--opening-details takes all, none or asset:<name>"],
    [["plan",main,"--opening-details","asset:Z"],"--opening-details requires a door or window asset: Z"],
    [["plan",main,"--opening-details","W"],"Use --opening-details all, none or one or more asset:<name> selections"],
    [["section",main,"--detail","Bay","--scale"],"--scale requires a value"],
    [["sheet",set,"--list","--id","P"],"Usage: koyu sheet <set> (--check | --list | --diff <set>) [--json]"],
    [["sheet",set,"--id"],"Usage: koyu sheet <drawings.muro> [--id <number>] [-o <directory>] [--pdf <set.pdf>]"],
    [["sheet",set,"--pdf",join(dir,"wrong.svg")],"--pdf expects a .pdf path"],
  ] as const){
    const r=cli(...args);
    assert.deepEqual([r.status,r.stdout,r.stderr],[2,"",message+"\n"]);
  }
  const missing=cli("sheet",set,"--id","Absent","--out",join(dir,"missing"));
  assert.deepEqual([missing.status,missing.stdout,missing.stderr],[1,"","Unknown drawing Absent\n"]);
  assert.equal(existsSync(join(dir,"missing")),false);
  const out=join(dir,"issued");
  const r=cli("sheet",set,"--id","P","--out",out);
  assert.deepEqual([r.status,r.stdout,r.stderr],[0,join(out,"P.svg")+"\n",""]);
  assert.deepEqual(readdirSync(out),["P.svg"]);
  assert.match(readFileSync(join(out,"P.svg"),"utf8"),/<svg\b/);
});

const tilted=room.replace("  window W","  line X1,Y1 X2,Y1 z:L1\n  line X1,Y1+200 X2,Y1+200 z:R\n  window W");
function audit(source:string,change:(form:Form)=>void){
  const m=parse(source),f=deriveBase(m),a:Audit={errors:[],warnings:[],checks:{}};
  change(f);
  auditGeometry(m,f,a);
  return a;
}
test("K41 Preflight locates wrong heights by room, subject, cut and slab kind",()=>{
  for(const source of [room,tilted]){
    assert.deepEqual(audit(source,()=>{}).errors,[]);
    for(const end of ["z0","z1"] as const){
      assert.deepEqual(audit(source,f=>{f.openings[0]![end]++;}).errors,["Opening height mismatch "+wall+"/0"]);
    }
    assert.deepEqual(audit(source,f=>{f.plans[0]!.cut++;}).errors,["Plan cut height mismatch on L1"]);
  }
  const ramp=room.replace("asset W","  floor X1,L1 X2,L1+400\nasset W");
  assert.deepEqual(audit(ramp,()=>{}).errors,[]);
  const broken=audit(ramp,f=>{
    const panel=f.slabs.find(b=>b.kind==="floor" && b.space===ref)!;
    assert.deepEqual(panel.top,[100,500,500,100]);
    panel.top=[100,500,501,100];
  });
  assert.deepEqual(broken.errors.filter(e=>e.startsWith("Slab elevation")),["Slab elevation mismatch "+ref+" floor"]);
  // A fitted trace must retain the 1200 opening from station 400 to 1600.
  for(const mode of ["control","omit","narrow"]){
    const model=parse(tilted),form=deriveBase(model);
    const row=form.storeys!.traces.find(t=>t.ref===wall)!.openings;
    assert.deepEqual(row.map(o=>[o.ref,o.from,o.to]),[[wall+"/0",400,1600]]);
    if(mode==="omit")row.pop();
    if(mode==="narrow")row[0]!.from+=1;
    const report:Audit={errors:[],warnings:[],checks:{}};
    auditDrawings(model,form,[],new Map(),report);
    assert.deepEqual(report.errors,mode==="control"?[]:["Schedule mismatch W "+wall+"/0"]);
    assert.equal(report.checks.scheduledOpenings,1);
  }
  // A 1 mm strip immediately beyond the last riser raises the arrival
  // from 3400 to 3700. A probe one millimetre too far reads the ordinary floor.
  const stair=readFileSync("conformance/cases/stair-path/main.muro","utf8").replace(
    "space /L2/s stair X1..X2 Y1..Y2",
    "$&\n  area X1+4500..X1+4501 Y1+3700..Y1+4900 name:Exit floor-z:L2+300");
  const arrival=audit(stair,f=>{
    assert.equal(f.runs[0]!.z1,3700);
    assert.equal(f.runs[0]!.parts.at(-1)!.z1,3700);
  });
  assert.deepEqual(arrival.errors,[]);
  assert.equal(arrival.checks.stairRisers,20);

  // At the shared open side, the vertical return starts above the
  // ceiling and stops at the underside of the 180 upper slab.
  const foyer=`muro 2.0.0
grid X 0 4000 8000
grid Y 0 5700
level L1 0 h:2800 slab:180
level L2 3400 h:2800 slab:180
level RF 6800 slab:180
space /L1/s stair X1..X2 Y1..Y2 stair:N form:return entry:1500 landing:1500
space /L2/s stair X1..X2 Y1..Y2
stack s L1..L2 type:stair
space /L1/h room X2..X3 Y1..Y2
boundary /L1/h /L1/s type:open
space /out outside:1
boundary /L1..L2/s /out
boundary /L1/h /out edge:E
  top L2
boundary /L1/h /out edge:N
boundary /L1/h /out edge:S`;
  const returns=audit(foyer,f=>{
    const panels=f.storeys!.bodies.filter(b=>b.of==="slab" && b.kind==="ceiling" && b.ref===ref);
    assert.deepEqual(panels.map(b=>[b.bottom,b.top]),[
      [layer(2770),layer(2800)], [layer(2800),layer(3220)],
    ]);
    const cut=panels[1]!.poly;
    assert.deepEqual([Math.min(...cut.map(p=>p.x)),Math.max(...cut.map(p=>p.x)),
      Math.min(...cut.map(p=>p.y)),Math.max(...cut.map(p=>p.y))],[4000-18,4000+18,0,5700]);
  });
  assert.deepEqual(returns.errors,[]);
  assert.deepEqual(audit(room,f=>{f.spaces[0]!.z1!++;}).errors,["Room height mismatch "+ref]);
  assert.deepEqual(audit(tilted,f=>{
    const bottom=f.storeys!.bodies.filter(b=>b.kind==="floor");
    assert.ok(bottom.length);
    for(const b of bottom)b.top=b.top.map(t=>t-1);
  }).errors,["Slab elevation mismatch "+ref+" floor"]);
  const wrong=audit(tilted,f=>{
    const head=f.storeys!.bodies.find(b=>b.of==="opening" && Math.min(...b.bottom)>2000)!;
    for(const p of head.cap!)p.x++;
  });
  assert.deepEqual(wrong.errors.filter(x=>x.includes("body mismatch")),["Opening body mismatch "+wall+"/0"]);
});

test("K41 Two parallel sloping solids meet without overlap and report a single height inside a penetration",()=>{
  // Both faces rise by 10 in X and 20 in Y. At the centre of the
  // 100 mm square the base is 10015. A 70 mm shift leaves 30 mm in common.
  const poly=[{x:10000,y:0},{x:10100,y:0},{x:10100,y:100},{x:10000,y:100}];
  const solid=(id:string,base:number):FormBody=>({ref:id,of:"boundary",kind:"wall",level,poly,
    bottom:[base,base+10,base+30,base+20],top:[base+100,base+110,base+130,base+120]});
  // These two control boxes have the same footprint. Face contact adds
  // no pair for the volume check, one millimetre of penetration adds one.
  const flat=(id:string,z:number)=>({...solid(id,z),bottom:layer(z),top:layer(z+100)});
  const pairs=(gap:number)=>audit(tilted,f=>{
    f.storeys!.bodies.push(flat("A",10000),flat("B",10100+gap));
  }).checks.materialPairs!;
  assert.equal(pairs(0),pairs(1));
  assert.equal(pairs(-1),pairs(0)+1);
  for(const dz of [70,99,100,101]){
    const a=audit(tilted,f=>{f.storeys!.bodies.push(solid("W1",10000),solid("W2",10000+dz));});
    const expected=10015+(dz+100)/2;
    assert.deepEqual(a.errors.filter(x=>x.includes("intersection")),dz>=100?[]:[
      "Material intersection at z="+expected+" mm between boundary W1 wall and boundary W2 wall"]);
    assert.deepEqual(a.warnings,[]);
  }
});

test("S01 S03 S08 K16 The sheet reader preserves paper positions and identifies the invalid setting and row",t=>{
  const {set}=files(t);
  const from=(text:string)=>loadDrawingSet(set,p=>p===set?text:undefined);
  for(const [language,kind] of [["ja","\u5efa\u5177"],["en","OPENING"]]){
    const selection=from(sheets.replace("language ja","language "+language).replace("dims:both","dims:both tags:all")+
      'drawing F A "Parts"\n  parts all 1/1\n');
    const review=checkDrawings(selection);
    assert.deepEqual([review.ok,review.errors,review.pages,review.checks.planTags],[true,[],["P","F"],1]);
    const rendered=renderDrawings(selection);
    assert.deepEqual(rendered.get("P")!.match(/data-tag="[^"]+"/g),['data-tag="W"']);
    assert.equal(rendered.get("F")!.match(/data-ref="1\/KIND"[^>]*>([^<]+)/)?.[1],kind);
  }
  const view="plan L1 1/50 dims:both";
  const authored=sheets.replace("drawing P",'  text "Project" 15,280 4.5\ndrawing P')+'  note "Entry" 45,60 42,270 3.5\n';
  const paper=from(authored);
  assert.deepEqual(paper.frames.get("A")!.labels,[{kind:"text",value:"Project",at:[15,280],size:4.5}]);
  assert.deepEqual(paper.drawings[0]!.labels,[{kind:"note",value:"Entry",at:[42,270],tip:[45,60],size:3.5}]);
  assert.throws(()=>renderDrawings(paper,"Absent"),{message:"Unknown drawing Absent"});
  const plan="plan L1 1/50 ";
  for(const [row,why] of [
    ["plan L1 1/0","Expected a view, target and 1/N scale"],
    [plan+"tags:only","Expected tags:typed, all or none"],
    ["schedule all 1/1 fields:name columns:2","Use fields for a table or columns for cards"],
    ["index P 1/1","Expected index all"],["index all 1/50","Tables require 1/1"],
    ["local L1 1/50","local requires a crop"],["interior /L1/h 1/50 face:F","Expected face:N, S, E or W"],
    [plan+"grid-line:heavy","Invalid grid line style"],[plan+"hatch:bad","Invalid cut hatch"],
    [plan+"cut-width:2.1","Invalid width in mm"],[plan+"align:Z","Invalid view alignment"],
    [plan+"dims:grid","Invalid dimension rows"],["section X1 1/50 levels:few","Invalid level selection"],
    [plan+"crop:100,0,0,100","Expected crop:x1,y1,x2,y2 in model units"],
  ] as const){
    const text=sheets.replace(view,row);
    const message=set+":7: "+why;
    assert.throws(()=>from(text),{message});
    writeFileSync(set,text);
    assert.deepEqual(checkDrawings(set),{ok:false,errors:[message],warnings:[],pages:[],checks:{}});
  }
  for(const [text,message] of [
    [sheets+'info project One\ninfo project Two\n',set+":9: Duplicate info project"],
    [sheets+'drawing P A "Repeated"\n',set+":8: Invalid or duplicate declaration drawing P"],
    [sheets+'import ./set.muro\n',set+":8: Circular drawing import "+set],
    [sheets.replace("P A","P F"),"Unknown frame F"],
    [sheets.replace(view,view+" refs:M"),"P invalid reference to M"],
  ] as const) assert.throws(()=>from(text),{message});
});

test("K17 A refused layer identifies the offending path class without creating a sibling or replacing a folder",t=>{
  const {dir,main}=files(t);
  mkdirSync(join(dir,"folder.muro"));
  symlinkSync("missing.muro",join(dir,"dangling.muro"));
  for(const [name,allow,message] of [
    ["dangling.muro",false,"Unresolved layer symlink"],
    ["folder.muro",false,"Expected a regular .muro file"],
    ["../"+basename(dir)+"-test.muro",false,"Cannot write outside the entry's directory"],
    ["main.muro","false","allowErrors must be boolean"],
  ] as const) assert.throws(()=>writeLayer(main,name,room,allow),{message});
  assert.equal(readFileSync(main,"utf8"),room);
  assert.deepEqual(readdirSync(dir).sort(),["dangling.muro","folder.muro","main.muro","set.muro"]);
  assert.equal(existsSync(dir+"-test.muro"),false);
  const file=join(dir,"copy.muro");
  let creation:ReturnType<typeof writeLayer> | undefined;
  assert.doesNotThrow(()=>{creation=writeLayer(main,"copy.muro",sheets,false);});
  assert.deepEqual([creation?.written,creation?.ok],[file,true]);
  assert.equal(readFileSync(file,"utf8"),sheets);
  // Resolve the existing directory link before appending the new path.
  const base=join(dir,"plans");
  mkdirSync(base);
  symlinkSync(base,join(dir,"link"),"dir");
  const nested=sheets.replace("./main.muro","../../main.muro");
  const expected=join(base,"release-2","plan-4.muro");
  let written:ReturnType<typeof writeLayer> | undefined;
  assert.doesNotThrow(()=>{written=writeLayer(main,"link/release-2/plan-4.muro",nested,false);});
  assert.deepEqual([written?.written,written?.ok],[expected,true]);
  assert.equal(readFileSync(expected,"utf8"),nested);
  assert.deepEqual(readdirSync(join(base,"release-2")),["plan-4.muro"]);
});

test("K30 G31 The roof summary distinguishes a control surface from a flat cover and a point query requires a room",()=>{
  const hall=readFileSync("conformance/cases/contract-geometry-bicubic/main.muro","utf8");
  const flat=hall.split("roof /hall")[0]+"roof /cap level:L1 type:flat t:180 eave-z:R\n";
  for(const [source,ref,surface] of [[hall,"/hall",true],[flat,"/cap",false]] as const){
    const model=parse(source);
    assert.deepEqual(designSummary(model).roofs,[{ref,level,surface}]);
    assert.throws(()=>geometry(model,{kind:"roof",point,ref}),{message:"A point needs one space ref"});
  }
});

const studio="test/fixtures/drawing-contract/main.muro";
const namespace=/^<svg [^>]*xmlns="http:\/\/www\.w3\.org\/2000\/svg"/;
test("K43 D16 The CLI places the one selected window detail and writes the requested local language",t=>{
  const {dir}=files(t);
  function svg(file:string,...args:string[]){
    const out=join(dir,file+".svg");
    const r=spawnSync(process.execPath,["--import","tsx","src/cli.ts",...args,"-o",out],{encoding:"utf8"});
    assert.deepEqual([r.status,r.stderr,r.stdout],[0,"","Generated the "+file+": "+out+"\n"]);
    const text=readFileSync(out,"utf8");
    assert.match(text,namespace);
    return text;
  }
  for(const option of ["none","all","asset:W"]){
    const plan=svg("plan","plan",studio,"-l","L1","--opening-details",option);
    assert.deepEqual([...plan.matchAll(/data-ref="([^"]+)" data-detail="Bay"/g)].map(m=>m[1]),
      option==="none"?[]:["/L1/r|/out@3/0"]);
  }
  const sheet=svg("detail","section",studio,"--detail","Bay","--language","ja");
  assert.match(sheet,/ lang="ja" xml:lang="ja"/);
  assert.match(sheet,/>1500<\/text>/);
  assert.match(sheet,/>1600<\/text>/);
});

test("K30 K43 The MCP drawing tools return the specified cut, face and local replacement on the wire",()=>{
  const calls=[
    ["plan_svg",{level:"L1",openingDetails:"all"}],
    ["section_svg",{at:"X1+2000",look:"E"}],
    ["elevation_svg",{face:"S"}],
    ["elevation_svg",{face:"N"}],
  ] as const;
  const input=[{id:0,method:"initialize",params:{}},{id:1,method:"tools/list",params:{}},
    ...calls.map(([name,args],i)=>({method:"tools/call",id:i+2,params:{name,arguments:{file:studio,...args}}}))]
    .map(body=>JSON.stringify({jsonrpc:"2.0",...body})).join("\n");
  const result=spawnSync(process.execPath,["--import","tsx","src/mcp.ts"],{input,encoding:"utf8"});
  assert.equal(result.status,0,result.stderr);
  const rows=result.stdout.trim().split("\n").map(s=>JSON.parse(s));
  assert.deepEqual(rows.map(r=>r.id),[0,1,2,3,4,5]);
  assert.match(rows[0].result.instructions,/^Use model_summary for a building, geometry for measured bodies, and details for placements\./);
  const tools=rows[1].result.tools;
  for(const [key,required] of [["plan_svg","level"],["section_svg","at"],["elevation_svg","face"]] as const){
    const schema=tools.find((tool:{name:string})=>tool.name===key).inputSchema;
    assert.deepEqual(schema.required,["file",required]);
    assert.equal(schema.additionalProperties,false);
  }
  const pages=rows.slice(2).map(r=>r.result.content[0].text);
  for(const page of pages)assert.match(page,namespace);
  assert.match(pages[0],/data-ref="\/L1\/r\|\/out@3\/0" data-detail="Bay"/);
  assert.ok(pages[1].includes("Studio — section at X1+2000 looking E"));
  assert.ok(pages[2].includes("Studio — S elevation"));
  assert.ok(pages[3].includes("Studio — N elevation"));
});

test("K11 K12 The migration patch has both headers, every unchanged line, the window edge and the two exact edits",t=>{
  const legacy=room.replace("2.0.0","1.9").replace("window W name","window W edge:S name");
  const {dir,main,set}=files(t,legacy);
  const before=parse(legacy), after=parse(legacy.replace("1.9","2.0.0"));
  const [placement]=compareOpenings(before,after).placements;
  assert.deepEqual([placement!.before.edge,placement!.after.edge],["S","S"]);
  assert.throws(()=>compareOpenings(before,{...after,boundaries:[]}),{message:"Changed boundary count"});
  assert.throws(()=>compareOpenings(before,parse(legacy.replaceAll("/L1/h","/L1/i"))),{message:"Changed opening host /L1/h /out"});
  assert.throws(()=>compareOpenings(before,parse("# note\n"+legacy)),{message:"Changed opening identity at /L1/h"});
  writeFileSync(join(dir,"other.muro"),room);
  writeFileSync(set,sheets.replace("main.muro","other.muro"));
  assert.throws(()=>migration(main,false,set),{message:"The drawing source is not "+main});
  assert.throws(()=>migration(join(dir,"other.muro")),{message:"Expected a muro 1.9 entry"});
  const cli=(...args:string[])=>spawnSync(process.execPath,["--import",import.meta.resolve("tsx"),resolve("src/cli.ts"),
    "migrate","main.muro",...args],{cwd:dir,encoding:"utf8"});
  const patch=cli("--keep-positions","--patch");
  const expected=["--- a/main.muro\t","+++ b/main.muro\t","@@ -1,10 +1,10 @@"];
  for(const line of legacy.trimEnd().split("\n")){
    if(line==="muro 1.9")expected.push("-muro 1.9","+muro 2.0.0");
    else if(line.startsWith("asset "))expected.push("-"+line,"+"+line.replace("sill:750","legacy.sill:750"));
    else expected.push(" "+line);
  }
  assert.deepEqual([patch.status,patch.stderr,patch.stdout],[0,"",expected.join("\n")+"\n"]);
  for(const args of [["--json","--patch"],["--invalid"]]){
    const r=cli(...args);
    assert.deepEqual([r.status,r.stdout,r.stderr],[2,"",
      "Usage: koyu migrate <entry> [more entries] [--drawings <set>] [--keep-positions] [--json | --patch]\n"]);
  }
  assert.equal(readFileSync(main,"utf8"),legacy);
});
