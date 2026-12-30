// Internal reader for the single snapshot shipped with this installation.
import { readFileSync } from "node:fs";

interface Section {
  id: string;
  line: number;
  end: number;
  headings: string[];
  identifiers: string[];
  related: string[];
}

export interface Example {
  line: number;
  end: number;
  tag: string;
  check?: "cli" | "typescript" | "guide";
  output?: number;
}

export interface Documentation {
  version: string;
  revision: string | null;
  termGroups: { terms: string[]; aliases: string[] }[];
  versions: {
    koyu: string;
    muro: { reads: string[]; newest: string; undeclared: string };
    drawing: { reads: string[]; newest: string };
    canonical: string;
  };
  language: string;
  pages: { file: string; source: string; mode: string; sections: Section[]; examples: Example[] }[];
}

let snapshot: Documentation | undefined;

export function documentation(version?: string) {
  const data = snapshot ??= JSON.parse(readFileSync(new URL("../dist/documentation.json", import.meta.url), "utf8")) as Documentation;
  if (version !== undefined && version !== data.version)
    return { status: "version_unavailable", requested: version, available: data.version } as const;
  return { status: "ok", data } as const;
}

export function readSection(id: string, version?: string) {
  const selected = documentation(version);
  if (selected.status !== "ok") return selected;
  const { data } = selected;
  for (const page of data.pages) {
    const section = page.sections.find(s => s.id === id);
    if (!section) continue;
    const { line, end } = section;
    return {
      status: "ok", ...section, version: data.version, versions: data.versions,
      language: data.language, mode: page.mode, file: page.file,
      url: "https://docs.koyucore.dev" + id,
      sourceUrl: data.revision
        ? `https://github.com/kensnzk/koyu/blob/${data.revision}/${page.file}?plain=1#L${line}-L${end}`
        : null,
      examples: page.examples.filter(b => line <= b.line && b.end <= end),
      text: page.source.split(/\r?\n/).slice(line - 1, end).join("\n"),
    } as const;
  }
  return { status: "section_unavailable", id, version: data.version } as const;
}
