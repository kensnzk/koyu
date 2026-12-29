// Build the offline copy from the same Markdown and example pairs as the site and CI.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path/posix";
import { CANONICAL_FORMAT, KOYU_VERSION } from "../dist/core/model.js";
import { drawingVersion, previousDrawingVersion, legacyDrawingVersion } from "../dist/draw/view-fields.js";
import { commands } from "./documentation-commands.mjs";
import { documents } from "./documents.mjs";

function sectionId(file, anchor) {
  const path = file.slice("docs".length, -3).replace(/\/index$/, "") + "/";
  return anchor ? path + "#" + anchor : path;
}

function references(file, prose) {
  const related = new Set();
  for (const [, target] of prose.matchAll(/\[[^\]]*\]\(([^\s)]+)/g)) {
    if (/^(?:[a-z]+:|\/\/)/i.test(target)) continue;
    const [path, anchor] = target.split("#");
    const dest = path ? join(dirname(file), decodeURI(path)) : file;
    if (dest.startsWith("docs/") && dest.endsWith(".md")) related.add(sectionId(dest, decodeURIComponent(anchor ?? "")));
  }
  return [...related];
}

function page({ file, source, mode, sections, blocks }, pairs) {
  const lines = source.split(/\r?\n/);
  const last = lines.length - (lines.at(-1) === "" ? 1 : 0);
  const examples = blocks.map(block => {
    const { line, end, tag } = block;
    lines.fill("", line - 1, end); // A link in a code example is not a page reference.
    const pair = pairs.get(block);
    if (pair) return { line, end, tag, check: "cli", output: pair.next.line };
    const check = tag === "ts" ? "typescript" :
      /^muro(?:-bad|-warn|-caution|-fail)?$/.test(tag) ? "guide" : undefined;
    return { line, end, tag, check };
  });
  const entries = sections.map(({ headings, line, anchor }, i) => {
    // Include every child, stopping before the next sibling or ancestor.
    const next = sections.slice(i + 1).find(s => s.headings.length <= headings.length);
    let end = next ? next.line - 1 : last;
    if (next && lines[end - 1]?.startsWith('<a id="')) end--;
    const prose = lines.slice(line - 1, end).join("\n");
    const identifiers = new Set();
    for (const heading of headings) {
      const name = /^(?:koyu )?([a-z][\w./-]*)$/.exec(heading);
      if (name) identifiers.add(name[1]);
    }
    for (const match of prose.matchAll(/`(?:koyu )?([A-Za-z_][\w./-]*)(?=[:( `])|--[a-z][\w-]*|\b[A-Z]{3}\d{2}\b/g))
      identifiers.add(match[1] ?? match[0]);
    return { id: sectionId(file, anchor), headings, line, end, identifiers: [...identifiers], related: references(file, prose) };
  });
  return { file, mode, source, sections: entries, examples };
}

function git(...args) {
  const result = spawnSync("git", args, { encoding: "utf8" });
  return result.status === 0 ? result.stdout.trim() : null;
}

function bundle() {
  const { version, muro } = JSON.parse(readFileSync("package.json", "utf8"));
  if (version !== KOYU_VERSION) throw Error("Package and processor versions differ");
  const { pairs, problems } = commands(documents);
  if (problems.length) throw Error(problems.join("\n"));
  const pages = documents.map(doc => page(doc, pairs));
  const ids = new Set();
  for (const { sections } of pages) for (const { id } of sections) {
    if (ids.has(id)) throw Error("Duplicate documentation section " + id);
    ids.add(id);
  }
  for (const { sections } of pages) for (const { id, related } of sections)
    for (const link of related) if (!ids.has(link)) throw Error(id + " links to missing section " + link);

  const drawing = { reads: [legacyDrawingVersion, previousDrawingVersion, drawingVersion], newest: drawingVersion };
  const data = { versions: { koyu: version, muro, drawing, canonical: CANONICAL_FORMAT }, language: "en", pages };
  const revision = existsSync(".git") && git("status", "--porcelain", "--untracked-files=normal") === ""
    ? git("rev-parse", "HEAD") : null;
  const released = revision && git("rev-parse", "--verify", "refs/tags/v" + version + "^{commit}") === revision;
  const local = () => "local-" + createHash("sha256").update(JSON.stringify(data)).digest("hex");
  return { version: released ? version : revision ?? local(), revision, ...data };
}

writeFileSync("dist/documentation.json", JSON.stringify(bundle()));
