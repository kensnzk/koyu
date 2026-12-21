import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { sceneOf } from "../src/draw/scene.js";
import { parse } from "../src/core/parse.js";
import { checkDiagnostics } from "../src/core/diagnose.js";
import { deriveBase, type Form } from "../src/core/derive.js";
import { auditGeometry, type Audit } from "../src/geometry-audit.js";

const base = `muro 2.0.0
grid X 0 3000 6000
grid Y 0 4500
level L1 500 h:3000 slab:200
level R 4500 slab:200
space /out outside:1
space /L1/room room X1..X3 Y1..Y2
boundary /L1/room /out edge:N
boundary /L1/room /out edge:W
boundary /L1/room /out edge:E
boundary /L1/room /out edge:S
  window w:1000 h:1600 sill:800 at:0.3
`;
const roof = `roof /r level:L1 type:flat eave-z:4300 t:100
  outline X1-200,Y1-200 X3+200,Y1-200 X3+200,Y2+200 X1-200,Y2+200
`;
const tilted = base.replace("  window", "  line X1,Y1 X3,Y1 z:L1\n  line X1,Y1+200 X3,Y1+200 z:R\n  window");
function inspect(source:string, change?:(f:Form)=>void) {
  const m=parse(source), f=deriveBase(m,{cut:1150}), report:Audit={errors:[],warnings:[],checks:{}};
  assert.deepEqual(checkDiagnostics(m),[]);
  change?.(f);
  auditGeometry(m,f,report);
  return report.errors;
}
function detects(source:string, change:(f:Form)=>void, pattern:RegExp){
  assert.match(inspect(source,change).join("\n"),pattern);
}

test("the plan inventory and cut heights follow the source levels and requested cut",()=>{
  assert.deepEqual(inspect(base),[]);
  detects(base,f=>{f.plans.pop();},/Missing plan .*R/);
  detects(base,f=>{f.plans.push(f.plans[0]!);},/Duplicate plan .*L1/);
  detects(base,f=>{f.plans[0]!.cutZ+=20;},/Plan cut height .*L1/);
  detects(base,f=>{f.levels[0]!.z+=20; f.plans[0]!.cutZ+=20;},/Level mismatch L1/);
});

test("a room lost from one plan cannot hide behind a valid wall cut",()=>{
  for(const input of [base,tilted]){
    detects(input,f=>{const p=f.plans[0]!; p.entities=p.entities.filter(e=>e.of!=="space");},
      /Missing plan cut on L1 space/);
  }
});

test("window centre, jambs and plan cut use three different heights on the same slope",()=>{
  const f=deriveBase(parse(tilted),{cut:1150});
  const o=f.openings[0]!;
  // At 30 percent of 6000, the centre is at x=1800. Wall displacement
  // is 200/4000 of the height above the 500 mm datum.
  assert.deepEqual([o.cx,o.cy,o.z0,o.z1],[1800,80,1300,2900]);
  const jamb=f.storeys!.bodies.find(b=>b.of==="opening")!;
  const cut=f.plans[0]!.entities.find(e=>e.of==="opening" && e.class==="cut")!;
  for(const [ring,centre] of [[jamb.poly,40],[jamb.cap!,120],[cut.polygon!,57.5]] as const){
    assert.equal(Math.min(...ring.map(p=>p.x)),1300);
    assert.equal((Math.min(...ring.map(p=>p.y))+Math.max(...ring.map(p=>p.y)))/2,centre);
  }
});

test("moving both a window and its plan cut still disagrees with the authored station",()=>{
  detects(base,f=>{
    f.openings[0]!.cx+=100;
    const e=f.plans[0]!.entities.find(e=>e.of==="opening" && e.class==="cut")!;
    e.polygon=e.polygon!.map(p=>({...p,x:p.x+100}));
  },/Opening position mismatch/);
  assert.deepEqual(inspect(tilted),[]);
  detects(tilted,f=>{f.openings[0]!.cy+=5;},/Opening position mismatch/);
  detects(tilted,f=>{
    const h=f.storeys!.traces.find(t=>t.openings.length)!.openings[0]!;
    h.from+=10;
    h.to+=10;
  },/Opening position mismatch/);
  // Move the cap of the head. The plan cut and opening height remain correct.
  detects(tilted,f=>{
    const head=f.storeys!.bodies.find(b=>b.of==="opening" && Math.min(...b.bottom)>2000)!;
    head.cap=head.cap!.map(p=>({...p,x:p.x+5}));
  },/Opening body mismatch/);
});

test("floor, ceiling and inferred roof datums are checked even when the surfaces remain apart",()=>{
  for(const kind of ["floor","ceiling","roof"] as const){
    for(const input of [base,tilted]) detects(input,f=>{
      const delta=kind==="roof" ? 10 : -10;
      if(f.storeys){
        const body=f.storeys.bodies.find(b=>b.of==="slab" && b.kind===kind)!;
        body.bottom=body.bottom.map(h=>h+delta);
        body.top=body.top.map(h=>h+delta);
      } else {
        const slab=f.slabs.find(s=>s.kind===kind)!;
        slab.z0+=delta;
        slab.z1+=delta;
      }
    },new RegExp("Slab .*"+kind));
  }
});

test("the local floor and ceiling profile constrain every vertex of the finish",()=>{
  const input=base.replace("boundary",`  area X1..X2 Y1..Y2 name:low floor-z:L1-250
  ceiling X1,L1+2500 X3,L1+2900
boundary`);
  for(const source of [input,input.replace("  window","  top R\n  window")]){
    assert.deepEqual(inspect(source),[]);
    detects(source,f=>{
      if(f.storeys) {
        const b=f.storeys.bodies.find(b=>b.of==="slab" && b.kind==="ceiling")!;
        b.bottom=b.bottom.map((h,i)=>i ? h : h-20);
      } else {
        const b=f.slabs.find(s=>s.kind==="ceiling")!;
        b.bottom=b.bottom!.map((h,i)=>i ? h : h-20);
      }
    },/Slab .*ceiling/);
    detects(source,f=>{
      if(f.storeys) {
        const b=f.storeys.bodies.find(b=>b.of==="slab" && b.kind==="floor" && b.top[0]===250)!;
        b.top=b.top.map(h=>h+20);
      } else f.slabs.find(s=>s.kind==="floor" && s.z1===250)!.z1+=20;
    },/Slab .*floor/);
  }
});

test("an explicit roof must retain both the declared faces and each fitted body",()=>{
  for(const input of [base+roof,tilted+roof]){
    assert.deepEqual(inspect(input),[]);
    detects(input,f=>{delete f.roofs;},/Missing roof \/r/);
    detects(input,f=>{f.roofs![0]!.faces[0]!.vertices[0]!.z+=10;},/Roof face mismatch/);
  }
  detects(tilted+roof,f=>{
    const b=f.storeys!.bodies.find(b=>b.of==="roof")!;
    b.bottom=b.bottom.map(h=>h-10);
  },/Roof body mismatch/);
});

test("joined frames, void, curved openings and multiple roofs pass together",()=>{
  assert.deepEqual(inspect(readFileSync("examples/joined-library/main.muro","utf8")),[]);
});

test("scene solids preserve count, vertex arrays, role and eligibility for straight extrusion",()=>{
  const model=parse(tilted), f=deriveBase(model);
  for(const change of ["duplicate","plate","cap","heights","role","extrusion"]){
    const scene=structuredClone(sceneOf(f)), a:Audit={errors:[],warnings:[],checks:{}};
    const o=scene.nodes.find(n=>n.of==="opening" && n.solid?.cap)!;
    if(change==="duplicate")scene.nodes.push(o);
    if(change==="plate")scene.nodes.push({...o,role:"plate"});
    if(change==="extrusion"){
      assert.equal(o.solid!.level,false);
      o.solid!.level=true;
    }
    if(change==="cap")o.solid!.cap!.pop();
    if(change==="heights")o.solid!.top.push(1);
    if(change==="role")o.role="volume";
    auditGeometry(model,f,a,scene);
    assert.match(a.errors.join("\n"),change==="duplicate" || change==="plate" ? /Scene body count mismatch/ : /Scene mismatch/);
  }
});

test("fitted ceiling coverage includes each local panel and excludes intermediate wall stations",()=>{
  const source=tilted.replace("boundary","  area X1..X2 Y1..Y2 name:drop ceiling-z:L1+2400\nboundary")
    .replace("  line X1,Y1+200","  line X1,Y1+130 X3,Y1+130 z:L1+1600\n  line X1,Y1+200");
  assert.deepEqual(inspect(source),[]);
  detects(source,f=>{
    const bodies=f.storeys!.bodies;
    assert.ok(bodies.filter(b=>b.of==="slab" && b.kind==="ceiling").length>1);
    bodies.splice(bodies.findIndex(b=>b.of==="slab" && b.kind==="ceiling"),1);
  },/Ceiling coverage mismatch/);
  detects(base,f=>{f.spaces[0]!.z1!+=10;},/Room height mismatch/);
});

test("moving an air cell between unchanged finish surfaces is detectable away from the plan cut",()=>{
  detects(tilted,f=>{
    const air=f.storeys!.bodies.find(b=>b.of==="space")!;
    air.bottom=air.bottom.map(z=>z+10);
  },/Room floor mismatch/);
  detects(tilted,f=>{
    const air=f.storeys!.bodies.find(b=>b.of==="space")!;
    air.top=air.top.map(z=>z-10);
  },/Room ceiling mismatch/);
});

test("a semi-outdoor room slope keeps its slab datum while a local ramp keeps its thickness",()=>{
  const deck=`muro 2.0.0
grid X 0 3000 6000
grid Y 0 4000
level L1 0 h:2800 slab:150
level R 4000 slab:150
space /L1/deck terrace X1..X3 Y1..Y2
  floor X1,L1 X3,L1+150
space /out outside:1
boundary /L1/deck /out edge:S type:open
boundary /L1/deck /out edge:N
boundary /L1/deck /out edge:E
boundary /L1/deck /out edge:W
`;
  const ramp=deck.replace('floor X1,L1 X3,L1+150','area X1..X3 Y1..Y2 name:ramp floor-z:"X1,L1 X3,L1+150"')
    .replace("edge:W","edge:W\n  top R");
  for(const source of [deck,ramp]){
    assert.deepEqual(inspect(source),[]);
    detects(source,f=>{
      const floor=f.storeys!.bodies.find(b=>b.of==="slab" && b.kind==="floor")!;
      assert.equal(Math.max(...floor.bottom),source===deck ? -150 : 0);
      floor.bottom=floor.poly.map(p=>source===deck ? p.x/40-150 : -150);
    },/Slab elevation mismatch .*floor/);
  }
});
