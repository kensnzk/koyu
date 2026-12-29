import { changedContracts, ownsChange } from "../scripts/documentation-contracts.js";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test, type TestContext } from "node:test";
import { fileURLToPath } from "node:url";
import { checkDocumentation } from "../scripts/documentation-changes.js";

function repository(t: TestContext) {
  const cwd = mkdtempSync(join(tmpdir(), "koyu-docs-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const git = (...args: string[]) => execFileSync("git", ["-c", "user.name=Test", "-c",
    "user.email=test@example.org", "-c", "commit.gpgsign=false", ...args], { cwd, encoding: "utf8" }).trim();
  const put = (file: string, text: string) => {
    mkdirSync(dirname(join(cwd, file)), { recursive: true });
    writeFileSync(join(cwd, file), text);
  };
  git("init", "-q");
  return { cwd, git, put };
}

test("documentation anchors and example inputs belong to the page being read", t => {
  const {cwd, put} = repository(t);
  put("docs/a.md", [
    "# A", "## First", "[a complete example](../first.muro)", "### Example",
    "```muro-part", "# [a complete example](ignored.muro)", "### Example", "```",
    "## Second", "[a complete example](../second.muro)", "### Example",
    "```muro-part", "space /out outside:1", "```", "### Reserved {#example-1}", "### Example",
  ].join("\n"));
  put("docs/b.md", "# B\n## Example\n## Example\n");
  const reader = new URL("../scripts/documents.mjs", import.meta.url);
  const result = execFileSync(process.execPath, ["--input-type=module", "-e",
    `import { documents } from "${reader}";
     console.log(JSON.stringify(documents.map(p => [p.sections.map(s => s.anchor), p.blocks.map(b => b.entry)])))`
  ], {cwd, encoding:"utf8"});
  assert.deepEqual(JSON.parse(result), [
    [["", "first", "example", "second", "example-2", "example-1", "example-3"], ["first.muro", "second.muro"]],
    [["", "example", "example-1"], []],
  ]);
});

test("documentation changes cover each source area over the entire branch", t => {
  const { cwd, git, put } = repository(t);
  put("src/core/model.ts", 'export const KOYU_VERSION = "1.0.0";');
  put("src/mcp.ts", "tool");
  put("docs/reference/mcp/index.md", "Tools");
  put("docs/reference/mcp/old.md", "Old tools");
  git("add", ".");
  git("commit", "-qm", "Base");
  const base = git("rev-parse", "HEAD");
  mkdirSync(join(cwd, "website"));
  const script = fileURLToPath(new URL("../website/scripts/vercel-ignore-build.mjs", import.meta.url));
  const build = (previous: string) => spawnSync(process.execPath, [script], {
    cwd: join(cwd, "website"), encoding: "utf8",
    env: { ...process.env, VERCEL_GIT_PREVIOUS_SHA: previous, VERCEL_GIT_COMMIT_SHA: "HEAD" },
  });
  put("docs/reviews/audit.md", "Internal review");
  git("add", ".");
  git("commit", "-qm", "Review only");
  assert.equal(build(base).status, 0);
  const review = git("rev-parse", "HEAD");
  put("docs/start/example.md", "Published example");
  git("add", ".");
  git("commit", "-qm", "Public text only");
  const published = build(review);
  assert.equal(published.status, 1);
  assert.match(published.stdout, /Documentation changes detected/);
  const check = () => checkDocumentation(base, cwd);
  put("src/core/model.ts", 'export const KOYU_VERSION = "1.0.1";');
  assert.throws(check,/KOYU_VERSION needs cli/);
  put("docs/reference/cli/index.md","koyu 1.0.1");
  put("docs/reference/mcp/protocol.md","serverInfo 1.0.1");
  check();
  put("src/core/model.ts", 'export const KOYU_VERSION = "1.0.0";');
  unlinkSync(join(cwd,"docs/reference/mcp/protocol.md"));
  put("src/mcp.ts", "new tool");
  put("docs/checklists.md", "Checklist");
  put("docs/decisions/0001-test.md", "Reason");
  put("docs/reference/cli/index.md", "Commands");
  put("docs/reference/mcp/index.md", "Tools\n");
  unlinkSync(join(cwd, "docs/reference/mcp/old.md"));
  git("add", ".");
  git("commit", "-qm", "Change a tool");
  assert.throws(check, /mcp .*src\/mcp.ts/);
  put("docs/reference/mcp/tools.md", "New tool");
  check();
  put("src/core/stairs.ts", "change");
  assert.throws(check, /stairs/);
  put("docs/decisions/0001-test.md", "Documentation unchanged (stairs) test/stairs.test.ts The measured landing width is unchanged.");
  assert.throws(check, /stairs/);
  put("test/other.test.ts","assert.ok(true);");
  put("test/stairs.test.ts","// test still missing");
  assert.throws(check,/stairs/);
  put("test/stairs.test.ts","assert.equal(landing.width, 900);");
  check();
  put("src/schema.json", "{}");
  put("docs/decisions/0002-test.md", "Documentation unchanged (schema) test/stairs.test.ts No change.");
  assert.throws(check, /schema/);
  put("docs/reference/muro/vertical-circulation.md", "Stair routes");
  check();
  unlinkSync(join(cwd, "src/mcp.ts"));
  unlinkSync(join(cwd, "docs/reference/mcp/tools.md"));
  assert.throws(check, /mcp .*src\/mcp.ts/);
});

test("an unrelated tool or sibling paragraph cannot cover a removed argument", t => {
  const { cwd, git, put } = repository(t);
  put("src/mcp.ts","const TOOLS = { sheet:{ schema:{ file:true, page:true } }, check:{} };");
  put("docs/reference/mcp/tools-ask.md","## sheet\nAccept file and page\n## check\nAccept file");
  put("docs/reference/mcp/tools-read.md","## layers\nRead a file");
  git("add",".");
  git("commit","-qm","Base");
  const check=()=>checkDocumentation("HEAD",cwd);
  put("src/mcp.ts","const TOOLS = { sheet:{ schema:{ file:true } }, check:{} };");
  put("docs/reference/mcp/tools-read.md","## layers\nRead one file");
  assert.throws(check,/TOOLS sheet/);
  put("docs/reference/mcp/tools-ask.md","## sheet\nAccept file and page\n## check\nAccept one file");
  assert.throws(check,/TOOLS sheet/);
  put("docs/reference/mcp/tools-ask.md","## sheet\nAccept file\n## check\nAccept file");
  check();
  put("editors/vscode/extension.js","changed");
  assert.throws(check,/editor\.md/);
  put("docs/reference/cli/editor.md","Editor behavior");
  put("export/ifc/koyu_ifc/export.py","changed");
  assert.throws(check,/ifc4-coverage/);
  put("docs/why/ifc4-coverage.md","Coverage");
  check();
});

test("declaration changes require the owning attribute, diagnostic, export, command or version", () => {
  const cases = [
    ["core/vocabulary","const ATTR_LEDGER={space:{h:free()}}","muro/attributes.md","### space\n| `h` | height |"],
    ["core/diagnose",'const DIAGNOSTIC_CODES={BND04:"error"} as const',"diagnostics/bnd.md","## BND04\nAn error"],
    ["index",'export { parse } from "./parse.js"',"api/index.md","## The surface is written down\n| `parse` | source |"],
    ["cli",'switch(cmd){case "check": break;}',"cli/check.md","# koyu check"],
    ["core/model",'const MURO_SUPPORT = [{muro:"1.1"}]',"muro/version.md","## Supported versions"],
  ] as const;
  for (const [file,source,page,body] of cases) {
    const changes=changedContracts("src/"+file+".ts","",source);
    assert.equal(changes.length,1,file);
    assert.ok(ownsChange(changes[0]!,page,"",body),file);
    assert.ok(!ownsChange(changes[0]!,"mcp/index.md","",body),file);
    if (file!=="cli" && file!=="core/model") {
      assert.ok(!ownsChange(changes[0]!,page,body,body+"\n## Unrelated\nNew paragraph"),file);
    }
    if (file==="core/vocabulary" || file==="index") {
      const [removed]=changedContracts("src/"+file+".ts",source,"");
      const heading=body.split("\n")[0]!;
      assert.ok(ownsChange(removed!,page,body,heading+"\n| `other` | kept |"));
      assert.ok(!ownsChange(removed!,page,body,"## Unrelated"));
      assert.ok(!ownsChange(changes[0]!,page,body,heading));
    }
  }
  const [removed]=changedContracts("src/mcp.ts","const TOOLS={check:{},sheet:{}}","const TOOLS={sheet:{}}");
  const index="## Tools\n| [`check`](tools-verify.md#check) |\n| [`sheet`](tools-ask.md#sheet) | `check` |";
  assert.ok(ownsChange(removed!,"mcp/index.md",index,index.replace(/\n\| .*?verify.*?\|/,"")));
  assert.ok(!ownsChange(removed!,"mcp/index.md",index,index.split("\n").slice(0,2).join("\n")));
});
