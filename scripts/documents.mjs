import { readdirSync, readFileSync } from "node:fs";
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
  const blocks = [], sections = [], parents = [];
  for (let i = 0; i < lines.length; i++) {
    const h = /^(#{1,6})\s+(.+)/.exec(lines[i]);
    if (h) {
      parents.length = h[1].length - 1;
      const explicit = /\s+\{#([^}]+)\}\s*$/.exec(h[2]) ?? /^<a id="([^"]+)"><\/a>$/.exec(lines[i-1]);
      const name = h[2].replace(/\s+\{#[^}]+\}\s*$/, "");
      parents.push(name);
      // Docusaurus renders the page title without an id.
      const anchor = parents.length === 1 ? "" : explicit?.[1] ??
        name.trim().toLowerCase().replace(/[^\p{L}\p{N}_\s-]/gu, "").replace(/\s/g, "-");
      sections.push({ line: i + 1, title: parents.join(" / "), headings: [...parents], anchor });
    }
    const open = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(lines[i]);
    if (!open) continue;
    const close = new RegExp("^ {0,3}" + open[1][0] + "{" + open[1].length + ",}\\s*$");
    const line = i + 1;
    while (++i < lines.length && !close.test(lines[i])) {}
    if (i === lines.length) throw Error(file + ":" + line + " unclosed example");
    blocks.push({file, line, end:i+1, tag:open[2].trim(), body: lines.slice(line, i).join("\n"),
      heading: parents.join(" / "), index: blocks.length + 1 });
  }
  return { file, source, blocks, sections, mode: /^mode:\s*(.+)/m.exec(source)?.[1] };
}

export const documents = Array.from(markdown("docs"), page);
export const example = (file, tag = "muro", i = 0) => {
  const sample = documents.find(p => p.file === "docs/" + file + ".md")?.blocks.filter(b => b.tag === tag)[i];
  if (!sample) throw Error("No " + tag + " example " + i + " in " + file);
  return sample.body;
};
