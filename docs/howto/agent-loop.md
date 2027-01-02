---
title: The standard loop for letting an agent write
mode: howto
---

# The standard loop for letting an agent write

Keep the relative paths of [a complete entry](../../examples/house/main.muro) when copying layers.

[Connect the server](install-mcp.md), inspect the layers and edit one file.
After the write, check the result and the affected routes. `<dir>/`
abbreviates the entry directory. See [tool arguments](../reference/mcp/index.md#tools).

To check the [save conditions](../reference/mcp/tools-write.md#write_layer)
before editing, call [`search_documentation`](../reference/mcp/tools-documentation.md#search_documentation)
with `query: "allowErrors"` and `area: "mcp"`. Use `get_documentation`
with the `write_layer` section ID and the returned documentation version.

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
git add -- main.muro L1.muro
git commit -m "Save both layers before editing" -- main.muro L1.muro
```

`write_layer` replaces the entire layer and has no undo. Commit both files so you can restore them.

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

Supply the entry (`file`), target layer (`layer`) and full replacement text
(`content`). This example uses the default save policy. Set `allowErrors: false`
if a consistency error must leave the file unchanged.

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

The server composes the candidate in memory. Replacing `X1..X2` with
`X1..X9` in the first line names an undefined grid line. The server leaves
the file unchanged, sets `result.isError` to `true` and returns this JSON
in `content[0].text`.

```json
{
 "written": false,
 "target": "<dir>/L1.muro",
 "ok": false,
 "parseError": "<dir>/L1.muro:line 1: Undefined grid line name: X9"
}
```

If a boundary refers to a space you have yet to add, the building can
still be composed. By default the server saves the edit and returns
`ok: false` with a path in `written`. Add the missing space before
checking the finished building. A drawing edit must pass the whole
set. See [write conditions](../reference/mcp/tools-write.md#write_layer).

## 4. check — pass the gatekeeper

Call `check` with `main.muro` to inspect the saved building. After a
rejection, correct the candidate and call `write_layer` again first.
Otherwise `check` reads the previous version.

The `diagnostics` array on the building `check` return is the structured, coded form. Human-readable `check` output carries no codes, but the MCP return has them from the start. The table from code to fix is the [diagnostic code index](../reference/diagnostics/index.md).

## 5. Confirm the consequences

`check` reports structural diagnostics. Query the affected routes, daylight measurements or site metrics separately to verify the intended result.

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
4. **Never claim it works because it is green.** A building with only closed exterior walls can pass `check`.
5. **Nothing mints a `uid` on its own.** Call [`new_uids`](../reference/mcp/tools-write.md#new_uids) when a space or zone needs a stable reference across renames, and run `check` afterwards.
6. **Form is generated.** A plan cannot be "written". [`plan_svg`](../reference/mcp/tools-ask.md#plan_svg) derives and returns it.

**Related** · [Debug MCP over stdio](debug-mcp.md) · [Lay measurements over the plan](write-as-built.md) · [koyu-mcp](../reference/mcp/index.md) · [The scope of the promise](../reference/scope.md)
