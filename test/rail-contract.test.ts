import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";
import { loadDrawingSet, renderDrawings } from "../src/drawing-file.js";

test("S30 a longitudinal stair cut labels the handrail only on its installed side", () => {
  const base = resolve("conformance/cases/stair-path");
  const source = resolve(base, "main.muro");
  const entry = resolve(base, "rail.muro");
  const building = readFileSync(source, "utf8").replace("rail:900", "rail:900 side:right");
  const sheets = `drawing 1.0.0
source ./main.muro
frame S 320,260
  viewport 5,5 310,250
drawing R S Right
  stair /L1/s 1/25 view:longitudinal flight:G side:right
drawing L S Left
  stair /L1/s 1/25 view:longitudinal flight:G side:left
`;
  const pages = renderDrawings(loadDrawingSet(entry, file =>
    file === entry ? sheets : file === source ? building : undefined));
  const labels = (id: string) => [...pages.get(id)!.matchAll(/>HANDRAIL\s+H (\d+)</g)].map(m => Number(m[1]));
  assert.deepEqual(labels("R"), [900]);
  assert.deepEqual(labels("L"), [], "The left cut has no handrail.");
});
