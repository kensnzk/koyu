---
title: Reading — model_summary / layers / spaces / canonical_json
mode: reference
---

# Reading — model_summary / layers / spaces / canonical_json

The layer fragments depend on the other files in the same directory. Start from [a complete entry](../../../examples/house/main.muro) and keep its relative paths intact.

These tools only read. **None of them writes anything.** Each takes `file`, the path of the entry `.muro`, and composes from scratch on every call.

Every piece of output on this page was obtained by actually running it. Absolute paths are shortened to `<abs>`.

For a [spatial model](../muro/mode.md), `model_summary` includes `mode: "spatial"` and counts
only declared boundaries. `canonical_json` retains the mode. Space areas describe allocation,
not confirmed enclosed floor area.

## At a glance

| Tool | What comes back | When to call it |
|---|---|---|
| [`model_summary`](#model_summary) | A summary of the whole building | **First, once.** It tells you what to read next |
| [`layers`](#layers) | The full text of every layer | Before editing, to read the original |
| [`spaces`](#spaces) | The list of spaces | To enumerate paths, areas and originating layers |
| [`canonical_json`](#canonical_json) | One composed model | To hand to a machine, connect outward, or diff |

---

## model_summary

> Summary of the building: name, levels, layer composition, zones, reusable assets, placed components, areas, and check counts. Call this first. Pass by:["lease.category"] to also get floor area grouped by those attribute keys

```json
{"name": "model_summary", "arguments": {"file": "<abs>/examples/two-rooms.muro"}}
```

| Argument | Required | Contents |
|---|---|---|
| `file` | yes | The entry `.muro` path |
| `by` | no | Attribute keys to group indoor floor area by. **There is no default key**: omit it and nothing is grouped |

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
| `azimuth` | The written [`azimuth`](../muro/azimuth.md): the true bearing of +Y, clockwise from true north. **Absent means the model has no bearing — it does not mean zero** |
| `hint` | A fixed sentence aimed at the agent |

### How the counting works

**`boundaries` is the count after derivation.** The default between touching spaces is a wall, so boundaries appear even where no `boundary` line was written — which means the count can exceed the number of `boundary` lines `layers` gives you. For the written side of the composition, use [`canonical_json`](#canonical_json).

**`totalFloorM2` counts indoor only.** `exterior`, `void`, and anything judged semi-outdoor are excluded; the semi-outdoor share is reported separately in `semiOutdoorM2`. `floorsM2` likewise lists indoor rooms only, and a level with no indoor room gets no key at all.

**`zones[].areaM2` means two different things.** For a site zone (`site:1`) that has a `polygon`, it is the polygon's area. Otherwise it is the sum of the **indoor** floor areas of the spaces under that path. So a site zone whose members are gardens and paths reads `0`.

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

(The `zones` portion of the same output against `examples/house/main.muro`. Everything under `/site` is garden and path, so the indoor sum is 0. To ask for the site area itself, call [`site`](tools-ask.md#site) — it returns `126.24`.)

Run it against an example that has a `polygon` and the polygon's area comes straight through, along with `sitePolygons`.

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

(Excerpts of the same output against `examples/tower/main.muro`.)

**Nothing is derived from `origin` or `azimuth`.** They are handed back exactly as written, for whatever places the model on a map — koyu itself computes no projection and no meridian convergence. The formula that needs both is on the [`origin`](../muro/origin.md) page.

---

## layers

For a drawing entry, the response starts with drawing files in import
completion order, then building layers in strength order. Each row
also carries `kind`, either `drawing` or `building`. The rest of this
section describes a building entry.

> Returns every layer (.muro file) taking part in the composition, in strength order (later layers are stronger), with its source — this is how you read the original

```json
{"name": "layers", "arguments": {"file": "<abs>/main.muro"}}
```

`file` only, required. What comes back is an array of `{file, source}`, where `source` is the file's full text, unaltered.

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

### The order is strength order

**The array is in composition strength order** — index 0 is the entry and the weakest; later layers are stronger. Nothing is sorted. `main.muro` comes first above because it is the entry; by absolute path `L1.muro` would come first.

**This order is what decides whose opinion wins**, so it is the one an agent needs ([the rules of composition](../muro/composition.md)). [`koyu layers`](../cli/layers.md) prints the same order for a human, and on the same two files it says:

```text
Layers (weakest first — later layers are stronger):
  0	<abs>/tiny/main.muro
  1	<abs>/tiny/L1.muro
```

Which layer supplied the winning value of which attribute is what `koyu layers --attrs` shows. **That surface does not exist over MCP.**

### Only composed layers are visible

A file no `import` reaches does not come back. A `.muro` sitting in the directory that nobody imports never appears in `layers`, and [`check`](tools-verify.md#check) never looks inside it either.

The entry itself is always included.

---

## spaces

> List of spaces: path, type, level, area, semi-outdoor flag, and originating layer. Optionally filtered by level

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

---

## canonical_json

> The canonical JSON (machine format — one composed model, byte-stable). The ground for diffing and for external connections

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

## See also

- [Writing — write_layer / new_uids](tools-write.md) — editing the layers you read here
- [Verifying — check / validate](tools-verify.md) — the gatekeeper after a write
- [Asking — doors / light / site / plan_svg](tools-ask.md) — confirming the consequences
- [koyu layers](../cli/layers.md) — strength order and attribute provenance
- [koyu json](../cli/json.md) — the byte-stable canonical JSON
- [koyu stats](../cli/stats.md) — the same areas laid out for a human
