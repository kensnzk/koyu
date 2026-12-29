---
title: "line — two-point boundary cuts"
mode: reference
---

# line — two-point boundary cuts

Indent `line` under a [boundary](boundary.md) to specify a cut independent of adjacency, for example a diagonal following the site edge, an existing retaining wall or a setback. See [a complete example](../../../conformance/cases/syntax-line-example/main.muro).

```text
boundary /pathA /pathB …
  line <start> <end>
```

Use one unqualified cut per boundary. For a named path, a curve or several lines at successive `z:` values, see [paths and surface elevations](paths.md).

## Endpoints {#endpoints}

```muro-part
boundary /L1/w04 /out t:300 spec:Curtain-wall
  line X1,Y5+2000 X2,Y6
```

Use `<X grid line>,<Y grid line>` or, from muro 1.8, an [intersection involving a named grid line](grid.md#named-lines-and-their-intersections). Either reference may include an offset such as `+600` or `-900`. Raw coordinates and angles are invalid. Coincident endpoints fail during parsing.

## Endpoint order and opening positions {#order}

Parsing orders endpoints by increasing resolved x, then y. Each retains its written grid references, including in diagnostics.

```muro-part
  line X1+3000,Y2 X1,Y2-3000
```

The model and canonical JSON both store `X1,Y2-3000` before `X1+3000,Y2`. Measure `at:` from the canonical start. Reversing `line X1,Y1+2000 X2,Y1+4000` to `line X2,Y1+4000 X1,Y1+2000` must leave a quarter-point door at (1500, 2500), without moving it to (4500, 3500).

Use a centre ratio or end gap along the diagonal and the [hinge direction](door.md#hinge--which-jamb-it-hangs-on) to select a jamb. `edge:` has no effect on this single segment.

## What it cuts

The cut affects a finite region. For `|Δy| ≥ |Δx|` (including 45°) the along axis is y and the across axis is x. Otherwise the axes swap.

| Case | Along | Across |
|---|---|---|
| dividing two spaces (both sides have a region) | the **intersection** of the two bounding boxes | the **union** of the two bounding boxes |
| cutting the envelope (one side has no region) | **the interval of the segment itself** | the **whole** bounding box of the side that has a region |

Between two spaces, the cut merges and redivides the allocations within this region, preserving total area. An envelope cut reduces only the side with a region.

To choose a side, measure each touching convex piece in full. Keep the side with greater area. For two spaces use both area biases. If exactly one is zero, take the opposite of the other.

```muro
muro 2.1.0
unit mm
grid X 0 6000
grid Y 0 6000
level L1 0 h:2700 slab:200

space /L1/a room X1..X2 Y1..Y2 name:Chamfered-room
space /out name:Outside outside:1

boundary /L1/a /out t:150 spec:RC
  line X1,Y2-3000 X1+3000,Y2
boundary /L1/a /out
```

The 6000 × 6000 allocation loses the north-west triangle (3000 × 3000 ÷ 2 = 4.5 m²).

```text
  /L1/a	Chamfered-room	room	31.50 m2
  Subtotal 31.50 m2
Total 31.50 m2 (indoor floor area)
```

Areas, wall positions and roof outlines use the resulting convex pieces.

## DrawnLine.effect {#effect}

Derivation records `DrawnLine.effect` before later cuts can change the pieces. Canonical JSON omits the result.

| Value | Meaning | Diagnostic |
|---|---|---|
| `"cut"` | it really cut the form | — |
| `"nothing"` | it cut nothing — it coincides with the default adjacency line, or no allocation lies within its reach | LIN03 (warning) |
| `"undetermined"` | which side to keep cannot be decided — the two sides are equally biased, or the allocation is bisected exactly | LIN01 (error) |

A line on the default adjacency has no effect.

```muro-warn
muro 2.1.0
unit mm
grid X 0 6000
grid Y 0 6000
level L1 0 h:2700 slab:200
space /L1/a room X1..X2 Y1..Y2 name:Room
space /out name:Outside outside:1
boundary /L1/a /out t:150
  line X1,Y1 X2,Y1
boundary /L1/a /out
```

```text
⚠ Line X1,Y1..X2,Y1 cuts nothing (it is the same as the default adjacency line, or falls outside the allocation)
```

A diagonal bisecting a square leaves no preferred side. Move the line to make the choice unambiguous.

```muro-bad
muro 2.1.0
unit mm
grid X 0 6000
grid Y 0 6000
level L1 0 h:2700 slab:200
space /L1/a room X1..X2 Y1..Y2 name:Room
space /out name:Outside outside:1
boundary /L1/a /out t:150
  line X1,Y1 X2,Y2
boundary /L1/a /out
```

```text
✖ Line X1,Y1..X2,Y2 bisects the allocation exactly, so which side to keep is undetermined
```

## One line is shared by several boundaries

Several boundaries may specify the same line, for example along a passage shared by several tenancies. Split at the edges of both spaces’ convex pieces and retain only intervals separating that pair, in either order. Each boundary contributes its own stretch of wall.

## The order of the cuts

Parsing applies cuts once, in canonical boundary order. An earlier cut can reduce the region available to a later one, so repeating the operation can change the result. Sort lexically by `between` and break ties by serialisation, as in canonical JSON. Declaration and import order do not determine the sequence.

[Line checks](../diagnostics/lin.md) cover missing regions, vertical boundaries and cuts that leave the layout unchanged. Two boundaries on the same pair can have distinct cuts because the written line contributes to identity.
