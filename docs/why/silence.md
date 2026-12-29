---
title: Default boundaries
mode: explanation
---

# Default boundaries

See [a complete example](../../examples/two-rooms.muro) for the rooms and the exterior reached by the boundaries.

The [boundary defaults](../reference/muro/defaults.md#boundary) apply to buildings. With [`mode spatial`](../reference/muro/mode.md), an unwritten relation remains unresolved.

## Building boundaries in plan and section {#the-first-two-are-symmetrical}

```muro
grid X 0 3600 7200
grid Y 0 4000
level L1 0 h:2400 slab:150
space /L1/a room X1..X2 Y1..Y2 name:居室A
space /L1/b room X2..X3 Y1..Y2 name:居室B
space /out outside:1
boundary /L1/a /out
boundary /L1/b /out
```

```text
✔ Consistent — 3 spaces / 3 boundaries
  Structural consistency only — architectural validity is what koyu validate says, separately
```

Two declarations identify the exterior contacts. A shared edge between rooms gives a third wall without a door. To connect the rooms, add an opening or specify `type:open`.

```muro-part
boundary /L1/a /L1/b type:open          # exception — open, not a wall
boundary /L1/a /L1/b t:120 spec:PW1     # give the defaulted wall a thickness and a spec
boundary /L1/hall /L2/bed type:stair    # exception — a stair, not a floor
```

One declaration replaces the default for that pair. It can also specify thickness. For overlap on adjacent levels, distinguish a vertical relation from a floor solid, which needs slab thickness. See [building defaults](../reference/muro/defaults.md#boundary).

## The outside is not an exception

The following rooms have an internal wall and exterior walls, but no named exterior contact.

```muro-warn
muro 1.5
grid X 0 3600 7200
grid Y 0 4000
level L1 0 h:2400 slab:150
space /L1/a room X1..X2 Y1..Y2 name:居室A
space /L1/b room X2..X3 Y1..Y2 name:居室B
```

[BND08](../reference/diagnostics/bnd.md#bnd08) identifies the missing exterior reference.

```text
⚠ …/rooms.muro:line 5: A default wall was derived where /L1/a faces the outside: S 3600mm / N 3600mm / W 4000mm (11200mm over 3 runs) — write a boundary to say which outside it faces
⚠ …/rooms.muro:line 6: A default wall was derived where /L1/b faces the outside: S 3600mm / E 4000mm / N 3600mm (11200mm over 3 runs) — write a boundary to say which outside it faces
✔ Consistent — 2 spaces / 3 boundaries (2 warnings)
```

Declare `/out` and connect both rooms to it. Declaring the outside space alone leaves the references missing.

```muro
muro 1.5
grid X 0 3600 7200
grid Y 0 4000
level L1 0 h:2400 slab:150
space /L1/a room X1..X2 Y1..Y2 name:居室A
space /L1/b room X2..X3 Y1..Y2 name:居室B
space /out name:外部 outside:1
boundary /L1/a /out t:150 spec:EW
boundary /L1/b /out t:150 spec:EW
```

An exterior declaration covers only the runs it selects. With `edge:S` on a rectangular room, the other three exposed sides still get default walls.

## Semi-outdoor spaces {#silence-generates-derivation--semi-outdoor}

The balcony's label does not decide whether it is semi-outdoor. The final boundary connects a region to a space declared outside.

```muro
grid X 0 3600 5400
grid Y 0 4000
level L1 0 h:2400 slab:150
space /L1/room ldk X1..X2 Y1..Y2
space /L1/balcony balcony X2..X3 Y1..Y2
space /out outside:1
boundary /L1/room /L1/balcony t:150
  window w:1600 h:2000
boundary /L1/balcony /out type:open
boundary /L1/room /out
```

An `open` relation or a boundary with `air:1`, such as a railing, supplies this condition.

```text
L1
  /L1/room	room	ldk	14.40 m2
  /L1/balcony	balcony	balcony	7.20 m2 (semi-outdoor, reported separately)
  Subtotal 14.40 m2
Total 14.40 m2 (indoor floor area)
Semi-outdoor 7.20 m2 (balconies, external stairs and the like — whether they count is a matter of regulatory detail, so it is reported separately)
```

See [`isSemiOutdoor`](../reference/api/functions.md#model).

## Missing dimensions {#silence-is-not-licence-to-be-empty}

In building mode, a space can lack the effective height required to derive its walls (SUF01). A region without a determinable level triggers SUF02. See [sufficiency diagnostics](../reference/diagnostics/suf.md) for the exact conditions.

<a id="next"></a>

[Derived data](source-and-derived.md) · [Consistency](green-is-not-a-building.md) · [Derivation constants](../reference/form/constants.md)
