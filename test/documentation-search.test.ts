import assert from "node:assert/strict";
import { test } from "node:test";
import { documentation } from "../src/documentation.js";
import { getDocumentation, searchDocumentation } from "../src/documentation-search.js";

function search(query: string, area?: string) {
  const found = searchDocumentation({ query, area });
  assert.equal(found.status, "ok", query);
  assert.ok(found.results.length <= 6);
  return found.results.map(r => r.id);
}

test("documentation search ranks definitions and matches published Japanese terms and variants", () => {
  const cases = [
    ["muro/vertical-circulation/#variable-width-and-spiral-stairs", "spiral stair", "螺旋階段", "らせん階段", "らせん状の階段の指定方法"],
    ["muro/window/#default-sill-height", "window sill", "窓台", "窓下端", "窓の下端"],
    ["muro/mode/#unwritten-boundaries", "unresolved boundary", "未決境界", "未確定境界", "未確定の境界"],
    ["muro/grid/", "grid", "通り芯", "通芯"],
    ["muro/grid/#rotated-orthogonal-frames", "rotated grid", "通り芯を回転", "斜めのグリッド"],
    ["mcp/tools-write/#write_layer", "allowErrors", "write_layer", "allowErrors の既定値"],
    ["diagnostics/opn/#opn05", "OPN05"],
    ["muro/detail/#standalone-parts", "angle:0"],
  ];
  for (const [id, ...queries] of cases) {
    for (const query of queries) assert.equal(search(query)[0], "/reference/" + id, query);
  }
  for (const query of ["Which version of muro should I write for a new file?", "新規ファイルの推奨版", "新しい建物に記す版と省略時の版"])
    assert.ok(search(query).slice(0, 3).includes("/reference/muro/version/"), query);
});

test("equivalent names in every published term row find the same sections", () => {
  const snapshot = documentation();
  assert.equal(snapshot.status, "ok");
  const seen = new Set<string>();
  for (const { terms, aliases } of snapshot.data.termGroups) {
    const expected = search(terms[0]!);
    const names = [...terms, ...aliases];
    for (const name of names) {
      const key = name.normalize("NFKC").toLowerCase();
      assert.ok(!seen.has(key), "Ambiguous glossary name: " + name);
      assert.deepEqual(search(name), expected, name);
    }
    for (const name of names) seen.add(name.normalize("NFKC").toLowerCase());
  }
});

test("area measures, international spellings and literal identifiers remain distinct", () => {
  const total = search("gross floor area", "cli");
  assert.equal(total[0], "/reference/cli/site/#output");
  for (const name of ["GFA", "GFA.", "ＧＦＡ", "total floor area", "延床面積", "延べ面積"])
    assert.deepEqual(search(name, "cli"), total);
  assert.notDeepEqual(search("FAR", "cli"), total);
  assert.deepEqual(search("FAR"), search("floor area ratio"));
  assert.equal(search("RCP", "drawing")[0], "/reference/drawing/#drawing-definitions");
  assert.equal(search("story", "muro")[0], "/reference/muro/level/");
  assert.deepEqual(search("lift"), search("elevator"));
  assert.equal(search("壁厚")[0], "/reference/form/bodies/#wall-thickness-and-z-range");
  assert.equal(search("1mm²")[0], "/reference/form/constants/#tolerances--seven");
  assert.equal(search("エントランスホール", "examples")[0], "/examples/office/#source");
  for (const query of ["notGFA", "GFA_limit", "GFA2", "GFA.notAField"])
    assert.equal(searchDocumentation({ query }).status, "no_results");
});

test("every documented identifier is searchable within the published collection", () => {
  const snapshot = documentation();
  assert.equal(snapshot.status, "ok");
  const ids = new Set(snapshot.data.pages.flatMap(p => p.sections.flatMap(s => s.identifiers)));
  assert.ok(ids.has("--strict"));
  assert.ok(!ids.has("--absorbing-the-remainder"), "a heading anchor is not a CLI flag");
  for (const query of ids) {
    const found = searchDocumentation({ query });
    if (found.status === "no_results") search(query, "why");
    else assert.equal(found.status, "ok", query);
  }
});

test("FTS5 stems English words, accepts plain text and returns each section once", () => {
  const ids = search("sill");
  assert.deepEqual(search("sills"), ids);
  assert.deepEqual(search('SILL") *'), ids);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(searchDocumentation({ query: '"(*)' }).status, "no_results");
  const matches = searchDocumentation({ query: "sill", area: "muro" });
  assert.equal(matches.status, "ok");
  assert.match(matches.results[0]!.excerpt, /2000 mm/);
  for (const hit of matches.results) {
    assert.ok(hit.id.startsWith("/reference/muro/"));
    const section = getDocumentation({ id: hit.id, version: matches.version });
    assert.equal(section.status, "ok");
    assert.ok(hit.excerpt && section.text.includes(hit.excerpt));
  }
});

test("roof crop queries find both the syntax and the drawing entry version rule", () => {
  const bounds = "/reference/drawing/#dimensions-selection-and-references";
  const version = "/reference/drawing/#drawing-entries-and-reusable-frames";
  for (const query of ["How do I crop a roof plan?", "Can I clip a roof plan to a rectangle?",
    "屋根図の切り抜き", "屋根伏図のトリミング", "屋根伏図を一部だけ切り抜くにはどのファイルの版が必要か"]) {
    const first = search(query).slice(0, 3);
    assert.ok(first.includes(bounds) && first.includes(version), query);
  }
  const crop = getDocumentation({ id: bounds });
  const entry = getDocumentation({ id: version });
  assert.equal(crop.status, "ok");
  assert.equal(entry.status, "ok");
  assert.match(crop.text, /crop:x1,y1,x2,y2/);
  assert.ok(crop.related.includes(version));
  assert.match(entry.text, /drawing 1\.1\.0[\s\S]*roof plan with `crop`[\s\S]*entry header/);
});

test("area and example filters preserve the snapshot, source lines, exceptions and paired output", () => {
  assert.ok(search("wall").every(id => !id.startsWith("/why/")));
  assert.ok(search("wall", "why").every(id => id.startsWith("/why/")));
  const result = searchDocumentation({ query: "doors", area: "cli" });
  assert.equal(result.status, "ok");
  assert.ok(result.results.every(r => r.id.startsWith("/reference/cli/")));
  const hit = result.results.find(r => r.id === "/reference/cli/doors/");
  assert.ok(hit && hit.exampleTypes.includes("sh"));
  const full = getDocumentation({ id: hit.id });
  const filtered = getDocumentation({ id: hit.id, version: result.version, exampleType: "sh" });
  assert.equal(full.status, "ok");
  assert.equal(filtered.status, "ok");
  assert.ok(hit.excerpt.length && full.text.includes(hit.excerpt));
  assert.deepEqual(full.headings, hit.headings);
  assert.equal(full.sourceUrl, hit.sourceUrl);
  assert.equal(full.line, hit.line);
  assert.equal(full.end, hit.end);
  assert.deepEqual(filtered.examples, full.examples.filter(e => e.tag === "sh"));
  assert.ok(filtered.examples.some(e => e.output && e.output > e.end && e.output <= full.end));
  assert.equal(filtered.text, full.text);
  assert.match(filtered.text, /unevaluated/);
});

test("missing documentation, unavailable versions and unsupported syntax are distinct", () => {
  const distinction = getDocumentation({ id: search("未対応と未評価の区別")[0]! });
  assert.equal(distinction.status, "ok");
  assert.match(distinction.text, /no_results[\s\S]*unsupported[\s\S]*indeterminate/);
  assert.equal(searchDocumentation({ query: "nonexistent_xyz" }).status, "no_results");
  assert.equal(searchDocumentation({ query: "grid", version: "missing" }).status, "version_unavailable");
  assert.equal(getDocumentation({ id: "/reference/muro/grid/", version: "missing" }).status, "version_unavailable");
  for (const id of ["package.json", "../docs/checklists.md", "file:///etc/hosts", "https://example.com"])
    assert.equal(getDocumentation({ id }).status, "section_unavailable");
  const section = getDocumentation({ id: "/reference/muro/grid/#named-lines-and-their-intersections" });
  assert.equal(section.status, "ok");
  assert.match(section.text, /Offsets on a separately declared .* are unsupported/);
});
