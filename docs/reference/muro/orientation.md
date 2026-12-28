---
title: Orientation and the a side
mode: reference
---

# Orientation and the a side

The fragments omit part of the input. See [a complete example](../../../conformance/cases/syntax-orientation-example/main.muro) for the declarations referenced by the orientation examples.

**`N`, `E`, `S` and `W` are words about axes.**

| Word | Axis | Direction when +Y is north |
|---|---|---|
| `N` | +Y | north |
| `S` | −Y | south |
| `E` | +X | east |
| `W` | −X | west |

These directions refer to the model axes on the primary grid. See [positions and regions](positions.md) for grid references.

[`azimuth`](azimuth.md) gives the true bearing of the +Y axis. It does not change which face `edge:` selects. Given `azimuth Y a`, the true bearings of axis-aligned faces are *a*, *a*+90, *a*+180 and *a*+270 for `N`, `E`, `S` and `W`.

```muro
muro 2.1.0
name 方位の例
unit mm

grid X 0 6400
grid Y 0 5600

level L1 0 h:2700 slab:200

space /L1/room room X1..X2 Y1..Y2 name:居室 daylight:1
space /out name:外部 outside:1

boundary /L1/room /out t:150
  window w:2400 h:1500 edge:S name:南窓
  window w:1200 h:1500 edge:E name:東窓
  door   w:900  h:2100 edge:N name:勝手口
```

The room above is a single rectangle `X1..X2 Y1..Y2`, so its boundary with the exterior falls into four segments. `edge:S` is the `Y1` side (y = 0), `edge:N` is the `Y2` side (y = 5600), `edge:W` is the `X1` side and `edge:E` is the `X2` side.

## Why the mapping is what it is

The outline of a derived region runs counter-clockwise. Walking that vertex list and reading only the axis-parallel edges, **an edge running +x is the `S` face, −x is `N`, +y is `E`, and −y is `W`.** So `N` names the +Y face, `S` the −Y face, `E` the +X face and `W` the −X face.

For a diagonal edge of a [grid cell](space.md#grid-intersection-cells), `edge:` selects the dominant direction of the outward normal in model coordinates. A tie uses north or south. A [drawn two-point cut](line.md) supplies its own segment, so the boundary's `edge:` does not filter that cut.

## What `edge:` selects

`edge:` **narrows the segments of a boundary to those facing that way.** It can be written in three places.

| Where | Effect |
|---|---|
| on the `boundary` line | limits that boundary to one face from the start |
| on a `door` / `window` line | picks which face the opening sits on |
| on a `seg` line | the same |

**A boundary with the exterior normally has several segments.** What is left of a room's perimeter after removing the stretches that face other spaces becomes the segments — four of them if all four sides are open. Placing an opening there without choosing a face stops.

```text
There is more than one boundary segment; pick an edge with edge:N/E/S/W (/L1/a | /out)
```

That is `OPN05` for openings and `SEG05` for `seg`. Conversely, if there is no segment facing that way at all, it is `OPN04` / `SEG04`.

## The a side — whose face is being named

**The compass word in `edge:` is read from the shape of the space written first on the boundary line (the a side).**

```muro-part
space /L1/a room X1..X2 Y1..Y2
space /L1/b room X2..X3 Y1..Y2

boundary /L1/a /L1/b edge:E     # a's east face — the wall between the two rooms
```

Write the same wall the other way round and the word flips.

```text
No shared edge on edge:E: /L1/b | /L1/a (they actually touch on W)
```

With `/L1/b` first, the wall between the rooms lies to b's west, so it is `edge:W`. **The order of `a` and `b` matters for exactly two things — `edge` and `swing`.** Everything else (where the segments fall, how area is split, which side a drawn line keeps) is independent of the order.

**When the a side has no region, the word is read from the side that does.** In `boundary /out /L1/room edge:N` the `N` is the north face of `/L1/room`, because the exterior has no shape to read a face from.

## Which way the door opens — `hinge` and `swing`

**`hinge` selects the jamb.** Use a compass direction for a fixed world orientation, or `L` / `R` in Muro 1.8 for the left or right jamb seen from the space the door swings into. [Jamb directions and defaults](door.md#hinge--which-jamb-it-hangs-on)

**`swing` is which side the leaf opens toward — `a` or `b`.** It is not a compass word. Omitted, the door opens toward `a` if a has a region, otherwise toward `b`. The actual sense of rotation is taken from the component pointing at the centre of the nearest part of the shape on the side it opens toward.

Sliding, automatic, entrance and sliding-gate styles have no swing arc. They use the hinge side as
their retraction or orientation side. Hinged door and window styles use the same `hinge:` and
`swing:` pair for their arcs.

## The axis of `at:` follows the face

From muro 1.9, place an opening or a `seg` with a centre ratio such as `at:0.3` or a gap in millimetres such as `from-start:150` or `from-end:150`. See [positions along a segment](door.md#at--where-along-the-segment).

Through muro 1.8, `at:` also accepts a grid reference. On the primary grid, use X along a horizontal segment and Y along a vertical one.

```text
The door position X1+1000 is on the wrong axis: a vertical segment takes a Y grid line
```

That is `OPN07` / `SEG07`. A ratio (`at:0.3`) works on either.

## Vertical circulation uses the same four words

For a directional stair, ramp or escalator, the direction of ascent follows the enclosure's grid.

```muro-part
space /B1/st stair X3..X3+2600 Y2..Y2+5400 name:避難階段 stair:N form:return
```

`stair:N` rises toward +Y here and toward +B on a [rotated AB frame](grid.md#rotated-orthogonal-frames). With `stair:path`, each [named flight](vertical-circulation.md#named-flights-and-landings) follows its centre line uphill and carries its own riser count. A lift takes `lift:1`.
