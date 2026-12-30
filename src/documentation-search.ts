import { type Documentation, documentation, readSection } from "./documentation.js";

export const documentationAreas = [
  "muro", "drawing", "mcp", "cli", "api", "diagnostics", "validate", "form", "json",
  "reference", "howto", "examples", "glossary", "start", "why",
] as const;
export const exampleTypes = [
  "muro", "muro-part", "muro-bad", "muro-warn", "muro-fail", "muro-caution",
  "sh", "ts", "json", "json-part", "text", "yaml",
] as const;

// Only the search tool needs SQLite. Other tools still work on earlier Node 22 builds.
function createIndex(pages: Documentation["pages"]) {
  const sqlite = process.getBuiltinModule?.("node:sqlite");
  const db = sqlite && new sqlite.DatabaseSync(":memory:");
  if (!db || !sqlite.StatementSync?.prototype.iterate ||
      !db.prepare("SELECT 1 FROM pragma_module_list WHERE name = 'fts5'").get())
    throw Error("Documentation search requires SQLite FTS5. Use Node.js 22.16 or later in 22.x, or Node.js 24 or later.");
  db.exec(`CREATE VIRTUAL TABLE docs USING fts5(
    id UNINDEXED, headings, body, tokenize = 'porter unicode61 tokenchars ''_'''
  )`);
  db.exec("BEGIN");
  const insert = db.prepare("INSERT INTO docs VALUES (?, ?, ?)");
  for (const page of pages) {
    const lines = page.source.split(/\r?\n/);
    for (const [i, section] of page.sections.entries()) {
      // Each paragraph belongs to its nearest heading, even when the parent includes children.
      const next = page.sections[i + 1];
      const end = next ? Math.min(next.line - 1, section.end) : section.end;
      const headings = section.headings.join(" ");
      const text = lines.slice(section.line - 1, end).join("\n").trim();
      for (const paragraph of text.split(/\n\s*\n/))
        insert.run(section.id, headings, paragraph);
    }
  }
  db.exec("COMMIT");
  return db.prepare(`
    SELECT id, snippet(docs, 2, '', '', '', 40) AS excerpt
    FROM docs WHERE docs MATCH $query AND
      CASE WHEN $area IS NULL THEN id NOT GLOB '/why/*'
           ELSE id GLOB '/' || $area || '/*' OR id GLOB '/reference/' || $area || '/*' END
    ORDER BY rank
  `);
}

let index: ReturnType<typeof createIndex>;

function terms(query: string, glossary: string) {
  let text = query.normalize("NFKC");
  for (const [, names, translation] of glossary.matchAll(/^\| ([^\x00-\x7f]+) ([^|]+) \|/gm)) {
    if (names!.split("\u30fb").some(name => text.includes(name))) text += " " + translation;
  }
  // Quote each term so punctuation and FTS5 operators in a question stay literal.
  const tokens = text.toLowerCase().match(/(?:--)?[a-z0-9_]+(?:[.:-][a-z0-9_]+)*/g) ?? [];
  return [...new Set(tokens)].map(word => '"' + word + '"').join(" OR ");
}

export function searchDocumentation({ query, area, version }: { query: string; area?: string; version?: string }) {
  const selected = documentation(version);
  if (selected.status !== "ok") return selected;
  const { data } = selected;
  const glossary = data.pages.find(p => p.file === "docs/glossary/japanese-building-terms.md");
  const match = terms(query, glossary?.source ?? "");
  const hits = new Map<string, string>();
  if (match) {
    index ??= createIndex(data.pages);
    // Keep the first paragraph for each section in SQLite's default BM25 order.
    for (const { id, excerpt } of index.iterate({ $query: match, $area: area ?? null })) {
      if (typeof id === "string" && typeof excerpt === "string" && !hits.has(id)) hits.set(id, excerpt);
      if (hits.size === 6) break;
    }
  }
  const results = [...hits].map(([id, excerpt]) => {
    const section = readSection(id);
    if (section.status !== "ok") throw Error("Missing indexed section " + id);
    const { headings, mode, file, line, end, url, sourceUrl, examples } = section;
    return { id, headings, mode, file, line, end, url, sourceUrl,
      excerpt: section.text.startsWith(excerpt) ? section.text.slice(0, 280) : excerpt,
      exampleTypes: [...new Set(examples.map(example => example.tag))] };
  });
  return { status: results.length ? "ok" : "no_results", version: data.version,
    language: data.language, versions: data.versions, results } as const;
}

export function getDocumentation({ id, version, exampleType }: { id: string; version?: string; exampleType?: string }) {
  const section = readSection(id, version);
  if (section.status !== "ok" || !exampleType) return section;
  return { ...section, examples: section.examples.filter(example => example.tag === exampleType) };
}
