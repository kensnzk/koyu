import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";

test("offline installation", async t => {
  const cwd = mkdtempSync(join(tmpdir(), "koyu-packed-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const [pkg] = JSON.parse(execFileSync("npm", [
    "pack", "--offline", "--ignore-scripts", "--json", "--pack-destination", cwd,
  ], { encoding: "utf8" }));
  for (const {path} of pkg.files) {
    const emit = /^dist\/(.*?)(?:\.js|\.d\.ts)(?:\.map)?$/.exec(path);
    if (emit) assert.ok(existsSync("src/" + emit[1] + ".ts"), "Stale build output in package: " + path);
  }
  writeFileSync(join(cwd, "package.json"), '{"private":true}');
  execFileSync("npm", ["install", "--offline", "--ignore-scripts", "--no-audit", "--no-fund", "./" + pkg.filename], { cwd });
  await t.test("the installed MCP executable includes the SDK notices and licenses", () => {
    const dir = join(cwd, "node_modules/@kensnzk/koyu");
    assert.ok(readFileSync(join(dir, "NOTICE"), "utf8").includes("dist/mcp.LICENSE.txt"));
    const licenses = readFileSync(join(dir, "dist/mcp.LICENSE.txt"), "utf8");
    for (const name of ["@modelcontextprotocol/core", "@modelcontextprotocol/server"]) {
      const { version } = JSON.parse(readFileSync(`node_modules/${name}/package.json`, "utf8"));
      const license = readFileSync(`node_modules/${name}/LICENSE`, "utf8");
      assert.ok(licenses.includes(`${name} ${version}\n\n${license}`), name);
    }
  });
  await t.test("the installed dictionary matches the checked-in contract", () => {
    const data = execFileSync(process.execPath, ["-e",
      'process.stdout.write(JSON.stringify(require("@kensnzk/koyu/schema.json")))'], { cwd });
    assert.deepEqual(JSON.parse(data.toString()), JSON.parse(readFileSync("src/schema.json", "utf8")));
  });
  const koyu = (...args) => execFileSync("node_modules/.bin/koyu", args, { cwd });
  await t.test("the installed museum reproduces its illustrated source excerpts and sheet set", () => {
    const dir = "node_modules/@kensnzk/koyu/examples/underground-museum";
    const read = file => readFileSync(join(cwd, dir, file), "utf8");
    const guide = read("README.md");
    const excerpts = [...guide.matchAll(/\]\(([\w-]+\.muro)#L(\d+)(?:-L(\d+))?\)\n\n```muro\n([\s\S]*?)\n```/g)];
    assert.ok(excerpts.length > 0);
    assert.equal(excerpts.length, guide.split("```muro\n").length - 1);
    for (const [, file, start, end, code] of excerpts)
      assert.equal(code, read(file).split("\n").slice(Number(start) - 1, Number(end ?? start)).join("\n"), file);
    for (const [, image] of guide.matchAll(/!\[[^\]]*\]\((figures\/[^)]+)\)/g))
      assert.ok(existsSync(join(cwd, dir, image)), image);
    koyu("check", dir + "/main.muro", "--strict");
    koyu("check", dir + "/sash/main.muro", "--strict");
    koyu("sheet", dir + "/sash/drawings.muro", "-o", "museum");
    koyu("sheet", dir + "/cuts.muro", "-o", "museum");
    const profiles = readFileSync(join(cwd, "museum/W1-01.svg"), "utf8");
    const cuts = readFileSync(join(cwd, "museum/A-404.svg"), "utf8");
    assert.match(profiles, /Retaining lip/);
    assert.doesNotMatch(cuts, /Retaining lip/);
    for (const side of ["L","R","S","H"]) for (const id of ["rail","stop"])
      assert.ok(cuts.includes('data-ref="'+id+side+'"'));
    const joints = JSON.parse(koyu("sheet", dir + "/connections-drawings.muro", "--check", "--json"));
    assert.deepEqual(joints.errors, []);
    assert.deepEqual(joints.warnings, []);
    assert.deepEqual(joints.pages, ["A-600", "A-610R", "A-610C",
      ...Array.from({ length: 16 }, (_, i) => "A-" + (601 + i))]);
    const report = JSON.parse(koyu("sheet", dir + "/drawings.muro", "--check", "--json"));
    assert.deepEqual(report.errors, []);
    assert.deepEqual(report.warnings, []);
    assert.equal(report.pages.length, 26);
    koyu("sheet", dir + "/drawings.muro", "--id", "A-403", "-o", "museum");
    const sheet = readFileSync(join(cwd, "museum/A-403.svg"), "utf8");
    const [sections, jamb] = sheet.split('data-of="plan"');
    assert.match(sections, /data-of="beam"/);
    assert.match(jamb, /data-ref="B3"/);
    assert.doesNotMatch(jamb, /data-of="(beam|foundation)"|stroke-dasharray="14 3 2.5 3 2.5 3"/);
    const axes = [...jamb.matchAll(/<line x1="([^"]+)" y1="([^"]+)" x2="([^"]+)" y2="([^"]+)" [^>]*stroke-dasharray="7 3 1.5 3"/g)];
    assert.equal(axes.length, 1);
    const [, x1,y1,x2,y2] = axes[0];
    assert.equal(Number(x1), 146484);
    assert.equal(x1, x2);
    assert.ok(Number(y1) <= 99124 && Number(y2) >= 100244 && y2-y1 < 1140);
    assert.deepEqual(report.pages.slice(16, 18), ["A-207", "A-208"]);
    assert.deepEqual(report.pages.slice(-6), ["A-400", "A-401", "A-402", "A-403", "A-501-1", "A-501-2"]);
  });
  await t.test("the installed CLI prints the archive using only the packed inputs", () => printArchive(cwd, koyu));
  await t.test("installed commands and extracted skills agree on a revision", () => exerciseSkills(cwd, koyu));
});

function printArchive(cwd, koyu) {
  const archive = "node_modules/@kensnzk/koyu/test/fixtures/riverside-archive/";
  const svg = name => readFileSync(join(cwd, name + ".svg"), "utf8");
  koyu("check", archive + "main.muro", "--strict");
  koyu("sheet", archive + "drawings.muro", "-o", "book");
  assert.ok(svg("book/A-101").includes('data-background="dxf"'));
  assert.ok(svg("book/A-201").includes('data-detail="ReadingBay"'));
  assert.ok(svg("book/A-302").includes('data-front="ReadingBay"'));
  koyu("sheet", archive + "sections.muro", "-o", "section");
  assert.ok(svg("section/A-202").includes('data-background="pdf"'));
  koyu("sheet", archive + "ja.muro", "-o", "ja", "--pdf", "ja.pdf");
  assert.ok(svg("ja/A-101").includes('data-tag="Pair.2"'));
  assert.ok(svg("ja/A-503").includes('data-code="Pair.2"'));
  assert.ok(svg("ja/A-602").includes('data-view="elevation"'));
  execFileSync(process.env.KOYU_PYTHON || "python3", ["-c", String.raw`
import pymupdf
doc = pymupdf.open("ja.pdf")
assert len(doc) == 3
plan_text = doc[0].get_text()
assert "RiversideArchive \u2014" in plan_text, ascii(plan_text)
for page, label in zip(doc, ["E3 / A-602", "\u5efa\u5177\u7b26\u53f7", "\u59ff\u56f3"]):
    assert label in page.get_text(), label
    assert page.get_drawings() and not page.get_images()
`], { cwd });
}

function unpack(cwd, name) {
  const file = join(cwd, name + ".zip");
  const folder = join(cwd, "standalone-" + name);
  execFileSync("zip", ["-q", "-X", "-r", file, name, "-i", "*.md", "*.muro"], { cwd: "skills" });
  execFileSync("unzip", ["-q", file, "-d", folder]);
  const text = readFileSync(join(folder, name, "SKILL.md"), "utf8");
  assert.ok(text.includes("name: " + name));
  return (label, language = "muro") => {
    const start = text.indexOf("`" + label + "`");
    assert.ok(start >= 0, label);
    const block = text.slice(start).split("```" + language + "\n")[1];
    assert.ok(block, label);
    return block.split("```")[0];
  };
}

async function exerciseSkills(cwd, koyu) {
  const author = unpack(cwd, "koyu-author");
  const validate = unpack(cwd, "koyu-validate");
  const draw = unpack(cwd, "koyu-draw");
  const revise = unpack(cwd, "koyu-revise");
  const pit = validate("pit.muro");
  const model = draw("main.muro");
  const set = draw("set.muro", "text");
  assert.equal(revise("main.muro"), model);
  const next = model.replace("1000,2200", "1100,2200");
  for (const [file, input] of [
    ["hall.muro", author("hall.muro")], ["pit.muro", pit], ["main.muro", model], ["next.muro", next],
  ]) {
    writeFileSync(join(cwd, file), input);
    koyu("check", file, "--strict");
  }
  koyu("section", "hall.muro", "--at", "X2", "-o", "hall.svg");
  const section = readFileSync(join(cwd, "hall.svg"), "utf8");
  assert.ok(section.includes('data-of="opening"') && section.includes('data-detail="Base"'));
  koyu("section", "hall.muro", "--detail", "Base", "--for", "foot", "-o", "base.svg");
  assert.ok(readFileSync(join(cwd, "base.svg"), "utf8").includes("Floor 0"));
  writeFileSync(join(cwd, "set.muro"), set);
  writeFileSync(join(cwd, "next-set.muro"), set.replace("./main.muro", "./next.muro"));
  const check = JSON.parse(koyu("sheet", "set.muro", "--check", "--json"));
  assert.equal(check.ok, true);
  assert.deepEqual(check.pages, ["A-101", "A-201", "A-501"]);
  koyu("sheet", "set.muro", "--id", "A-501", "-o", "out");
  const diff = JSON.parse(koyu("sheet", "set.muro", "--diff", "next-set.muro", "--json"));
  assert.deepEqual(diff.affected, ["A-101", "A-501"]);

  const file = "node_modules/@kensnzk/koyu/examples/joined-library/main.muro";
  execFileSync(process.execPath, ["--input-type=module", "--eval", `
    import assert from "node:assert/strict";
    import { formBodies, derive } from "@kensnzk/koyu/form";
    import { parseFile } from "@kensnzk/koyu/node";
    const bodies = formBodies(derive(parseFile("${file}")));
    assert.ok(bodies.some(b => b.cap));
    assert.ok(bodies.some(b => b.of === "roof" && new Set(b.top).size > 1));
  `], { cwd });

  const lowered = pit.replace("L2-500", "L2-850");
  const calls = [
    ["write_layer", { file: "pit.muro", layer: "pit.muro", content: lowered, allowErrors: false }, true],
    ["write_layer", { file: "staged.muro", layer: "staged.muro", content: lowered }],
    ["drawings", { file: "set.muro", check: true }],
    ["sheet", { file: "set.muro", id: "A-501" }],
    ["diff", { file: "set.muro", after: "next-set.muro" }],
    ["write_layer", { file: "set.muro", layer: "main.muro", content: next }],
    ["details", { file: "main.muro", name: "Leaf" }],
    ["geometry", { file, kind: "space", ref: "/L2/east", point: { x: 20000, y: 9000 } }],
    ["canonical_json", { file }],
  ];
  const client = new Client({ name: "installed-package", version: "1" });
  const replies = [];
  try {
    await client.connect(new StdioClientTransport({ command: join(cwd, "node_modules/.bin/koyu-mcp"), cwd }));
    for (const [name, args, expectedError] of calls) {
      const result = await client.callTool({ name, arguments: args });
      const first = result.content[0];
      assert.equal(first?.type, "text", name);
      assert.equal(result.isError, expectedError, first.text.slice(0, 240));
      replies.push(name === "sheet" ? first.text : JSON.parse(first.text));
    }
  } finally {
    await client.close();
  }
  assert.equal(replies.length, calls.length);
  const [blocked, staged, drawings, svg, change, saved, detail, point, canonical] = replies;
  assert.equal(blocked.written, false);
  assert.match(JSON.stringify(blocked), /50 mm/);
  assert.equal(readFileSync(join(cwd, "pit.muro"), "utf8"), pit);
  assert.equal(staged.ok, false);
  assert.match(staged.errors.join("\n"), /50 mm/);
  assert.ok(staged.written);
  assert.equal(readFileSync(join(cwd, "staged.muro"), "utf8"), lowered);
  assert.deepEqual(drawings.report, check);
  assert.equal(svg, readFileSync(join(cwd, "out/A-501.svg"), "utf8"));
  assert.deepEqual(change.affected, diff.affected);
  assert.equal(saved.ok, true);
  assert.equal(readFileSync(join(cwd, "main.muro"), "utf8"), next);
  assert.equal(detail.openings[0].opening.width, 1100);
  assert.deepEqual(point.items[0].floor, [4350]);
  assert.ok(canonical.details.Leaf);
}
