---
title: VRT — vertical-boundary diagnostics
mode: reference
---

# VRT — vertical-boundary diagnostics

See [a complete example](../../../examples/basement/main.muro) for the levels and spaces.

A vertical boundary connects overlapping spaces on adjacent levels. It has no horizontal segment. The relation alone does not cut a [floor opening](../muro/stack.md#the-type-says-topology-and-nothing-else).

| `type:` | Meaning | Passage |
|---|---|---|
| `stair` | A connection for a stair, ramp or escalator | Passable without a door |
| `shaft` | A lift or services shaft — the space is continuous | Impassable to people |
| `void` | A void — mark the upper space with `void:1` | Impassable to people |

A cross-storey boundary without a vertical `type:` gives [BND03](bnd.md#bnd03). Each VRT example gives one diagnostic and exits 1 under `koyu check --strict`.

## VRT01 — a vertical boundary needs a region and a level on both sides {#vrt01}

`error`

```muro-bad
grid X 0 3600
grid Y 0 4000
level L1 0 h:2400 slab:150
space /L1/a room X1..X2 Y1..Y2
space /out outside:1
space /basement outside:1
boundary /L1/a /out
boundary /L1/a /basement type:stair
```

`A stair boundary is written between spaces that have both a region and a level`

**Cause** — a vertical relation says "this part of the plan connects up and down", so unless both sides have a region and a level the position is undetermined. The partner is an `exterior` (no region), or a space whose level could not be determined.

**Fix** — make both sides real spaces with a region and a level. To write an exterior stair, stand up a stair space on each storey — one facing an `exterior` with `open` / `air:1` if it is semi-outdoor — and draw `type:stair` between them.

**Note — a boundary that drew this diagnostic receives no further check.** With the premise gone, neither level adjacency (VRT02) nor overlap in plan (VRT03) can be asked.

## VRT02 — a vertical boundary spans one step between adjacent levels {#vrt02}

`error`

```muro-bad
grid X 0 3600
grid Y 0 4000
level L1 0 h:2400 slab:200
level L2 3000 h:2400 slab:200
level L3 6000 h:2400 slab:200
space /L1/a room X1..X2 Y1..Y2
space /L3/a room X1..X2 Y1..Y2
space /out outside:1
boundary /L1/a /L3/a type:stair
boundary /L1/a /out
boundary /L3/a /out
```

`A stair boundary is written between adjacent levels: /L1/a | /L3/a`

**Cause** — one vertical boundary spans exactly one step between levels **adjacent in z order**. The example is L1 and L3, skipping L2 in between. Adjacency is decided by z, not by the order of names.

**Fix** — write one per step (`/L1/a | /L2/a` and `/L2/a | /L3/a`). A shaft or stair enclosure running the whole height can be declared at once with a single `stack` line.

```muro
grid X 0 3600
grid Y 0 4000
level L1 0 h:2400 slab:200
level L2 3000 h:2400 slab:200
level L3 6000 h:2400 slab:200
space /L1/ev shaft X1..X2 Y1..Y2
space /L2/ev shaft X1..X2 Y1..Y2
space /L3/ev shaft X1..X2 Y1..Y2
space /out outside:1
stack ev L1..L3 type:shaft
boundary /L1/ev /out
boundary /L2/ev /out
boundary /L3/ev /out
```

`stack` expands into one vertical boundary per step, so the line stays a single line however many storeys there are.

## VRT03 — the spaces of a vertical boundary do not overlap in plan {#vrt03}

`error`

```muro-bad
grid X 0 3600 7200
grid Y 0 4000
level L1 0 h:2400 slab:200
level L2 3000 h:2400 slab:200
space /L1/a room X1..X2 Y1..Y2
space /L2/b room X2..X3 Y1..Y2
space /out outside:1
boundary /L1/a /L2/b type:stair
boundary /L1/a /out
boundary /L2/b /out
```

`The spaces of a stair boundary do not overlap in plan: /L1/a | /L2/b`

**Cause** — to connect up and down they must overlap in plan. The layouts of the stair or shaft differ between the storeys.

**Fix** — align the rectangles on both storeys. If the design shifts the stair per storey, insert a landing space in the range where they overlap.

## VRT04 — the space above a void boundary lacks void:1 {#vrt04}

`warning`

```muro-warn
grid X 0 3600
grid Y 0 4000
level L1 0 h:2400 slab:200
level L2 3000 h:2400 slab:200
space /L1/a room X1..X2 Y1..Y2
space /L2/a room X1..X2 Y1..Y2
space /out outside:1
boundary /L1/a /L2/a type:void
boundary /L1/a /out
boundary /L2/a /out
```

`The space above a void boundary is expected to declare void:1: /L2/a`

**Cause** — the upper space lacks `void:1`. In this example it still has a floor and contributes to floor area even though the boundary declares `type:void`.

**Fix** — set `void:1` on the upper space. The space type does not control floor area.

```muro-part
space /L2/a room X1..X2 Y1..Y2 void:1
```

A space with `void:1` is not counted in floor area and shows in `koyu stats` as `void (not counted as floor area)`.

**Note — above and below are decided by z.** Whichever side you write first on the `boundary`, the one that is higher is the one checked.

## VRT05 — an opening on a vertical boundary is not interpreted {#vrt05}

`warning`

```muro-warn
grid X 0 3600
grid Y 0 4000
level L1 0 h:2400 slab:200
level L2 3000 h:2400 slab:200
space /L1/a room X1..X2 Y1..Y2
space /L2/a room X1..X2 Y1..Y2
space /out outside:1
boundary /L1/a /L2/a type:stair
  door w:800
boundary /L1/a /out
boundary /L2/a /out
```

`A door on a vertical boundary is not interpreted`

**Cause** — an opening rides on a wall centerline segment, and a vertical boundary has no segment. Written, it affects neither daylight nor passage nor the drawing. A `stair` is passable without a door, and adding one does not raise the count in `koyu doors`.

**Fix** — delete the opening line. If there really is a door at the entrance to the stair, it is a door on the **horizontal** boundary between the stair space and the adjoining room.

**Note — what is reproached is the opening's own line.** The diagnostic's `line` points at the `door` line, not at the `boundary` line; each opening receives its own diagnostic.

## VRT06 — a seg on a vertical boundary is not interpreted {#vrt06}

`warning`

```muro-warn
grid X 0 3600
grid Y 0 4000
level L1 0 h:2400 slab:200
level L2 3000 h:2400 slab:200
space /L1/a room X1..X2 Y1..Y2
space /L2/a room X1..X2 Y1..Y2
space /out outside:1
boundary /L1/a /L2/a type:stair
  seg w:800 spec:X
boundary /L1/a /out
boundary /L2/a /out
```

`A seg on a vertical boundary is not interpreted`

**Cause** — a `seg` names an interval of a boundary segment, and a vertical boundary has none. Neither a change of wall specification nor anything in `koyu plan` follows from it.

**Fix** — delete the `seg` line. To write the specification of a shaft's wall, that is a `seg` on the **horizontal** boundary between the shaft space and the adjoining room.

**Note** — as with [VRT05](#vrt05), the diagnostic points at the `seg`'s own line, and several declarations produce several diagnostics.
