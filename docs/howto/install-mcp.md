---
title: Connect koyu to an MCP client
mode: howto
---

# Connect koyu to an MCP client

`koyu-mcp` runs locally over stdio. It requires Node.js 22 or later and
needs no credentials or environment variables. Commit your building files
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

For a local build, run `npm install && npm run build` in the repository first.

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

Ask [`model_summary`](../reference/mcp/tools-read.md#model_summary) to
read the absolute path of a building entry. Check the returned layers,
levels and areas. Relative paths resolve from the server's working directory.

## Connection problems {#when-it-will-not-connect}

| Symptom | Action |
|---|---|
| Server missing or pending | Check the registration scope and approve the project configuration. |
| No tools | Verify the launch command by [testing stdio directly](debug-mcp.md). |
| Desktop cannot launch the server | Use the absolute path reported by `which node` or `where node`, or the equivalent for `npx`. |
| `Cannot read file` | Check the absolute entry path and permissions. |
| `Unknown tool` | Check the spelling and installed version against [`tools/list`](../reference/mcp/protocol.md#toolslist). |

[Edit a building with an agent](agent-loop.md)
