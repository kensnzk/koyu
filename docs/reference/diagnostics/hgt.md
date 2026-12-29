---
title: HGT — the height invariant
mode: reference
---

# HGT — the height invariant

HGT checks for conflicting dimensions in section. Compare [overlap in plan](geo.md#geo02) and [missing inputs](suf.md).

## The invariant

For every space:

```text
effective ceiling height + the slab of the level above ≤ storey height
```

- The **effective ceiling height** includes the board above the highest profile point or explicit underside. A ceiling detail or the space’s `h:` can also supply the height. Otherwise it comes from the level.
- The **slab above** is the next level's `slab:` (floor-construction thickness — structural slab, plenum and finish).
- The **storey height** is the difference between the next level's `z` and this level's `z`. Storey height is never written; it is derived from the levels' `z`.
- The tolerance is 0.5mm, so rounding never trips this.

`koyu levels` shows the stack-up as a section in text.

```sh
koyu levels examples/house/main.muro
```

```text
R	z:5800	slab:500
L2	z:2900	h:2400	slab:500
  ↑ storey height 2900 = ceiling 2400 + slab 500
L1	z:0	h:2400	slab:400
  ↑ storey height 2900 = ceiling 2400 + slab 500
```

A [local floor depression](../muro/area.md) also needs clearance where it
overlaps a lower ceiling. Koyu compares the actual slab underside with
the top of the ceiling construction. A dropped ceiling can give up plenum
space in the intersection. Its finish and board retain their elevations.
A crossing reports HGT01 at the floor area with both paths and the depth
in mm. For slopes the depth is the largest difference between the two faces at the vertices of their common footprint. A common edge alone creates no crossing.

## Who gets checked

The invariant is asked only of spaces that satisfy all of the following.

- **There is a level above.** The top storey has no floor above it to collide with.
- **Something above overlaps it.** A space with storeys above it but nothing directly over its own footprint is not asked. A level above that carries no spaces at all counts as covering everything.
- **The space is not semi-outdoor.** A region facing an exterior across `type:open` or `air:1` is exempt from this check.
- **The space has no vertical circulation declaration.** `stair:`, `ramp:`, `escalator:` and `lift:` exempt the space.
- **Both the slab above and the effective ceiling height are determined.** Without either, the inequality cannot be evaluated.

In building mode, [SUF01 and SUF03](./suf.md) report missing heights and slabs on eligible spaces and levels. `--strict` fails on SUF03. An empty roof level can lack `slab:` without triggering that warning.

## HGT01 — it collides with the storey above {#hgt01}

`error`

```muro-bad
grid X 0 3600
grid Y 0 4000
level L1 0 h:2800 slab:400
level L2 3000 h:2400 slab:400
space /L1/a room X1..X2 Y1..Y2
space /L2/a room X1..X2 Y1..Y2
space /out outside:1
boundary /L1/a /out
boundary /L2/a /out
```

```text
/L1/a collides into the floor above: ceiling height 2800 + L2's slab 400 = 3200 > storey height 3000
```

**Cause** — a ceiling height of 2800 plus a floor construction of 400 exceeds the storey height of 3000. The message prints all three numbers, so which one to move is settled on the spot.

**Fix** — move one of the three.

- Lower the ceiling height — `level L1 0 h:2400 slab:400`
- Thin the floor construction — `level L2 3000 h:2400 slab:200`
- Raise the storey — `level L2 3400 h:2400 slab:400`

To lower the ceiling of one room only, write it on the space rather than on the level.

```muro
grid X 0 3600
grid Y 0 4000
level L1 0 h:2800 slab:400
level L2 3000 h:2400 slab:400
space /L1/a room X1..X2 Y1..Y2 h:2400
space /L2/a room X1..X2 Y1..Y2
space /out outside:1
boundary /L1/a /out
boundary /L2/a /out
```

If you meant to pierce the storey, that is a void — see HGT02 below.

## HGT02 — insufficient coverage under a partial void {#hgt02}

`error`

```muro-bad
grid X 0 3600 7200
grid Y 0 4000
level L1 0 h:5400 slab:400
level L2 3000 h:2400 slab:400
space /L1/a room X1..X3 Y1..Y2
space /L2/v X1..X2 Y1..Y2 void:1
space /L2/b room X2..X3 Y1..Y2
space /out outside:1
boundary /L1/a /L2/v type:void
boundary /L1/a /out
boundary /L2/v /out
boundary /L2/b /out
```

```text
/L1/a collides into the floor above: ceiling height 5400 + L2's slab 400 = 5800 > storey height 3000. The void covers only 50.0% — under a partial void keep the ceiling height within the storey height (the height of the void part is derived)
```

**Cause** — a `type:void` boundary is a **declarative exemption** from the height invariant, but the exemption reaches only as far as the void covers the lower storey's plan. The example voids half the lower storey yet declares a ceiling height of 5400, piercing the storey. Over the other half there is a floor, and that part cannot be 5400.

The exemption applies to coverage of **99% or more**. The comparison uses the unrounded value. The message rounds to one decimal place.

**Fix** — bring the lower storey's ceiling height inside the storey.

```muro
grid X 0 3600 7200
grid Y 0 4000
level L1 0 h:2400 slab:400
level L2 3000 h:2400 slab:400
space /L1/a room X1..X3 Y1..Y2
space /L2/v X1..X2 Y1..Y2 void:1
space /L2/b room X2..X3 Y1..Y2
space /out outside:1
boundary /L1/a /L2/v type:void
boundary /L1/a /out
boundary /L2/v /out
boundary /L2/b /out
```

**The height of the void part is never declared.** It is derived from the `void` relation. The lower storey's ceiling height is the ceiling height where there *is* a floor above, not the height of the void.

To make the whole thing a void, give the `void` space the same region as the storey below. Coverage is then 100% and the storey-piercing ceiling height passes.

```muro
grid X 0 3600
grid Y 0 4000
level L1 0 h:5400 slab:400
level L2 3000 h:2400 slab:400
space /L1/a room X1..X2 Y1..Y2
space /L2/v X1..X2 Y1..Y2 void:1
space /out outside:1
boundary /L1/a /L2/v type:void
boundary /L1/a /out
boundary /L2/v /out
```

## What HGT does not say

`check` and the schematic profile do not test statutory eaves heights, building heights, setbacks, shadow limits or minimum ceiling heights.

The schematic profile issues cautions for stair proportions (`koyu.schematic.stair.proportion`), ramp slopes (`koyu.schematic.ramp.declared-slope`) and escalator slopes (`koyu.schematic.escalator.usual-slope`).

## HGT06 — detail without a ceiling host {#hgt06}

`error`

```muro-bad
muro 2.0.0
detail C
  section point P 0,2350
  section line edge board P 90,P.y
  bind ceiling height:P.y
space /out outside:1 detail:C
```

A [ceiling detail](../muro/detail.md) needs a space with a level and a region where the processor derives a ceiling. Remove the reference on an exterior, semi-outdoor space, void, vertical run or space with `ceiling:0`.

**Related** · [VRT — vertical boundaries](./vrt.md)
