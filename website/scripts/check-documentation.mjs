// Check what Docusaurus actually published, including headings below the site's search depth.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { sep } from "node:path";
import { load } from "cheerio";

const read = path => readFileSync(path, "utf8");
const { pages } = JSON.parse(read("dist/documentation.json"));
const published = readdirSync("website/.generated/docs", { recursive: true }).filter(f => f.endsWith(".md"));
assert.deepEqual(pages.map(p => p.file).sort(), published.map(f => "docs/" + f.replaceAll(sep, "/")).sort(),
  "Different site and package pages");

for (const { file, sections } of pages) {
  const path = sections[0].id;
  const $ = load(read("website/build" + path + "index.html"));
  const headings = $("article").find("h1,h2,h3,h4,h5,h6").toArray().map(h => {
    const anchor = $(h).attr("id");
    return [Number(h.name[1]), path + (anchor ? "#" + anchor : "")];
  });
  assert.deepEqual(sections.map(s => [s.headings.length, s.id]), headings, file);
  const links = $("article .markdown a[href]").not(".hash-link").toArray()
    .map(a => $(a).attr("href")).filter(href => href.startsWith("/") || href.startsWith("#"))
    .map(href => href.startsWith("#") ? path + href : href);
  assert.deepEqual(new Set(sections[0].related), new Set(links), file + " documentation links");
}
console.log("Matched the packaged headings on " + pages.length + " published pages");
