// Publication, definition, verification and independent review are separate facts.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { documents, documentedIdentifiers } from "./documents.mjs";
import { commands } from "./documentation-commands.mjs";

const { pairs, problems } = commands(documents);
export { pairs };
const pkg=JSON.parse(readFileSync("package.json","utf8"));
const owners={
  "add-a-storey":"muro/level", "agent-loop":"mcp/tools-write", "by-symptom":"diagnostics/reading",
  "choose-dimensions":"muro/defaults",
  "debug-mcp":"mcp/protocol","install-mcp":"mcp/index","describe-a-site":"cli/site",
  "embed-in-a-program":"api/index","first-program":"api/index","find-unreachable":"cli/doors",
  "split-into-layers":"muro/import","subdivide-a-unit":"muro/zone","survive-a-rename":"identity",
  troubleshooting:"diagnostics/index","try-spatial-model":"muro/mode",
  "windows-and-daylight":"muro/window","write-as-built":"muro/over-drop",
  "composition-is-for-time":"muro/composition",
  "green-is-not-a-building":"scope","open-vocabulary":"muro/attributes",
  paths:"muro/paths","plan-is-not-a-section":"form/plan",silence:"muro/defaults",
  resolution:"form/index","three-domains":"stability",
  "joined-library":"drawing",basement:"form/vertical-runs",
  tower:"cli/site",twin:"muro/stack",complex:"muro/composition",house:"muro/import",office:"muro/level",
  mansion:"muro/zone","two-rooms":"muro/boundary",ci:"cli/validate",
};
const release="koyu "+pkg.version+", muro "+pkg.muro.newest;
const rows={pages:[],sections:[],examples:[],review:[],operations:[]};
const previous=new Map();
const ledger="test/fixtures/documentation-review.tsv";
const checksums=["page\tmanual blocks\treviewed TypeScript\tsha256"];
if (existsSync(ledger)) for (const l of readFileSync(ledger,"utf8").trimEnd().split("\n").slice(1))
  previous.set(l.split("\t")[0],l);

function owner(p) {
  const slug=p.file.split("/").at(-1).slice(0,-3);
  if (p.file.startsWith("docs/reference/") && slug!=="ci") return p.file;
  const mapped=owners[slug] ?? (slug.includes("ifc") ? "json/schema" : "muro/index");
  return "docs/reference/"+mapped+".md";
}

const definition = {
  check:"cli/check.md", validate:"cli/validate.md",migrate:"cli/migrate.md",
  write_layer:"mcp/tools-write.md#write_layer",sheet:"cli/sheet.md",light:"cli/light.md",
};
function subjects(p,b) {
  const source=b.body;
  const found = new Set([...source.matchAll(/\b(write_layer|migrate|validate|check|light|sheet)\b/g)].map(m=>m[1]));
  if (p.file==="docs/howto/agent-loop.md" && b.heading.includes("3. write_layer")) found.add("write_layer");
  if (p.file==="docs/reference/mcp/tools-write.md" && b.heading.includes(" / write_layer")) found.add("write_layer");
  if (b.tag.startsWith("muro") && b.tag!=="muro-part") {
    if (["muro-caution","muro-fail"].includes(b.tag)) found.add("validate");
    else if (/\bcheck\b/.test(b.heading)) found.add("check");
  }
  if (p.file.includes("/mcp/")) {
    const tool=b.heading.split(" / ")[1];
    if (Object.hasOwn(definition,tool)) found.add(tool);
  }
  return [...found];
}
function version(s) {
  const v=/^(muro|koyu|drawing) +(\d+\.\d+(?:\.\d+)?)\s*$/m.exec(s);
  if (v) return (v[1]==="drawing"?"drawing":"muro")+" "+v[2];
  return "muro "+pkg.muro.undeclared+" (no header)";
}
function input(c) {
  return c.calls.map(({args})=>{
    const files=args.slice(1).filter(x=>x.endsWith(".muro"));
    return files.map(f=>{
      const source=c.files?.[f] ?? readFileSync(f,"utf8");
      return f+" ("+version(source)+(source.includes("mode spatial")?", spatial":"")+")";
    }).join(" + ")||"no entry";
  }).join(" / ");
}

const expected={
  muro:"zero structural errors","muro-bad":"composition or structural error","muro-warn":"warning without errors",
  "muro-fail":"consistent, profile violation","muro-caution":"consistent, profile caution",
};
function classify(p,b,c,paired) {
  if (c) return ["command","installed CLI",input(c),c.calls.map(x=>x.stream+" exit "+x.status).join(" / ")+", output at line "+c.next.line];
  if (paired) return ["output excerpt","installed CLI","command at line "+paired.line,"ordered lines, JSON projection or SVG"];
  if (expected[b.tag]) return [b.tag==="muro-bad"?"intentional failure":"complete input","test/guide.test.ts",version(b.body),expected[b.tag]];
  if (b.tag==="ts") return ["API example","installed TypeScript","scripts/documentation-examples.mjs","strict compilation and execution"];
  const prior=p.blocks[b.index-2];
  if (prior && expected[prior.tag] && b.tag==="text" && b.body.includes("✔ Consistent — "))
    return ["output excerpt","test/guide.test.ts",version(prior.body),"space, boundary and warning counts only"];
  if (b.tag==="text" && b.heading.includes("VER06") && b.body.startsWith("This file is written"))
    return ["output excerpt","installed CLI","muro 9.9","VER06 code and exact message"];
  if (p.file==="docs/reference/mcp/protocol.md" && b.body.startsWith('{"name":"koyu",'))
    return ["output excerpt","installed MCP","server/discover and initialize","server identity on both protocol paths"];
  if (p.file==="docs/howto/agent-loop.md" && ["json","muro-part"].includes(b.tag))
    return [b.tag==="json"?"output excerpt":"notation fragment","test/mcp.test.ts","muro 1.5 main.muro and L1.muro","compare full responses before and after replacing the layer"];
  if (p.file==="docs/start/first-program.md" && (b.body.startsWith("npx tsx read.ts") || b.body.startsWith("5 spaces /")))
    return ["API transcript","installed TypeScript","examples/steps/06-finished.muro","stdout with and without bedroom window edge"];
  if (b.tag==="muro-part") return ["notation fragment","review",b.entry,"needs enclosing declarations or the other layers"];
  if (b.tag==="sh") {
    const reason=/git |npm (?:install|init)|^mkdir|^ln /.test(b.body) ? "checkout, installation or environment setup" :
      /mcp|printf/.test(b.body) ? "client or transport setup; tested separately from the shell" :
      /--pdf| -o /.test(b.body) ? "file generation; see drawing and installed-package tests" :
      /\||for |\$|<\w+>/.test(b.body) ? "shell pipeline, variable or placeholder; no shell evaluation" :
      "no paired standalone transcript; verify in the enclosing procedure";
    return ["procedure","review",b.body.split("\n")[0],reason];
  }
  if (b.tag==="json" || b.tag==="json-part") return ["JSON example","review","see containing section","excerpt, configuration or protocol message; check client and omitted fields"];
  if (b.tag==="text") {
    if (/^(?:koyu |(?:space|asset|level|grid|boundary|column|zone) |interface |type )/.test(b.body))
      return ["syntax","review","see containing section","signature or notation pattern with placeholders"];
    const output=/^(?:[✔⚠✖±{[\d]|\$ |  |[A-Z]{3}\d{2}|[A-Za-z]+ — |Usage:)/m.test(b.body);
    return [output?"output excerpt":"explanation or syntax","review",b.heading,
      output?"no direct command pair; check quoted fields and omissions":"illustration, pattern or text outside a runnable example"];
  }
  if (["yaml","markdown"].includes(b.tag)) return ["template","review",b.tag,"workflow or editorial example"];
  throw Error(p.file+":"+b.line+" unclassified "+b.tag);
}

const changed=[];
for (const p of documents) {
  const title=p.sections[0]?.title;
  const canonical=owner(p);
  if (!title || !p.mode || !existsSync(canonical)) throw Error("Incomplete page metadata: "+p.file+" "+canonical);
  const category=canonical.split("/")[2];
  const context = category==="drawing.md"||canonical.endsWith("/sheet.md")?"drawing entry and referenced building":
    category==="mcp"?"koyu-mcp / tool-specific building or drawing entry":
    category==="json"?"canonical JSON / composed model":category==="validate"?"assessment / profile and date":
    category==="api"?"package entry point and model":"building entry / mode and version as declared";
  const ref = documents.find(d=>d.file===canonical).sections[0].title;
  const targets=new Map(), manual=[], programs=[], methods=new Set(["link and anchor checks"]);
  const entries=p.blocks.filter(b=>b.tag==="muro-part").map(b=>b.entry);
  const common=[p.file,p.mode,canonical,ref,release,context];
  for (const section of p.sections) {
    rows.sections.push([...common,section.line,section.title]);
  }
  for (const b of p.blocks) {
    const c=pairs.get(b);
    if (c) targets.set(c.next,b);
    if (b.tag==="muro-part" && (!b.entry || !existsSync(b.entry)))
      throw Error("Missing complete example before "+p.file+":"+b.line);
    const result=classify(p,b,c,targets.get(b));
    const row=[p.file,b.line,b.heading,b.tag,...result,canonical,release];
    rows.examples.push(row);
    const key=[b.heading,b.tag,b.body,result[0]];
    if (result[1]==="review") {manual.push(key); rows.review.push(row);}
    else methods.add(result[1]);
    if (b.tag==="ts") programs.push(key);
    for (const name of subjects(p,b)) {
      const mcp=p.file.includes("/mcp/")||p.file.endsWith("/agent-loop.md")||b.body.includes('"name":"'+name+'"')||b.body.includes('"name": "'+name+'"');
      const target=mcp && ["check","validate","sheet","light"].includes(name)?
        "mcp/tools-"+(["check","validate"].includes(name)?"verify":"ask")+".md#"+name:definition[name];
      const invocation = c?.calls.filter(call => call.args[0] === name);
      const lines = invocation?.length ? invocation.map(call => "koyu " + call.args.join(" ")) :
        b.body.split("\n").filter(line => line.includes(name));
      rows.operations.push([name, "docs/reference/" + target, ...row,
        invocation?.length ? "paired CLI" : "context or procedure", lines.join(" / ")]);
    }
  }
  rows.pages.push([...common,title,p.sections.length,p.blocks.length,[...methods].join(", "),
    manual.length+" manual blocks; prose and intent need editorial review"]);
  if (manual.length || programs.length) {
    const inputs = new Set(entries).size > 1 ? entries : entries[0];
    const digest=createHash("sha256").update(JSON.stringify([manual,programs,inputs])).digest("hex");
    const entry=[p.file,manual.length,programs.length,digest].join("\t");
    checksums.push(entry);
    if (previous.get(p.file)!==entry) changed.push(p.file);
    previous.delete(p.file);
  }
}
changed.push(...previous.keys());
const exampleHeader=["page","line","section","tag","class","verification","input or version","expected result or limitation","page reference","build"];
const headers={
  pages:["page","role","reference","reference title","build","input","subject","sections","blocks","checks","review scope"],
  sections:["page","role","reference","reference title","build","input","line","section path"],
  examples:exampleHeader,review:exampleHeader,operations:["operation mention","definition",...exampleHeader,"use","source lines"],
};
// Keep vocabulary review separate from the tables of equivalent names.
// A mention in the published text does not establish a synonym.
function vocabulary() {
  const sources = new Map(), aliases = new Map();
  for (const doc of documents) {
    const add = term => {
      if (!sources.has(term)) sources.set(term, new Set());
      sources.get(term).add(doc.file);
    };
    for (const { terms, aliases: other } of doc.termGroups) {
      const group = [...terms, ...other];
      for (const name of group) {
        add(name);
        aliases.set(name, group.filter(term => term !== name));
      }
    }
    const headings = doc.sections.map(section => section.headings.at(-1));
    for (const heading of headings) add(heading);
    const text = doc.source.split(/\r?\n/).slice(doc.sections[0].line - 1).join("\n");
    for (const id of documentedIdentifiers(headings, text)) add(id);
    for (const [word] of text.matchAll(/[\p{L}\p{N}_]+/gu))
      if (/\p{L}/u.test(word)) add(word);
  }
  return [...sources.keys()].sort().map(term =>
    [term, aliases.get(term)?.join(", ") ?? "", [...sources.get(term)].join(", ")]);
}

const out=process.argv.find(s=>s.startsWith("--out="))?.slice(6);
if (out) {
  mkdirSync(out,{recursive:true});
  headers.terms = ["term", "other names in the same row", "published pages"];
  rows.terms = vocabulary();
}
for (const [name,data] of Object.entries(rows)) {
  console.log(name,data.length);
  if (out) writeFileSync(join(out,name+".tsv"),[headers[name],...data].map(row=>row.map(x=>
    String(x).replace(/[\t\n\r]/g," ").replace(/^([=+@-])/,"'$1")).join("\t")).join("\n")+"\n");
}
if (problems.length) throw Error(problems.join("\n"));
if (process.argv[1] === fileURLToPath(import.meta.url) && process.argv.includes("--record")) writeFileSync(ledger,checksums.join("\n")+"\n");
else if (changed.length) throw Error("Review unpaired blocks and executable samples in "+changed.join(", ")+". See docs/checklists.md");
