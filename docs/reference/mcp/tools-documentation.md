---
title: MCP tools for the installed documentation
mode: reference
---

# MCP tools for the installed documentation

These tools read the [offline documentation](../api/index.md#offline-documentation).
Neither accepts a file path, fetches another version, evaluates a model
or runs a published example. Omit `version` to use the installed snapshot.
To repeat a lookup, pass its exact `version` string (1–128 characters).

## search_documentation

| Argument | Required | Contents |
|---|---|---|
| `query` | yes | A question or search terms, 1–512 characters |
| `area` | no | The part of the documentation to search |
| `version` | no | Documentation version |

For a specific rule, try the declaration, argument or diagnostic code.
Search covers the headings, text, tables and examples on published pages.
Any name in a [glossary](../../glossary.md) or [regional terminology](../../glossary/japanese-building-terms.md)
row searches all the phrases in its `Term` column. For example, `GFA`
searches for both `gross floor area` and `total floor area`. The longest
matching name takes precedence. Lookup ignores case and normalizes character width.

Other words, identifiers and diagnostic codes are searchable directly.
Any of the search terms can match. Results quote the published text.

The first search builds an in-memory SQLite FTS5 index of paragraphs
and their headings. SQLite ranks matches by [BM25](https://sqlite.org/fts5.html#the_bm25_function)
with its default weights. Each section appears once, at its best matching
paragraph. Use `area` to restrict the search to the specification you need.
See the [Node.js requirements](../../howto/install-mcp.md).

Use `area: "reference"` for the entire reference or select `muro`,
`drawing`, `mcp`, `cli`, `api`, `diagnostics`, `validate`, `form` or `json`.
Other areas are `start`, `howto`, `examples`, `glossary` and `why`.
Omitting `area` searches all but `why` (background explanations).

The `results` array contains up to six sections. Each has an `id`,
`headings` from page title to section, document role (`mode`), `excerpt`,
`exampleTypes` and [source fields](#sources). If SQLite returns only a
heading, the excerpt includes the start of the section. Read the full
section before applying a rule.

## get_documentation

| Argument | Required | Contents |
|---|---|---|
| `id` | yes | Exact section ID returned by search, 1–512 characters |
| `version` | no | Documentation version returned by search |
| `exampleType` | no | One code block tag from the search result's `exampleTypes` |

`text` contains the section's Markdown, including subsections.
`related` lists linked section IDs. Use them to check prerequisites
and exceptions. The result also gives the `id`, `headings`, `mode`,
`identifiers` and [source fields](#sources).

`exampleType` filters the `examples` array only. The text stays intact
even if the filter returns no examples. Each example gives the source
`line`, `end` and `tag`. A recorded `check` identifies an automated
verification. Its absence leaves the example's verification unspecified.

| Tag | Contents |
|---|---|
| `muro`, `muro-part` | A complete input or a fragment needing other declarations |
| `muro-bad`, `muro-warn` | An intentional consistency error or warning |
| `muro-fail`, `muro-caution` | A validation violation or caution |
| `sh`, `ts` | Shell commands or TypeScript |
| `json`, `json-part`, `yaml`, `text` | Data, excerpts, syntax or output |

## Results and sources {#sources}

Read `content[0].text` for the human-readable result. Programs can read
`structuredContent` directly. On success, `content[1].text` contains the
same data encoded as JSON.

Both tools report the documentation `version` and `language` on success.
`versions.koyu` identifies the processor. The `muro`, `drawing` and
`canonical` entries in `versions` describe the [file formats](../stability.md).
Use `versions.muro.newest` for a new building entry.

For a citation, keep the section ID, documentation version, `file` and
inclusive source lines `line` to `end`. The `sourceUrl` links to those
lines at the source commit when available. Otherwise it is `null`.
The `url` opens the live site, which may have changed.

| Status | Meaning |
|---|---|
| `ok` | Search found matches or retrieval found the requested section. |
| `no_results` | Search found no match. Try a different term or omit `area`. |
| `version_unavailable` | The requested version differs from `available`. |
| `section_unavailable` | The section ID is unknown in this snapshot. Search again. |

Unknown versions and IDs set `isError`. Invalid arguments also produce
[tool errors](protocol.md) and may have no structured status.

### No results, unsupported syntax and indeterminate outcomes

- `no_results` describes a search. It gives no evidence for or against support.
- Describe syntax as unsupported only when the specification excludes it. For example,
  [a separately declared axis](../muro/grid.md#named-lines-and-their-intersections)
  does not accept offsets.
- An `indeterminate` rule or subject outcome describes an assessment of one
  model. Inspect [`validate`](tools-verify.md#states). In
  [spatial mode](../muro/mode.md#questions-and-assessment), for example,
  the rules remain unevaluated and the report is incomplete.
