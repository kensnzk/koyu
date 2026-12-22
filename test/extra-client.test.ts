import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "node:test";
import { deriveBase } from "../src/core/derive.js";
import { parse } from "../src/core/parse.js";
import { detailSheet } from "../src/draw/detail.js";

test("K62 MCP initialization directs clients to registered building and drawing tools", () => {
  const input = ["initialize", "tools/list"].map((method, id) =>
    JSON.stringify({ jsonrpc: "2.0", id, method, params: {} })).join("\n") + "\n";
  const replies = execFileSync(process.execPath, ["--import", "tsx", "src/mcp.ts"],
    { input, encoding: "utf8" }).trim().split("\n").map(line => JSON.parse(line));
  assert.deepEqual(replies.map(r => r.id), [0, 1]);
  const guide: string = replies[0].result.instructions;
  const tools: {name:string; inputSchema:{required:string[]}}[] = replies[1].result.tools;
  const required = new Map(tools.map(t => [t.name, t.inputSchema.required]));
  for (const name of ["model_summary", "geometry", "details", "drawings", "sheet",
    "layers", "write_layer", "check", "validate", "diff"]) {
    assert.ok(guide.split(/\W+/).includes(name), name);
    assert.ok(required.get(name)?.includes("file"), name);
  }
  assert.ok(required.get("geometry")!.includes("kind"));
  assert.ok(required.get("sheet")!.includes("id"));
  assert.match(guide, /\blayers\b[^.]*\bbefore\b[^.]*\bwrite_layer\b/);
  assert.match(guide, /\bcheck\b[^,.]*\bconsistency\b/);
  assert.match(guide, /\bvalidate\b[^,.]*\bassessment\b/);
});

test("K63 both cubic controls determine the extent of the printed section detail", () => {
  function section(x: number, y: number) {
    const model = parse(`muro 2.0.0
grid X 0 5000
grid Y 0 3500
level L1 120 h:3000 slab:200
space /L1/a room X1..X2 Y1..Y2
space /out outside:1
detail Bow
  section point F 0,2600
  section line arch steel F cubic ${x},2400 420,${y} 120,2660
  bind ceiling height:F.y
boundary /L1/a /out`);
    return detailSheet(deriveBase(model), {name:"Bow", view:"section", scale:1});
  }
  // Origin at the controls' top left, with Y reversed in SVG.
  const original = section(-180, 2900);
  assert.match(original.svg, /data-ref="arch"[^>]* d="M180 300 C0 500 600 0 300 240"/);
  const wider = section(-280, 2900);
  const taller = section(-180, 3100);
  assert.deepEqual([wider.width - original.width, wider.height - original.height], [100, 0]);
  assert.deepEqual([taller.width - original.width, taller.height - original.height], [0, 200]);
  assert.match(wider.svg, /data-ref="arch"[^>]* d="M280 300 C0 500 700 0 400 240"/);
  assert.match(taller.svg, /data-ref="arch"[^>]* d="M180 500 C0 700 600 0 300 440"/);
});
