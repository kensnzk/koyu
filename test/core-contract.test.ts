import { spawnSync } from "node:child_process";
import { basename } from "node:path";
import { spline } from "../src/core/spline.js";
import { stairView } from "../src/draw/stair.js";
import { geometry } from "../src/mcp-form.js";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { parse, parseFiles } from "../src/core/parse.js";
import { toCanonical } from "../src/core/model.js";
import { checkDiagnostics } from "../src/core/diagnose.js";
import { semanticDiff } from "../src/core/diff.js";
import { derive } from "../src/core/derive.js";
import { formBodies } from "../src/core/bodies.js";

const read = (name:string) => readFileSync("conformance/cases/"+name+"/main.muro","utf8");
const curved = read("surfaces").replace("muro 2.0\n","muro 2.0.0\n");
const stairs = read("stair-path");
function checked(text:string) {
  const model = parse(text);
  assert.deepEqual(checkDiagnostics(model), []);
  return model;
}
function record(source:string) { return JSON.parse(toCanonical(checked(source))); }

test("K01 independent model and canonical versions preserve the written header", () => {
  for (const version of ["2.1.0","2.0.0","2.0"]) {
    const {muro,format,unit,mode} = record(curved.replace("2.0.0",version));
    assert.deepEqual({muro,format,unit,mode},{muro:version,format:"koyu-canonical/2.1",unit:"mm",mode:undefined});
  }
  const full = checked(stairs);
  const short = checked(stairs.replace("muro 2.0.0", "muro 2.0"));
  assert.deepEqual(JSON.parse(toCanonical(short)), {...JSON.parse(toCanonical(full)), muro:"2.0"});
  for (const [a,b] of [[full,short],[short,full]] as const) {
    assert.deepEqual(semanticDiff(a,b), {...semanticDiff(a,a), version:{from:a.version,to:b.version}});
  }
  const f = derive(short);
  assert.deepEqual(f.runs, derive(full).runs);
  assert.deepEqual(f.runs[0]!.parts.map(p=>p.z1), [1670,1670,3400]);
  assert.deepEqual(formBodies(f), formBodies(derive(full)));
});

test("K02 import order retains overrides, metadata, identity and exact forward and reverse survey differences", () => {
  const text = readFileSync("test/fixtures/revision/main.muro","utf8");
  const files = {main:text+"\nimport change", change:"over /L1/r name:Study qa.cost:0"};
  const model = parseFiles(files,"main");
  const direct = text.replace("name:Rm","qa.cost:0 name:Study");
  assert.deepEqual(checkDiagnostics(model),[]);
  assert.deepEqual(model.layers,["main","change"]);
  assert.deepEqual(JSON.parse(toCanonical(model)).spaces["/L1/r"].attrs,{"qa.cost":0,name:"Study"});
  assert.equal(toCanonical(model),toCanonical(checked(direct)));
  const changed = checked(direct.replace("easting:1","easting:0"));
  assert.deepEqual(semanticDiff(model,changed).origin,[{field:"easting",from:"1",to:"0"}]);
  assert.deepEqual(semanticDiff(changed,model).origin,[{field:"easting",from:"0",to:"1"}]);
});

type Change = {field:string;from?:string;to?:string};
function edit(source:string, token:string, next:string, field:string,
  expected:unknown[], select:(m:ReturnType<typeof record>)=>unknown,
  changes:(d:ReturnType<typeof semanticDiff>)=>Change[]) {
  assert.equal(source.split(token).length,2);
  const models = [checked(source),checked(source.replace(token,next))];
  for(const i of [0,1]) {
    const model = models[i]!;
    const j = 1-i;
    assert.deepEqual(select(JSON.parse(toCanonical(model))),expected[i]);
    const delta = changes(semanticDiff(model,models[j]!));
    assert.equal(delta.length,1);
    assert.equal(delta[0]!.field,field);
    assert.deepEqual(JSON.parse(delta[0]!.from!),expected[i]);
    assert.deepEqual(JSON.parse(delta[0]!.to!),expected[j]);
  }
}

test("K03 either local cubic control survives serialization and comparison, with both rooms measured in square metres", () => {
  for (const [which,token] of [["c1","2000,-800"],["c2","4000,-800"]] as const) {
    const changed = token.replace("800","900");
    const steps = [{kind:"cubic",c1:"2000,-800",c2:"4000,-800",end:"X5,Y3"}];
    edit(curved,token,changed,"steps",[steps,[{...steps[0],[which]:changed}]],
      m=>m.paths["/east"].steps,d=>d.members!.paths!.changed[0]!.fields);
    // Integral over the 6 m chord of the Bernstein weight for either
    // interior control is 6/4 m. A further 100 mm adds 0.15 m2.
    const diff = semanticDiff(checked(curved),checked(curved.replace(token,changed)));
    assert.deepEqual(diff.spaces.changed,["/L1/e","/L2/e"].map(path=>({
      path,fields:[{field:"area",from:"38.40 m2",to:"38.55 m2"}]
    })));
  }
});

test("K04 independent floor and ceiling levels retain their own stations in both directions", () => {
  const profiles = (floor:number,ceiling:number)=>({
    floor:[["X1","L1"],["X2","L1+"+floor],["X3-100","L1"],["X3","L1"]],
    ceiling:[["X1","L1+2800"],["X2","L1+"+ceiling],["X3","L1+3000"]]
  });
  for (const [from,to,after] of [["L1+280 ","L1+270 ",profiles(270,3500)],["L1+3500","L1+3450",profiles(280,3450)]] as const)
    edit(curved,from,to,"profiles",[profiles(280,3500),after],
      m=>m.spaces["/L1/w"].profiles,d=>d.spaces.changed.find(s=>s.path==="/L1/w")!.fields);
});

test("K05 top and base wall traces retain separate heights and ordered endpoints", () => {
  const stations = (mm:number)=>[["L2","X3,Y3","X5,Y3"],["R","X3,Y3-"+mm,"X5,Y3-"+mm]];
  edit(curved,"Y3-600 X5,Y3-600","Y3-800 X5,Y3-800","stations",[stations(600),stations(800)],
    m=>m.boundaries.find((b:{edge:string;a:string})=>b.a==="/L2/e"&&b.edge==="N").stations,
    d=>d.boundaries.changed[0]!.fields);
});

test("K06 roof lining gap and board thickness are independent of shell depth", () => {
  for (const [to,after] of [["110 30",{gap:110,t:30}],["100 35",{gap:100,t:35}]] as const)
    edit(curved,"lining 100 30","lining "+to,"lining",[{gap:100,t:30},after],
      m=>m.roofs["/r"].lining,d=>d.members!.roofs!.changed[0]!.fields);
  assert.equal(record(curved).roofs["/r"].thickness,200);
});

test("K07 stair edits identify the changed landing, rail or flight with the other parts fixed", () => {
  const stair = (z=1670,rail=900,risers=10)=>({
    parts:[{kind:"flight",name:"F",path:"/one",width:1200,risers},
      {kind:"landing",name:"M",path:"/pad",z:"L1+"+z},
      {kind:"flight",name:"G",path:"/two",width:1200,risers:10}],
    build:{waist:200,rail,post:900,curb:60,clearance:2100},attachments:[]
  });
  for (const [from,to,after] of [["+1670","+1700",stair(1700)],["rail:900","rail:950",stair(1670,950)],
    ["risers:10\n  landing","risers:11\n  landing",stair(1670,900,11)]] as const)
    edit(stairs,from,to,"stair",[stair(),after],m=>m.spaces["/L1/s"].stair,
      d=>d.spaces.changed.find(s=>s.path==="/L1/s")!.fields);
});

test("K08 derived bodies leave written geometry and local detail bindings unchanged", () => {
  const model = checked(curved);
  const before = toCanonical(model);
  const form = derive(model);
  const bodies = Array.from(formBodies(form));
  assert.ok(bodies.length > 0);
  assert.equal(toCanonical(model),before);
  const windows = JSON.parse(before).boundaries.flatMap((b:{openings?:{kind:string}[]})=>
    b.openings?.filter(o=>o.kind==="window")??[]);
  assert.deepEqual(windows.map(({w,h,detail}:{w:number;h:number;detail:string})=>[w,h,detail]),
    Array(5).fill([1500,1400,"Bay"]));
  assert.deepEqual(form.openings.filter(o=>o.kind==="window").map(o=>o.z1-o.z0),Array(5).fill(1400));
});

test("K30 all four MCP geometry selectors report the same room, wall, openings and roof", () => {
  const m = checked(readFileSync("test/fixtures/drawing-contract/main.muro","utf8"));
  const query = (kind:string) => JSON.parse(JSON.stringify(geometry(m,{kind,level:"L1"}))).items;
  assert.deepEqual(query("roof"),[{ref:"/r",level:"L1",inferred:false,projectedAreaM2:24,
    surfaceAreaM2:24,pieces:1,z:[3400,3580]}]);
  assert.deepEqual(query("wall").map((w:{segment:{edgeOfA:string};t:number})=>[w.segment.edgeOfA,w.t]).sort(),
    [["E",150],["N",100],["S",200],["W",100]]);
  assert.deepEqual(query("opening").map((o:{name:string;w:number;z:number[]})=>[o.name,o.w,o.z]).sort(),
    [["Entry",900,[0,2200]],["Pane",1500,[500,2100]]]);
  const [room] = query("space");
  assert.deepEqual([room.ref,room.floor,room.ceiling,room.areaM2],["/L1/r",[0,100],[3170,3170],24]);
  const flat = checked(readFileSync("test/fixtures/drawing-contract/main.muro","utf8").replace(/  area .+\n/,""));
  const sample = geometry(flat,{kind:"space",ref:"/L1/r",point:{x:500,y:5500},includeBodies:true});
  assert.deepEqual((sample.items[0] as {floor:number[]}).floor,[0]);
});

test("K31 circular stations on a horizontal chord reproduce the semicircle and signed integral", () => {
  const m = checked(readFileSync("test/fixtures/revision/main.muro","utf8")+
    "\npath /half X1,Y1 arc X1+2000,Y1+2000 X2,Y1\n");
  const curve = spline(m,m.paths!.find(p=>p.path==="/half")!);
  assert.ok(Math.abs(curve.length-2000*Math.PI)<1e-7);
  for(const x of [500,1000,2000,3000,3500]) {
    const p = curve.at(x);
    assert.ok(Math.abs(x-p.x)<1e-7);
    assert.ok(Math.abs(p.y-Math.sqrt(2000**2-(x-2000)**2))<1e-7);
  }
  assert.ok(Math.abs(curve.area(0,curve.length)-2e6*Math.PI)<1e-5);
});

test("K32 tapered flight dimensions connect the two nosing edges at printed scale", () => {
  const form = derive(checked(read("contract-geometry-taper")));
  const {svg} = stairView(form,form.runs[0]!,1/50,"en",new Map([["view","plan"]]));
  const lines = [...svg.matchAll(/data-of="stair-dimension" data-ref="(1000|1600)" d="M([\d.]+) ([\d.]+) L([\d.]+) ([\d.]+)/g)];
  assert.deepEqual(lines.map(([,label,x,y,a,b])=>[label,Math.hypot(Number(x)-Number(a),Number(y)-Number(b))]),
    [["1000",20],["1600",32]]);
  for(const label of [1000,1600]) assert.ok(svg.includes(">"+label+"</text>"));
});

test("K34 MCP reports ordered layers and the requested printed page through end of input", () => {
  const dir = "test/fixtures/drawing-contract/";
  const file = dir+"drawings.muro", building = dir+"main.muro";
  const point = {x:2000,y:5500};
  const input = [
    ["check",{file}],["layers",{file}],
    ["geometry",{file:building,kind:"space",ref:"/L1/r",point}],
    ["model_summary",{file:building}],["sheet",{file,id:"I",page:2}],
    ["diff",{file,after:file}],["check",{file:building}],["layers",{file:building}],
    ["elevation_svg",{file:building,face:"S"}]
  ].map(([name,args],id)=>JSON.stringify({
    jsonrpc:"2.0",id,method:"tools/call",params:{name,arguments:args}
  })).join("\n");
  const p = spawnSync(process.execPath,["--import","tsx","src/mcp.ts"],{input,encoding:"utf8",timeout:30000});
  assert.equal(p.status,0,p.stderr);
  const lines = p.stdout.trimEnd().split("\n").map(s=>JSON.parse(s));
  assert.deepEqual(lines.map(l=>l.id),[0,1,2,3,4,5,6,7,8]);
  const texts = lines.map(l=>{
    assert.ok(!l.error && !l.result.isError);
    return l.result.content[0].text;
  });
  const data = (i:number)=>JSON.parse(texts[i]);
  assert.deepEqual(data(0).pages,["P","S","E","R","D","M","Q","T","A","C","H","B","J","F","G","I-1","I-2","L","Z","O"]);
  assert.deepEqual(data(1).map((r:{file:string;kind:string})=>[basename(r.file),r.kind]),
    [["frames.muro","drawing"],["drawings.muro","drawing"],["main.muro","building"]]);
  for(const r of data(1)) assert.equal(r.source,readFileSync(dir+basename(r.file),"utf8"));
  const sample = data(2);
  assert.deepEqual([sample.point,sample.items[0].floor,sample.items[0].ceiling],[point,[100],[3170]]);
  const design = data(3).design;
  assert.deepEqual([design.frames,design.details,design.placementsByType],[["AB"],["Bay"],{W:1}]);
  assert.match(texts[4],/>I-2<\/text>/);
  assert.deepEqual(data(5).affected,[]);
  assert.equal(data(5).buildingChanged,false);
  assert.deepEqual([data(6).ok,data(6).spaces,data(6).boundaries],[true,2,4]);
  assert.equal(data(7)[0].source,readFileSync(building,"utf8"));
  assert.match(texts[8],/<svg\b/);
});

test("K35 CLI runs gives the authored flight name and the correct going and rise", () => {
  const p = spawnSync(process.execPath,["--import","tsx","src/cli.ts","runs",
    "conformance/cases/contract-geometry-taper/main.muro"],{encoding:"utf8"});
  assert.equal(p.status,0,p.stderr);
  assert.deepEqual(p.stdout.trim().split("\t"),["L1→L2","stair","s","rise 2600mm","path",
    "F 13 risers of 200mm, tread 300mm","going 3600mm","/L1/s"]);
});

test("K01 the CLI and MCP identify placements and requested dimensions as canonical 2.1",()=>{
  const files=["detail-grid","diagnostic-opn14"].map(name=>"conformance/cases/"+name+"/main.muro");
  const input=files.map((file,id)=>JSON.stringify({jsonrpc:"2.0",id,method:"tools/call",
    params:{name:"canonical_json",arguments:{file}}})).join("\n");
  const mcp=spawnSync(process.execPath,["--import","tsx","src/mcp.ts"],{input,encoding:"utf8",timeout:30000});
  assert.equal(mcp.status,0,mcp.stderr);
  const messages=mcp.stdout.trimEnd().split("\n").map(s=>JSON.parse(s));
  assert.deepEqual(messages.map(m=>m.id),[0,1]);
  const docs=files.map((file,id)=>{
    const cli=spawnSync(process.execPath,["--import","tsx","src/cli.ts","json",file],{encoding:"utf8"});
    assert.equal(cli.status,0,cli.stderr);
    const doc=JSON.parse(cli.stdout);
    assert.equal(doc.format,"koyu-canonical/2.1");
    assert.deepEqual(JSON.parse(messages[id].result.content[0].text),doc);
    return doc;
  });
  assert.deepEqual(docs[0].placements.side,{detail:"Trim",at:"X1+600,Y1+1800,L1",on:"/L1/r",angle:"90"});
  const opening=docs[1].boundaries[0].openings[0];
  assert.deepEqual([opening.requested,opening.h],[{w:1600,h:1900},1600]);
});
