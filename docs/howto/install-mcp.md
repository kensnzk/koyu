---
title: Connect koyu to an MCP client
mode: howto
---

# Connect koyu to an MCP client

`koyu-mcp` runs locally over stdio with Node.js 22 or later.
Documentation search requires [built-in SQLite](https://nodejs.org/api/sqlite.html)
with FTS5. Use [Node.js 22.16](https://nodejs.org/en/blog/release/v22.16.0)
or later in the 22.x series, or Node.js 24 or later. Other tools do not
load SQLite.

No credentials or environment variables are needed. Commit your building files
before granting write access. [`write_layer`](../reference/mcp/tools-write.md#write_layer)
replaces an entire file and has no undo.

## Launch commands {#any-other-mcp-client}

Check the Node.js version with `node --version`. Choose one command
in your client's stdio settings.

| Installation | Command | Arguments |
|---|---|---|
| npm | `npx` | `-p @kensnzk/koyu koyu-mcp` |
| Local build | `node` | `/absolute/path/to/koyu/dist/mcp.js` |

If the MCP client cannot answer an installation prompt, install the package first or add `-y` before `-p` to approve the npm installation automatically.

For a local build, run `npm ci` in the repository. After editing the
documentation, run `npm run build` and restart the server. The build
includes the documentation and bundles the MCP SDK. The installed
server can search offline. An `npx` launch may need network access to
install the package first.

## Claude Code {#claude-code-cli}

Register the npm package or the local build.

```sh
claude mcp add koyu -- npx -p @kensnzk/koyu koyu-mcp
```

```sh
claude mcp add koyu -- node /path/to/koyu/dist/mcp.js
```

To share the npm registration, commit this `.mcp.json` in the project root.

```json
{
  "mcpServers": {
    "koyu": {
      "command": "npx",
      "args": ["-p", "@kensnzk/koyu", "koyu-mcp"]
    }
  }
}
```

Approve the server on first use. Until then, the connection stays pending.

## Claude Desktop

Open **Settings → Developer → Edit config**, use the same `mcpServers`
object in `claude_desktop_config.json`, then restart the app.

| OS | Location |
|---|---|
| macOS | `~/Library/Application Support/Claude/claude_desktop_config.json` |
| Windows | `%APPDATA%\Claude\claude_desktop_config.json` |

## Verify the connection {#3-confirm-the-connection}

In Claude Code, run `claude mcp list` and look for `✓ Connected`.
In a session, compare `/mcp` with the [tool list](../reference/mcp/index.md#tools).

To test without a building, call [`search_documentation`](../reference/mcp/tools-documentation.md#search_documentation)
with `query: "roof crop"` and `area: "drawing"`. For each relevant match,
pass its `id` and the search response's `version` to `get_documentation`.
Read both the crop syntax and the drawing entry's version requirements.

To test file access, ask [`model_summary`](../reference/mcp/tools-read.md#model_summary) to
read the absolute path of a building entry. Check the returned layers,
levels and areas. Relative paths resolve from the server's working directory.

## Connection problems {#when-it-will-not-connect}

| Symptom | Action |
|---|---|
| Server missing or pending | Check the registration scope and approve the project configuration. |
| No tools | Verify the launch command by [testing stdio directly](debug-mcp.md). |
| Desktop cannot launch the server | Use the absolute path reported by `which node` or `where node`, or the equivalent for `npx`. |
| `Cannot read file` | Check the absolute entry path and permissions. |
| Tool missing | Compare its name with [`tools/list`](../reference/mcp/protocol.md#toolslist). Check which installation the client launches. |
| `version_unavailable` | Check `available` or connect to the required package. The server does not download other versions. |

[Edit a building with an agent](agent-loop.md)
