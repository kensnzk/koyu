import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { derive } from "../src/core/derive.js";
import { sectionPaths } from "../src/core/detail-projection.js";
import { checkDiagnostics } from "../src/core/diagnose.js";
import { semanticDiff } from "../src/core/diff.js";
import { toCanonical } from "../src/core/model.js";
import { parse, parseFiles } from "../src/core/parse.js";
import { detailSheet } from "../src/draw/detail.js";
import { parseFileWith } from "../src/file-source.js";

test("D43 the OPN14 reference compares every written value once per dimension", () => {
  const section = readFileSync("docs/reference/diagnostics/opn.md","utf8").split("## OPN14 ")[1]!;
  const sample = section.split("```muro-warn\n")[1]!.split("\n```")[0]!;
  const messages = section.split("```text\n")[1]!.split("\n```")[0]!.split("\n");
  function warnings(source:string) {
    return checkDiagnostics(parse(source)).map(d => {
      assert.deepEqual([d.code,d.severity],["OPN14","warning"]);
      return d.message;
    });
  }
  assert.deepEqual(warnings(sample), messages);
  assert.deepEqual(warnings(sample.replace("w:1500","w:1600")), messages.slice(1));
  assert.deepEqual(warnings(sample.replace("let width host.width","let width 1700")),
    ["N3 resolves w to 1700 mm in Bay (type 1500, placement 1600)",messages[1]]);
});

const src = readFileSync("conformance/cases/diagnostic-opn14/main.muro","utf8");
const profile = "section 0,500 8,500 8,2100 0,2100";
const bare = src.replace(/  plan dim .+\n/, "");
const detail = (s: string, cut = 1200) => derive(parse(s),{cut}).detailInstances![0]!;
const pieces = (s:string, view:string, cut?:number) => detail(s,cut).shapes.flatMap(p =>
  p.kind === "part" && p.view === view ? [[p.start,...p.segments.map(e=>e.end)].map(q=>[q.x,q.y])] : []);

test("D42 section profiles produce measured slices, a front and dimension vertices", () => {
  assert.deepEqual(pieces(src,"plan"),[[[0,0],[1600,0],[1600,8],[0,8]]]);
  assert.deepEqual(pieces(src,"elevation"),[[[0,500],[1600,500],[1600,2100],[0,2100]]]);
  const face = src.replace(profile,profile+"\n    elevation 50,500 850,500 850,2100 50,2100");
  assert.deepEqual(pieces(face,"plan"),[[[50,0],[850,0],[850,8],[50,8]]]);
  assert.throws(()=>parse(face.replace("50,2100\n  plan dim","50,2100\n    extend 0..500\n  plan dim")),/extent disagrees with the elevation/);
  const short = src.replace(profile,profile+"\n    extend 120..480");
  assert.deepEqual(detail(short).shapes.at(-1),
    {view:"plan",kind:"dim",id:"widthDim",a:{x:120,y:0},b:{x:480,y:0},offset:-60});
  assert.deepEqual([119,120,479,480].map(x=>sectionPaths(detail(short),x).some(p=>p.id==="Glass")),
    [false,true,true,false]);
  const channel = bare.replace(profile,"section 0,500 20,500 20,2100 16,2100 16,600 4,600 4,2100 0,2100");
  assert.deepEqual(pieces(channel,"plan"),[
    [[0,0],[1600,0],[1600,4],[0,4]],[[0,16],[1600,16],[1600,20],[0,20]]]);
  assert.deepEqual(pieces(channel,"plan",550),[[[0,0],[1600,0],[1600,20],[0,20]]]);
  const partial = bare.replace(profile,"section 0,600 8,600 8,2000 0,2000");
  for (const cut of [599,2000]) assert.deepEqual(pieces(partial,"plan",cut),[]);
  assert.equal(pieces(partial,"plan",600).length,1);
  assert.throws(()=>parse(short.replace("120..480","480..120")),/increase/);
});

test("D42 plan profiles use the bound sill and head, local paths keep their own view", () => {
  const vertical = bare.replace(profile,"plan 750,0 850,0 850,8 750,8");
  assert.deepEqual(pieces(vertical,"section"),[[[0,500],[8,500],[8,2100],[0,2100]]]);
  assert.equal(sectionPaths(detail(vertical),740).some(p=>p.id==="Glass"),false);
  const partial = vertical.replace("750,8","750,8\n    extend 650..2000");
  assert.deepEqual(pieces(partial,"section"),[[[0,650],[8,650],[8,2000],[0,2000]]]);
  const local = bare.replace(profile,profile+"\n    extend local");
  const inline = bare.replace("part Glass glass\n    section","section part Glass glass");
  assert.deepEqual(detail(local).shapes,detail(inline).shapes);
  assert.deepEqual(pieces(local,"plan"),[]);
  const legacy = bare.replace("2.1.0","2.0.0").replace("host.width","1500").replace(" w:1600 h:1900","");
  assert.deepEqual(pieces(legacy,"plan"),[]);
  assert.throws(()=>parse(legacy.replace(profile,profile+"\n    extend local")),/extend/);
  assert.throws(()=>parse(legacy.replace("name:N3","w:1600 name:N3")),/Omit/);
});

test("D43 retain placement dimensions even when only the requested height changes", () => {
  const a = parse(src), b = parse(src.replace("1900","1800"));
  const o = JSON.parse(toCanonical(a)).boundaries[0].openings[0];
  assert.deepEqual([o.w,o.h,o.attrs.sill,o.requested],[1600,1600,500,{w:1600,h:1900}]);
  assert.equal(toCanonical(a),toCanonical(parse(src.replace("w:1600 h:1900","h:1900 w:1600"))));
  assert.deepEqual(checkDiagnostics(a).map(d=>[d.severity,d.code,d.line,d.related?.map(r=>r.line)]),
    [["warning","OPN14",21,[7,19]],["warning","OPN14",21,[7]]]);
  for (const [left,right,from,to] of [[a,b,"1900","1800"],[b,a,"1800","1900"]] as const)
    assert.deepEqual(semanticDiff(left,right).boundaries.changed[0]!.fields,[{field:"window N3 requested.h",from,to}]);
  const inherited = bare.replace("0,500\n","0,host.sill\n").replace("0,2100\n","0,host.head\n")
    .replace("w:1600 h:1900","sill:300 h:1700");
  assert.deepEqual(detail(inherited).opening,{width:1500,sill:300,head:2000});
  assert.deepEqual(detail(inherited.replace("host.head","host.sill+host.height")).opening,detail(inherited).opening);
  assert.deepEqual(detail(inherited.replace("sill:300 h:1700","")).opening,{width:1500,sill:800,head:2000});
  assert.throws(()=>parse(inherited.replace("w:1500 ","")),/Missing opening input host.width/);
});

test("D43 museum N32 inherits the section height and uses its own width in both panes and dimensions", () => {
  const model = parseFileWith("examples/underground-museum/main.muro",file=>file.endsWith("/court.muro")
    ? readFileSync(file,"utf8").replace("name:N32","w:3600 h:3000 name:N32") : undefined);
  assert.equal(model.details!.get("CourtWindow")!.bindings.opening, undefined);
  for (const cut of [100,4000]) {
    const away = derive(model,{cut});
    const n31 = away.detailInstances!.find(d=>d.label==="N31")!;
    const mark = n31.shapes.find(p=>p.id==="glazing");
    assert.ok(mark?.kind==="dim");
    assert.equal(mark.b.x-mark.a.x,4200);
    assert.equal(away.plans.find(p=>p.level==="B3")!.replacements?.some(r=>r.ref===n31.ref) ?? false,false);
  }
  const form = derive(model);
  assert.deepEqual(checkDiagnostics(model).map(d=>d.code),["OPN14","OPN14"]);
  const plan = form.plans.find(p=>p.level==="B3")!;
  for (const [label,width,centre] of [["N31",4200,14100],["N32",3600,33900]] as const) {
    const o = form.openings.find(o=>o.name===label)!;
    assert.deepEqual([o.w,o.z0,o.z1],[width,-17550,-14200]);
    const d = form.detailInstances!.find(d=>d.ref===o.ref)!;
    const paths = plan.replacements!.find(r=>r.ref===o.ref)!.paths;
    for (const id of ["paneA","paneB"]) {
      const xs = paths.find(p=>p.id===id)!.points.map(p=>Math.round(p.x));
      assert.deepEqual([Math.min(...xs),Math.max(...xs)],[centre-width/2,centre+width/2]);
    }
    for(const [id,length] of [["glazing",width],["widthDim",width],["heightDim",3350]] as const) {
      const mark = d.shapes.find(p=>p.id===id);
      assert.ok(mark?.kind==="dim");
      assert.equal(Math.hypot(mark.b.x-mark.a.x,mark.b.y-mark.a.y),length);
    }
  }
});

const fixed = bare.replace("let width host.width","let width 1600").replace("w:1500","w:1600").replace("h:1900","h:1600");

test("D42 the entry version governs earlier profiles, including imported ones",()=>{
  const first = parse(fixed);
  const late = parse(fixed.replace("muro 2.1.0\n","").replace("asset W","muro 2.1.0\nasset W"));
  assert.equal(toCanonical(late),toCanonical(first));
  assert.deepEqual(semanticDiff(first,late),semanticDiff(first,first));
  const layer = fixed.slice(fixed.indexOf("detail Bay"),fixed.indexOf("asset W"));
  const entry = fixed.replace(layer,"import parts\n").replace("muro 2.1.0\n","");
  const imported = (version:string,parts=layer) => parseFiles({main:entry+"muro "+version,parts},"main");
  for(const m of [first,late]){
    assert.deepEqual(checkDiagnostics(m),[]);
    const f=derive(m);
    for(const view of ["plan","section","elevation"] as const)
      assert.ok(detailSheet(f,{name:"Bay",opening:"N3",view}).svg.includes('data-ref="Glass"'),view);
    assert.deepEqual(f.detailInstances![0]!.shapes,derive(first).detailInstances![0]!.shapes);
  }
  assert.deepEqual(derive(imported("2.1.0")).detailInstances![0]!.shapes,derive(first).detailInstances![0]!.shapes);
  const withInput=imported("2.1.0",layer.replace("let width 1600","let width host.width"));
  assert.equal(derive(withInput).detailInstances![0]!.opening!.width,1600);
  const old=parse(fixed.replace("muro 2.1.0\n","").replace(" w:1600 h:1600","")+"muro 2.0.0");
  assert.deepEqual(derive(old).detailInstances![0]!.shapes.filter(s=>s.id==="Glass").map(s=>s.view),["section"]);
  assert.throws(()=>imported("2.1.0","muro 2.1.0\n"+layer),/only in the base layer/);
  assert.throws(()=>parse(fixed+"muro 2.1.0"),/declared once/);
});

test("D43 selected parts and nested vertex references read only their own opening inputs",()=>{
  const anchors=fixed.slice(fixed.indexOf("detail Bay"),fixed.indexOf("  part Glass"));
  const stock=anchors.replace("Bay","Stock")+
    "  plan part Pane glass 0,0 host.width,0 host.width,8 0,8\n"+
    "  plan part Stop metal 0,0 60,0 60,8 0,8\n";
  const middle=anchors.replace("Bay","Middle")+
    "  use Alias Stock Pane\n  plan part Trim metal 0,10 Alias.p2 Alias.p3 0,18\n";
  const select=(use:string)=>fixed.replace(anchors,stock+middle+anchors)
    .replace("  part Glass glass\n    "+profile,"  use Glass "+use);
  for(const use of ["Stock Pane","Middle Alias","Middle Trim"]){
    const text=select(use);
    for(const width of [1350,1600]){
      const edited=text.replace("edge:S w:1600","edge:S w:"+width);
      assert.deepEqual(checkDiagnostics(parse(edited)).filter(d=>d.severity==="error"),[]);
      assert.deepEqual(pieces(edited,"plan")[0]!.map(p=>p[0]),[0,width,width,0]);
      assert.equal(detail(edited).opening!.width,1600);
    }
    assert.throws(()=>parse(text.replaceAll(" w:1600","")),/Missing opening input host.width/);
  }
  const unused=select("Stock Stop").replaceAll(" w:1600","");
  assert.deepEqual(pieces(unused,"plan"),[[[0,0],[60,0],[60,8],[0,8]]]);
  assert.equal(parse(unused).details!.get("Bay")!.readsOpening,undefined);
});

test("D43 deferred annotations read placement inputs before projecting their endpoints",()=>{
  const deferred=fixed.replace("8,500 8,2100","host.half,500 host.half,2100")
    .replace("edge:S w:1600 h:1600","edge:S w:1450 h:1500 sill:350");
  const withMark=(mark:string)=>deferred.replace("asset W","  plan "+mark+"\nasset W");
  const note=withMark('note N Glass.p1 Glass.p2 "{host.width}/{host.height}/{host.sill}/{host.head}"');
  const dim=withMark("dim D Glass.p1 Glass.p2 host.width-1500");
  for(const text of [note,dim]) assert.deepEqual(checkDiagnostics(parse(text)).filter(d=>d.severity==="error"),[]);
  const endpoints={a:{x:0,y:0},b:{x:1600,y:0},view:"plan"};
  assert.deepEqual(detail(note).shapes.at(-1),{...endpoints,kind:"note",id:"N",text:"1450/1500/350/1850"});
  assert.deepEqual(detail(dim).shapes.at(-1),{...endpoints,kind:"dim",id:"D",offset:-50});
  assert.deepEqual(detail(withMark("dim D 0,0 host.width,0 -50")).shapes.at(-1),
    {...endpoints,kind:"dim",id:"D",offset:-50,b:{x:1450,y:0}});
  assert.throws(()=>parse(note.replace("w:1600 ","").replace("w:1450 ","")),/Missing opening input host.width/);
});

test("D43 the placement supplies sill and placement options in 2.1, the binding sets the final interval",()=>{
  const base=fixed.replace("0,500\n","0,host.sill\n").replace("0,2100\n","0,host.head\n")
    .replace("w:1600 detail:Bay","w:1600 sill:500 detail:Bay");
  const instance=base.replace("edge:S","edge:S scope:opening sill:350");
  assert.deepEqual(detail(instance).opening,{width:1600,sill:350,head:1950});
  assert.deepEqual(detail(base).opening,{width:1600,sill:500,head:2100});
  assert.deepEqual(JSON.parse(toCanonical(parse(instance))).boundaries[0].openings[0].requested,
    {w:1600,h:1600,sill:350});
  for(const field of ["scope:opening","insert:left"])
    assert.throws(()=>parse(base.replace("detail:Bay","detail:Bay "+field)),/on the opening placement/);
  assert.throws(()=>parse(base+"asset Part component detail:Bay\n"),/door or window asset/);
  assert.throws(()=>parse(fixed.replace(profile,profile+"\n    extend local\n    extend 0..200")),/after an opening profile/);
});

test("D43 a joint sets the same wall thickness for the opening, its plan cut and its detail",()=>{
  const source=fixed.replace("let width 1600","let width host.width+host.t")
    .replace("S 0,500","S 0,500+host.half").replace("H 0,2100","H 0,2100+host.t")
    .replace("boundary /L1/a /out","boundary /L1/a /out edge:S");
  const placement="  attach base J at:0.1 span:100";
  const joint="detail J joint\n  bind t 200\n  section part Cap steel 0,0 0,10 10,10 10,0\n";
  const bound=source+placement+"\n"+joint;
  const model=parse(bound);
  const canonical=toCanonical(model);
  assert.equal(canonical,toCanonical(parse(bound.replace("at:0.1 span:100","span:100 at:0.1"))));
  const b=JSON.parse(canonical).boundaries[0];
  assert.equal("t" in b,false);
  const o=b.openings[0];
  assert.deepEqual([o.w,o.h,o.attrs.sill,o.requested],[1800,1700,600,{w:1600,h:1600}]);
  for(const s of [bound,source.replace("edge:S\n","edge:S t:200\n")]){
    const m=parse(s);
    assert.deepEqual(checkDiagnostics(m).filter(d=>d.severity==="error"),[]);
    const f=derive(m), opening=f.openings[0]!;
    assert.deepEqual([opening.t,opening.w,opening.z0,opening.z1],[200,1800,700,2400]);
    assert.deepEqual(f.detailInstances![0]!.opening,{width:1800,sill:600,head:2300});
    const cut=f.plans[0]!.entities.find(e=>e.ref===f.detailInstances![0]!.boundaryRef && e.class==="below");
    assert.deepEqual(cut?.polygon?.map(p=>p.x),[2100,3900,3900,2100]);
    assert.deepEqual(pieces(s,"plan"),[[[0,0],[1800,0],[1800,8],[0,8]]]);
  }
  assert.equal(derive(parse(source)).openings[0]!.w,1700);
  const changed=parse(bound.replace("bind t 200","bind t 240"));
  for(const [left,right,from,to] of [[model,changed,[1800,1700,600],[1840,1720,620]],
      [changed,model,[1840,1720,620],[1800,1700,600]]] as const){
    assert.deepEqual(semanticDiff(left,right).boundaries.changed[0]!.fields,
      ["w","h","sill"].map((key,i)=>({field:"window N3 "+key,from:String(from[i]),to:String(to[i])})));
  }
  for(const conflict of ["edge:S t:200","edge:S\n"+placement.replace("base","other")]){
    const invalid=parse(bound.replace("edge:S\n",conflict+"\n"));
    assert.ok(checkDiagnostics(invalid).some(d=>d.code==="GEO03" && d.severity==="error" && /Competing t/.test(d.message)));
  }
});

test("D43 a door binding sets the dimensions in 2.1 and must match its type in 2.0",()=>{
  const entry=fixed.replace("W window w:1600 detail:Bay","Pair door w:1800 h:2350")
    .replace("window W name:N3 edge:S w:1600 h:1600","door Pair name:E3 edge:S detail:Bay")
    .replace("S 0,500","S 0,0");
  const m=parse(entry);
  assert.deepEqual(checkDiagnostics(m).map(d=>[d.severity,d.code]),[["warning","OPN14"],["warning","OPN14"]]);
  assert.deepEqual(detail(entry).opening,{width:1600,sill:0,head:2100});
  for(const version of ["2.0","2.0.0"]){
    const old=entry.replace("2.1.0",version);
    assert.throws(()=>parse(old),/Asset Pair requires w:1800/);
    assert.deepEqual(detail(old.replace("1800 h:2350","1600 h:2100")).opening,{width:1600,sill:0,head:2100});
  }
  assert.throws(()=>parse(entry.replace("S 0,0","S 0,1")),/must start at floor level/);
});
