---
title: Every construct in .muro
mode: reference
---

# Every construct in .muro

**One line, one statement.** These are all the lines `.muro` has. A detail part can have consecutive projection rows. Each line's own page holds the detail.

```text
keyword positional… key:value…
```

## Choose the source of geometry

- Use [grids and frames](grid.md) to position [spaces](space.md).
  A cell can join different frames.
- Use [paths and stations](paths.md#supported-combinations) for wall
  traces and changing heights. Use a named [area](area.md) to limit
  a floor or ceiling change. See [roof](roof.md) for covers above them.
- Define a [detail](detail.md) for shared dimensions and local linework.
  Place an opening by [type](asset.md) or attach a connection to a wall or stair.
- Select views, scales, registers and frames in a separate
  [drawing entry](../drawing.md). Follow the [joined library](../../examples/joined-library.md)
  through a revision.

## Lines with no indentation

A line that starts flush is a declaration in its own right.

| Line | What it declares |
|---|---|
| [`mode spatial`](mode.md) | leaves unwritten boundaries unresolved. Base layer only, once; requires muro 1.6 |
| [`path /front X1,Y1 cubic 2000,-800 4000,-800 X2,Y1`](paths.md) | a grid-anchored path shared by boundaries, areas, roof trims and stairs |
| [`detail A`](detail.md) | local views, [standalone parts](detail.md#standalone-parts), bindings and checks |
| [`attach foot Base on:/girder at:800,0,0`](detail.md#host-coordinates) | place a detail relative to an element, on the grid or at a contact between elements |
| [`detail Base joint`](detail.md#wall-connections) | a reusable connection at an attachment |
| [`muro 2.1.0`](version.md) | the language version this file is read under. Base layer only, once |
| [`name 街角の複合ビル`](name.md) | the name of the building. The rest of the line is the value. Once |
| [`unit mm`](name.md) | the unit of length. v0 is mm only |
| [`grid X 0 6400 12800`](grid.md) | grid line coordinates. Once per axis, with automatic names or explicit pairs such as `0:A 6000:B` |
| [`frame AB at:X2,Y2 angle:30 A:0,3000,7000 B:-2000,0,4000`](grid.md) | a rotated pair of grid families |
| [`axis D0 X2,Y1 X1,Y2`](grid.md) | an axis through two grid intersections |
| [`level L1 0 h:3600 slab:600`](level.md) | a level — name, z, ceiling height, slab thickness. A range such as `L4..L10` requires `pitch:` |
| [`space /L5/A/ldk ldk X1..X2 Y1..Y2`](space.md) | **a space** — path, type, region. The primary element |
| [`roof /cover level:L1 type:gable`](roof.md) | a building roof or canopy with a traced or derived footprint and optional top faces |
| [`band X X1..X3 Y1..Y2`](band.md) | a band — divides by dimension and order rather than by position. Members are indented `space` lines |
| [`boundary /L5/A/hall /L5/corridor`](boundary.md) | **a boundary** — the relation joining two spaces. A wall is a relation, not a thing |
| [`stack ev L1..L11 type:shaft`](stack.md) | a vertical stack, declared at once. Puts a vertical boundary on each consecutive pair of levels |
| [`zone /L3..L10/A lease.category:exclusive`](zone.md) | a counted aggregation. No geometry; gathers the spaces under a path prefix |
| [`asset SD1 door w:800 h:2000`](asset.md) | a reusable opening definition, or a component footprint and plan SVG reference |
| [`polygon /site -2600,-7000 …`](polygon.md) | the site shape. Site vertices use world coordinates |
| [`origin epsg:6677 easting:… northing:…`](origin.md) | where the model's `(0,0,0)` sits in a coordinate reference system. **In metres.** Once |
| [`azimuth Y 347.5`](azimuth.md) | the true bearing of the +Y axis, clockwise from true north. Once |
| [`beam /frame/b1 level:L2 …`](members.md) | a horizontal member with two grid-relative endpoints and a rectangular section |
| [`foundation /frame/f1 level:L1 …`](members.md) | a pad, strip or mat with its own extent, thickness and top elevation |
| [`column 800 B2..L1`](column.md) | columns at floor-supported grid intersections, or a run sharing one explicit centre |
| [`import ./assets.muro`](import.md) | layers another file on. **The order is the declaration of strength**; later layers are stronger |
| [`over /L5/A/ldk h:2600`](over-drop.md) | an override. An error if the target does not exist |
| [`drop /L5/A/store`](over-drop.md) | a removal — of a space, a boundary, or a column declaration |

## Indented lines

A line beginning with whitespace is subordinate to the non-indented line above it. **One level only; no nesting.**

| Line | Parent | What it declares |
|---|---|---|
| [`let`, `part`, `use`, `plan`, `section`, `elevation`, `bind`, `match`, `group`, `replace`, `plan replace`](detail.md) | `detail` | local dimensions, paths, marks and shared point references |
| [`use West Bead P at:A angle:30`](detail.md#standalone-parts) | detail or joint | place a standalone section at a named point with optional rotation and reflection |
| [`extend`](detail.md#opening-projections) | opening part | profile range or local view only |
| [`flight F /run width:1200 risers:10`, `landing M /pad`](vertical-circulation.md) | `space` with `stair:path` | an ordered flight or landing on a shared path |
| [`construction waist:180 rail:900`](vertical-circulation.md) | stair `space` | optional construction dimensions |
| [`attach finish Tread at:step`](detail.md#stair-connections) | stair `space` | the same attachment instruction at a stair location |
| [`hole X2,Y2 X4,Y2 X4,Y4 X2,Y4`](space.md) | `space` with a cell | inner perimeter |
| [`floor`, `ceiling`](paths.md) | `space` | ordered grid profiles or planes through three grid intersections |
| [`line /front`, `line … z:L1`, `bottom`, `top`](paths.md) | `boundary` | an existing run's path, lines at successive elevations, or vertical limits |
| [`lining`, `trim`](paths.md) | `roof` | ceiling lining and eave cut |
| [`outline`, `hole`, `face`, `surface`, `tolerance`](roof.md) | `roof` | projected perimeter, opening in the roof, surveyed sloping panel control row or vertical residual limit |
| [`door w:900 from-end:150`](door.md) | `boundary` / `stack` | an opening that is passed through |
| [`window w:1800 h:1200 edge:S`](window.md) | `boundary` / `stack` | an opening that admits light. Not passed through |
| [`seg w:1800 from-start:150 spec:ガラス`](seg.md) | `boundary` / `stack` | an uncounted segmentation of a boundary |
| [`line X3,Y1 X3+600,Y2-900`](line.md) | `boundary` | a two-point cut |
| [`attach foot Base at:0.5 span:900`](detail.md#wall-connections) | `boundary` | a local connection, optionally restricted to one view |
| [`section L3 w:600 d:700`](column.md) | explicit `column` | changes the rectangular section on the named storeys |
| [`outline X1,Y1 …`](members.md) | mat `foundation` | grid-relative perimeter |
| [`area cell:…`, `area path:/bay`, `area X1..X2 Y1..Y2 floor:タイル`](area.md) | `space` | an uncounted segmentation or component host inside a room. Affects no counted area, room count or graph |
| [`space /L1/wet wet w:4800`](band.md) | `band` | a band member. Carries a width `w:` instead of a region |
| [`+ window w:600 name:W1`](over-drop.md) | `over` | adds to a set. `name:` is required |
| [`- door D2`](over-drop.md) | `over` | removes from a set, by name |
| [`= door D1 w:1000`](over-drop.md) | `over` | replaces in a set — only the attributes written are swapped |

## Rules that cut across every line

Six rules apply to every line alike.

| Page | What it covers |
|---|---|
| [How a line is read](lines.md) | tokens, comments, quotes, indentation, `key:value`, value types |
| [Positions and regions](positions.md) | grid references `X1`, offsets `X2+600`, ranges `X1..X3`, unions of rectangles |
| [Orientation and the a side](orientation.md) | `N`=+Y, `S`=−Y, `E`=+X, `W`=−X, and which face `edge:` picks |
| [The three tiers of attribute](attributes.md) | structure, interpreted and carried, the namespace rule, and the ledger per element |
| [What happens when you write nothing](defaults.md) | the one table of defaults |
| [muro — the version line](version.md) | which versions are accepted, how the line is spelled, and when an older version is |

## Reading a building entry {#reading-a-building-entry}

1. Use the entry's [version](version.md) and [mode](mode.md) for the whole composition. An omitted version selects 1.1. An omitted mode selects building behavior. Keep [drawing entries](../drawing.md) separate.
2. Declare grids and levels before their first use. Lengths use millimetres unless a field specifies another unit. For example, [origin](origin.md) uses metres for survey coordinates. A boundary can refer to spaces declared later.
3. Follow [import strength](composition.md) and [override restrictions](over-drop.md). A stronger layer can replace an allowed field. Repeating an ordinary definition is an error.
4. Resolve [attribute values](attributes.md) and [defaults](defaults.md) before comparing [form](../form/index.md), [routes](../cli/doors.md) or [model differences](../cli/diff.md). Keep [identity](../identity.md) when renaming a space. The [canonical data](../json/index.md) records the composed model.
5. Read [structural diagnostics](../diagnostics/reading.md) in scan order. A [profile assessment](../validate/index.md) has separate subjects and outcomes.

## Order of declaration

**Most lines may refer forward, but three must be declared before use.**

| Must come first | Otherwise |
|---|---|
| `grid` | `Undefined grid line name: X1` |
| `level` (when a path or a span names it) | the level is undetermined — `SUF02`; for a span, `The range includes an undeclared level` |
| `asset` (when an opening refers to it) | `Undefined opening asset: SD1` |

By contrast, **a boundary may refer to its spaces before they are written.** `boundary /L1/a /L1/b` above the space declarations passes — whether the referents exist is settled after composition, by `REF01`. An area's `asset:` reference to a component is also settled after composition and may point forward; an opening asset is still needed when its opening line is read.

`over` and `drop` are the exception: **the target must already exist when the line is reached.** An override is not a definition, so an opinion cannot be added to something that is not there.

## Declared once

`koyu` is written **in the base layer (the entry), once** — the version alone cannot be moved by another layer. `name`, `grid X`, `grid Y`, [`origin`](origin.md) and [`azimuth`](azimuth.md) are written **once across all layers**, and may sit in the entry or in an imported layer. Writing the same value twice is still an error — it forbids a silent override decided by composition order — except that `name` accepts a re-declaration of the identical string.

`origin` and `azimuth` are the two halves of the model's frame, and **a model has one frame**. Like `polygon` they belong in the layer that holds what a survey gave.

Duplicate space paths, zone paths, asset names, site shapes and level names are errors too, and both provenances are reported.

## Defining and overriding are different statements

| | Statement | When the target exists | When it does not |
|---|---|---|---|
| **Definition** | `space` `boundary` `zone` `asset` `level` `polygon` | **error** (duplicate) | defines it |
| **Override** | `over` | overrides it | **error** |

The kind is legible from the way the line is written, so neither a reader nor a machine has to guess. How layers stack, and whose opinion wins, is in [composition](composition.md).
