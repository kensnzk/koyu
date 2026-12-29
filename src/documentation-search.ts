import { documentation, readSection } from "./documentation.js";

export const documentationAreas = [
  "muro", "drawing", "mcp", "cli", "api", "diagnostics", "validate", "form", "json",
  "reference", "howto", "examples", "glossary", "start", "why",
] as const;
export const exampleTypes = [
  "muro", "muro-part", "muro-bad", "muro-warn", "muro-fail", "muro-caution",
  "sh", "ts", "json", "json-part", "text", "yaml",
] as const;

function words(text: string): string[] {
  return text.toLowerCase().match(/(?:--)?[a-z0-9_]+(?:[.:-][a-z0-9_]+)*/g) ?? [];
}

// The first glossary column contains Japanese spellings followed by the English term.
function terms(query: string, glossary: string) {
  let text = query.normalize("NFKC");
  for (const [, names, translation] of glossary.matchAll(/^\| ([^\x00-\x7f]+) ([^|]+) \|/gm)) {
    if (names!.split("\u30fb").some(name => text.includes(name))) text += " " + translation;
  }
  const tokens = words(text);
  return new Set(tokens.filter(t => tokens.length === 1 ||
    !/^(a|an|and|are|as|at|by|can|do|does|for|from|how|i|in|is|of|on|or|the|to|use|what|when|where|which|with)$/.test(t)));
}

export function searchDocumentation({ query, area, version }: { query: string; area?: string; version?: string }) {
  const selected = documentation(version);
  if (selected.status !== "ok") return selected;
  const { data } = selected;
  const glossary = data.pages.find(p => p.file === "docs/glossary/japanese-building-terms.md");
  const keywords = terms(query, glossary?.source ?? "");
  // A phrase such as "roof plan" is more specific than its individual words.
  const ordered = [...keywords];
  const phrases = ordered.slice(1).map((word, i) => ordered[i] + " " + word);
  const matches: { id: string; body: string; hits: [string, number][] }[] = [];
  const frequency = new Map<string, number>();
  for (const page of data.pages) {
    const path = page.sections[0]!.id;
    if (area && !path.startsWith("/" + area + "/") && !path.startsWith("/reference/" + area + "/")) continue;
    if (!area && path.startsWith("/why/")) continue;
    const lines = page.source.split(/\r?\n/);
    const title = words(page.sections[0]!.headings[0]!);
    for (const [i, section] of page.sections.entries()) {
      // Rank the section that states the rule, not all its ancestors.
      const next = page.sections[i + 1];
      const end = next ? Math.min(next.line - 1, section.end) : section.end;
      const body = lines.slice(section.line, end).join("\n").trim();
      const heading = words(section.headings.at(-1)!);
      const counts = new Map<string, number>();
      for (const word of words(body)) {
        if (keywords.has(word)) counts.set(word, (counts.get(word) ?? 0) + 1);
      }
      const lower = body.toLowerCase();
      const phraseMatch = phrases.some(p => lower.includes(p) || heading.join(" ").includes(p));
      const hits: [string, number][] = [];
      for (const word of keywords) {
        const count = counts.get(word) ?? 0;
        const inHeading = heading.some(w => w === word || w.replace(/ies$/, "y").replace(/ed$/, "e") === word);
        if (!count && !inHeading) continue;
        // A section name or a table key usually defines the term. Repetitions matter less.
        let weight = Math.log2(1 + count) + Number(title.includes(word));
        if (section.id.endsWith("/" + word + "/") || section.id.endsWith("#" + word)) weight += 6;
        else if (inHeading) weight += heading[0] === word ? 5 : 4;
        else if (lower.includes("| `" + word + "` |")) weight += 3;
        else if (section.identifiers.some(id => id.toLowerCase() === word)) weight += 1;
        hits.push([word, phraseMatch ? 2 * weight : weight]);
        frequency.set(word, (frequency.get(word) ?? 0) + 1);
      }
      if (hits.length) matches.push({ id: section.id, body: body || lines[section.line - 1]!, hits });
    }
  }

  // Prefer terms that occur in fewer sections, such as an argument name or diagnostic.
  const ranked = matches.map(({ id, body, hits }) => {
    let score = 0;
    let best = 0, offset = 0;
    for (const [word, weight] of hits) {
      const value = weight * Math.log2(1 + matches.length / frequency.get(word)!);
      score += value;
      if (value > best) { best = value; offset = body.toLowerCase().indexOf(word); }
    }
    if (id.startsWith("/reference/")) score *= 1.5;
    const start = Math.max(0, offset - 90);
    return { id, score, excerpt: body.slice(start, start + 280) };
  });
  const results = ranked.sort((a, b) => b.score - a.score).slice(0, 6).map(({ id, excerpt }) => {
    const section = readSection(id);
    if (section.status !== "ok") throw Error("Missing indexed section " + id);
    const { headings, mode, file, line, end, url, sourceUrl, examples } = section;
    return { id, headings, mode, file, line, end, url, sourceUrl, excerpt,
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
