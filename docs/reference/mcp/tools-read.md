---
title: "MCP tools for inspecting and comparing models"
mode: reference
---

# MCP tools for inspecting and comparing models

Keep the relative paths of [a complete entry](../../../examples/house/main.muro) when copying layers.

Each call reads the entry `file` and its imports without modifying them.

For a [spatial model](../muro/mode.md), `model_summary` includes `mode: "spatial"` and counts
only declared boundaries. `canonical_json` retains the mode. Space areas describe allocation,
not confirmed enclosed floor area.

## model_summary

```json
{"name": "model_summary", "arguments": {"file": "<abs>/examples/two-rooms.muro"}}
```

| Argument | Required | Contents |
|---|---|---|
| `file` | yes | The entry `.muro` path |
| `by` | no | Indoor area grouping keys, for example `["lease.category"]`. Omit for ungrouped totals. |

`design` summarises the declared version, frames, path steps, shaped
boundaries, profiled spaces, roof sources, detail names, attachment
count and opening counts by kind and type. Use [geometry](#geometry)
for the actual elevations and lengths.

```text
{
 "name": "二室",
 "design": {
  "version": "2.1.0",
  "frames": [],
  "paths": [],
  "shapedBoundaries": 0,
  "profiledSpaces": [],
  "roofs": [],
  "details": [],
  "attachments": 0,
  "doors": 2,
  "windows": 2,
  "placementsByType": {}
 },
 "unit": "mm",
 "layers": [
  "<abs>/examples/two-rooms.muro"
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
 "boundaries": 3,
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
  "warnings": 0
 },
 "hint": "Read layer contents with layers, check with check, and edit with write_layer (check is the gatekeeper). Architectural verdicts come from validate."
}
```

Pass `by` and one `byM2` entry appears per key.

```json
{"name": "model_summary", "arguments": {"file": "<abs>/examples/office.muro", "by": ["lease.category"]}}
```

```text
 "byM2": {
  "lease.category": {
   "common": 235.52,
   "rentable": 184.32
  }
 },
```

| Field | Contents |
|---|---|
| `name` `unit` | The building name and unit as written |
| `layers` | Absolute paths of every composed layer, **in strength order** — index 0 is the entry (same order as [`layers`](#layers)) |
| `levels` | Ascending by `z`, not declaration order. `h` and `slab` appear **only when written** |
| `spaces` | How many spaces (including region-less spaces, `exterior` and `void`) |
| `boundaries` | How many boundaries **after derivation** |
| `zones` | `path`, `name` (only when written), `site: true` (only for the site zone), `areaM2` |
| `assets` | Each reusable asset's `name`, `kind` (`door`, `window` or `component`) and all its `attrs` |
| `componentPlacements` | Each placed component's host `space`, host `area`, `asset`, `level`, resolved `centre` and `rotation`. **Absent when none are placed** |
| `totalFloorM2` | Indoor floor area |
| `semiOutdoorM2` | Semi-outdoor area. **Not part of the floor area** |
| `floorsM2` | `{rooms, subtotalM2}` per level |
| `byM2` | Indoor floor area by each key in `by` — the space's own declaration wins, otherwise the deepest zone whose path is a prefix supplies the value. A space carrying no value falls into `(unspecified)` rather than being dropped. **The key is absent when `by` was not passed** |
| `check` | Just the `{errors, warnings}` counts. No messages |
| `sitePolygons` | Paths of zones that have a `polygon`. **The key is absent when there are none** |
| `origin` | The written [`origin`](../muro/origin.md) — `epsg`, `easting`, `northing`, and `elevation`/`vertical` if given. **In metres.** Absent when not written |
| `azimuth` | The written [`azimuth`](../muro/origin.md#azimuth): the true bearing of +Y, clockwise from true north. **Absent means the model has no bearing — it does not mean zero** |
| `hint` | A fixed sentence aimed at the agent |

### Counts and areas {#counts}

In building mode, `boundaries` includes derived walls. Compare [`canonical_json`](#canonical_json) for written relations.

`totalFloorM2` and `floorsM2` include indoor spaces only. They exclude outside, void and semi-outdoor spaces. Levels with no indoor rooms have no key. `semiOutdoorM2` reports the separate total.

`zones[].areaM2` uses the polygon area for a `site:1` zone with a polygon. Otherwise it sums indoor area under the path. The gardens and paths under `/site` in `examples/house/main.muro` sum to zero, while [`site`](tools-ask.md#site) returns `126.24`.

```text
 "zones": [
  {
   "path": "/site",
   "name": "敷地",
   "site": true,
   "areaM2": 0
  },
  {
   "path": "/home",
   "name": "住戸",
   "areaM2": 92.75
  }
 ],
```

In `examples/tower/main.muro` the result includes the polygon area and `sitePolygons`.

```text
 "zones": [
  {
   "path": "/site",
   "name": "敷地",
   "site": true,
   "areaM2": 1097.8
  },
```

```text
 "sitePolygons": [
  "/site"
 ],
 "origin": {
  "epsg": 6677,
  "easting": -6250.48,
  "northing": -35720.115,
  "elevation": 3.85,
  "vertical": 6695
 },
 "azimuth": 352.4,
```

`origin` and `azimuth` pass through unchanged. Consumers handle [projection and convergence](../muro/origin.md#convergence).

## layers

For a drawing entry, the response starts with drawing files in import
completion order, then building layers in strength order. Each row
also carries `kind`, either `drawing` or `building`. The rest of this
section describes a building entry.

```json
{"name": "layers", "arguments": {"file": "<abs>/main.muro"}}
```

Supply the required `file` only. Building layers arrive as `{file, source}` in increasing strength order, each with its full unmodified text.

Take these two files.

```muro-part
# main.muro — entry
muro 1.5
name 二層
unit mm

grid X 0 3600 7200
grid Y 0 4500
level L1 0 h:2400 slab:150

import ./L1.muro
```

```muro-part
# L1.muro
space /L1/a room X1..X2 Y1..Y2 name:居室A
space /L1/b room X2..X3 Y1..Y2 name:居室B
space /out name:外部 outside:1

boundary /L1/b /out t:150
  door w:900 h:2100 edge:S name:玄関
```

Calling it with `main.muro` as the entry gives this.

```text
[
 {
  "file": "<abs>/tiny/main.muro",
  "source": "# main.muro — entry\nmuro 1.5\nname 二層\nunit mm\n\ngrid X 0 3600 7200\ngrid Y 0 4500\nlevel L1 0 h:2400 slab:150\n\nimport ./L1.muro\n"
 },
 {
  "file": "<abs>/tiny/L1.muro",
  "source": "# L1.muro\nspace /L1/a room X1..X2 Y1..Y2 name:居室A\nspace /L1/b room X2..X3 Y1..Y2 name:居室B\nspace /out name:外部 outside:1\n\nboundary /L1/b /out t:150\n  door w:900 h:2100 edge:S name:玄関\n"
 }
]
```

The entry is always layer 0 and weakest. Later layers are stronger. The example lists `main.muro` before `L1.muro` in [composition order](../muro/composition.md), matching [`koyu layers`](../cli/layers.md).

```text
Layers (weakest first — later layers are stronger):
  0	<abs>/tiny/main.muro
  1	<abs>/tiny/L1.muro
```

Only the entry and reachable imports participate in `layers` and [`check`](tools-verify.md#check). Attribute provenance requires the CLI's `layers --attrs`.

## spaces

```json
{"name": "spaces", "arguments": {"file": "<abs>/examples/two-rooms.muro"}}
```

| Argument | Required | Contents |
|---|---|---|
| `file` | yes | The entry `.muro` path |
| `level` | no | A level name. Given, it narrows the list to that level |

```text
[
 {
  "path": "/L1/a",
  "type": "room",
  "name": "居室A",
  "level": "L1",
  "areaM2": 16.2,
  "semiOutdoor": false,
  "layer": "<abs>/examples/two-rooms.muro"
 },
 {
  "path": "/L1/b",
  "type": "room",
  "name": "居室B",
  "level": "L1",
  "areaM2": 16.2,
  "semiOutdoor": false,
  "layer": "<abs>/examples/two-rooms.muro"
 },
 {
  "path": "/out",
  "name": "外部",
  "outside": true,
  "semiOutdoor": false,
  "layer": "<abs>/examples/two-rooms.muro"
 }
]
```

| Field | Contents |
|---|---|
| `path` | The space's path |
| `type` | The room's purpose as written (`room`, `ldk`, `hall`, …). **The key is absent when no type was written** |
| `name` | The value of `name:` if there is one, otherwise the last path segment |
| `level` | Its level. **The key is absent when there is none** |
| `areaM2` | Floor area to wall centrelines. **The key is absent for a space with no region** |
| `outside` `void` | The written [`outside:1` / `void:1`](../muro/space.md). **Each key is absent when the space does not declare it** |
| `semiOutdoor` | Whether it was judged semi-outdoor |
| `layer` | Absolute path of the layer that declared it |

`/out` above shows three absences at once: it declares no type, no region and no level, so `type`, `areaM2` and `level` are all missing.

**Nothing is filtered out.** Spaces outside the building, voids and region-less spaces are all in the list. If you want to count what is indoor, read `outside`, `void` and `semiOutdoor` yourself — never the type, which is open vocabulary and decides nothing about floor area. If all you want is the totals, [`model_summary`](#model_summary) is faster.

Narrowing by `level` puts site and building spaces side by side.

```text
[
 {
  "path": "/site/garden",
  "type": "garden",
  "name": "南庭",
  "level": "L1",
  "areaM2": 41.12,
  "semiOutdoor": true,
  "layer": "<abs>/examples/house/site.muro"
 },
```

(The head of the result for `{"file": "<abs>/examples/house/main.muro", "level": "L1"}`; the same call returns six entries.)

`layer` is the key to deciding where an edit goes. The path printed there is exactly what [`write_layer`](tools-write.md#write_layer) takes as its `layer` argument.

## canonical_json

```json
{"name": "canonical_json", "arguments": {"file": "<abs>/examples/two-rooms.muro"}}
```

`file` only, required. Returns the composed building as one JSON document a machine can read.

```text
{
 "format": "koyu-canonical/2.1",
 "muro": "2.1.0",
 "name": "二室",
 "unit": "mm",
 "grid": {
  "X": [
   0,
   3600,
   7200
  ],
  "Y": [
   0,
   4500
  ]
 },
 "levels": {
  "L1": {
   "z": 0,
   "h": 2400,
   "slab": 150
  }
 },
```

(The head of it; the same call goes on to return `spaces` and `boundaries`.)

**Only what was written goes in.** Derived default walls do not. In the [example with two exterior boundaries](../cli/json.md#default-boundaries-do-not-appear), [`check`](tools-verify.md#check) counts three boundaries. The canonical document contains the two declared boundaries. **This is where you count what was actually written.**

**The indent is one space, so it is not byte-identical to the file [`koyu json`](../cli/json.md) writes** — every MCP tool response is written with a one-space indent. Key order and values are the same, so parsing both and comparing agrees. When you need a byte-stable form, use the CLI.

## geometry

Use a building `file` and `kind` of `space`, `wall`, `opening` or
`roof`. Narrow by `level` or an exact Form `ref`. Without a reference
the result lists the available identifiers. `includeBodies: true`
requires a reference and adds the [per-vertex geometry](../form/index.md#reading-solid-geometry).
`pieces` counts those bodies. `z` gives their world height range.
Wall results include the reference segment. For curves use the
fitted length and bodies. Inferred roofs carry their space reference.

```json
{"name":"geometry","arguments":{"file":"examples/joined-library/main.muro","kind":"space","ref":"/L2/east","point":{"x":20000,"y":9000}}}
```

Without `point`, `floor` and `ceiling` give minima and maxima in world
millimetres. With a point on one selected space they list distinct
surface heights there. At a step, both sides can meet the query.
An empty list means that no face covers the point. A void has no floor
value. Ceiling elevations come from ceiling slab undersides. A space
volume limit alone supplies no ceiling, including below a full void. In this example
the platform is at 4350 mm. At (18100,4300) the floor is at 4000 mm.

## details

Give the building `file`. Optional `name` selects a definition and `ref`
selects a placement. The response groups `definitions`, `openings`,
`ceilings` and `joints`. Definition rows retain tokens and line numbers.
Use the placed values to check host-dependent dimensions. The
replacement windows and seams are local to their view. A joint carries
its host references, station, origin, projection directions and scope.
For [stair placements](../muro/detail.md#stair-connections) use the full `ref`,
including label, part and step, such as `/L1/stair#finish.F1.3`.

```json
{"name":"details","arguments":{"file":"examples/joined-library/main.muro","name":"Joint"}}
```

## diff

Give `file` and `after` in that order. Two buildings yield the
[semantic model difference](../cli/diff.md). Two drawing sets return
the [drawing comparison](../cli/sheet.md#inspect-without-writing)
plus the same semantic difference under `model`. Compare the sets
before changing title block metadata if only geometry effects matter.
A mixed pair fails.

**Related** · [Writing tools](tools-write.md) · [Verification tools](tools-verify.md) · [Asking — doors / light / site / plan_svg](tools-ask.md) · [koyu stats](../cli/stats.md)
