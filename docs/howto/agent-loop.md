---
title: The standard loop for letting an agent write
mode: howto
---

# The standard loop for letting an agent write

The layer fragments depend on the other files in the same directory. Start from [a complete entry](../../examples/house/main.muro) and keep its relative paths intact.

The order of work when an agent edits `.muro` files.

```text
model_summary  →  layers  →  write_layer  →  check ──errors──→ fix, write_layer again
                                               │
                                               └──green──→ doors / light / site confirm the consequences
```

**The shape is the same as working in git**: grasp it, read it, write it, pass the gatekeeper, confirm the consequences. Agents go wrong in one of two ways — writing without reading, or moving on without passing the gatekeeper.

Registering the server is not covered here; it is on [Register the MCP server with a client](install-mcp.md). Each tool's arguments and return shape are on [Read](../reference/mcp/tools-read.md) / [Write](../reference/mcp/tools-write.md) / [Verify](../reference/mcp/tools-verify.md) / [Ask](../reference/mcp/tools-ask.md).

Every output below was actually run. Absolute paths are abbreviated to `<dir>/`.

## The subject

Save the following blocks as `main.muro` and `L1.muro` in the same directory. The first room has no door. The second room has one exterior door. The shared wall is derived.

```muro-part
muro 1.5
name 平屋
unit mm

grid X 0 3600 7200
grid Y 0 4500

level L1 0 h:2400 slab:150

import ./L1.muro
```

```muro-part
space /L1/a room X1..X2 Y1..Y2 name:居室A
space /L1/b room X2..X3 Y1..Y2 name:居室B
space /out  name:外部 outside:1

boundary /L1/b /out t:150 spec:EW edge:S
  door w:900 h:2100 name:玄関
```

## 0. Commit

```sh
git add . && git commit -m "before the agent edits"
```

`write_layer` replaces a layer whole and has no undo. **Skip this and there is no way back.**

## 1. model_summary — grasp the building

One call returns the layer composition, the levels, the zones, the areas and the `check` counts. **This is what decides which file to read next.**

```json
{
 "name": "平屋",
 "design": {
  "version": "1.5",
  "frames": [],
  "paths": [],
  "shapedBoundaries": 0,
  "profiledSpaces": [],
  "roofs": [],
  "details": [],
  "attachments": 0,
  "doors": 1,
  "windows": 0,
  "placementsByType": {}
 },
 "unit": "mm",
 "layers": [
  "<dir>/main.muro",
  "<dir>/L1.muro"
 ],
 "levels": [
  {
   "name": "L1",
   "z": 0,
   "h": 2400,
   "slab": 150
  }
 ],
 "spaces": 3,
 "boundaries": 4,
 "zones": [],
 "assets": [],
 "totalFloorM2": 32.4,
 "semiOutdoorM2": 0,
 "floorsM2": {
  "L1": {
   "rooms": 2,
   "subtotalM2": 32.4
  }
 },
 "check": {
  "errors": 0,
  "warnings": 2
 },
 "hint": "Read layer contents with layers, check with check, and edit with write_layer (check is the gatekeeper). Architectural verdicts come from validate."
}
```

The summary reports two warnings about exterior walls. It reports no structural errors. A separate `doors` query shows that room A has no route to the exterior.

`boundaries` counts the composed model, including the walls derived by default. It does not match the number of `boundary` lines in the source.

## 2. layers — read the original

Every layer taking part in the composition comes back in full as `{file, source}`. `import` is followed automatically, and **a file nobody imports is not returned.**

What the agent must read before editing is this, not the summary. The summary carries structure only — spelling, ordering and comments are not in it.

## 3. write_layer — write

Three arguments: the entry (`file`), the target layer (`layer`), and **the whole text** (`content`). Not a diff.

Hanging a door between room A and room B therefore means rewriting `L1.muro` in full.

```muro-part
space /L1/a room X1..X2 Y1..Y2 name:居室A
space /L1/b room X2..X3 Y1..Y2 name:居室B
space /out  name:外部 outside:1

boundary /L1/a /L1/b t:120 spec:PW
  door w:800 h:2000 name:D-中扉

boundary /L1/b /out t:150 spec:EW edge:S
  door w:900 h:2100 name:玄関
```

The result includes the preflight errors and warnings. A path in `written` confirms that the server saved the replacement.

```json
{
 "written": "<dir>/L1.muro",
 "ok": true,
 "spaces": 3,
 "errors": [],
 "warnings": [
  "<dir>/L1.muro:line 1: A default wall was derived where /L1/a faces the outside: S 3600mm / N 3600mm / W 4500mm (11700mm over 3 runs) — write a boundary to say which outside it faces",
  "<dir>/L1.muro:line 2: A default wall was derived where /L1/b faces the outside: E 4500mm / N 3600mm (8100mm over 2 runs) — write a boundary to say which outside it faces"
 ]
}
```

### The gatekeeper stands before the write

The server composes the candidate in memory. For example, replacing `X1..X2` with `X1..X9` in the first line of the layer leaves the saved file unchanged.

```json
{
 "written": false,
 "target": "<dir>/L1.muro",
 "ok": false,
 "parseError": "<dir>/L1.muro:line 1: Undefined grid line name: X9"
}
```

Read `written` and `ok` separately. A staged building edit can save
an inconsistent intermediate state. A drawing edit must pass the whole
set. An unrelated file is refused. See [write conditions](../reference/mcp/tools-write.md#write_layer).

## 4. check — pass the gatekeeper

Call `check` with `main.muro` to inspect the saved building. If the previous edit failed, first inspect `written` to find out whether the candidate is on disk.

The `diagnostics` array on the building `check` return is the structured, coded form. Human-readable `check` output carries no codes, but the MCP return has them from the start. The table from code to fix is the [diagnostic code index](../reference/diagnostics/index.md).

## 5. Confirm the consequences

**This is the step people skip.** `check` looks at neither circulation nor daylight nor the site. That an edit had the intended consequence has to be established by a separate question.

Call `doors` with `from` set to `/L1/a` and `to` set to `/out`. Before the edit, room A could not reach the outside.

```json
{
 "unreachable": true
}
```

After the edit the route crosses two doors.

```json
{
 "doors": 2,
 "path": [
  "/L1/a",
  "/L1/b",
  "/out"
 ]
}
```

The interior door changes the route. Both exterior warnings remain. The following array is the `diagnostics` field returned by `check`.

```json
[
 {
  "code": "BND08",
  "severity": "warning",
  "message": "A default wall was derived where /L1/a faces the outside: S 3600mm / N 3600mm / W 4500mm (11700mm over 3 runs) \u2014 write a boundary to say which outside it faces",
  "line": 1,
  "file": "<dir>/L1.muro",
  "path": [
   "/L1/a"
  ]
 },
 {
  "code": "BND08",
  "severity": "warning",
  "message": "A default wall was derived where /L1/b faces the outside: E 4500mm / N 3600mm (8100mm over 2 runs) \u2014 write a boundary to say which outside it faces",
  "line": 2,
  "file": "<dir>/L1.muro",
  "path": [
   "/L1/b"
  ]
 }
]
```

**This is the one warning an agent should not skip.** The shape is complete either way; what the message asks for is the decision silence could not make — whether that face looks at a road, a neighbour or a garden. Frontage, daylight and specification all read it. `boundary /L1/a /out` answers it in one line.

`validate` answers a different set of questions and takes `profile` and `asOf` as well as `file`, inferring neither. For this edited building, `koyu.profile.schematic-screen` with `asOf` set to `2026-08-03` returns a complete report with no findings.

**Which question to ask is decided by what was edited.**

| What changed | The question to ask |
|---|---|
| Partitions, doors | [`doors`](../reference/mcp/tools-ask.md#doors) — reachability and door count |
| Windows, room types | [`light`](../reference/mcp/tools-ask.md#light) — floor area and effective window area |
| Regions, levels | [`site`](../reference/mcp/tools-ask.md#site) — coverage and floor-area ratios |
| Anything at all | [`validate`](../reference/mcp/tools-verify.md#validate) — the architectural findings |

## The rules to hand the agent

Put these in the instructions and the accidents mostly stop.

1. **Read with `layers` before writing.** Writing from the summary loses spelling and comments.
2. **`write_layer` is a whole-file replacement.** The `content` it sends must be the complete text of the edited file.
3. If `ok` is false, inspect `written` and the errors before correcting the candidate. A staged edit can already be on disk.
4. **Never claim it works because it is green.** A building with no doors is sealed and `check` is happy.
5. **Nothing mints a `uid` on its own.** Call [`new_uids`](../reference/mcp/tools-write.md#new_uids) only when a space must be pointed at across renames, and run `check` afterwards.
6. **Form is generated.** A plan cannot be "written". [`plan_svg`](../reference/mcp/tools-ask.md#plan_svg) derives and returns it.

## Related

- [Register the MCP server with a client](install-mcp.md) — getting connected
- [Drive the MCP server by hand over stdio](debug-mcp.md) — take the agent out and inspect behaviour
- [Lay measurements over the plan](write-as-built.md) — overriding without rewriting the original
- [koyu-mcp](../reference/mcp/index.md) — statelessness and the tool ledger
- [The scope of the promise](../reference/scope.md) — what a green `check` means
