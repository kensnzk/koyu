---
title: "Opening operation and column clearance"
mode: reference
---

# Opening operation and column clearance

The schematic profile checks [clearance at columns](#column-blocksdoor) and [sliding leaf storage](#storage) in the derived geometry.

A [column](../muro/column.md) array uses grid intersections supported by a
floor. The optional `x:` and `y:` lists restrict the grid lines. An explicit
`at:` places a single centre, which may be offset from a grid intersection
or lie beyond a floor edge. It replaces the array candidate at its base crossing.

## `koyu.schematic.column.blocksdoor` — a column blocks a door {#column-blocksdoor}

`violation`

```muro-fail
muro 1.5
grid X 0 4000 8000
grid Y 0 5000 10000
level L1 0 h:2700 slab:150
space /L1/a room X1..X3 Y1..Y2
space /L1/b room X1..X3 Y2..Y3
space /out outside:1
column 600 L1 y:Y2
boundary /L1/a /L1/b
  door w:900 at:X2
boundary /L1/a /out
  door w:900 at:X1+1200 edge:S
boundary /L1/b /out
```

```text
✖ [koyu.schematic.column.blocksdoor] main.muro:line 9: /L1/a|/L1/b@0/0 intersects the derived column at X2/Y2
Validation — 1 violation / 0 cautions
```

The boundary between `/L1/a` and `/L1/b` runs along Y2. A 600mm column stands at the X2/Y2 intersection. The door at `at:X2` shares the column's centre.

The door spans a segment of length `w` along the boundary. A collision occurs
when this segment crosses the interior of the column's oriented rectangle.
Touching an edge or corner alone does not count.

Openings that cannot be placed at all — a door whose `at:` does not land on the boundary, say — are out of scope. That is an error in the composition, and [`koyu check`](../cli/check.md) has already said so.

### Moving a door or changing a column array {#there-are-two-fixes}

**Shift the door off the line.** This muro 1.5 example adds a grid offset in `at:`. From muro 1.9, use a [centre ratio or end gap](../muro/door.md#at--where-along-the-segment). Here `from-start:5050` gives the same centre as `at:X2+1500`.

```muro
muro 1.5
grid X 0 4000 8000
grid Y 0 5000 10000
level L1 0 h:2700 slab:150
space /L1/a room X1..X3 Y1..Y2
space /L1/b room X1..X3 Y2..Y3
space /out outside:1
column 600 L1 y:Y2
boundary /L1/a /L1/b
  door w:900 at:X2+1500
boundary /L1/a /out
  door w:900 at:X1+1200 edge:S
boundary /L1/b /out
```

```text
✔ Nothing caught by validation (this is a judgement, not a guarantee about the composition)
```

**Or keep columns off that line.** Name the grid lines in `x:` / `y:` and narrow the column declaration instead.

```muro
muro 1.5
grid X 0 4000 8000
grid Y 0 5000 10000
level L1 0 h:2700 slab:150
space /L1/a room X1..X3 Y1..Y2
space /L1/b room X1..X3 Y2..Y3
space /out outside:1
column 600 L1 x:X1,X3 y:Y2
boundary /L1/a /L1/b
  door w:900 at:X2
boundary /L1/a /out
  door w:900 at:X1+1200 edge:S
boundary /L1/b /out
```

```text
✔ Nothing caught by validation (this is a judgement, not a guarantee about the composition)
```

A third is to move the wall, but that is re-deciding the plan. Either way, [`koyu plan`](../cli/plan.md) shows the result — **a collision visible only in the derivation is quickest to settle by drawing the derivation.**

**Related** · [Reachability](access.md)

## Sliding leaf storage {#storage}

A single sliding leaf needs its width beside the aperture. Double sliding leaves need half the width at each jamb. Bypass sashes and automatic doors park inside the aperture. `rolling-shutter` and `overhead` move vertically and have no horizontal storage segment.

The analysis puts the parked leaf at the wall face, probes 5 mm into the derived operation side and clips the entire parked segment against the space. The 60 mm drawing offset has no effect.

![Green storage remains in its space and red storage crosses into the next space](../../img/opening-operation-storage.svg)

## `koyu.schematic.opening.storage-leaves-space` — a parked leaf leaves its space {#opening-storage-leaves-space}

`violation`

```muro-fail
muro 1.9
grid X 0 4000 8000
grid Y 0 4000 8000
level L1 0 h:2700 slab:150
space /L1/a room X1..X2 Y1..Y2 level:L1
space /L1/b room X2..X3 Y1..Y2 level:L1
space /L1/c room X1..X2 Y2..Y3 level:L1
space /L1/d room X2..X3 Y2..Y3 level:L1
boundary /L1/a /L1/b
  door w:900 style:sliding hinge:N from-end:50
```

```text
✖ [koyu.schematic.opening.storage-leaves-space] main.muro:line 10: /L1/a|/L1/b@0/0 has 850 mm of sliding-leaf storage outside /L1/a
Validation — 1 violation / 0 cautions
```

The 900mm opening ends 50mm before the north end of the boundary. Its leaf retracts another 900mm
north, so 850mm of the parked leaf leaves `/L1/a` and enters `/L1/c`. The analysis reports both the
outside length and the crossed space as geometry facts; the rule supplies the fail verdict.

It is a violation because the explicit operation cannot be carried out in the space selected for
it. This remains design lint rather than a structural diagnostic: a product with another operation
must select another style, and a future external rule pack may make a different judgement.

### Fixes

Move the opening far enough from the end of the space, reverse `hinge:`, or select the operation
that describes the actual product. An ordinary full-height bypass sash is
`style:sliding-bypass`, not `style:sliding`. A shutter that coils above its opening is
`style:rolling-shutter`.

An [asset](../muro/asset.md) may supply the width, style and hinge. The analysis runs after the
asset defaults and instance overrides have been composed, so an asset reference and the same
attributes written inline produce the same geometry.

## `koyu.schematic.opening.storage-overlaps-opening` — a parked leaf covers another aperture {#opening-storage-overlaps-opening}

`violation`

```muro-fail
muro 1.9
grid X 0 4000 8000
grid Y 0 4000 8000
level L1 0 h:2700 slab:150
space /L1/a room X1..X2 Y1..Y2 level:L1
space /L1/b room X2..X3 Y1..Y2 level:L1
space /L1/c room X1..X2 Y2..Y3 level:L1
space /L1/d room X2..X3 Y2..Y3 level:L1
boundary /L1/a /L1/b
  door w:900 h:2100 style:sliding hinge:N from-end:1050
  door w:900 h:2100 style:hinged hinge:S from-end:50
```

```text
✖ [koyu.schematic.opening.storage-overlaps-opening] main.muro:line 10: /L1/a|/L1/b@0/0 stores a sliding leaf across /L1/a|/L1/b@0/1 for 800 mm
Validation — 1 violation / 0 cautions
```

The two apertures do not overlap: 100mm of wall remains between them, so the composition is
consistent. The first leaf nevertheless parks across 800mm of the second aperture.

The comparison is one-dimensional on a shared wall axis and also requires overlapping `z0..z1`
ranges. Parallel openings on another wall and a high window above a low door do not collide. It is
a violation because opening one element blocks the other element's aperture.

Move one opening, reverse the sliding direction, or select a bypass operation that parks inside
its own aperture.

**Related** · [door](../muro/door.md) · [marks](../form/marks.md) · [Columns](../muro/column.md)
