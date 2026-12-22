import assert from "node:assert/strict";
import { test } from "node:test";
import { deriveBase } from "../src/core/derive.js";
import { sectionForm, elevationForm } from "../src/core/section.js";
import { auditDrawings, reviewProjections } from "../src/drawing-audit.js";
import { printDrawings, type View } from "../src/draw/print.js";
import type { Measurements } from "../src/draw/drafting.js";
import { renderDrawings, checkDrawings, diffDrawings } from "../src/drawing-file.js";

import { windowRevisions } from "./helpers/window-revisions.js";

const {original,revision}=windowRevisions();
const form=deriveBase(original.model);
const measurements=new Map<View,Measurements>();
const pages=printDrawings(original.model,original.frames,original.drawings,original.language,undefined,form,
  undefined,undefined,measurements);
const report=()=>({errors:[] as string[],warnings:[] as string[],checks:{}});
function inspect(changed:Map<string,string>){
  const a=report();
  auditDrawings(original.model,form,original.drawings,changed,a,{...original,measurements});
  return a.errors;
}
function defect(id:string,from:RegExp|string,to:string,error:RegExp){
  const changed=new Map(pages),svg=pages.get(id)!;
  changed.set(id,svg.replace(from,to));
  assert.notEqual(changed.get(id),svg,"fault did not reach "+id);
  assert.match(inspect(changed).join("\n"),error);
}

test("one missing or displaced floor, ceiling or roof cannot borrow the limits of the other panels",()=>{
  const inspect=reviewProjections(original.model,form,report());
  for(const elevation of [false,true])for(const kind of ["floor","ceiling","roof"]){
    for(const fault of ["control","lose","duplicate","shift"]){
      const view=elevation ? elevationForm(form,"S") : sectionForm(form,{axis:"X",at:1000,look:"W"});
      const part=view.entities.find(e=>e.kind===kind && (elevation || e.class==="cut"))!;
      assert.ok(part,kind);
      if(fault==="lose")view.entities=view.entities.filter(p=>p!==part);
      if(fault==="duplicate")view.entities.push(part);
      if(fault==="shift")part.polygon=part.polygon.map(p=>({...p,z:p.z+(kind==="roof"?-5:5)}));
      if(fault==="control")assert.doesNotThrow(()=>inspect(view,elevation));
      else assert.throws(()=>inspect(view,elevation),/slab/);
    }
  }
});

test("the station outside a floor replacement still needs the remaining slab",()=>{
  const inspect=reviewProjections(original.model,form,report());
  const s=sectionForm(form,{axis:"X",at:3000,look:"W"});
  assert.ok(s.replacements?.[0]?.joins?.some(j=>j.kind==="floor"));
  inspect(s,false);
  const outside=s.entities.find(e=>e.class==="cut" && e.kind==="floor" && e.polygon.some(p=>p.u>=4900));
  assert.ok(outside);
  s.entities=s.entities.filter(e=>e!==outside);
  assert.throws(()=>inspect(s,false),/floor/);
});

test("unreferenced sheets and individual viewports are required even without annotations",()=>{
  assert.deepEqual(inspect(pages),[]);
  const missing=new Map(pages);
  missing.delete("N");
  assert.match(inspect(missing).join(" "),/N missing.*page/);
  defect("E",'data-ref="S"','data-ref="N"',/E wrong view/);
  defect("P",'data-of="reference" data-ref="S"','data-of="reference" data-ref="N"',/P missing reference/);
});

test("a labelled 1 to 50 elevation must print at that scale",()=>{
  assert.deepEqual(checkDrawings(original).errors,[]);
  defect("E","scale(0.25)","scale(0.225)",/E printed scale/);
  defect("E",'width="420mm"','width="400mm"',/E paper size/);
});

test("a missing dimension chain or a false level with matching metadata still fails",()=>{
  defect("P",/<g data-dims="chain">[^]*?<\/g>/,"",/P missing or misplaced chain/);
  const changed=new Map(pages);
  const section=pages.get("S")!;
  assert.match(section,/>CL \+2970</);
  changed.set("S",section.replaceAll("CL +2970","CL +2770"));
  assert.match(inspect(changed).join("\n"),/S printed level mismatch/);
  defect("S",/(data-level="RF [^"]+" [^>]*><path d="M[^ ]+ )[^h]+h6/,"$1 120h6",/S printed level mismatch/);
  defect("S",/<g data-level="FL [^"]+"[^]*?<\/g>/,"",/S missing level FL/);
});

test("moving geometry within the page while preserving its identifier is observable",()=>{
  defect("E",/(<path data-of="opening" [^>]+ d="M )[0-9.]+/,"$1 335",/E printed contour mismatch/);
  for(const id of ["P","S"]){
    defect(id,/(data-ref="Glass" [^>]*? d="M)[0-9.]+/,"$1 330",new RegExp(id+" printed contour mismatch"));
  }
});

test("part labels cannot substitute for a missing plan insert or a distorted detail path",()=>{
  defect("P",/<path data-of="part" data-ref="Glass"[^>]+\/>/,"",/P printed plan replacement/);
  defect("D",/(data-ref="Glass" [^>]*? d="M[^L]+L)[0-9.]+/,"$1 300",/D printed detail path/);
  defect("D",/ M280 0 V/," M270 0 V",/D printed dimension/);
});

test("schedule fields, drawn outline, witnesses and callouts have separate evidence",()=>{
  const restyled=new Map(pages);
  const card=pages.get("T")!;
  const outline=/<rect [^>]*data-role="opening-outline"[^>]*\/>/;
  assert.match(card,outline);
  restyled.set("T",card.replace(outline,box=>box
    .replace(/(width="[^"]+") (height="[^"]+")/, "$2 $1")
    .replace(/stroke-width="[^"]+"/,'stroke-width=".5"')));
  assert.notEqual(restyled.get("T"),card);
  assert.deepEqual(inspect(restyled),[]);
  defect("T",outline,"",/T printed opening outline/);
  defect("T",outline,"$&$&",/T printed opening outline/);
  defect("T",">700 / 2100<",">725 / 2125<",/T printed sill/);
  defect("T",/width="40" height="46\.66/,'width="41" height="46.66',/T printed opening outline/);
  defect("T","v-7 M40 0v-7","v-7 M42 0v-7",/T printed schedule dimensions/);
  defect("T",">Bay / D<",">Bay / E<",/T missing schedule references/);
});

// Read actual path vertices in paper millimetres. The reference dimensions
// here come from the fixture, not the renderer, the schedule or the audit.
function extent(svg:string,subject:string,panel?:string){
  const factor=Number(svg.match(/ scale\(([^)]+)\)"><svg/)?.[1]);
  const inside=panel ? svg.slice(svg.indexOf('data-view="'+panel+'"')) : svg;
  const element=inside.split("<path ").find(s=>s.startsWith(subject));
  assert.ok(element,subject);
  const values=element.match(/ d="([^"]+)"/)![1]!.replace(/[MLZ]/g," ").trim().split(/\s+/).map(Number);
  const range=(i:number)=>{
    const coords=values.filter((_,j)=>j%2===i);
    return Number(((Math.max(...coords)-Math.min(...coords))*factor).toFixed(6));
  };
  return [range(0),range(1)];
}
test("a changed detail updates the five affected sheets to independently measured paper dimensions",()=>{
  const diff=diffDrawings(original,revision);
  assert.deepEqual(diff.affected,["P","S","E","D","T"]);
  assert.deepEqual(diff.settings,[]);
  assert.equal(diff.buildingChanged,true);
  const part='data-of="part" data-ref="Glass"';
  for(const [s,width,sill,head] of [[original,1200,700,2100],[revision,1500,800,2400]] as const){
    const out=renderDrawings(s),height=head-sill;
    const placement=deriveBase(s.model).openings[0]!;
    assert.deepEqual([placement.cx,placement.w,placement.z0,placement.z1],[3000,width,sill,head]);
    assert.deepEqual(extent(out.get("P")!,part),[width/50,8/50]);
    assert.deepEqual(extent(out.get("S")!,part),[8/50,height/50]);
    assert.deepEqual(extent(out.get("E")!,'data-of="opening"'),[width/50,height/50]);
    const elevation=out.get("E")!;
    const x1=Number(elevation.match(/<text x="([^"]+)" [^>]*>X1<\/text>/)?.[1]);
    const datum=Number(elevation.match(/<line x1="0" y1="([^"]+)" [^>]*>\s*<text [^>]+>z 0</)?.[1]);
    const opening=elevation.match(/<path data-of="opening" [^>]+ d="M ([^ ]+) ([^ ]+) L [^ ]+ [^ ]+ L [^ ]+ ([^ ]+)/)!;
    assert.deepEqual([(Number(opening[1])-x1)*12.5,(datum-Number(opening[2]))*12.5,
      (datum-Number(opening[3]))*12.5],[3000-width/2,sill,head]);
    for(const view of ["plan","section"]){
      const svg=out.get("D")!;
      assert.ok(svg.includes('data-view="'+view+'"'));
      assert.deepEqual(extent(svg,part,view),view==="plan"?[width/20,8/20]:[8/20,height/20]);
    }
    const card=out.get("T")!;
    for(const label of [width,height,sill+" / "+head])assert.ok(card.includes(">"+label+"</text>"));
    assert.equal(out.get("N"),pages.get("N"));
    assert.deepEqual(checkDrawings(s).errors,[]);
  }
});

test("one stale page cannot be issued alongside the current building and four updated views",()=>{
  const body=deriveBase(revision.model);
  const current=new Map<View,Measurements>();
  const updated=printDrawings(revision.model,revision.frames,revision.drawings,revision.language,undefined,body,
    undefined,undefined,current);
  const lost:string[]=[];
  for(const id of ["P","S","E","D","T"]){
    const stale=new Map(updated);
    assert.notEqual(pages.get(id),updated.get(id));
    stale.set(id,pages.get(id)!);
    const result=report();
    auditDrawings(revision.model,body,revision.drawings,stale,result,{...revision,measurements:current});
    if(!result.errors.some(msg=>msg.startsWith(id+" ")))lost.push(id);
  }
  assert.deepEqual(lost,[]);
});

test("a missing detail or an equal shift of its sill and head disagrees with its placement",()=>{
  for(const change of ["drop","repeat","shift"]){
    const f=deriveBase(original.model),a=report(),d=f.detailInstances![0]!;
    if(change==="drop")f.detailInstances!.pop();
    if(change==="repeat")f.detailInstances!.push(d);
    if(change==="shift"){
      d.opening={...d.opening!,sill:800,head:2200};
    }
    auditDrawings(original.model,f,[],new Map(),a);
    assert.match(a.errors.join(" "),/detail/i);
  }
});
