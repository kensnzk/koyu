import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { derive } from "../src/core/derive.js";
import { sectionPaths } from "../src/core/detail-projection.js";
import { checkDiagnostics } from "../src/core/diagnose.js";
import { semanticDiff } from "../src/core/diff.js";
import { toCanonical } from "../src/core/model.js";
import { parse } from "../src/core/parse.js";
import { parseFileWith } from "../src/file-source.js";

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
