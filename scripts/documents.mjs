import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path/posix";
import GithubSlugger from "github-slugger";
import { isInternal } from "../website/scripts/publication.mjs";

function* markdown(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a,b) => a.name < b.name ? -1 : 1)) {
    const file = dir + "/" + entry.name;
    if (isInternal(file)) continue;
    if (entry.isDirectory()) yield* markdown(file);
    else if (file.endsWith(".md")) yield file;
  }
}

// Headings in a code sample are part of the sample, never a section boundary.
function page(file) {
  const source = readFileSync(file, "utf8");
  const lines = source.split(/\r?\n/);
  const blocks = [], sections = [], parents = [], termGroups = [];
  const slugs = new GithubSlugger();
  let entry;
  for (let i = 0; i < lines.length; i++) {
    // Fenced samples are skipped below. Only explicit Term tables define aliases.
    if (lines[i].startsWith("| Term | Other names |")) {
      for (let j = i + 2; lines[j]?.startsWith("|"); j++) {
        const [, first, second] = lines[j].split("|");
        const terms = first.trim().split(", ");
        const aliases = second.trim() === "—" ? [] : second.trim().split(", ");
        if (terms.length === 1 && !aliases.length) continue;
        for (const name of [...terms, ...aliases]) {
          if (!/^[\p{L}\p{N} _-]+$/u.test(name.normalize("NFKC")))
            throw Error(file + ":" + (j + 1) + " invalid glossary name: " + name);
        }
        termGroups.push({ terms, aliases });
      }
    }
    const h = /^(#{1,6})\s+(.+)/.exec(lines[i]);
    if (h) {
      parents.length = h[1].length - 1;
      const explicit = /\s+\{#([^}]+)\}\s*$/.exec(h[2]) ?? /^<a id="([^"]+)"><\/a>$/.exec(lines[i-1]);
      const name = h[2].replace(/\s+\{#[^}]+\}\s*$/, "");
      parents.push(name);
      // Docusaurus renders the page title without an id.
      const anchor = parents.length === 1 ? "" : explicit?.[1];
      if (anchor) slugs.slug(anchor);
      sections.push({ line: i + 1, title: parents.join(" / "), headings: [...parents], anchor });
    }
    const open = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(lines[i]);
    if (!open) {
      const link = /\[(?:a complete (?:example|entry)|complete (?:building entry|final stage))\]\(([^)]+\.muro)\)/.exec(lines[i]);
      if (link) entry = join(dirname(file), link[1]);
      continue;
    }
    const close = new RegExp("^ {0,3}" + open[1][0] + "{" + open[1].length + ",}\\s*$");
    const line = i + 1;
    while (++i < lines.length && !close.test(lines[i])) {}
    if (i === lines.length) throw Error(file + ":" + line + " unclosed example");
    blocks.push({file, line, end:i+1, tag:open[2].trim(), entry, body: lines.slice(line, i).join("\n"),
      heading: parents.join(" / "), index: blocks.length + 1 });
  }
  // Reserve authored IDs first, then number repeated headings within this page.
  for (const section of sections) {
    section.anchor ??= slugs.slug(section.headings.at(-1).replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").trim());
  }
  return { file, source, blocks, sections, termGroups, mode: /^mode:\s*(.+)/m.exec(source)?.[1] };
}

export const documents = Array.from(markdown("docs"), page);
export const example = (file, tag = "muro", i = 0) => {
  const sample = documents.find(p => p.file === "docs/" + file + ".md")?.blocks.filter(b => b.tag === tag)[i];
  if (!sample) throw Error("No " + tag + " example " + i + " in " + file);
  return sample.body;
};

export function documentedIdentifiers(headings, prose) {
  const identifiers = new Set();
  for (const heading of headings) {
    const name = /^(?:koyu )?([a-z][\w./-]*)$/.exec(heading);
    if (name) identifiers.add(name[1]);
  }
  for (const match of prose.matchAll(/`(?:koyu )?([A-Za-z_][\w./-]*)(?=[:( `])|(?<![\w#-])--[a-z][\w-]*|\b[A-Z]{3}\d{2}\b/g))
    identifiers.add(match[1] ?? match[0]);
  return [...identifiers];
}
