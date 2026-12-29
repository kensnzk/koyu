---
title: The canonical JSON schema
mode: reference
---

# The canonical JSON schema

A key-by-key reference for [canonical JSON](index.md). The excerpts show composed values. They omit unrelated records and use compact spacing for readability.

## What is omitted

**A key with no value is not emitted.** Some keys, such as `muro`, require an explicit declaration. Others can come from composition, such as an opening’s inherited height and default position. Empty blocks (`assets`, `polygons`, `columns`, `zones`, `areas`, `openings`, `segs`) are omitted.

Ordinary attribute values matching `^-?\d+(\.\d+)?$` become numbers. Other values remain strings. Grid references such as `arrival-at` with named stations preserve numeric names as strings. `underground` is emitted as `1` only when true and `air` as `true` only when true.

## Top level

The key order is fixed.

| Key | Present | Content |
|---|---|---|
| `format` | **always** | the version of this format itself; currently `"koyu-canonical/2.1"` |
| `muro` | only with a version declaration | [the language version](../muro/version.md), passed through. **Spelled `muro` whatever word the source used** — a file written `koyu 1.1` still says `"muro": "1.1"`, because the key names the thing being versioned |
| `mode` | only with `mode spatial` | `"spatial"`; absence means the building reading. Consumers must not infer walls for a spatial model |
| `name` | if `name` was written | the name of the building |
| `unit` | **always** | currently `"mm"` only |
| `origin` | if [`origin`](../muro/origin.md) was written | `{ epsg, easting, northing, elevation?, vertical? }` — **metres**, not millimetres |
| `azimuth` | if [`azimuth`](../muro/origin.md#azimuth) was written | a number: the true bearing of +Y, clockwise from true north, `0 ≤ v < 360` |
| `grid` | **always** | X and Y coordinate arrays, optional `namesX` and `namesY`, plus `slopeY` when the Y grid has a nonzero slope |
| `frames` | if a `frame` is declared | frame name → origin reference, rotation and two station arrays |
| `axes` | if an `axis` is declared | axis name → pair of primary grid-point references |
| `levels` | **always** | name → `{ z, h?, slab?, underground? }`; keys in collation order |
| `roofs` | if declared | path → level, roof parameters, grid-relative outline, holes and panels |
| `placements` | if declared | Attachment label to written placement in collation order. `at` retains the local coordinates, path station, grid references or second element. A grid pair remains distinct from a grid triple. `edge` selects the side of the second element. Numeric coordinates in local `at`, `to` and `offset` remain comma-separated strings. A zero `offset` is omitted. Equivalent decimal spellings normalize to the same values. The angle is a decimal string reduced to [0, 360). Zero is omitted. Derived stations are absent. |
| `details` | if declared | name → `{ rows }` or `{ joint: true, rows }` in collation order. Each row is an array of tokens after quote and comment processing. Row order preserves expression dependencies and drawing order. Standalone parts use the same records. An anchored `use` row retains the alias, source, part and `at:Point` token. Placement options are sorted by token. An explicit `angle` retains its signed remainder in degrees after division by 360, including zero. `mirror` retains the coordinate name. The transformed coordinates belong to Form. |
| `assets` | if declared | name → `{ kind, attrs? }`; keys in collation order |
| `paths` | if declared | path → `{ start, steps }`. Each step preserves its kind, control points and end reference. |
| `polygons` | if declared | path → `[[x, y], …]` in model millimetres; keys in collation order |
| `columns` | if declared | an array, **in declaration order** |
| `beams` / `foundations` | if declared | path → section, grid references and level-relative elevations |
| `zones` | if declared | path → `{ attrs? }`; keys in collation order |
| `spaces` | **always** | path → space; keys in path collation order |
| `boundaries` | **always** | an array; lexicographic by `between`, ties by canonical content |

In muro 2.0.0 `paths` maps an address to its written `start` and ordered `steps`. A boundary `route` is a path address or an inline chain. The two-point cut keeps its `line` field. A station records height, start and end. A space profile retains grid and level references. Detail rows keep their source order, with opening fields sorted by key. Sampled body vertices and projected drawing commands stay out of canonical JSON.

## origin and azimuth

```json-part
"origin": { "epsg": 6677, "easting": -8000.123, "northing": -34000.456, "elevation": 2.35, "vertical": 6695 },
"azimuth": 347.5
```

The two halves of the model's frame. They come before `grid` because they say what the coordinate system `grid` sets up actually means.

`epsg` and `vertical` are EPSG codes, carried through without being resolved. `easting`, `northing` and `elevation` are **in metres** — the one place in the format where a length is not millimetres, because these are coordinates in a foreign frame rather than lengths inside the model.

**`origin` is emitted whole or not at all**, but `elevation` and `vertical` are a pair inside it: both or neither. An absent `azimuth` means the model has no bearing — it does not mean zero.

Neither key changes areas, adjacency or the geometry in [Form](../form/index.md). The plan renderer uses `azimuth` for the north arrow.

## grid

```json-part
"grid": { "X": [0, 3600, 7200], "Y": [0, 4500] }
```

The X and Y arrays carry coordinates. For an inclined Y family, the optional numeric `slopeY` gives rise/run and the Y values are the intercepts at X1. A zero slope is omitted. In muro 1.9 explicit names are string arrays in coordinate order under `namesX` and `namesY`, before `slopeY`. Frames use `names` followed by the family letter after the two station arrays. Omission means automatic ordinals. Numeric names retain leading zeroes.

A file with named axes adds an `axes` map keyed by name. Each value contains the two primary X,Y point references, ordered by resolved X then Y. In a point containing a named axis, a primary X reference comes first, a primary Y reference comes last, and two named axes follow code-point order. Resolved intersections do not enter the canonical document; moving a primary grid line can move all the intersections derived from it.

A rotated orthogonal grid adds one entry per declaration in `frames`. The frame name determines the two local family letters. The entry preserves the referenced origin, the angle in degrees in [0,360), and each list of station dimensions. Its generated lines and world-coordinate vertices are derived. For example:

```json-part
"frames": {"AB": {"at": "X2,Y2", "angle": 30, "A": [0,3000,7000], "B": [-2000,0,4000]}}
```

## levels

```json-part
"levels": {
  "B1": { "z": -5100, "h": 4200, "slab": 900, "underground": 1 },
  "L1": { "z": 0, "h": 3600, "slab": 600 }
}
```

| Key | Meaning |
|---|---|
| `z` | FL height in mm. **Always present** |
| `h` | ceiling height in mm |
| `slab` | floor construction depth in mm |
| `underground` | the declaration that a level is below ground. **Never inferred from a negative `z`** — emitted as `1` only when written |

## assets

```json-part
"assets": {
  "WM": { "kind": "component", "attrs": { "category": "appliance", "d": 600, "plan-svg": "./wm.svg", "w": 600 } }
}
```

`kind` is `door`, `window`, or `component`. Openings reach door and window assets through `ref`. A named area reaches a component through its `asset` attribute. `plan-svg` remains a relative path in canonical JSON; the SVG bytes are drawing input and never enter this format.

## polygons

```json-part
"polygons": { "/site": [[-2600, -7000], [38000, -7000], [38000, 19600], [2000, 21000], [-2600, 15000]] }
```

The polygon vertices give the site outline in model coordinates. Their cyclic order and the starting vertex are preserved.

## columns

```json-part
"columns": [
  { "size": 900, "levels": ["B2", "B1", "L1", "L2", "L3", "L4", "L5", "L6"] },
  { "size": 800, "levels": ["L7", "L8", "L9", "L10", "L11", "L12", "L13"] }
]
```

| Key | Meaning |
|---|---|
| `size` | section width in mm |
| `d` | depth in mm. An explicit `d` remains even if it equals `size`. Omission means a square section. |
| `levels` | the levels the column stands on |
| `at` | an explicit pair of grid references shared by the storeys, when authored |
| `frame` | the written section orientation, if supplied. Pad foundations retain the same field. |
| `sections` | level-specific width and depth overrides, ordered by first affected storey |
| `x` / `y` | the grids it targets. Omit for all grids. **Ordered by grid order** (`x:X2,X1` and `x:X1,X2` are the same composition) |
| `attrs` | attributes |

**The column array preserves declaration order.** Coincident centres use explicit placement first and declaration order second. The order between equivalent-priority candidates affects the built result.

## roofs, beams and foundations

These optional Muro 1.7 records use paths in collation order. Roof dimensions use `eaveZ`, `highZ`, `slope`, `rise`, `ridgeAxis` and `thickness`. An `outline` is an ordered ring of grid-point strings. A roof's `holes` and `faces` hold nested rings. A face vertex includes the written height. In muro 2.0.0 a `surface` contains ordered rows of grid-point strings with heights. The `cover:partial` setting adds `partial: true`. A `trim` carries its side, curve path and signed offset in `dy` for every side. The rows retain the controls of the [bicubic surface](../muro/roof.md#bicubic-surfaces). The canonical record carries the authored driving parameters. Sketch defaults, derived absolute elevations, solid vertices and quantities are available in Form. A reader of canonical format 2.1 must also support the declared Muro edition before interpreting these fields.

## zones

```json-part
"zones": { "/L3/A": { "attrs": { "lease.category": "exclusive", "name": "Aタイプ" } } }
```

A zone carries attributes only. No region, no type.

## spaces

```json-part
"/L1/s1": {
  "type": "shop",
  "at": [
    ["X1", "Y1-4600", "X3", "Y2"],
    ["X3", "Y1-4600", "X4", "Y1"]
  ],
  "attrs": { "floor": "モルタル", "lease.category": "rentable", "name": "店舗1" },
  "areas": [
    { "at": ["X1", "Y1-4600", "X2", "Y1-2600"], "attrs": { "floor": "タイル", "name": "土間" } }
  ]
}
```

| Key | Present | Content |
|---|---|---|
| `stair` | for explicit [stair rows](../muro/vertical-circulation.md) | `{ parts, build?, attachments }`. Parts keep flight and landing order. Flight widths are millimetres or ordered `{ riser, mm }` stations. Construction fields form `build`. Attachments keep their labels, detail names and selectors. |
| `profiles` | for a sloping floor or ceiling | `floor` and/or `ceiling`, each an ordered list of grid and elevation pairs |
| `type` | when written | the type of the space. **Optional**, so the key is absent when none was written (no default is fabricated) |
| `level` | only when explicit | emitted only when the level differs from the first path segment (a maisonette, say). The default is omitted |
| `cell` | for a grid-intersection cell | the written corner references in counterclockwise perimeter order, starting at the lexicographically first reference |
| `holes` | for a cell with inner perimeters | one array of corner references per hole, normalized in the same way as `cell`, then sorted by the normalized reference sequences |
| `at` | for rectangular allocations | four grid names. **A flat quadruple for a single rectangle, an array of quadruples for several**, sorted by canonical content |
| `attrs` | if there are attributes | keys in collation order |
| `areas` | if `area` was written | an array of [area](../muro/area.md#canonical-json) entries in canonical content order, each with exactly one of `at`, `cell` or `path` and optional `attrs` |

The quadruple is `[X start, Y start, X end, Y end]`. A reversed notation (`X2..X1`) is normalised to ascending coordinates.

A component placement is represented entirely by ordinary area attributes: `name`, `asset`, `align-x`, `align-y`, `offset-x`, `offset-y`, and `rotate`. Canonical JSON records those written constraints, not the derived centre, rotated footprint, or loaded SVG artwork.

## boundaries

```json
{
  "between": ["/home/hall1", "/home/ldk"],
  "a": "/home/ldk",
  "kind": "wall",
  "t": 120,
  "attrs": { "spec": "LGS" },
  "openings": [
    {
      "kind": "door", "ref": "SD1", "w": 800, "h": 2000,
      "at": 0.5, "edge": "E", "hinge": "S", "swing": "b",
      "attrs": { "name": "片引き戸", "style": "sliding" }
    }
  ]
}
```

| Key | Present | Content |
|---|---|---|
| `between` | **always** | the two paths in ascending order. Multiple declarations can have the same pair. See [boundary identity](../identity.md). |
| `a` | **always** | **the written direction** — the space written first. `edge` and `swing` are read from that side. Without it, the swing cannot be recovered from JSON alone |
| `kind` | **always** | `wall` / `open` / `stair` / `shaft` / `void` |
| `t` | if written | wall thickness in mm |
| `air` | only when true | `true`. Something that does not enclose (a rail, a fence) |
| `edge` | if written | `N` / `E` / `S` / `W` — narrows the segments to one face seen from a |
| `line` | for a straight drawn line | the endpoint pair of a drawn line, **as grid words**, in ascending resolved coordinates |
| `bottom` / `top` | for explicit wall limits | written height reference, including a roof reference at the top |
| `route` | for a wall path | a path reference or an inline `{ start, steps }` |
| `stations` | for successive wall sections | ordered arrays `[height, from, to]` with an optional fourth entry for the route |
| `attrs` | if there are attributes | `spec`, `fire`, `h`, … |
| `openings` | if there are openings | canonical content order |
| `attachments` | for [wall connections](../muro/detail.md#wall-connections) | sorted rows with label, detail, room, station `at`, span, scope and any selectors. Source locations are omitted. |
| `segs` | if there are `seg`s | canonical content order |

The top height of an `air:1` boundary is emitted as an attribute.

```json
{
  "between": ["/home/hall2", "/home/void"],
  "a": "/home/void",
  "kind": "wall", "t": 120, "air": true,
  "attrs": { "h": 1100, "spec": "手すり" }
}
```

A boundary with a drawn line.

```json
{
  "between": ["/L1/load", "/out"],
  "a": "/L1/load",
  "kind": "wall", "t": 300,
  "line": ["X19-4200,Y12", "X19,Y12-2100"],
  "attrs": { "spec": "RC" }
}
```

**A segment has no direction**, so the endpoint pair is canonicalised to ascending resolved (x, then y). The spelling stays exactly the grid reference that was written; only the order swaps.

**Default boundaries do not appear here.** In building mode touching spaces default to a wall. In spatial mode undeclared contacts remain unresolved.

Boundary `attachments` hold the sorted [joint placements](../muro/detail.md#wall-connections).
Each row keeps the label, detail, adjacent room, station fraction, span,
scope and any named targets. Resolved dimensions belong to the Form.

## openings

A bound opening includes its resolved `w` and `h`. When written, `scope` and `insert` are fields on the opening. The resolved host geometry and section cuts stay out of the source document. Its bottom and top above the floor come from the referenced detail.

An opening can carry both `ref` and `detail`. A default on the type
remains in the asset's `attrs.detail`. The composed opening includes the
effective detail name whether inherited or written at the placement.

| Key | Present | Content |
|---|---|---|
| `kind` | **always** | `door` / `window` |
| `requested` | explicit detail placement dimensions in 2.1.0 | Original placement width, height and sill before binding. |
| `ref` | when an asset is used | the asset name |
| `detail` | when a [detail](../muro/detail.md) supplies `w` and `h` | the definition name. A space keeps its ceiling reference in `attrs.detail`. |
| `w` | **always** | width in mm |
| `h` | if present | height in mm, whether written, inherited from an asset or supplied by a detail |
| `at` | **always** | **a number for a ratio, a string such as `from-start:150` or `from-end:0` for a gap, a grid reference string through 1.8**. Unwritten it is `0.5` |
| `edge` | if written | `N` / `E` / `S` / `W` |
| `hinge` | if written | the hinge side |
| `swing` | if written | the side it opens into, `a` / `b` |
| `attrs` | if there are attributes | `name`, `style`, … **Attributes inherited from an asset are expanded and emitted too** |
| `scope` | if written | apply the opening alone or check the ceiling as well |
| `insert` | if written | orientation of the placed replacement in general views |

## segs

```json-part
"segs": [
  { "w": 3600, "at": 0.75, "attrs": { "spec": "ガラスパーティション" } }
]
```

| Key | Present | Content |
|---|---|---|
| `w` | **always** | width in mm |
| `at` | **always** | a number for a ratio, a string such as `from-start:150` or `from-end:0` for a gap, a grid reference string through 1.8 |
| `edge` | if written | `N` / `E` / `S` / `W` |
| `attrs` | if there are attributes | an interval override such as `spec` |

A `seg` is an uncounted segment — it appears in no area and no graph, and carries only an override over an interval.

## Nested record keys

The `canonical.nested` section of `@kensnzk/koyu/schema.json` lists the
fields that can occur in each record. Map keys supplied by authors, such
as space paths and detail names, are data. In a frame, substitute each
of its two axis letters for `{axis}`. Lists of keys include optional
fields and alternatives. A path step, for example, carries `via` only
on an arc, and `c1` and `c2` only on a cubic.

| Record | Possible fields |
|---|---|
| `origin` | `epsg` `easting` `northing` `elevation` `vertical` |
| `grid` | `X` `Y` `namesX` `namesY` `slopeY` |
| `frames` | `at` `angle` `{axis}` `names{axis}` |
| `zones` | `attrs` |
| `assets` | `kind` `attrs` |
| `columns.sections` | `levels` `w` `d` |
| `beams` | `level` `top` `from` `to` `w` `d` |
| `foundations` | `level` `top` `t` `type` `at` `frame` `from` `to` `w` `d` `outline` |
| `roofs` | `level` `type` `eaveZ` `highZ` `rise` `ridgeAxis` `slope` `thickness` `outline` `holes` `faces` `surface` `tolerance` `trim` `partial` `lining` `attrs` |
| `roofs.trim` | `side` `curve` `dy` |
| `roofs.lining` | `gap` `t` |
| `paths` | `start` `steps` |
| `paths.steps` | `kind` `end` `via` `c1` `c2` |
| `details` | `rows` `joint` |
| `spaces.areas` | `at` `cell` `path` `attrs` |
| `spaces.profiles` | `floor` `ceiling` |
| `placements` | `detail` `at` `on` `face` `area` `edge` `offset` `to` `count` `angle` `span` `scope` |
| `boundaries.attachments` | `label` `detail` `room` `at` `span` `scope` `edge` `area` `roof` `member` `corner` |
| `spaces.stair` | `parts` `build` `attachments` |
| `openings.requested` | `w` `h` `sill` |
| `stair.build` | `waist` `rail` `post` `wall` `curb` `clearance` `side` |
| `stair.attachments` | `label` `detail` `at` `scope` `side` `on` |
| `flight` | `kind` `name` `path` `width` `risers` |
| `flight.width` | `riser` `mm` |
| `landing` | `kind` `name` `path` `z` |

A [stair part](index.md#stair-rows) selects `flight` or `landing` by
`kind`. The `flight.width` record describes each station of a variable
width. A constant width remains a number. Inline wall routes use the
same keys as paths.

**Related** · [koyu json](../cli/json.md) · [boundary](../muro/boundary.md) · [space](../muro/space.md) · [seg](../muro/boundary.md#seg) · [area](../muro/area.md) · [column](../muro/column.md)
