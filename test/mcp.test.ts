import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createInterface } from "node:readline";
import type { Client } from "@modelcontextprotocol/client";
import { connectMcp, toolText } from "./helpers/mcp.js";
import { statSync, readdirSync, cpSync, existsSync, mkdtempSync, realpathSync, readFileSync, rmSync, writeFileSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { checkDrawings, renderDrawings, diffDrawings } from "../src/drawing-file.js";
import { DRAWING_STYLES, sheetPalette } from "../src/draw/sheet.js";

const root = fileURLToPath(new URL("..", import.meta.url));

// The SDK client supplies valid envelopes and strips wire-only response fields.
test("MCP wire framing, version negotiation and request errors", { timeout: 30_000 }, async t => {
  const args = ["--import", "tsx", "src/mcp.ts"];
  const child = spawn(process.execPath, args, { stdio: ["pipe", "pipe", "inherit"] });
  t.after(() => { child.kill(); });
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  const send = async (id: number, method: string, params: Record<string, unknown>) => {
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
    const reply = JSON.parse((await lines.next()).value);
    assert.equal(reply.id, id);
    return reply;
  };
  const clientInfo = { name: "koyu-test", version: "1" };
  const revision = "2026-07-28";
  const _meta = {
    "io.modelcontextprotocol/protocolVersion": revision,
    "io.modelcontextprotocol/clientInfo": clientInfo,
    "io.modelcontextprotocol/clientCapabilities": {},
  };
  const future = { ..._meta, "io.modelcontextprotocol/protocolVersion": "2099-01-01" };
  child.stdin.write("{bad\n");
  const rejected = await send(0, "tools/list", { _meta: future });
  assert.equal(rejected.error.code, -32022);
  assert.ok(rejected.error.data.supported.includes(revision));
  const discovery = (await send(1, "server/discover", { _meta })).result;
  assert.ok(discovery.supportedVersions.includes(revision));
  assert.equal(discovery._meta["io.modelcontextprotocol/serverInfo"].name, "koyu");
  assert.equal((await send(2, "tools/list", { _meta })).result.resultType, "complete");
  const invalid = await send(3, "tools/call", { _meta: future, name: "check", arguments: {} });
  assert.equal(invalid.error.code, -32022);
  assert.equal((await send(4, "tools/list", {})).error.code, -32602);
  assert.equal((await send(5, "tools/call", { _meta })).error.code, -32602);
  assert.equal((await send(6, "tools/call", { _meta, name: "unknown" })).error.code, -32602);
  const failure = (await send(7, "tools/call", { _meta, name: "check", arguments: {} })).result;
  assert.equal(failure.resultType, "complete");
  assert.equal(failure.isError, true);
  assert.match(failure.content[0].text, /file/);
  child.stdin.end(JSON.stringify({ jsonrpc: "2.0", id: 8, method: "tools/list", params: { _meta } }));
  assert.equal((await lines.next()).done, true);

  const init = spawnSync(process.execPath, args, {
    encoding: "utf8", input: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize",
      params: { protocolVersion: "2099-01-01", clientInfo, capabilities: {} } }) + "\n",
  });
  assert.equal(init.status, 0, init.stderr);
  assert.equal(JSON.parse(init.stdout).result.protocolVersion, "2025-11-25");
});

test("documentation tools read only installed sections and distinguish misses from errors", async t => {
  const client = await connectMcp(t);
  const { tools } = await client.listTools();
  const dir = mkdtempSync(join(tmpdir(), "koyu-docs-"));
  t.after(() => { rmSync(dir, { recursive: true, force: true }); });
  const file = join(dir, "main.muro");
  const original = "# private-file-marker\n";
  writeFileSync(file, original);
  function status(data: unknown) {
    assert.ok(data && typeof data === "object" && "status" in data);
    return data.status;
  }
  for (const name of ["search_documentation", "get_documentation"]) {
    const spec = tools.find(tool => tool.name === name)!;
    assert.equal(spec.annotations?.readOnlyHint, true);
    assert.equal(spec.annotations?.openWorldHint, false);
    assert.ok(!Object.hasOwn(spec.inputSchema.properties!, "file"));
    const args = name === "search_documentation" ? { query: "grid" } : { id: "/reference/muro/grid/" };
    const call = (extra: Record<string, unknown>) => client.callTool({ name, arguments: { ...args, ...extra } });
    for (const bad of [{ file }, { version: "" }, name === "search_documentation"
      ? { area: "other" } : { exampleType: "other" }, name === "search_documentation" ? { query: " " } : { id: " " }])
      assert.equal((await call(bad)).isError, true);
    const missing = await call({ version: "missing" });
    assert.equal(missing.isError, true);
    assert.equal(status(missing.structuredContent), "version_unavailable");
    const result = await call({});
    assert.match(toolText(result), /grid/i);
    const json = result.content[1];
    assert.ok(json?.type === "text");
    assert.deepEqual(JSON.parse(json.text), result.structuredContent);
  }
  const badId = await client.callTool({ name: "get_documentation", arguments: { id: file } });
  assert.equal(badId.isError, true);
  assert.equal(status(badId.structuredContent), "section_unavailable");
  assert.doesNotMatch(JSON.stringify(badId), /private-file-marker/);
  const miss = await client.callTool({ name: "search_documentation", arguments: { query: "nonexistent_xyz" } });
  assert.ok(!miss.isError);
  assert.equal(status(miss.structuredContent), "no_results");
  assert.equal(readFileSync(file, "utf8"), original);
});

async function callText(client: Client, name: string, args: Record<string, unknown>) {
  const result = await client.callTool({ name, arguments: args });
  return { text: toolText(result), isError: result.isError };
}

async function writeReport(client: Client, args: Record<string, unknown>) {
  const { text, isError } = await callText(client, "write_layer", args);
  const report = JSON.parse(text);
  assert.equal(isError, report.written === false ? true : undefined, text);
  return report;
}

test("the MCP reference lists each advertised argument with its required status", async () => {
  const client = await connectMcp();
  try {
    const { tools } = await client.listTools() as {
      tools: { name: string; inputSchema: { properties: Record<string, unknown>; required?: string[] } }[];
    };
    const expected = tools.map(({ name, inputSchema }) => {
      const args = Object.keys(inputSchema.properties).map(key =>
        inputSchema.required?.includes(key) ? key : key + "?");
      return [name, ...args.sort()].join(" ");
    });
    const index = readFileSync(join(root, "docs/reference/mcp/index.md"), "utf8");
    const table = index.split("## Tools\n")[1]!.split("\n## ")[0]!;
    const actual = [...table.matchAll(/^\| \[\x60(\w+)\x60\]\([^)]+\) \| ([^|]+) \|/gm)]
      .map(([, name, cell]) => {
        const args = cell!.split(/,\s*/).map(token => {
          assert.match(token, /^\x60\w+\x60\??$/, name);
          return token.replaceAll("`", "");
        });
        return [name, ...args.sort()].join(" ");
      });
    assert.deepEqual(actual.sort(), expected.sort());
  } finally {
    await client.close();
  }
});

test("write_layer uses the candidate header and preserves the whole tree on rejection", async t => {
  const client = await connectMcp(t);
  const dir = realpathSync(mkdtempSync(join(tmpdir(),"koyu-staging-")));
  t.after(() => { rmSync(dir, { recursive:true, force:true }); });
  const file = join(dir,"main.muro");
  const original = readFileSync("examples/two-rooms.muro");
  const snapshot = () => readdirSync(dir).sort().map(f => [f, readFileSync(join(dir,f))]);
  const table = readFileSync("docs/reference/mcp/tools-write.md","utf8");
  const rows = [...table.matchAll(/^\| [^|]+ \| (Saved|Rejected) \| (Saved|Rejected) \| (Saved|Rejected) \|$/gm)];
  assert.equal(rows.length, 3);
  const save = (content:string, allowErrors?:boolean, layer="main.muro") =>
    writeReport(client, { file, layer, content, allowErrors });
  for (const header of ["", "koyu 1.1", "muro 1.9", "muro 2.0", "muro 2.0.0", "muro 2.1.0"]) {
    const content = original.toString().replace("muro 2.1.0",header) + "\nboundary /L1/a /L1/missing\n";
    const legacy = !header.startsWith("muro 2");
    for (const [i,option] of [undefined,true,false].entries()) {
      writeFileSync(file, original);
      const expected = option ?? legacy;
      assert.equal(rows[!header ? 0 : legacy ? 1 : 2]![i+1], expected ? "Saved" : "Rejected");
      const reply = await save(content,option);
      assert.equal(reply.ok,false);
      assert.match(reply.errors.join("\n"), /undefined space/);
      assert.equal(reply.written,expected ? file : false);
      if (!expected) assert.equal(reply.target,file);
      assert.deepEqual(snapshot(), [["main.muro",expected ? Buffer.from(content) : original]]);
    }
  }
  writeFileSync(join(dir,"unused.muro"),original);
  for (const [layer,content] of [["main.muro","muro 2.1.0\ninvalid-word"],["unused.muro",original+"# edit"]] as const) {
    const before = snapshot();
    const reply = await save(content,true,layer);
    assert.deepEqual([reply.ok,reply.written],[false,false]);
    assert.ok(reply.parseError);
    assert.deepEqual(snapshot(),before);
  }
});

test("the advertised argument domains and representative defaults agree with the protocol", async t => {
  const client = await connectMcp(t);
  const protocol = readFileSync("docs/reference/mcp/protocol.md","utf8");
  type Field = { type?:string; enum?:string[]; oneOf?:Field[]; items?:Field; minimum?:number;
    minItems?:number; exclusiveMinimum?:number; properties?:Record<string,Field>; required?:string[]; additionalProperties?:boolean };
  function domain(f:Field):string {
    if (f.oneOf) return f.oneOf.map(domain).join(" or ");
    if (f.enum) return f.enum.join("/");
    if (f.items) return domain(f.items) + "[]" + (f.minItems ? " min " + f.minItems : "");
    if (f.properties) {
      assert.equal(f.additionalProperties,false);
      assert.deepEqual(f.required,Object.keys(f.properties));
      return Object.entries(f.properties).map(([k,v])=>k+" "+domain(v)).join(", ");
    }
    return f.type + (f.minimum!==undefined ? " >= " + f.minimum : f.exclusiveMinimum!==undefined ? " > " + f.exclusiveMinimum : "");
  }
  const { tools } = await client.listTools();
  const expected = new Map<string,string>();
  const domains = protocol.split("### MCP argument types")[1]!.split("## tools/call")[0]!;
  for (const [,keys,value] of domains.matchAll(/^\| `([a-zA-Z, ]+)` \| `([^`]+)` \|$/gm))
    for (const key of keys!.split(", ")) expected.set(key,value!);
  const seen = new Set<string>();
  for (const {name,inputSchema:s} of tools) {
    assert.equal(s.additionalProperties,false);
    assert.ok(s.properties);
    for (const [key,field] of Object.entries(s.properties)) {
      seen.add(key);
      assert.equal(domain(field as Field),expected.get(key),name+"."+key);
    }
  }
  assert.deepEqual(new Set(expected.keys()),seen);
  const file = "examples/two-rooms.muro";
  assert.equal(JSON.parse((await callText(client, "new_uids",{file})).text).uids.length,1);
  for (const [name,args] of [["new_uids",{count:0}],["new_uids",{count:1001}],["geometry",{kind:"bad"}],
    ["plan_svg",{language:"fr"}],["plan_svg",{openingDetails:[]}],["plan_svg",{scale:0}],
    ["validate",{profile:"unknown",asOf:"2026-08-03"}],["check",{extra:true}]] as const) {
    assert.equal((await callText(client, name,{file,...args})).isError,true,name);
  }
});

test("documented MCP check and assessment results match the accompanying buildings", async t => {
  const client = await connectMcp(t);
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "koyu-mcp-reference-")));
  t.after(() => {
    rmSync(dir, { recursive: true, force: true });
  });
  const page = readFileSync(join(root, "docs/reference/mcp/tools-verify.md"), "utf8");
  const cases = [...page.matchAll(/^```(muro-(?:warn|bad|fail|caution))\n([\s\S]*?)\n```/gm)];
  assert.deepEqual(cases.map(m => m[1]), ["muro-warn", "muro-bad", "muro-fail", "muro-caution"]);
  for (const [i, match] of cases.entries()) {
    const [, tag, source] = match;
    const file = join(dir, tag + ".muro");
    writeFileSync(file, source!);
    const section = page.slice(match.index, cases[i + 1]?.index);
    const outputs = [...section.matchAll(/^```json\n([\s\S]*?)\n```/gm)].map(m => JSON.parse(m[1]!));
    if (tag !== "muro-caution") {
      const result = await callText(client, "check", { file });
      assert.deepEqual(JSON.parse(result.text.replaceAll(dir, "<abs>")), outputs.shift(), tag);
    }
    if (tag === "muro-fail" || tag === "muro-caution") {
      const result = await callText(client, "validate", {
        file, profile: "koyu.profile.schematic-screen", asOf: "2026-08-03",
      });
      const { summary, findings } = JSON.parse(result.text);
      const excerpt = findings.map(({rule, level, outcome}: {
        rule: unknown; level: string; outcome: { message: string };
      }) => ({ rule, level, outcome: { message: outcome.message } }));
      assert.deepEqual({ summary, findings: excerpt }, outputs.shift(), tag);
    }
    assert.equal(outputs.length, 0, tag);
  }
});

test("the published agent loop preserves exterior warnings while connecting the rooms", async t => {
  const client = await connectMcp(t);
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "koyu-agent-loop-")));
  t.after(() => {
    rmSync(dir, { recursive: true, force: true });
  });
  const page = readFileSync(join(root, "docs/howto/agent-loop.md"), "utf8");
  const sources = [...page.matchAll(/^```muro-part\n([\s\S]*?)^```/gm)].map(m => m[1]!);
  const results = [...page.matchAll(/^```json\n([\s\S]*?)^```/gm)].map(m => JSON.parse(m[1]!));
  assert.equal(sources.length, 3);
  assert.equal(results.length, 6);
  const [summary, written, rejected, before, after, diagnostics] = results;
  const file = join(dir, "main.muro"), layer = join(dir, "L1.muro");
  writeFileSync(file, sources[0]!);
  writeFileSync(layer, sources[1]!);
  const call = async (tool: string, args = {}) => {
    const result = await callText(client, tool, { file, ...args });
    assert.ok(!result.isError, result.text);
    return JSON.parse(result.text.replaceAll(dir, "<dir>"));
  };
  const route = { from: "/L1/a", to: "/out" };
  assert.deepEqual(await call("model_summary"), summary);
  assert.deepEqual(await call("doors", route), before);
  const content = sources[2]!;
  assert.deepEqual(await call("write_layer", { layer, content }), written);
  const failure = await callText(client, "write_layer", { file, layer, content: content.replace("X1..X2", "X1..X9") });
  assert.equal(failure.isError, true);
  assert.deepEqual(JSON.parse(failure.text.replaceAll(dir, "<dir>")), rejected);
  assert.equal(readFileSync(layer, "utf8"), content);
  assert.deepEqual((await call("check")).diagnostics, diagnostics);
  assert.deepEqual(await call("doors", route), after);
});

test("MCP: the three sheet tools advertise, apply and validate drawingStyle", async () => {
  const c = await connectMcp();
  try {
    const list = await c.listTools();
    const { tools } = list as { tools: { name: string; inputSchema: { properties: Record<string, { enum?: string[] }> } }[] };
    for (const [name, args] of [
      ["plan_svg", { level: "L1" }], ["section_svg", { at: "Y1+100" }], ["elevation_svg", { face: "S" }],
    ] as const) {
      const tool = tools.find(t => t.name === name)!;
      assert.deepEqual(tool.inputSchema.properties.drawingStyle?.enum, DRAWING_STYLES);
      const input = { file: "examples/two-rooms.muro", ...args };
      const styled = await callText(c, name, { ...input, drawingStyle: "classic" });
      assert.ok(!styled.isError && styled.text.includes(`fill="${sheetPalette("classic").paper}"`), name);
      const invalid = await callText(c, name, { ...input, drawingStyle: "sepia" });
      assert.equal(invalid.isError, true);
      assert.match(invalid.text, /drawingStyle.*allowed values/);
    }
  } finally {
    await c.close();
  }
});

test("MCP: initialize → tools/list → questions about tower → the write_layer gatekeeper", { timeout: 120000 }, async () => {
  // towerを一時ディレクトリへコピー (write_layerで汚さないため)
  const dir = mkdtempSync(join(tmpdir(), "koyu-mcp-"));
  cpSync(join(root, "examples/tower"), dir, { recursive: true });
  const entry = join(dir, "main.muro");

  const c = await connectMcp();
  try {
    assert.equal(c.getServerVersion()?.name, "koyu");
    const instructions = c.getInstructions()!;
    assert.match(instructions, /gatekeeper/);
    assert.doesNotMatch(instructions, /[ぁ-んァ-ヶ]/, "no Japanese is left on the MCP surface");

    const list = await c.listTools();
    const tools = (list as { tools: Array<{ name: string }> }).tools.map((t) => t.name);
    for (const t of ["model_summary", "check", "layers", "write_layer", "doors", "light", "site"]) {
      assert.equal(tools.includes(t), true, `tool ${t}`);
    }

    // 要約と検査
    const sum = JSON.parse((await callText(c, "model_summary", { file: entry })).text);
    assert.equal(sum.spaces, 178);
    assert.equal(sum.layers.length, 9);
    // **The order is strength order, the same as `koyu layers` prints.** The tool's own description
    // says so, and the order decides whose opinion wins — sorting by path made the two surfaces
    // disagree about one question (ADR-0046 の帰結)
    // The layer key is the path as the filesystem sees it, which on macOS resolves /var → /private/var,
    // so compare the file rather than the spelling
    assert.match(String(sum.layers[0]), /\/main\.muro$/, "index 0 is the entry — the weakest layer");
    const sorted = [...sum.layers].sort();
    assert.notDeepEqual(sum.layers, sorted, "the example is one where strength order differs from path order");
    const chk = JSON.parse((await callText(c, "check", { file: entry })).text);
    assert.equal(chk.ok, true);

    // グラフの問い
    const route = JSON.parse((await callText(c, "doors", { file: entry, from: "/L9/A/ldk", to: "/out/road-s" })).text);
    assert.equal(route.doors, 4);

    // 門番: parse不能な編集は書き込まれず、原本は不変 (ADR-0013)
    const l11Path = join(dir, "L11.muro");
    const l11Before = readFileSync(l11Path, "utf8");
    const broken = await callText(c, "write_layer", {
      file: entry,
      layer: "L11.muro",
      content: "space /L11/PA unit X1..X99 Y1..Y2\n",
    });
    const br = JSON.parse(broken.text);
    assert.equal(br.ok, false);
    assert.equal(br.written, false);
    assert.equal(readFileSync(l11Path, "utf8"), l11Before);

    // 正しい編集に戻すと緑に戻る
    const orig = JSON.parse((await callText(c, "layers", { file: join(root, "examples/tower/main.muro") })).text) as Array<{
      file: string;
      source: string;
    }>;
    const l11 = orig.find((l) => l.file.endsWith("L11.muro"))!;
    const fixed = JSON.parse((await callText(c, "write_layer", { file: entry, layer: "L11.muro", content: l11.source })).text);
    assert.equal(fixed.ok, true);
    assert.equal(fixed.spaces, 178);

    // .muro以外への書き込みは拒否
    const deny = await callText(c, "write_layer", { file: entry, layer: "evil.sh", content: "x" });
    assert.equal(deny.isError, true);

    // entryディレクトリの外への書き込みは拒否 — 兄弟prefix (dir-esc) も文字列prefixでは通らない (ADR-0013)
    const esc1 = await callText(c, "write_layer", { file: entry, layer: "../escape.muro", content: "koyu 0.1\n" });
    assert.equal(esc1.isError, true);
    const esc2 = await callText(c, "write_layer", {
      file: entry,
      layer: `../${basename(dir)}-esc/x.muro`,
      content: "koyu 0.1\n",
    });
    assert.equal(esc2.isError, true);
    assert.equal(existsSync(`${dir}-esc`), false);
  } finally {
    await c.close();
  }
});

test("MCP: component placements and their SVG artwork reach the plan surface", async () => {
  const c = await connectMcp();
  try {
    const file = join(root, "assets/plan/catalog.muro");
    const summary = JSON.parse((await callText(c, "model_summary", { file })).text) as {
      componentPlacements?: Array<{ asset: string; area: string; level: string }>;
    };
    assert.ok(summary.componentPlacements && summary.componentPlacements.length > 0);
    assert.ok(summary.componentPlacements.some((component) => component.asset === "WC" && component.area === "wc"));
    assert.ok(summary.componentPlacements.every((component) => component.level === "L1"));

    const plan = await callText(c, "plan_svg", { file, level: "L1" });
    assert.equal(plan.isError, undefined);
    assert.match(plan.text, /class="component-asset"/);
    assert.match(plan.text, /data-asset="WC"/);
    assert.match(plan.text, /data:image\/svg\+xml/);
  } finally {
    await c.close();
  }
});

// The structural fact used to ride on the type word, and the `spaces` tool projected the
// type. With the type gone from an outside space, an agent enumerating spaces to total
// floor area or find what the envelope faces had **no signal at all** that /out is outside
// — it read `"type": "exterior"` before and nothing after. The projection now carries the
// declaration itself, so the fact stays observable through the surface agents actually use.
test("mcp: spaces says outside and void, now that the type no longer can", async () => {
  const c = await connectMcp();
  try {
    const spaces = JSON.parse((await callText(c, "spaces", { file: "examples/two-rooms.muro" })).text) as Array<
      Record<string, unknown>
    >;
    const out = spaces.find((s) => s.path === "/out")!;
    assert.ok(out, "the example declares an outside space");
    assert.equal(out.outside, true, "an agent can still tell this space is outside the building");
    assert.equal("type" in out, false, "and no type is fabricated to carry it");

    const room = spaces.find((s) => s.path === "/L1/a")!;
    assert.equal(room.type, "room", "a written label is still passed through");
    assert.equal("outside" in room, false, "the key appears only where the fact holds");
    assert.equal("void" in room, false);
  } finally {
    await c.close();
  }
});

// A schema is what a tool **advertises**, not what the server enforces. A raw `tools/call` carries
// whatever it likes, and a compass word that is not one of the four used to fall through the
// direction tests to a default — so an unsupported `look` came back as a plausible drawing of a
// plane nobody asked for. A wrong drawing that looks right is worse than an error.
test("mcp: a direction outside the four is refused, not drawn as something near it", async () => {
  const c = await connectMcp();
  try {

    const badLook = await callText(c, "section_svg", { file: "examples/two-rooms.muro", at: "Y1+2250", look: "SW" });
    assert.equal(badLook.isError, true, "SW is not a direction of view");
    assert.match(badLook.text, /look.*allowed values/);

    const badFace = await callText(c, "elevation_svg", { file: "examples/two-rooms.muro", face: "SW" });
    assert.equal(badFace.isError, true, "and it is not a face either");
    assert.match(badFace.text, /face.*allowed values/);

    // The four that are directions still draw.
    const good = await callText(c, "elevation_svg", { file: "examples/two-rooms.muro", face: "S" });
    assert.equal(good.isError, undefined);
    assert.match(good.text, /^<svg xmlns/);

    // And a reference that names no grid line is refused rather than answered.
    const badAt = await callText(c, "section_svg", { file: "examples/two-rooms.muro", at: "X9" });
    assert.equal(badAt.isError, true);
    assert.match(badAt.text, /^Undefined grid reference: X9 \(declared: /);
  } finally {
    await c.close();
  }
});

test("MCP: saved spatial mode survives summary, canonical output, plan and assessment", async () => {
  const c = await connectMcp();
  const dir = mkdtempSync(join(tmpdir(), "koyu-spatial-mcp-"));
  cpSync(join(root, "examples/spatial"), dir, { recursive: true });
  try {
    const file = join(dir, "main.muro");
    const summary = JSON.parse((await callText(c, "model_summary", { file })).text);
    assert.equal(summary.mode, "spatial");
    assert.equal(summary.boundaries, 0);
    assert.equal(JSON.parse((await callText(c, "check", { file })).text).ok, true);
    assert.equal(JSON.parse((await callText(c, "canonical_json", { file })).text).mode, "spatial");
    assert.match((await callText(c, "plan_svg", { file, level: "L1" })).text, /data-unresolved/);
    const report = JSON.parse((await callText(c, "validate", { file, profile: "koyu.profile.schematic-screen", asOf: "2026-10-14" })).text);
    assert.equal(report.summary.state, "incomplete");
    assert.equal(report.summary.rules.evaluated, 0);
    assert.equal((await callText(c, "doors", { file, from: "/L1/a", to: "/L1/b" })).isError, true);
    const before = JSON.parse((await callText(c, "canonical_json", { file })).text);
    const content = readFileSync(join(dir, "layout.muro"), "utf8") + "\nboundary /L1/a /L1/b type:open\n";
    assert.equal(JSON.parse((await callText(c, "write_layer", { file, layer: "layout.muro", content })).text).ok, true);
    const after = JSON.parse((await callText(c, "canonical_json", { file })).text);
    assert.equal(after.mode, "spatial");
    assert.deepEqual(after.spaces, before.spaces);
    assert.equal(after.boundaries.length, 1);
  } finally { await c.close(); rmSync(dir, { recursive: true, force: true }); }
});

test("MCP model_summary, spaces and site agree with the curved room integral", async () => {
  const c = await connectMcp();
  const file = "conformance/cases/paths/main.muro";
  try {
    const summary = JSON.parse((await callText(c, "model_summary", { file })).text);
    assert.equal(summary.totalFloorM2, 52.8);
    assert.equal(summary.floorsM2.L1.subtotalM2, 26.4);
    const rooms = JSON.parse((await callText(c, "spaces", { file })).text);
    assert.equal(rooms.find((s: {path: string}) => s.path === "/L1/a").areaM2, 26.4);
    const site = JSON.parse((await callText(c, "site", { file })).text);
    assert.equal(site.totalFloorM2, 52.8);
  } finally {
    await c.close();
  }
});

test("MCP returns multiple large replies before the client closes stdin", async t => {
  const client = await connectMcp(t);
  const file = "examples/joined-library/main.muro";
  const [model, report, section] = await Promise.all([
    client.callTool({ name: "canonical_json", arguments: { file } }),
    client.callTool({ name: "validate", arguments: { file, profile: "koyu.profile.schematic-screen", asOf: "2026-12-20" } }),
    client.callTool({ name: "section_svg", arguments: { file, at: "B1+3000" } }),
  ]);
  assert.ok(Buffer.byteLength(JSON.stringify([model, report, section])) > 65536);
  assert.ok(JSON.parse(toolText(model)).details.Leaf);
  assert.ok(JSON.parse(toolText(report)).summary);
  assert.match(toolText(section), /<\/svg>\s*$/);
});

function skillInput(skill: string, kind = "muro") {
  const text = readFileSync(join(root, "skills", skill, "SKILL.md"), "utf8");
  return text.split("```" + kind + "\n")[1]!.split("```")[0]!;
}

test("MCP preflights drawing imports, linked buildings and page fit before any replacement", async () => {
  const c = await connectMcp();
  const dir = mkdtempSync(join(tmpdir(), "koyu-mcp-sheets-"));
  const file = join(dir, "main.muro"), set = join(dir, "set.muro");
  const model = skillInput("koyu-draw"), drawing = skillInput("koyu-draw","text");
  const write = (file:string, layer:string, content:string, allowErrors?:boolean) =>
    writeReport(c, { file, layer, content, allowErrors });
  try {
    writeFileSync(file, model);
    const unknown = drawing.replace("A-101 A3", "A-101 Missing");
    const rejected = await write(file, "set.muro", unknown);
    assert.equal(rejected.written, false);
    assert.match(rejected.parseError, /Unknown frame/);
    assert.ok(!existsSync(set));
    assert.ok((await write(file, "set.muro", drawing)).ok);
    const ceiling=drawing.replace("plan L1 1/50 tags:typed refs:A-201,A-501 dims:both","ceiling L1 1/50 details:none");
    const old=await write(set,"set.muro",ceiling.replace("drawing 1.1.0","drawing 1.0.0"),true);
    assert.equal(old.written,false);
    assert.match(old.parseError,/ceiling option details requires drawing 1\.1\.0/);
    assert.equal(readFileSync(set,"utf8"),drawing);
    assert.equal((await write(set,"set.muro",ceiling)).ok,true);
    assert.equal(readFileSync(set,"utf8"),ceiling);
    assert.ok((await write(set,"set.muro",drawing)).ok);
    assert.equal((await write(set, "set.muro", drawing.replace("plan L1 1/50", "plan L1 1/1"),true)).written, false);
    assert.equal((await write(set, "set.muro", model)).written, false);
    assert.equal(readFileSync(set, "utf8"), drawing);
    const frame = drawing.slice(drawing.indexOf("frame A3"), drawing.indexOf("drawing A-101"));
    const shared = "drawing 1.0.0\n" + frame;
    writeFileSync(set, "# Common frame\n" + drawing.replace(frame, "import ./frame.muro\n"));
    assert.ok((await write(set, "frame.muro", shared)).ok);
    const older=join(dir,"older.muro");
    const newer=readFileSync(set,"utf8");
    const framePath=join(dir,"frame.muro");
    for(const version of ["drawing 1.0.0","drawings 1"]){
      writeFileSync(older,newer.replace("drawing 1.1.0",version));
      const original="# shared\n  "+version+" # frame\n"+frame;
      assert.ok((await write(set,"frame.muro",original)).ok);
      const upgrade=await write(set,"frame.muro",original.replace(version,"drawing 1.1.0"),true);
      assert.equal(upgrade.written,false);
      assert.match(upgrade.parseError,/earlier header on a shared drawing file/);
      assert.equal(readFileSync(framePath,"utf8"),original);
      assert.ok(checkDrawings(older).ok);
      assert.ok(checkDrawings(set).ok);
      assert.ok((await write(older,"older.muro",newer)).ok);
    }
    const malformed='# shared\ndrawing "1.0.0\n'+frame;
    writeFileSync(framePath,malformed);
    const repair="drawing 1.1.0\n"+frame;
    assert.equal((await write(set,"frame.muro",malformed,true)).written,false);
    assert.equal((await write(set,"frame.muro",repair.replace("A3","Missing"),true)).written,false);
    assert.equal(readFileSync(framePath,"utf8"),malformed);
    const saved=await write(set,"frame.muro",repair);
    assert.ok(saved.ok,saved.parseError);
    assert.equal(readFileSync(framePath,"utf8"),repair);
    assert.ok(checkDrawings(older).ok);
    assert.ok((await write(set,"frame.muro",shared)).ok);
    const refs = JSON.parse((await callText(c, "layers", { file: set })).text);
    assert.deepEqual(refs.map((r:{kind:string})=>r.kind).sort(), ["building","drawing","drawing"]);
    assert.equal((await write(set, "frame.muro", shared.replace("A3","A4"))).written, false);
    assert.equal(readFileSync(join(dir, "frame.muro"), "utf8"), shared);
    const invalid = model.replace("1000,2200", "1000,5200");
    assert.equal((await write(set, "main.muro", invalid,true)).written, false);
    assert.equal((await write(file, "main.muro", invalid)).written, false);
    assert.equal(readFileSync(file, "utf8"), model);
    assert.equal((await write(file, "unrelated.muro", model)).written, false);
    assert.ok(!existsSync(join(dir, "unrelated.muro")));
    assert.equal((await write(set, "main.muro", model.replace("1000,2200","1100,2200"))).pages.length, 3);
    assert.equal(JSON.parse((await callText(c, "check", {file:set})).text).ok, true);
    const inconsistent = model + "\nboundary /L1/room /L1/missing\n";
    const staged = await write(file, "main.muro", inconsistent, true);
    assert.equal(staged.ok, false);
    assert.ok(staged.written);
    assert.equal(readFileSync(file, "utf8"), inconsistent);
    const check = await callText(c, "check", { file });
    assert.equal(check.isError, undefined);
    assert.equal(JSON.parse(check.text).ok, false);
    assert.ok((await write(file, "main.muro", model)).ok);
    symlinkSync(join(dir,".."),join(dir,"outside"));
    assert.equal((await callText(c, "write_layer", {file,layer:"outside/unknown/layer.muro",content:model})).isError,true);
  } finally { await c.close(); rmSync(dir, {recursive:true,force:true}); }
});

test("MCP resolves elevations, curve and joint hosts without a whole canonical model", async () => {
  const c = await connectMcp();
  const file = "examples/joined-library/main.muro";
  const query = async (name:string, args:object) => {
    const r = await callText(c, name,{file,...args});
    assert.ok(!r.isError, r.text.slice(0,200));
    return JSON.parse(r.text);
  };
  try {
    const {design} = await query("model_summary",{});
    assert.equal(design.roofs.length,3);
    assert.deepEqual(design.placementsByType,{D:3});
    assert.equal(design.doors + design.windows,31);
    assert.equal(design.attachments,3);
    const ref = "/L2/east";
    const room = async (opts:object) => (await query("geometry",{kind:"space",ref,...opts})).items[0];
    assert.deepEqual((await room({})).floor,[4000,4350]);
    for (const [x,y,z] of [[20000,9000,4350],[18100,4300,4000]]) {
      const r = await room({point:{x,y}});
      assert.deepEqual(r.floor,[z]);
      assert.deepEqual(r.ceiling,[7070]);
      assert.equal(r.bodies,undefined);
    }
    const general = {kind:"space",ref:"/L1/a",file:"examples/two-rooms.muro"};
    assert.deepEqual((await query("geometry",general)).items[0].ceiling,[2370,2370]);
    const forum = await room({ref:"/L1/forum"});
    assert.equal(forum.ceiling,undefined);
    assert.equal((await room({ref:"/L2/void"})).floor,undefined);
    const walls = await query("geometry",{kind:"wall",level:"L2"});
    const curved = walls.items.find((w:{curve:string})=>w.curve==="/rim");
    assert.ok(curved.length > 8000);
    assert.deepEqual(curved.z,[4000,5100]);
    const roof = (await query("geometry",{kind:"roof",ref:"/east",includeBodies:true})).items[0];
    assert.ok(roof.bodies.some((b:{top:number[]})=>new Set(b.top).size > 1));
    const doors = (await query("geometry",{kind:"opening",level:"L1"})).items;
    const leaf = doors.find((d:{asset:string})=>d.asset==="D");
    const d = await query("details",{ref:leaf.ref});
    assert.equal(d.definitions.length,1);
    assert.equal(d.openings[0].opening.width,leaf.w);
    const joint = await query("details",{name:"Joint"});
    assert.equal(joint.joints.length,3);
    assert.equal(joint.joints[0].values.t,100);
    assert.equal(joint.joints[0].windows.length,2);
    assert.equal(joint.joints[0].span,900);
    for (const args of [{kind:"space",ref,point:{x:"1",y:0}},{kind:"room"},{kind:"wall",ref},
      {kind:"space",includeBodies:true},{kind:"opening",level:"missing"}]) {
      assert.ok((await callText(c, "geometry",{file,...args})).isError);
    }
    assert.ok((await callText(c, "details",{file,ref:"missing"})).isError);
  } finally { await c.close(); }
});

test("MCP drawings and sheet preserve printed bytes and page selection, diff matches the drawing API", async () => {
  const c = await connectMcp();
  const file = "examples/joined-library/drawings.muro";
  const dir = mkdtempSync(join(tmpdir(),"koyu-sets-"));
  try {
    const set = JSON.parse((await callText(c, "drawings",{file,check:true})).text);
    assert.deepEqual(set.report,checkDrawings(file));
    assert.equal(set.language,"ja");
    assert.deepEqual(set.frames.A3.size,[420,297]);
    assert.equal(set.drawings.find((d:{id:string})=>d.id==="A-101").views[0].options.refs,"A-201,A-401,A-501");
    const pages = renderDrawings(file,"A-501");
    const copy = join(dir,"library");
    cpSync("examples/joined-library",copy,{recursive:true});
    const saved = () => readdirSync(copy,{recursive:true,encoding:"utf8"}).sort()
      .map(p => [p,statSync(join(copy,p)).isFile() ? readFileSync(join(copy,p)) : null]);
    const before = saved();
    for (const page of [undefined,1,2,3]) {
      const result = await c.callTool({name:"sheet",
        arguments:{file:join(copy,"drawings.muro"),id:"A-501",page}});
      assert.deepEqual(result.content,[{type:"text",text:pages.get("A-501-"+(page ?? 1))}]);
      assert.equal(result.structuredContent,undefined);
      assert.deepEqual(saved(),before);
    }

    for (const page of [0,4,1.2,null]) assert.ok((await callText(c, "sheet",{file,id:"A-501",page})).isError);
    const first = join(dir,"first.muro"),after = join(dir,"second.muro");
    const source = skillInput("koyu-draw"),entry = skillInput("koyu-draw","text");
    writeFileSync(join(dir,"main.muro"),source);
    writeFileSync(join(dir,"next.muro"),source.replace("1000,2200","1100,2200"));
    writeFileSync(first,entry);
    writeFileSync(after,entry.replace("main.muro","next.muro"));
    const {model,...change} = JSON.parse((await callText(c, "diff",{file:first,after})).text);
    assert.deepEqual(change,diffDrawings(first,after));
    assert.deepEqual(change.affected,["A-101","A-501"]);
    assert.deepEqual(model,JSON.parse((await callText(c, "diff",{
      file:join(dir,"main.muro"),after:join(dir,"next.muro"),
    })).text));
    assert.ok((await callText(c, "diff",{file,after:join(dir,"main.muro")})).isError);
  } finally { await c.close(); rmSync(dir,{recursive:true,force:true}); }
});

test("MCP SVG tools match CLI language, scale and opening filters and reject ignored selections", async () => {
  const c = await connectMcp();
  const dir = mkdtempSync(join(tmpdir(),"koyu-svg-"));
  const file = "examples/joined-library/main.muro";
  try {
    for (const [cmd,args,flags] of [
      ["plan",{level:"L1"},["-l","L1"]],["section",{at:"X1+2000"},["--at","X1+2000"]],
      ["elevation",{face:"S"},["--face","S"]],
    ] as const) {
      const name = cmd+"_svg", output = join(dir,cmd+".svg");
      const p = spawnSync(process.execPath,["--import","tsx","src/cli.ts",cmd,file,...flags,
        "--language","ja","--scale","0.034","--opening-details","none","-o",output],{cwd:root,encoding:"utf8"});
      assert.equal(p.status,0,p.stderr);
      const r = await callText(c, name,{file,...args,language:"ja",scale:0.034,openingDetails:false});
      assert.equal(r.text,readFileSync(output,"utf8"));
      for(const opts of [{language:"xx"},{scale:-1},{openingDetails:["missing"]},{openingDetail:true}]) {
        assert.ok((await callText(c, name,{file,...args,...opts})).isError);
      }
    }
    const opts = {file,level:"L1"};
    assert.match((await callText(c, "plan_svg",opts)).text,/data-detail="Joint"/);
    assert.doesNotMatch((await callText(c, "plan_svg",{...opts,jointDetails:false})).text,/data-detail="Joint"/);
  } finally { await c.close(); rmSync(dir,{recursive:true,force:true}); }
});
