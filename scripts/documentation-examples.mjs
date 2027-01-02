// Run reviewed examples against an offline install. Never evaluate a shell fence.
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { documents, example } from "./documents.mjs";
import { pairs } from "./documentation-audit.mjs";
import "./documentation-figures.mjs";

const cwd = realpathSync(mkdtempSync(join(tmpdir(),"koyu-docs-")));
const write = (path, data) => writeFileSync(join(cwd,path),data);
const copy = (src, dest) => cpSync(src,join(cwd,dest),{recursive:true});
const run = (file, args, input) => {
  const result = spawnSync(file,args,{cwd,encoding:"utf8",timeout:30000,maxBuffer:16*1024*1024,input});
  if (result.error) throw result.error;
  return result;
};
const cli = "node_modules/.bin/koyu";

function install() {
  const env = {...process.env, npm_config_cache:join(cwd,"cache")};
  const [pkg] = JSON.parse(execFileSync("npm",["pack","--offline","--ignore-scripts","--json","--pack-destination",cwd],{env,encoding:"utf8"}));
  write("package.json",'{"private":true,"type":"module"}');
  execFileSync("npm",["install","--offline","--ignore-scripts","--no-audit","--no-fund","./"+pkg.filename],{cwd,env});
  copy("examples","examples");
  copy("examples/two-rooms.muro","building/main.muro");
  copy("examples/two-rooms.muro","main.muro");
  copy("examples/steps/06-finished.muro","house.muro");
  write("col.muro",example("reference/muro/column","muro"));
  write("broken.muro","space");
  write("syntaxerr.muro","space");
}

async function offlineDocumentation() {
  const root = join(cwd,"node_modules/@kensnzk/koyu");
  const { documentation, readSection } = await import(pathToFileURL(join(root,"dist/documentation.js")));
  const { data } = documentation();
  const pkg = JSON.parse(readFileSync(join(root,"package.json"),"utf8"));
  assert.equal(data.versions.koyu, pkg.version);
  assert.deepEqual(data.versions.muro, pkg.muro);
  if (process.argv.includes("--release")) {
    assert.equal(data.version, pkg.version);
    assert.equal(data.revision, execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8"}).trim());
  }
  if (data.version !== pkg.version) assert.equal(documentation(pkg.version).status, "version_unavailable");
  assert.ok(readFileSync(join(root,"dist/documentation.json")).equals(readFileSync("dist/documentation.json")),
    "The installed documentation differs from the build");
  assert.deepEqual(data.pages.map(p=>p.file), documents.map(p=>p.file));
  data.pages.forEach((page,i) => {
    const doc = documents[i];
    assert.equal(page.source, doc.source, page.file);
    assert.equal(page.mode, doc.mode, page.file);
    assert.deepEqual(page.sections.map(s=>s.line), doc.sections.map(s=>s.line), page.file);
    assert.deepEqual(page.examples.map(b=>b.line), doc.blocks.map(b=>b.line), page.file);
    for (const block of doc.blocks) {
      const paired = pairs.get(block);
      if (!paired) continue;
      const transcript = page.examples[block.index-1];
      assert.equal(transcript.output, paired.next.line);
      const section = page.sections.findLast(s=>s.line<=block.line);
      assert.ok(section.end >= paired.next.end, page.file + ":" + block.line);
    }
  });
  const id = "/reference/drawing/#drawing-definitions";
  const roof = readSection(id);
  assert.equal(roof.status,"ok");
  assert.deepEqual(roof,readSection(id,data.version));
  assert.equal(roof.sourceUrl, data.revision
    ? `https://github.com/kensnzk/koyu/blob/${data.revision}/docs/reference/drawing.md?plain=1#L${roof.line}-L${roof.end}`
    : null);
  assert.ok(roof.identifiers.includes("crop"));
  assert.match(roof.text,/crop:x1,y1,x2,y2.*millimetres/);
  assert.doesNotMatch(roof.text,/^## Opening schedule/m);
  const entry = "/reference/drawing/#drawing-entries-and-reusable-frames";
  assert.ok(roof.related.includes(entry));
  assert.match(readSection(entry).text,/Older imported frames can keep their headers/);
  assert.equal(readSection(id, "missing").status,"version_unavailable");
  assert.equal(readSection("../package.json").status,"section_unavailable");
  const layer = readSection("/reference/mcp/tools-write/#write_layer");
  assert.match(layer.text,/Omit `allowErrors`[\s\S]*?\| Building with consistency errors \| Saved \| Saved \| Rejected \|/);
  assert.match(layer.text,/\| Composition failure or failed drawing check \| Rejected \| Rejected \| Rejected \|/);
  const bad = readSection("/reference/diagnostics/opn/#opn01");
  assert.ok(bad.examples.some(b=>b.check==="guide" && b.tag==="muro-bad"));
  assert.match(bad.text,/hinge[\s\S]*?takes N\/S/);
  assert.ok(readSection("/reference/mcp/protocol/#toolslist").identifiers.includes("tools/list"));
  assert.ok(readSection("/reference/cli/check/").identifiers.includes("--strict"));
  const finished = documents.find(p=>p.file==="docs/start/index.md").blocks.findLast(b=>b.tag==="muro");
  assert.equal(finished.body, readFileSync(join(root,"examples/steps/06-finished.muro"),"utf8").trimEnd().replaceAll("\r\n","\n"));
  console.log("Checked the installed documentation against " + data.pages.length + " published sources");
  return data;
}

async function versions(data) {
  const protocol = documents.find(p => p.file.endsWith("/mcp/protocol.md"));
  const identity = JSON.parse(protocol.blocks.find(b => b.body.startsWith('{"name":"koyu",')).body);
  const sections = data.pages.filter(p => p.file.startsWith("docs/reference/mcp/tools-")).flatMap(p => p.sections);
  const example = JSON.parse(protocol.blocks.find(b => b.body.includes('"method":"tools/call"')).body);
  const reply = JSON.parse(protocol.blocks.find(b => b.body.startsWith('{"result":{"content"')).body);
  for (const mode of [{ pin: "2026-07-28" }, "legacy"]) {
    const client = new Client({ name: "installed-package", version: "1" }, { versionNegotiation: { mode } });
    try {
      await client.connect(new StdioClientTransport({ command: join(cwd, "node_modules/.bin/koyu-mcp"), cwd }));
      assert.equal(client.getProtocolEra(), mode === "legacy" ? "legacy" : "modern");
      if (mode !== "legacy") assert.ok((await client.discover()).supportedVersions.includes(mode.pin));
      const { tools } = await client.listTools();
      assert.deepEqual(client.getServerVersion(), identity);
      for (const {name} of tools)
        assert.ok(sections.find(s=>s.headings.at(-1)===name)?.identifiers.includes(name), name);
      const call = async (name, args) => {
        const result = await client.callTool({ name, arguments: args });
        assert.ok(!result.isError, result.content[0].text);
        assert.deepEqual(JSON.parse(result.content[1].text), result.structuredContent);
        assert.deepEqual(result.structuredContent.versions, data.versions);
        return result.structuredContent;
      };
      const found = await call("search_documentation", { query: "allowErrors", area: "mcp" });
      assert.equal(found.version, data.version);
      const id = found.results[0].id;
      assert.equal(id, "/reference/mcp/tools-write/#write_layer");
      const section = await call("get_documentation", { id, version: found.version });
      assert.equal(section.id, id);
      assert.ok(section.text.includes(found.results[0].excerpt));
      const tutorial = await call("get_documentation", { id: "/start/", version: found.version });
      assert.match(tutorial.text, /mkdir -p out/);
      assert.ok(!readdirSync(cwd).includes("out"), "Retrieving a shell example must not run it");
      assert.deepEqual((await client.callTool(example.params)).content, reply.result.content);
    } finally {
      await client.close();
    }
  }
  console.log("Verified the installed MCP tools over 2026-07-28 and legacy stdio");
  const printed = documents.find(p=>p.file.endsWith("/cli/index.md")).blocks.find(b=>b.body.startsWith("koyu ") && b.body.includes("reads muro"));
  const short = run(cli,["-v"]);
  assert.deepEqual([short.status,short.stdout.trimEnd(),short.stderr],[0,printed.body,""]);
  const ver=documents.find(p=>p.file.endsWith("/diagnostics/ver.md"));
  const input=ver.blocks.find(b=>b.tag==="muro-bad" && b.heading.includes("VER06"));
  write("future.muro",input.body);
  const r=run(cli,["check","future.muro","--json"]);
  assert.equal(r.status,1);
  assert.deepEqual(JSON.parse(r.stdout).map(d=>[d.code,d.message]),[["VER06",ver.blocks[input.index].body]]);
}

// Give excerpts only the inputs and imports their surrounding text presupposes.
function context({body:s}) {
  const file = s.includes("report.findings") ? "house/main.muro" : "two-rooms.muro";
  const lines = [];
  if (s.startsWith("const errors =")) {
    lines.push(example("howto/embed-in-a-program","ts").split("const errors")[0],
      example("howto/embed-in-a-program","ts").match(/const report = assess[\s\S]*?\n\}\);/)[0]);
  } else if (!s.includes("const model =") && /\b(model|form|drawings|scene)\b/.test(s)) {
    lines.push('import {parseFile as loadExample} from "@kensnzk/koyu/node"',
      'const model = loadExample("examples/'+file+'")');
  }
  if (!s.includes("import { derive") && /\b(derive|form|scene)\b/.test(s))
    lines.push('import {derive} from "@kensnzk/koyu/form"');
  if (/^form\.|\(form[,)]/.test(s) && !s.includes("const form =")) lines.push("const form = derive(model)");
  if (s.startsWith("sectionForm(")) lines.push('import {sectionForm} from "@kensnzk/koyu/form"');
  if (s.startsWith("svgSection(")) lines.push('import {svgSection} from "@kensnzk/koyu/draw"');
  if (s.startsWith("group.")) lines.push('import {sceneOf} from "@kensnzk/koyu/draw"',
    'const scene = sceneOf(derive(model)), shown="L1", group={position:{y:0}}, level={z:2800}, spread=2');
  if (s.includes("DIAGNOSTIC_CODES") && !s.includes("import ")) lines.push('import {DIAGNOSTIC_CODES} from "@kensnzk/koyu/diagnostics"');
  return lines.join(";\n")+";\n";
}

function programs() {
  const samples = documents.flatMap(p=>p.blocks.filter(b=>b.tag==="ts"));
  const names = samples.map(b => b.file.slice(5,-3).replaceAll("/","-")+"-"+b.line);
  samples.forEach((b,i) => write(names[i]+".ts", context(b)+b.body+"\n"));
  const compile = run(process.execPath,[resolve("node_modules/typescript/bin/tsc"),"--target","es2022",
    "--strict","--module","NodeNext","--skipLibCheck","--typeRoots",resolve("node_modules/@types"),"--types","node",
    ...names.map(n=>n+".ts")]);
  assert.equal(compile.status,0,compile.stdout+compile.stderr);
  samples.forEach((b,i) => {
    const result = run(process.execPath,[names[i]+".js"]);
    const syntaxError = b.body.includes('load("broken.muro")');
    assert.equal(result.status,syntaxError ? 2 : 0,names[i]+"\n"+result.stderr);
    if (syntaxError || b.body.includes('parseFile("syntaxerr.muro")')) assert.match(result.stderr,/space requires a path/);
    const next = documents.find(p=>p.file===b.file).blocks[b.index];
    if (b.file==="docs/start/first-program.md" && b.body.includes("process.argv")) {
      const transcripts=documents.find(p=>p.file===b.file).blocks.filter(b=>b.tag==="text");
      assert.equal(result.stdout.trimEnd(),transcripts[0].body);
      const house=readFileSync(join(cwd,"house.muro"),"utf8");
      write("bedroom.muro",house.replace(/(boundary \/L2\/bed \/out.*\n  window .*) edge:S/,"$1"));
      const invalid=run(process.execPath,[names[i]+".js","bedroom.muro"]);
      assert.equal(invalid.status,0);
      assert.equal(invalid.stdout.trimEnd(),transcripts[1].body);
    }
    if (next?.tag==="text" && result.stdout && b.body.includes("console.log")) {
      assert.ok(result.stdout.includes(next.body),names[i]+"\n"+result.stdout.slice(0,350));
    }
  });
  console.log(samples.length+" TypeScript examples compiled and ran against the installed package");
}


// JSON excerpts can leave out fields. Every printed value and its array
// position still has to agree. Plain text excerpts retain line order.
function subset(expected,actual,where) {
  if (expected === "…") return;
  if (typeof expected !== "object" || expected === null) return assert.equal(actual,expected,where);
  assert.equal(Array.isArray(actual),Array.isArray(expected),where);
  for (const [key,val] of Object.entries(expected)) subset(val,actual[key],where+"."+key);
}

function transcripts() {
  let count = 0;
  for (const [b,{calls,files,next}] of pairs) {
    for (const [file,source] of Object.entries(files??{})) write(file,source);
    const where = b.file+":"+b.line;
    const output = calls.map(({args,status,stream})=>{
      count++;
      const result = run(cli,args);
      assert.equal(result.status,status,where+" "+result.stderr);
      assert.equal(result[stream==="stdout"?"stderr":"stdout"],"",where);
      const content = result[stream].trimEnd();
      const svg = /^Generated [^:]+: (.*\.svg)$/m.exec(content);
      if (svg) {
        assert.match(svg[1],/^(?:out\/)?[\w.+-]+\.svg$/,where);
        const data = readFileSync(join(cwd,svg[1]),"utf8");
        assert.match(data,/<svg\b/,where);
        if (next.body.startsWith("<path ")) return data;
      }
      return content;
    }).join("\n");
    const normalize = s=>s.replaceAll(cwd+"/","").replaceAll(/(?:<absolute path>|<dir>|…)\/(?=[\w.-])/g,"");
    const expected = normalize(next.body), actual = normalize(output);
    if (next.tag==="json") {
      subset(JSON.parse(expected),JSON.parse(actual),where);
    } else {
      const lines = actual.split("\n");
      let i=0;
      for (const line of expected.split("\n")) {
        if (!line.trim() || /^\s*(?:\.{3}|…)\s*$/.test(line)) continue;
        i=lines.indexOf(line,i)+1;
        assert.ok(i,where+" missing or out of order: "+line);
      }
    }
  }
  console.log(count+" CLI calls checked against "+pairs.size+" transcripts");
}

function joinedLibrary() {
  const doc=documents.find(p=>p.file==="docs/examples/joined-library.md");
  const dir="out/library/";
  copy("examples/joined-library",dir);
  const input = f=>readFileSync(join(cwd,dir+f),"utf8");
  const [,from,to]=doc.source.match(/change `(elevation point H [^`]+)` to `(elevation point H [^`]+)`/);
  write(dir+"wide.muro",input("main.muro").replace(from,to));
  write(dir+"wide-set.muro",input("drawings.muro").replace("./main.muro","./wide.muro"));
  const before = () => readdirSync(join(cwd,dir)).sort().map(f=>[f,input(f)]);
  const stored = before();
  for (const file of ["main.muro","wide.muro"]) assert.equal(run(cli,["check",dir+file]).status,0);
  for (const file of ["drawings.muro","wide-set.muro"]) {
    const r=run(cli,["sheet",dir+file,"--check","--json"]);
    assert.equal(r.status,0,r.stderr);
    const report=JSON.parse(r.stdout);
    assert.ok(report.ok && report.pages.includes("A-501-2"));
  }
  assert.equal(run(cli,["diff",dir+"main.muro",dir+"wide.muro","--json"]).status,1);
  const diff=run(cli,["sheet",dir+"drawings.muro","--diff",dir+"wide-set.muro","--json"]);
  assert.equal(diff.status,0,diff.stderr);
  const claim=doc.source.split("The changed SVG pages")[1].split(".")[0];
  assert.deepEqual(JSON.parse(diff.stdout).affected,claim.match(/A-\d+(?:-\d+)?/g));
  assert.deepEqual(before(),stored);
  console.log("Verified the joined-library revision, affected pages and unchanged inputs");
}

try {
  install();
  const snapshot = await offlineDocumentation();
  await versions(snapshot);
  mkdirSync(join(cwd,"out"));
  programs();
  joinedLibrary();
  transcripts();
} finally {
  rmSync(cwd,{recursive:true,force:true});
}
