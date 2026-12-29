---
title: Drive the MCP server by hand over stdio
mode: howto
---

# Drive the MCP server by hand over stdio

Test the server directly to isolate [client configuration](install-mcp.md)
problems. Run these commands from the repository root. For the installed
package, replace `npx tsx src/mcp.ts` with `npx -p @kensnzk/koyu koyu-mcp`
and pass absolute file paths.

## The shortest possible call

```sh
printf '%s\n' \
  '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"check","arguments":{"file":"examples/two-rooms.muro"}}}' \
  | npx tsx src/mcp.ts
```

```text
{"jsonrpc":"2.0","id":1,"result":{"content":[{"type":"text","text":"{\n \"ok\": true,\n \"spaces\": 3,\n \"boundaries\": 3,\n \"errors\": [],\n \"warnings\": [],\n \"diagnostics\": []\n}"}]}}
```

This server accepts a single request for manual testing and exits
when stdin closes. Clients should use the [initialization sequence](../reference/mcp/protocol.md#initialize).

## Send several calls at once

Send one JSON message per line. Match each response by `id`.

```sh
printf '%s\n' \
  '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"example","version":"1"}}}' \
  '{"jsonrpc":"2.0","method":"notifications/initialized"}' \
  '{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"doors","arguments":{"file":"examples/two-rooms.muro","from":"/L1/a","to":"/out"}}}' \
  | npx tsx src/mcp.ts
```

The notification has no response. This probe sends all lines at once.
A client waits for the [initialization response](../reference/mcp/protocol.md#initialize).
The second response contains the route.

```text
{"jsonrpc":"2.0","id":2,"result":{"content":[{"type":"text","text":"{\n \"doors\": 2,\n \"path\": [\n  \"/L1/a\",\n  \"/L1/b\",\n  \"/out\"\n ]\n}"}]}}
```

## Make the payload readable

For a successful `spaces` call, `result.content[0].text` contains the array encoded as a JSON string. Extract the text to read the array.

```sh
printf '%s\n' \
  '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"spaces","arguments":{"file":"examples/two-rooms.muro","level":"L1"}}}' \
  | npx tsx src/mcp.ts \
  | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{for(const l of s.trim().split("\n"))console.log(JSON.parse(l).result.content[0].text)})'
```

```text
[
 {
  "path": "/L1/a",
  "type": "room",
  "name": "居室A",
  "level": "L1",
  "areaM2": 16.2,
  "semiOutdoor": false,
  "layer": "<absolute path>/examples/two-rooms.muro"
 },
 {
  "path": "/L1/b",
  "type": "room",
  "name": "居室B",
  "level": "L1",
  "areaM2": 16.2,
  "semiOutdoor": false,
  "layer": "<absolute path>/examples/two-rooms.muro"
 }
]
```

`node` is in the pipe **so that nothing extra has to be installed.** With `jq` available, `jq -r '.result.content[0].text'` does the same.

Check for `error` and `result.isError` before decoding the text. On success, `sheet` and the standalone SVG tools return SVG text. The other tools encode the result as JSON with one space of indentation.

## List the tools and their input schemas

```sh
printf '%s\n' '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' | npx tsx src/mcp.ts
```

Inspect `name`, `description` and `inputSchema` against the
[tool index](../reference/mcp/index.md#tools). For a local build verify
the language version in `initialize` and check that `drawings` and
`geometry` are present.

## See which layer an error arrives at

**There are two.** Write a client without knowing the difference and you will treat a tool failure as a protocol failure.

```sh
printf '%s\n' \
  '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"blueprint","arguments":{}}}' \
  '{"jsonrpc":"2.0","id":4,"method":"tools/call","params":{"name":"doors","arguments":{"file":"examples/two-rooms.muro","from":"/L1/a"}}}' \
  '{"jsonrpc":"2.0","id":5,"method":"tools/call","params":{"name":"check","arguments":{"file":"nope.muro"}}}' \
  '{"jsonrpc":"2.0","id":6,"method":"resources/list"}' \
  '{"jsonrpc":"2.0","id":7,"method":"completion/complete"}' \
  | npx tsx src/mcp.ts
```

```text
{"jsonrpc":"2.0","id":3,"error":{"code":-32602,"message":"Unknown tool: blueprint"}}
{"jsonrpc":"2.0","id":4,"result":{"content":[{"type":"text","text":"to (a string) is required"}],"isError":true}}
{"jsonrpc":"2.0","id":5,"result":{"content":[{"type":"text","text":"line 0: Cannot read file: <absolute path>/nope.muro"}],"isError":true}}
{"jsonrpc":"2.0","id":6,"result":{"resources":[]}}
{"jsonrpc":"2.0","id":7,"error":{"code":-32601,"message":"Unsupported method: completion/complete"}}
```

- **Only protocol mistakes come back as `error`** — an unknown method (`-32601`) and an unknown tool name (`-32602`).
- **A failure inside a tool is a successful response.** `result` comes back with `isError: true` set and the text in `content[0].text`. An agent can read that and fix itself.
- **`resources/list` and `prompts/list` return empty.** That means "there are none", not "more are coming".

The response to `id: 5` shows that a relative `file` resolves against **the server process's working directory**. Reading the path it printed tells you where that is.

## Try writes safely

`write_layer` rewrites the original, so **always try it against a working copy.** That said, these three return without touching the original at all.

**Content that cannot be parsed is not written.**

```text
{
 "written": false,
 "target": "<dir>/rooms.muro",
 "ok": false,
 "parseError": "<dir>/rooms.muro:line 1: Undefined grid line name: X9"
}
```

**Nothing can be written outside the entry's directory.**

```text
Cannot write outside the entry's directory
```

**Nothing but `.muro` can be written.**

```text
Only .muro files can be written
```

For a building with staged edits enabled, the server may return
a path in `written` with `ok: false`. See [write options](../reference/mcp/tools-write.md#write_layer).
Drawing preflight failures always return `written: false`.

`content` **cannot be an empty string.** To empty a layer, write a single comment line.

```text
content (a string) is required
```

## When nothing comes back

The server **silently discards broken lines.** A line that is not readable as JSON gets no error. Check the line delimiters and JSON quoting first.

| Symptom | What to suspect |
|---|---|
| No response at all | That line is broken JSON. Shell quoting — especially how `\n` is spelled inside `content` |
| One response missing | Messages without an `id` are notifications and get no reply |
| `Cannot read file:` | `file` is relative, and resolves against the server process's working directory |
| A path comes out garbled | Write paths containing non-ASCII in NFC |

Inside JSON, a multi-line `content` is spelled with `\n` (backslash, then n), not an actual newline. **The moment a raw newline lands inside the line, that line becomes two broken lines.**

**Related** · [Protocol](../reference/mcp/protocol.md) · [The standard loop for letting an agent write](agent-loop.md) · [Write — write_layer / new_uids](../reference/mcp/tools-write.md) · [koyu-mcp](../reference/mcp/index.md)
