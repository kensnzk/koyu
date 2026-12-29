---
title: GEO — overlapping-region diagnostics
mode: reference
---

# GEO — overlapping-region diagnostics

Overlapping regions double-count area and make the shared wall ambiguous. GEO01 and GEO02 each produce one error in the examples below (exit 1). For collisions between storeys, see [HGT](hgt.md).

## GEO01 — the regions of one space overlap each other {#geo01}

`error`

```muro-bad
grid X 0 3600 7200
grid Y 0 4000
level L1 0 h:2400 slab:150
space /L1/a room X1..X3 Y1..Y2 + X2..X3 Y1..Y2
space /out outside:1
boundary /L1/a /out
```

`Regions within /L1/a overlap: X1..X3 Y1..Y2 and X2..X3 Y1..Y2`

**Cause** — the rectangles one space bundles with `+` overlap each other. It appears when you meant to write an L and got the start of the second rectangle wrong. The overlapping part would be counted twice in the area, so it is not let through.

**Fix** — split the rectangles you add with `+` so that they **do not overlap each other**. For an L, take one tall rectangle plus one that covers only what is missing beside it.

**Note — the message names the pair in the words you wrote.** On a space where three rectangles overlap each other, each pair comes out separately as `X1..X3 Y1..Y2 and X2..X3 Y1..Y2`. You never get identical bodies stacked up.

## GEO02 — the regions of two spaces overlap {#geo02}

`error`

```muro-bad
grid X 0 3600 7200
grid Y 0 4000
level L1 0 h:2400 slab:150
space /L1/a room X1..X3 Y1..Y2
space /L1/b room X2..X3 Y1..Y2
space /out outside:1
boundary /L1/a /out
boundary /L1/b /out
```

`Space regions overlap: /L1/a and /L1/b`

**Cause** — two spaces on the same level occupy the same place. The check includes the sampled regions of curved rooms at the storey datum, even when their allocations are disjoint. The diagnostic's `related` carries the position of the one written later.

**Note** — the check is confined to **spaces on the same level**. Spaces on different storeys overlapping in plan is the ordinary case; that is not overlap but vertical adjacency.

**Fix** — correct the layout. However, **if this appeared while trying to subdivide a dwelling or a department into rooms, the fix is not the layout.** Make the larger thing a `zone` rather than a `space`. A `zone` has no geometry; it is an aggregation that bundles the spaces beneath it by path prefix and totals their area, and it is the tool for writing "the whole and its parts".

```muro
grid X 0 3600 7200
grid Y 0 4000
level L1 0 h:2400 slab:150
zone /L1/home name:住戸
space /L1/home/ldk ldk X1..X2 Y1..Y2 name:LDK
space /L1/home/bed bedroom X2..X3 Y1..Y2 name:寝室
space /out outside:1
boundary /L1/home/ldk /out
boundary /L1/home/bed /out
```

Writing the dwelling itself as a `space` and nesting further `space`s inside it does not stand up. **Spaces do not overlap** is the rule of the plan, and hierarchy is carried by the path, not by geometry. Zone diagnostics are on [ZON](zon.md).

## GEO03 — incompatible path or surface {#geo03}

`error`

```muro-bad
muro 2.0.0
grid X 0 6000
grid Y 0 4000
level L1 0 h:2600 slab:200
space /L1/hall room X1..X2 Y1..Y2
  area X1..X2 Y1..Y2 name:platform floor-z:L1+2700
space /out outside:1
boundary /L1/hall /out
```

The raised floor crosses the ceiling. Check the [surface references and supported combinations](../muro/paths.md).
Koyu checks these shapes after the ordinary consistency scans succeed.

If a curved perimeter fails to resolve, the written path remains available
in canonical JSON. Reading an unresolved room's area raises a source error.
The statistics, site report and daylight inputs stop at that error so the
straight grid allocation cannot be mistaken for a measured floor.

A [wall connection](../muro/detail.md#wall-connections) also requires a
single owner for each dimension. For a competing decision, keep the
assignment in one location and change the other to a check or a host
reference. Check the actual section as well. Coverage of a selected
rectangle depends on the cut.
