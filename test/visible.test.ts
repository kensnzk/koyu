import assert from "node:assert/strict";
import { test } from "node:test";
import type { SectionEntity } from "../src/core/section.js";
import { signedArea } from "../src/core/poly.js";
import { sectionLabel } from "../src/draw/section-labels.js";
import { visibleFaces } from "../src/draw/visible.js";
import { svgElevation, svgSection } from "../src/draw/section.js";
import { parseFile } from "../src/parse-file.js";

function face(ref: string, ...pairs: [number,number][]): SectionEntity {
  return { of:"roof", class:"beyond", depth:1, ref, polygon:pairs.map(([u,z])=>({u,z})) };
}

test("a triangulated projection keeps the perimeter and the hole behind a nearer panel", () => {
  const parts = [
    face("A",[0,0],[4,0],[4,4]),face("A",[0,0],[4,4],[0,4]),
    face("B",[1,1],[3,1],[3,3],[1,3]),
  ];
  const result = visibleFaces(parts,new Set());
  const a = result.find(([e]) => e.ref==="A")![1];
  assert.deepEqual(a.map(p => signedArea(p)).sort((x,y)=>x-y),[-4,16]);
  assert.equal(result.find(([e]) => e.ref==="B")![1].length,1);
  const joined = visibleFaces(parts.slice(0,2),new Set());
  assert.equal(joined[0]![1][0]!.length,4);
});

test("crossing slopes split at the intersection and entirely hidden faces disappear", () => {
  const pieces = visibleFaces([
    face("hidden",[0,0],[1,0],[0,1]),
    face("left",[0,0],[4,0],[0,4]),face("right",[0,0],[4,0],[4,4])
  ],new Set());
  assert.deepEqual(pieces.map(([e,rings])=>[e.ref,signedArea(rings[0]!)]),[["right",8],["left",4]]);
});

test("a selected front follows the visible opening in a facade and behind a section cut", () => {
  const model = parseFile("conformance/cases/opening-elevation/main.muro");
  const front = /data-front="Front" clip-path=/;
  assert.match(svgElevation(model,{face:"S"}),front);
  assert.doesNotMatch(svgElevation(model,{face:"N"}),front);
  assert.doesNotMatch(svgElevation(model,{face:"S",openingDetails:false}),front);
  assert.match(svgSection(model,{axis:"Y",at:2100,look:"S"}),front);
});

test("section captions join narrow cuts, avoid windows and never bridge separate strips", () => {
  const pieces = Array.from({length:20},(_,i) => {
    const x = 10*i;
    return face("A",[x,0],[x+10,0],[x+10,80],[x,80]);
  });
  assert.equal(sectionLabel(pieces,"Room",1,[])!.u,100);
  const moved = sectionLabel(pieces,"Room",1,[{x:60,y:0,width:80,height:80}])!;
  assert.ok(moved.u<40 || moved.u>160);
  const slope = face("A",[0,0],[200,0],[200,70],[0,80]);
  assert.equal(sectionLabel([slope],"Room",1,[])!.height,undefined);
  assert.equal(sectionLabel([pieces[0]!,pieces[19]!],"Room",1,[]),undefined);
});

test("an omitted ceiling has no ceiling height caption", () => {
  const source = parseFile("conformance/cases/opening-elevation/main.muro");
  const cut = {axis:"X",at:2500,look:"W",language:"ja"} as const;
  assert.match(svgSection(source,cut),/>CH=\d+<\/text>/);
  source.spaces.get("/L1/a")!.attrs.ceiling = 0;
  assert.doesNotMatch(svgSection(source,cut),/>CH=\d+<\/text>/);
});

test("nearer panels and reversed strokes clip only covered intervals of an edge-on face",()=>{
  const parts=[face("lower",[0,0],[10,10]),face("higher",[8,8],[6,6]),
    face("panel",[1,0],[3,0],[3,4],[1,4])];
  const runs=visibleFaces(parts,new Set()).find(([e])=>e.ref==="lower")![1];
  assert.deepEqual(runs.map(l=>l.map(p=>Math.round(p.x))),[[0,1],[3,6],[8,10]]);
});
