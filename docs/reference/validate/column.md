---
title: Columns — column.blocksdoor
mode: reference
---

# Columns — column.blocksdoor

| rule | level |
|---|---|
| [`koyu.schematic.column.blocksdoor`](#column-blocksdoor) | violation |

The [schematic profile](index.md) checks the placed door against the column
sections on the same level. It uses the derived geometry without rendering a plan.

## Where columns stand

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

**Shift the door off the line.** Add an offset in `at:`.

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

## See also

- [Reachability](access.md) — when the door is open but there is nowhere to go
- [The validation ledger](index.md) — every rule, and why a judgement is not a diagnostic
