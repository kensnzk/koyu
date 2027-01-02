---
title: The protocol
mode: reference
---

# The protocol

This page describes messages exchanged with `koyu-mcp`.
See [tools](index.md#tools) for individual arguments and results.

## Framing

The official TypeScript SDK serves [MCP over stdio](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports).
Each message is one UTF-8 JSON-RPC line terminated by a newline.
Only protocol messages go to stdout. A malformed JSON line produces
no reply. A subsequent valid line can still be processed.

Match replies by request ID. Wait for all replies before closing stdin.
EOF closes the transport and can cancel pending work. It does not
terminate a partial line.

## Discovery and versions

With [MCP 2026-07-28](https://modelcontextprotocol.io/specification/2026-07-28/basic/versioning),
send `server/discover` to inspect supported revisions, capabilities and
instructions. An SDK client can also select that revision directly.
Include the protocol version, client identity and capabilities in
`params._meta` on each request, including discovery.

```json
{"jsonrpc":"2.0","id":1,"method":"server/discover","params":{"_meta":{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientInfo":{"name":"example","version":"1"},"io.modelcontextprotocol/clientCapabilities":{}}}}
```

A complete result has `resultType: "complete"` on the wire. SDK clients
can remove this field when decoding the result. The server identity
in `result._meta["io.modelcontextprotocol/serverInfo"]` is

```json
{"name":"koyu","version":"0.37.1"}
```

The server advertises tools. Read [documentation results](tools-documentation.md#sources)
for the installed documentation version, `versions.muro`, the drawing
versions and the canonical format. The protocol revision and package
version do not identify these formats.

## initialize

For an earlier revision, open a separate process with `initialize`.

```json
{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"example","version":"1"}}}
```

Check the returned `protocolVersion`. For an unsupported revision the
server proposes a supported legacy version. Continue only if the
client supports that version. Send `notifications/initialized` and
wait for no reply. This exchange returns `serverInfo` directly in
`result` and uses the legacy result shape. Legacy clients can use `ping`.

## tools/list

Call `tools/list` to read `name`, `description` and `inputSchema` for
each tool. Inspect `properties` and `required`. Additional arguments
fail validation. [Documentation tools](tools-documentation.md) reject
`file`. Building and drawing tools require it. The current list fits
in a single response.

### MCP argument types

The same key has the same JSON input domain across tools. A slash separates allowed strings and brackets mark arrays. Point coordinates are in millimetres.

| Keys | Input domain |
|---|---|
| `file, layer, content, from, to, level, profile, asOf, id, ref, name, after, at, frame, query, version` | `string` |
| `area` | `muro/drawing/mcp/cli/api/diagnostics/validate/form/json/reference/howto/examples/glossary/start/why` |
| `exampleType` | `muro/muro-part/muro-bad/muro-warn/muro-fail/muro-caution/sh/ts/json/json-part/text/yaml` |
| `allowErrors, check, includeBodies, jointDetails` | `boolean` |
| `count` | `integer` |
| `page` | `integer >= 1` |
| `scale` | `number > 0` |
| `by` | `string[]` |
| `point` | `x number, y number` |
| `kind` | `space/wall/opening/roof` |
| `language` | `en/ja` |
| `drawingStyle` | `ink/blueprint/classic` |
| `openingDetails` | `boolean or all/none or string[] min 1` |
| `face` | `N/E/S/W` |
| `look` | `N/E/S/W/left/right` |

The tool applies further conditions. For example, [new_uids](tools-write.md#new_uids)
defaults to one token and rejects a count outside 1–1000.
See [write_layer](tools-write.md#write_layer) for the conditions that
prevent saving a building or drawing.

## tools/call

Pass the tool name and arguments in `params`. For instance, after
legacy initialization the request and reply for a building check are

```json
{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"check","arguments":{"file":"examples/two-rooms.muro"}}}
```

```text
{"result":{"content":[{"type":"text","text":"{\n \"ok\": true,\n \"spaces\": 3,\n \"boundaries\": 3,\n \"errors\": [],\n \"warnings\": [],\n \"diagnostics\": []\n}"}]},"jsonrpc":"2.0","id":1}
```

[Documentation results](tools-documentation.md#sources) have readable
text, a JSON text block and `structuredContent`. For building and
drawing tools read `content[0].text`. When [sheet](tools-ask.md#sheet)
reports rendering warnings, `structuredContent.warnings` lists them.

- **Tools that return a string** — `plan_svg`, `section_svg`, `elevation_svg` and `sheet`. The SVG source goes in verbatim.
- **JSON tools** return one-space-indented JSON. `canonical_json` preserves
  canonical collation even for numeric-looking names such as `10` and `2`.

That one-space indent matters for [`canonical_json`](tools-read.md#canonical_json). The file [`koyu json`](../cli/json.md) writes is indented two spaces, so **the two are not byte-identical.** Key order and values are.

## How errors come back

### Protocol errors

| Code | Cause |
|---|---|
| `-32022` | Unsupported protocol revision in the request metadata. Inspect `error.data.supported`. |
| `-32601` | Unknown method or a method unavailable in this revision. The server advertises neither resources nor prompts. |
| `-32602` | Unknown tool, malformed call parameters or missing required metadata in a modern session. |

### Tool errors

A tool failure sets `result.isError` to `true`. Read `content[0].text`.
The SDK checks each tool's argument schema before running the tool.
For instance, omitting `arguments` on `check` leaves `file` missing.
An unknown documentation ID or version has a [structured status](tools-documentation.md#sources).

**Rejected replacement.** When [write_layer](tools-write.md#result-and-replacement)
rejects a candidate, it sets `result.isError` to `true`. The JSON report in
`content[0].text` includes `written: false` and the reason for rejection.

**A file that cannot be read, or broken syntax or composition.** For a building, `check` returns a tool error if composition fails. For a recognized drawing entry, `check` can return a failed preflight report with `ok: false`. The position prefixes the message as `<path>:line <n>:`, and when it is the file itself that cannot be read, the line is `0`.

```text
line 0: Cannot read file: /private/tmp/examples/two-rooms.muro
```

```text
<abs>/bad.muro:line 8: The region has zero width
```

[`koyu check --json`](../cli/check.md) returns a single diagnostic when building composition fails. It uses `SYN01` if the failure has no specific code. The MCP [`check`](tools-verify.md#check) tool instead sets `isError` and returns the message without a `diagnostics` array.

**An argument that names something the building does not have.** An undeclared level name lands here.

```text
There is no plan on level L9
```

(`<abs>` stands in for the resolved absolute path; the real output prints it in full.)

**Related** · [Client setup](../../howto/install-mcp.md) · [Reading](tools-read.md) · [Writing](tools-write.md) · [Verifying](tools-verify.md) · [Asking](tools-ask.md)
