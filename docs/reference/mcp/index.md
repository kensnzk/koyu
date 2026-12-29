---
title: koyu-mcp
mode: reference
---

# koyu-mcp

`@kensnzk/koyu` installs `koyu-mcp` alongside the [CLI](../cli/index.md).
[Connect an MCP client](../../howto/install-mcp.md) to read, edit and inspect
buildings and drawing sets.

<a id="what-it-is"></a>
<a id="registering-it"></a>

## Server and file paths {#it-is-stateless}

The server uses [JSON-RPC over stdio](protocol.md) on Node.js 22 or later.
It needs no runtime packages, credentials or environment variables.
Each tool requires `file`. Each call reads the requested files from disk. The server exposes building and drawing tools. The [offline documentation](../api/index.md#offline-documentation) has no public MCP search tool.
Relative paths resolve from the server's working directory. Use an absolute entry path.
In examples, `<abs>` abbreviates an absolute path.

Use a building entry for model queries and a drawing entry for sheets.
`check`, `diff`, `layers` and `write_layer` accept both.

<a id="commit-before-you-let-it-write"></a>

## Editing a building {#the-standard-loop}

Commit the files first. `write_layer` replaces an entire layer and has no undo.
Read `model_summary` and `layers` first. After [`write_layer`](tools-write.md#write_layer), inspect `written` to learn whether the file changed. The candidate version determines the default for `allowErrors`.
Run `check` and review the affected routes, measurements or drawings.
See the [worked example](../../howto/agent-loop.md).

## Tools

| Tool | Arguments | What comes back |
|---|---|---|
| [`model_summary`](tools-read.md#model_summary) | `file`, `by`? | Name, unit, layers, levels, zones, assets, areas, `check` counts |
| [`layers`](tools-read.md#layers) | `file` | Building layers with `file` and `source`. Drawing entries also include drawing files and a `kind` on each row |
| [`spaces`](tools-read.md#spaces) | `file`, `level`? | The spaces — path, type, name, level, area, semi-outdoor flag, originating layer |
| [`canonical_json`](tools-read.md#canonical_json) | `file` | The canonical JSON (one composed model) |
| [`write_layer`](tools-write.md#write_layer) | `file`, `layer`, `content`, `allowErrors`? | Checks a candidate and returns `written`. See `allowErrors` for staged building edits. |
| [`new_uids`](tools-write.md#new_uids) | `file`, `count`? | Fresh persistent identity tokens |
| [`check`](tools-verify.md#check) | `file` | Building consistency with diagnostics, or drawing preflight |
| [`validate`](tools-verify.md#validate) | `file`, `profile`, `asOf` | Architectural verdicts under a named profile — a full `AssessmentReport` |
| [`doors`](tools-ask.md#doors) | `file`, `from`, `to` | The fewest-doors route, or `{unreachable: true}` |
| [`light`](tools-ask.md#light) | `file` | Floor area and effective window area for every space written `daylight:1` |
| [`site`](tools-ask.md#site) | `file` | Site area, road frontage, coverage ratio, floor-area ratio |
| [`geometry`](tools-read.md#geometry) | `file`, `kind`, `level`?, `ref`?, `point`?, `includeBodies`? | Heights and geometry of the selected subjects |
| [`details`](tools-read.md#details) | `file`, `name`?, `ref`? | Detail definitions, placements and host dimensions |
| [`drawings`](tools-ask.md#drawings) | `file`, `check`? | Drawing list and optional preflight |
| [`sheet`](tools-ask.md#sheet) | `file`, `id`, `page`? | SVG of the numbered page and any rendering warnings |
| [`diff`](tools-read.md#diff) | `file`, `after` | Building or drawing set comparison |
| [`plan_svg`](tools-ask.md#plan_svg) | `file`, `level`, `drawingStyle`?, `language`?, `scale`?, `openingDetails`?, `jointDetails`? | The plan SVG for that level, as a string |
| [`section_svg`](tools-ask.md#section_svg) | `file`, `at`, `look`?, `drawingStyle`?, `language`?, `scale`?, `openingDetails`?, `jointDetails`? | The section cut at a grid reference, as a string |
| [`elevation_svg`](tools-ask.md#elevation_svg) | `file`, `face`, `frame`?, `drawingStyle`?, `language`?, `scale`?, `openingDetails`? | The elevation of one face, as a string |

`?` marks an optional argument. See [SVG options](tools-ask.md#standalone-svg-options)
for language, scale and selection.

<a id="do-not-conflate-the-two-greens"></a>

[`check`](tools-verify.md#check) reports consistency.
[`validate`](tools-verify.md#validate) requires `profile` and `asOf`.
Check `summary.state` even when `findings` is empty.

<a id="see-also"></a>

**Related** · [Protocol](protocol.md) · [Notation](../muro/index.md)
