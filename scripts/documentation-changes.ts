import { changedContracts, ownsChange } from "./documentation-contracts.js";
import { isInternal } from "../website/scripts/publication.mjs";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

// Each row lists the alternative reference locations for one area.
const areas = {
  mcp: ["mcp/"],
  cli: ["cli/"],
  validation: ["validate/", "cli/validate.md", "mcp/tools-verify.md", "api/"],
  drawing: ["drawing.md", "cli/sheet.md", "form/", "mcp/tools-ask.md", "api/"],
  stairs: ["muro/vertical-circulation.md", "form/vertical-runs.md", "diagnostics/run.md", "muro/detail.md"],
  diagnostics: ["diagnostics/"],
  notation: ["muro/", "diagnostics/", "identity.md", "stability.md"],
  core: ["form/", "muro/", "json/", "identity.md", "scope.md", "stability.md", "diagnostics/", "api/"],
  schema: ["muro/", "drawing.md", "json/"],
  api: ["api/"],
  other: [""],
};

function area(file: string): keyof typeof areas {
  if (/^src\/mcp(?:-|\.)/.test(file)) return "mcp";
  if (/^src\/(cli|migrate)\.ts$/.test(file)) return "cli";
  if (/^src\/(validate|analysis)\//.test(file)) return "validation";
  if (/^src\/(draw\/|drawing-|printed-geometry\.|geometry-audit\.)/.test(file)) return "drawing";
  if (/^src\/core\/(stair|run-|vertical\.)/.test(file)) return "stairs";
  if (file === "src/core/diagnose.ts") return "diagnostics";
  if (/^src\/core\/(parse|vocabulary|row-fields)\.ts$/.test(file)) return "notation";
  if (/^src\/(core\/|file-source\.|parse-file\.)/.test(file)) return "core";
  if (file === "src/schema.json") return "schema";
  if (/^src\/[^/]+\.ts$/.test(file)) return "api";
  return "other";
}

export function checkDocumentation(base: string, cwd = process.cwd()) {
  const git = (...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8" });
  const revision = git("rev-parse", "--verify", "--end-of-options", base + "^{commit}").trim();
  const files = (s: string) => s.split("\0").filter(Boolean);
  const roots = ["--", "src", "docs", "test", "examples", "skills", "editors", "export/ifc/koyu_ifc"];
  const diff = (...args: string[]) => files(git("diff", "--no-renames", "--name-only", "-z", ...args, revision, ...roots));
  const added = files(git("ls-files", "-z", "--others", "--exclude-standard", ...roots));
  const changes = [...diff(), ...added];
  const exists = (file: string) => existsSync(resolve(cwd, file));
  const read = (file: string) => readFileSync(resolve(cwd, file), "utf8");
  const created = new Set([...added, ...diff("--diff-filter=A")]);
  const baseline = new Map<string, string>();
  const before = (file: string) => {
    if (!baseline.has(file)) baseline.set(file, created.has(file) ? "" : git("show", revision + ":" + file));
    return baseline.get(file)!;
  };
  const textChange = (f:string) => exists(f) && read(f).trim() &&
    read(f).replace(/\s+/g,"")!==before(f).replace(/\s+/g,"");
  const pages = changes.filter(f => f.startsWith("docs/reference/") && f.endsWith(".md") && textChange(f))
    .map(f => f.slice("docs/reference/".length));
  const tests = changes.filter(f => /^test\/.+\.test\.ts$/.test(f) && textChange(f));
  const decisions = [...created].filter(f => /^docs\/decisions\/[^/]+\.md$/.test(f)).map(read);
  const exception = (key:string) => decisions.flatMap(d=>d.split(/\r?\n/)).find(line=>{
    const header = "Documentation unchanged ("+key+") ";
    if (!line.startsWith(header)) return false;
    const [file,...reason] = line.slice(header.length).split(" ");
    if (!file || !tests.includes(file) || !reason.join(" ").trim()) return false;
    const old=before(file).split("\n").map(l=>l.trim());
    return read(file).split("\n").some(l=>!old.includes(l.trim()) && /^\s*assert[.(]/.test(l));
  });
  const affected = new Map<string, string[]>();
  const missing:string[] = [];
  const subjects=new Set<string>();
  for (const file of changes) {
    if (!file.startsWith("src/")) {
      const key = /^export\/ifc\/koyu_ifc\/.*\.py$/.test(file) ? "ifc" :
        /^editors\/vscode\/(extension\.js|package\.json)$/.test(file) ? "editor" : "";
      if (key) {
        const path = key==="editor" ? "docs/reference/cli/editor.md" : "docs/why/ifc4-coverage.md";
        if (!(changes.includes(path) && textChange(path)) && !exception(key)) missing.push(file+" needs "+path);
      }
      if (/^examples\/.*\.muro$/.test(file)) {
        const prior = before(file), current = exists(file)?read(file):"";
        const content = (s:string)=>s.replace(/^\s*#.*$/gm,"").trim();
        if (content(prior)!==content(current)) {
          const name=file.split("/")[1]!.replace(/\.muro$/,"");
          const path="docs/examples/"+name+".md";
          if (exists(path) && !(changes.includes(path) && textChange(path)) && !exception("examples"))
            missing.push(file+" needs "+path);
          subjects.add("examples/"+name);
        }
      }
      if (file.startsWith("skills/") || file.startsWith("editors/")) console.log("Check examples, grammar and skill restrictions:",file);
      continue;
    }
    const old=before(file), now=exists(file)?read(file):"";
    const key=area(file);
    const contracts=changedContracts(file,old,now);
    for (const change of contracts) {
      if (change.name==="KOYU_VERSION") {
        for (const page of ["cli/index.md","mcp/protocol.md"]) {
          if (!pages.includes(page)) missing.push("KOYU_VERSION needs "+page);
        }
        continue;
      }
      subjects.add(change.name);
      if (pages.some(page=>ownsChange(change,page,before("docs/reference/"+page),read("docs/reference/"+page)))) continue;
      if (change.domain!=="version" && change.domain!=="ATTR_LEDGER" && exception(key)) continue;
      missing.push(file+" needs the defining section for "+[change.domain,change.owner,change.name].filter(Boolean).join(" "));
    }
    const withoutRelease = (s:string)=>s.replace(/^export const KOYU_VERSION = "[0-9.]+";$/m,"");
    if (file==="src/core/model.ts" && withoutRelease(now)===withoutRelease(old)) continue;
    if (!affected.has(key)) affected.set(key, []);
    affected.get(key)!.push(file);
  }
  for (const [key, paths] of affected) {
    const locations=areas[key as keyof typeof areas];
    const matches=pages.filter(page=>locations.some(p=>p.endsWith(".md")?p===page:page.startsWith(p)));
    if (matches.length) { console.log(key,matches.join(", ")); continue; }
    const waiver=key==="schema"?undefined:exception(key);
    if (waiver) { console.log("Review evidence:",waiver); continue; }
    missing.push(key+" ("+paths.join(", ")+") needs an update in "+(locations.join(" or ") || "a published reference"));
  }
  const docs = !subjects.size ? [] : files(git("ls-files","--cached","--others","--exclude-standard","-z","--","docs","skills"))
    .filter(f=>f.endsWith(".md") && !isInternal(f) && exists(f));
  const sources = new Map(docs.map(f=>[f,read(f)]));
  for (const name of subjects) {
    const mentions = [...sources].filter(([,s])=>s.includes(name)).map(([file])=>file);
    console.log("Review references to "+name+": "+mentions.join(", "));
  }
  if (missing.length) throw Error(missing.join("\n") + "\nSee docs/checklists.md for documentation review.");
  console.log("Checked documentation changes against " + revision);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const base = process.argv[2] || execFileSync("git", ["merge-base", "origin/main", "HEAD"], { encoding: "utf8" }).trim();
  checkDocumentation(base);
}
