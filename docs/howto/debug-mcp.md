---
title: Debug MCP over stdio
mode: howto
---

# Debug MCP over stdio

Use the [MCP Inspector](https://modelcontextprotocol.io/docs/2026-07-28/tools/inspector/cli)
to test the same stdio command and arguments as your [MCP client](install-mcp.md).
For a local build, choose `node` and the absolute path to `dist/mcp.js`.
The Inspector handles [protocol discovery](../reference/mcp/protocol.md).

## Check the server and its documentation

1. Run `tools/list`. Compare the names and `inputSchema` fields with the
   [tool index](../reference/mcp/index.md#tools). If documentation tools
   are missing, verify the executable path and restart the client.
2. Run `tools/call` for `search_documentation` with `query: "sill"` and
   `area: "muro"`. Look for a window section in `structuredContent.results`.
3. Call `get_documentation` with that section's `id` and the search
   response's `version`. Read `content[0].text`. If the installation
   changed between calls, see [lookup results](../reference/mcp/tools-documentation.md#sources).

For the Inspector CLI, use `--method tools/list` to list tools and
`--method tools/call --tool-name search_documentation --tool-arg query=sill --tool-arg area=muro`
to run the search. Neither operation needs a building.

## Check building access

Use the absolute path to [the two-room example](../../examples/two-rooms.muro)
as `file` in each call. A relative path resolves from the server process's
working directory.

| Tool | Additional arguments | Check |
|---|---|---|
| `check` | None | Read `ok` and the diagnostic list. |
| `doors` | `from: "/L1/a"`, `to: "/out"` | Inspect the path and door count. |
| `spaces` | `level: "L1"` | Inspect the space paths and layer filenames. |

On success these calls return JSON in `content[0].text`. Decode the
string to inspect its fields. For `sheet`, read the SVG as text and
check `structuredContent.warnings` separately.

## Locate a failure

| Symptom | Next step |
|---|---|
| JSON-RPC `error` | Check the [protocol](../reference/mcp/protocol.md), method, request structure and tool name. |
| `result.isError` | Read the message in `content`. Compare arguments with the tool's schema and check any named file. |
| `no_results` | Try the exact word or diagnostic code without an area filter. |
| `section_unavailable` | Copy the full ID, including any trailing slash and fragment, from the search result. |
| `version_unavailable` | Check the installed documentation ID in `available`. A muro header does not select documentation. |
| `Cannot read file` | Check the path and the permissions of the account running the server. |
| Missing response in a protocol trace | Match requests by `id`. Notifications have no reply. Stdio requires one JSON message per line. Encode line breaks in replacement text as `\n`. |

## Try writes safely

Use a recoverable copy. Follow the [editing procedure](agent-loop.md).
Only `.muro` files inside the entry directory can be replaced. Supply
the complete, nonempty text. To clear a layer, write a comment line.

If `ok` is false and `written` contains a path, the server saved the
building with consistency errors. This is the [default](../reference/mcp/tools-write.md#write_layer).
Pass `allowErrors: false` to prevent that write. A syntax error or a
failed drawing check always leaves the file unchanged.
