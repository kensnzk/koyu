import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, writeFileSync, existsSync } from "node:fs";
import { parse } from "../dist/index.js";
import { componentSvgFiles, parseFile } from "../dist/parse-file.js";
import { svgPlan, svgSection, svgElevation } from "../dist/draw/index.js";
import { derive } from "../dist/form.js";
import { example } from "./documents.mjs";

// Keep a direct source for every image. The tutorial illustrates intermediate
// edits too, including the bedroom before its door is added.
const lessons = {
  "01-one-room": ["muro-warn",0], "02-two-rooms": ["muro-warn",1], "03-door": ["muro-warn",2],
  "04-exterior": ["muro",0], "05-L2-sealed": ["muro",1], "05-L2": ["muro",2],
  "06-L1": ["muro",3], "06-L2": ["muro",3],
};
const cache = new Map();
function input(name) {
  if (name.startsWith("start-index-")) return parse(example("index","muro",Number(name.includes("two"))));
  if (name.startsWith("start-")) return parse(example("start/index",...lessons[name.slice(6)]));
  const base = name.replace(/-(?:[BL]\d+|section-.+|elevation-.+)$/,"");
  const file = base === "component-assets" ? "assets/plan/catalog.muro" : ["test/fixtures/" + base + ".muro","examples/" + base + "/main.muro","examples/" + base + ".muro"].find(existsSync);
  assert.ok(file, "Missing source for " + name);
  if (!cache.has(file)) cache.set(file, parseFile(file));
  return cache.get(file);
}
const differences = [];
for (const file of readdirSync("docs/img").filter(f => f.endsWith(".svg"))) {
  const path = "docs/img/" + file, name = file.slice(0,-4), model = input(name);
  if (name === "two-rooms") {
    const form = derive(model);
    assert.deepEqual(form.boundaries[0].segment, {x1:3600,y1:0,x2:3600,y2:4500,horizontal:false,edgeOfA:"E"});
    const { cx, cy, w, z0, z1 } = form.openings[0];
    assert.deepEqual([cx,cy,w,z0,z1],[3600,2250,780,0,2000]);
  }
  if (name === "stair-arrows-L1") {
    assert.deepEqual(derive(model).runs.map(r => [r.level,r.upper,r.rise,r.width,r.length]),
      [["L1","L2",3000,3000,5400],["L2","L3",3000,3000,5400]]);
  }
  if (name === "component-assets") {
    assert.equal(derive(model).components.length,model.assets.size);
  }
  const level = /-([BL]\d+)(?:-sealed)?$/.exec(name)?.[1] ?? "L1";
  const svg = name === "opening-operation-storage" ?
    execFileSync(process.execPath, ["--import", "tsx", "scripts/render-opening-operation-preview.ts",
      "test/fixtures/opening-operation-storage.muro", level, "-"], { encoding: "utf8" }) :
    name === "house-elevation-S" ? svgElevation(model,{face:"S"}) :
    name === "house-section-X2+900" ? svgSection(model,{axis:"X", at:4540, atRef:"X2+900"}) :
    svgPlan(model,{level, componentSvgs:componentSvgFiles(model,level)});
  const prior = readFileSync(path, "utf8");
  assert.doesNotMatch(svg,/NaN|Infinity/,path);
  if (svg !== prior) {
    differences.push(path);
    console.log(file, prior.length, svg.length, prior.trim()===svg.trim()?"spacing":svg.slice(40,72));
    if (process.argv.includes("--write")) writeFileSync(path,svg);
  }
}
if (!process.argv.includes("--write")) assert.deepEqual(differences,[],"Regenerate and inspect the listed figures");
