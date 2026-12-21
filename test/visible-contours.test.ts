import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { contours } from "../src/core/contours.js";
import { parse } from "../src/core/parse.js";
import { signedArea } from "../src/core/poly.js";
import type { SectionEntity } from "../src/core/section.js";
import { svgElevation } from "../src/draw/section.js";
import { visibleFaces } from "../src/draw/visible.js";

function rect(u: number, z: number, w = 1, h = 1): SectionEntity {
  return { of: "boundary", class: "beyond", depth: 0, ref: "wall",
    polygon: [{u,z}, {u:u+w,z}, {u:u+w,z:z+h}, {u,z:z+h}] };
}

test("partial seams, point contacts and detached panels give the same rings before and after projection", () => {
  const panels = [rect(0,0,1,2), rect(1,0), rect(2,1), rect(3+1/1024,1)];
  panels[1]!.polygon.reverse();
  const pieces = panels.map(e => e.polygon.map(({u,z}) => ({x:u,y:z})));
  const areas = contours(pieces)!.map(signedArea).sort();
  assert.deepEqual(areas, [1,1,3]);
  for (const input of [panels, panels.slice().reverse()]) {
    const faces = visibleFaces(input, new Set());
    assert.equal(faces.length, 1);
    assert.deepEqual(faces[0]![1].map(signedArea).sort(), areas);
  }
});

test("a hole touching the outside at one point stays a separate contour", () => {
  const panels = [rect(0,0,3,1), rect(0,1,1,2), rect(2,1), rect(1,2)];
  const pieces = panels.map(e => e.polygon.map(({u,z}) => ({x:u,y:z})));
  for (const loops of [contours(pieces)!, visibleFaces(panels,new Set())[0]![1]]) {
    assert.deepEqual(loops.map(signedArea).sort(), [-1,8]);
    for (const loop of loops) assert.equal(new Set(loop.map(p => [p.x,p.y].join())).size,loop.length);
  }
});

test("a line between faces retains its paint order, shared seams and opening occlusion", () => {
  const line: SectionEntity = { of:"roof", class:"beyond", ref:"line", depth:1, polygon:[{u:0,z:1},{u:6,z:1}] };
  const opening = { ...rect(0,0,6,2), of:"opening", depth:2, ref:"window" } as const;
  const faces = visibleFaces([opening,line,rect(0,0,1,2),rect(1,0,1,2)], new Set(["window"]));
  assert.deepEqual(faces.map(([e]) => e.ref), ["window","line","wall"]);
  assert.deepEqual(faces[0]![1].map(signedArea), [8]);
  assert.deepEqual(faces[2]![1].map(signedArea), [4]);
  assert.deepEqual(faces[1]![0].polygon,line.polygon);
});

test("separate solids of a stair keep their tread edges", () => {
  const steps = [rect(0,0), rect(1,0,1,2)].map(e => ({...e,of:"run",kind:"stair"} as const));
  const faces = visibleFaces(steps, new Set());
  assert.deepEqual(faces.flatMap(([,loops]) => loops.map(signedArea)).sort(), [1,2]);
});

test("a roof retains the ridge between two written faces and hides sampled eave seams", () => {
  const source = readFileSync("conformance/cases/paths/main.muro","utf8") + `roof /r level:L2 t:200
  face X1-500,Y1-1200,R X1+3000,Y1-1200,R+1500 X1+3000,Y2+500,R+1500 X1-500,Y2+500,R
  face X1+3000,Y1-1200,R+1500 X2+500,Y1-1200,R X2+500,Y2+500,R X1+3000,Y2+500,R+1500
`;
  for (const trim of ["", "  trim S /front -400\n"]) {
    const svg = svgElevation(parse(source+trim), {face:"S"});
    const faces = svg.match(/<path data-of="roof" data-ref="\/r"[^>]*>/g)!;
    assert.equal(faces.length,2);
    for (const face of faces) {
      assert.equal(face.match(/M /g)?.length,1);
      assert.equal(face.match(/L /g)?.length,3);
    }
  }
});

test("a reduced SVG keeps distinct projected points on the curved facade", () => {
  const model = parse(readFileSync("conformance/cases/surfaces/main.muro","utf8"));
  const svg = svgElevation(model, {face:"E", scale:0.005});
  const faces = svg.matchAll(/<path data-of="(?:boundary|opening|slab|roof)"[^>]*\bd="([^"]+)"/g);
  let count = 0;
  for (const [, d] of faces) {
    for (const ring of d!.split("Z").filter(s => s.trim())) {
      const coordinates = ring.trim().split(/[ML] /).filter(Boolean).map(p => p.trim());
      assert.equal(new Set(coordinates).size,coordinates.length);
      count++;
    }
  }
  assert.ok(count > 0);
});

test("duplicate panels never leave a partition open when a neighbouring face shares an edge", () => {
  const panels = [rect(0,0),rect(0,0),rect(1,0)];
  const pieces = panels.map(e => e.polygon.map(({u,z}) => ({x:u,y:z})));
  const regions = contours(pieces)!;
  assert.ok(regions.every(r => r.length >= 3));
  const projected = visibleFaces(panels, new Set());
  assert.deepEqual(projected[0]![1].map(signedArea), [2]);
});

test("all nonempty 4 by 3 cell selections conserve area and give the same signed rings", () => {
  const cells = Array.from({length:12}, (_,i) => rect(i%4, Math.floor(i/4)));
  for (let mask = 1; mask < 1 << cells.length; mask++) {
    const panels = cells.filter((_,i) => mask & (1 << i));
    const pieces = panels.map(e => e.polygon.map(({u,z}) => ({x:u,y:z})));
    const rings = contours(pieces) ?? pieces;
    const projected = visibleFaces(panels, new Set())[0]![1];
    assert.equal(rings.reduce((sum,r) => sum + signedArea(r),0), panels.length);
    assert.deepEqual(projected.map(signedArea).sort(), rings.map(signedArea).sort());
  }
});

test("an opening front keeps its four edges without internal sampling points", () => {
  const model = parse(readFileSync("conformance/cases/opening-elevation/main.muro","utf8"));
  const frame = svgElevation(model,{face:"S"}).match(/<path data-of="line" data-ref="frame"[^>]*>/)?.[0];
  assert.equal(frame?.match(/L /g)?.length, 4);
});
