---
title: The protocol
mode: reference
---

# The protocol

The JSON-RPC surface `koyu-mcp` speaks. Not what the tools do — **the envelope around them**. This page is for people writing agent infrastructure, people whose registration will not connect, and people handling the responses by machine.

Every piece of output on this page was obtained by actually running it.

## Framing

**JSON-RPC 2.0** over stdio. Hand-written; no MCP SDK is involved.

- **One line, one message.** Newline-delimited JSON in on stdin, newline-delimited JSON out on stdout. There are no `Content-Length` headers.
- **Blank lines are skipped.**
- **This server drops malformed lines.** A line that cannot be parsed as JSON gets no error response.
- At EOF the server handles a final complete request without a newline and drains pending responses before exiting.
- **Notifications get no reply.** A message without an `id` (`notifications/initialized`, say) is accepted and answered with nothing.
- **Responses are ignored.** A message without a `method` is dropped.

The server never initiates a request. It writes no logs and no progress to stdout — what appears on stdout is JSON-RPC responses and nothing else.

## initialize

```json
{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"example","version":"1"}}}
```

The `serverInfo` field in this build is

```json
{"name":"koyu","version":"0.36.0","muro":{"reads":["0.1","0.2","0.3","0.4","0.5","1.0","1.1","1.2","1.3","1.4","1.5","1.6","1.7","1.8","1.9","2.0","2.0.0","2.1.0"],"newest":"2.1.0","undeclared":"1.1"}}
```

| Field | Contents |
|---|---|
| `protocolVersion` | **Whatever the client sent, echoed back.** If `params.protocolVersion` is absent, the server announces `"2025-06-18"`. It neither negotiates nor rejects a version |
| `capabilities` | `{"tools":{}}` — tools only. It does not declare `listChanged`, and the tool set never changes |
| `serverInfo.name` | `"koyu"` |
| `serverInfo.version` | **The package's implementation version.** It moves independently of the language's and is read from the version ledger |
| `serverInfo.muro` | This koyu field lists the accepted versions (`reads`), the version for new files (`newest`) and the default for files without a version line (`undeclared`). A client may omit this field when it reads the response. See [the muro version line](../muro/version.md) or run `koyu --version` for the installed build. |
| `instructions` | One paragraph for the agent: the standard loop, and the difference between `check` and `validate` |

For this protocol version, wait for the response, check the version and
send `notifications/initialized` before calling tools. This server also
accepts individual requests for manual checks. It keeps no initialization
state. An echoed version does not establish support for newer methods
such as `server/discover`.

## ping

```json
{"jsonrpc":"2.0","id":1,"method":"ping"}
```

```text
{"jsonrpc":"2.0","id":1,"result":{}}
```

An empty object.

## tools/list

```json
{"jsonrpc":"2.0","id":2,"method":"tools/list"}
```

Each entry carries `name`, `description` and `inputSchema` in declaration
order. Read `properties` and `required` from the live schema. Undeclared
tool arguments fail. The [tool index](index.md#tools) gives the file
kind and the purpose of each operation. Every entry takes `file`.
The list has no continuation cursor.

### MCP argument types

Use the [tool table](index.md#tools) to determine which keys each call
accepts and requires. For a given key every tool advertises the same
JSON input domain. A slash separates allowed strings. Brackets denote
an array. A point has both coordinates in millimetres.

| Keys | Input domain |
|---|---|
| `file, layer, content, from, to, level, profile, asOf, id, ref, name, after, at, frame` | `string` |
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
defaults to one token and rejects a count outside 1–1000. The
[write_layer](tools-write.md#write_layer) default depends on the candidate version.

## tools/call

```json
{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"check","arguments":{"file":"examples/two-rooms.muro"}}}
```

```text
{"jsonrpc":"2.0","id":1,"result":{"content":[{"type":"text","text":"{\n \"ok\": true,\n \"spaces\": 3,\n \"boundaries\": 3,\n \"errors\": [],\n \"warnings\": [],\n \"diagnostics\": []\n}"}]}}
```

The `content` array contains one element. When [sheet](tools-ask.md#sheet)
reports a rendering warning, the result also includes
`structuredContent.warnings`, an array of strings. Otherwise the server
omits `structuredContent`.

**`content[0].type` is always `"text"`.** No images, no resource links. [`plan_svg`](tools-ask.md#plan_svg) returns SVG, and that too is `text`.

**The text has two shapes.**

- **Tools that return a string** — `plan_svg`, `section_svg`, `elevation_svg` and `sheet`. The SVG source goes in verbatim.
- **JSON tools** return one-space-indented JSON. `canonical_json` preserves
  canonical collation even for numeric-looking names such as `10` and `2`.

That one-space indent matters for [`canonical_json`](tools-read.md#canonical_json). The file [`koyu json`](../cli/json.md) writes is indented two spaces, so **the two are not byte-identical.** Key order and values are.

Omitting `params.arguments` makes it an empty object, so the call is one with its required arguments missing, and takes the "tool errors" path below.

## How errors come back

**There are two layers.** Protocol mistakes come back as JSON-RPC errors; failures inside a tool come back as `isError` inside a successful response.

### Protocol errors

```text
{"jsonrpc":"2.0","id":4,"error":{"code":-32601,"message":"Unsupported method: completion/complete"}}
{"jsonrpc":"2.0","id":5,"error":{"code":-32602,"message":"Unknown tool: blueprint"}}
```

| Code | When | Message |
|---|---|---|
| `-32601` | A `method` not in the list below | `Unsupported method: <name>` |
| `-32602` | A `tools/call` `name` absent from `tools/list` | `Unknown tool: <name>` |

No other JSON-RPC error code is ever returned. A malformed JSON line is not an error — it is dropped.

### Tool errors

**A failure inside a tool never becomes a JSON-RPC error.** A `result` comes back with `isError: true` set on it and the message in `content[0].text`, so the agent can read it and fix things.

```text
{"jsonrpc":"2.0","id":6,"result":{"content":[{"type":"text","text":"to (a string) is required"}],"isError":true}}
```

Three things mostly take this path.

**A missing or wrongly typed argument.** The server rejects unknown argument names. Each tool checks its own required arguments and values.

```text
file (a string) is required
```

**A file that cannot be read, or broken syntax or composition.** For a building, `check` returns a tool error if composition fails. For a recognized drawing entry, `check` can return a failed preflight report with `ok: false`. A rejected [write_layer](tools-write.md#write_layer) candidate can return `written: false` with `parseError` or a failed check. The position prefixes the message as `<path>:line <n>:`, and when it is the file itself that cannot be read, the line is `0`.

```text
line 0: Cannot read file: /private/tmp/examples/two-rooms.muro
```

```text
<abs>/bad.muro:line 8: The region has zero width
```

**This is where it differs from [`koyu check --json`](../cli/check.md).** The CLI maps a syntax or composition error onto a single `SYN01` diagnostic and still returns valid JSON; the MCP [`check`](tools-verify.md#check) on a building sets `isError` and returns the bare message. No `diagnostics` array comes back.

**An argument that names something the building does not have.** An undeclared level name lands here.

```text
There is no space with a region on level L9
```

(`<abs>` stands in for the resolved absolute path; the real output prints it in full.)

## Every method that is implemented

| method | Result |
|---|---|
| `initialize` | `protocolVersion` / `capabilities` / `serverInfo` / `instructions` |
| `ping` | `{}` |
| `tools/list` | `{tools: [...]}` |
| `tools/call` | `{content: [{type:"text", text}], isError?: true}` |
| `resources/list` | `{resources: []}` — **always empty** |
| `prompts/list` | `{prompts: []}` — **always empty** |

`resources/list` and `prompts/list` answer even though `capabilities` does not declare them. **Empty means "there are none", not "these are coming".** The building's source is not handed out as a resource — reading it is [`layers`](tools-read.md#layers)'s job.

Everything else (`resources/read`, `prompts/get`, `completion/complete`, `logging/setLevel`, `roots/list`, …) is `-32601`.

## See also

- [koyu-mcp](index.md) — statelessness, the standard loop and the tool ledger
- [Registering it with a client](install.md) — checking it by pushing JSON-RPC in by hand
- [Reading](tools-read.md) / [Writing](tools-write.md) / [Verifying](tools-verify.md) / [Asking](tools-ask.md) — each tool's arguments and result
- [koyu check](../cli/check.md) — how the CLI's `--json` treats a syntax error
