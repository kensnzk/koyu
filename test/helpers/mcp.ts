import assert from "node:assert/strict";
import type { TestContext } from "node:test";
import { Client, type CallToolResult } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";

export async function connectMcp(t?: TestContext) {
  const client = new Client({ name: "koyu-test", version: "1" });
  t?.after(() => client.close());
  await client.connect(new StdioClientTransport({
    command: process.execPath, args: ["--import", "tsx", "src/mcp.ts"],
  }));
  return client;
}

export function toolText(result: CallToolResult) {
  const first = result.content[0];
  assert.ok(first?.type === "text");
  return first.text;
}
