---
title: Positions and regions
mode: reference
---

# Positions and regions

See [a complete example](../../../conformance/cases/syntax-positions-example/main.muro) for the surrounding declarations.

Use a grid reference for a coordinate, for example `X2`, `X2+600` or `Y3-150`. Write a [site polygon](origin.md#polygon) in model millimetres. Convert survey coordinates to the model frame first. For [doors](door.md), [windows](window.md) and [specification intervals](boundary.md#seg), measure along the selected boundary segment.

This page covers grid references, offsets, ranges, regions and points. Compass words (`N` `E` `S` `W`) are in [orientation and the a side](orientation.md); how a line is tokenised is in [how a line is read](lines.md).

```muro
muro 2.1.0
name Positions
unit mm

grid X 0 6400 12800
grid Y 0 5600 11200

level L1 0 h:2700 slab:200

space /L1/ldk  ldk  X1..X2 Y1..Y2 + X2..X3 Y1..Y1+2800 name:LDK
space /L1/hall hall X2..X3 Y1+2800..Y2 name:Hall
space /L1/room room X1..X3 Y2..Y3 name:Bedroom
space /out     name:Outside outside:1
boundary /L1/ldk /out
boundary /L1/hall /out
boundary /L1/room /out
```

## Grid lines

**`grid` gives the coordinate system.** Once per axis, two or more millimetre coordinates in ascending order. [Station names](grid.md#grid-line-names) can be explicit or automatic.

```muro-part
grid X 0 6400 12800 19200
grid Y 0 5600 7600 13200
```

- Out of order is an error (`grid coordinates are written in ascending order`)
- Fewer than two is an error
- Declaring an axis twice is an error — when layers are composed, any layer may declare it, but only once across all of them
- **It must come before any line that uses it.** A grid name referenced above its `grid` line gives `Undefined grid line name`

On the primary grid `E` means +X and `N` means +Y. The [azimuth](origin.md#azimuth) gives the bearing of +Y from true north. Positive z points up. Lengths are millimetres, a ratio along a segment is `0..1`, and areas are reported in m² measured to wall centrelines.

## Grid references and offsets

| Spelling | Meaning |
|---|---|
| `X2` | the coordinate of grid line `X2` |
| `X2+600` | 600 mm east of `X2` |
| `Y3-150` | 150 mm south of `Y3` |

The spelling is strict: **a declared name and an optional signed integer.** Nothing else passes.

| Written | Result |
|---|---|
| `X2+600` | 6400 + 600 |
| `X2 + 600` | three tokens; unreadable |
| `X2+600.5` | `Undefined grid line name: X2+600.5` — **offsets are whole millimetres** |
| `X2+600-100` | the same — there is exactly one offset |
| `X9` | `Undefined grid line name: X9` — no such grid line |

**An offset may run past the next grid line.** With the grid above, `X1..X2+7000` ends at 13400 mm, beyond `X3`.

## Ranges

A range is `A..B`, and **both ends must be grid lines on the same axis.**

| Written | Result |
|---|---|
| `X1..X2+3200` | the X interval from 0 to 9600 |
| `X1..Y2` | `Both ends of a range are grid lines on the same axis` |
| `X2..X2` | `The region has zero width` |
| `X2..X1` | the same rectangle as `X1..X2`. **Stored normalised to ascending order** |

A reversed range folds into the ascending spelling because it is the same shape. Only the ascending spelling appears in the machine format and in diffs.

**There is one exception: a `band` range must be written ascending.** Inside a band the order of the members carries meaning, so a reversed range is not another spelling but a mistake (`A band range is written in ascending order`).

## Regions

A rectangular region takes two range tokens from one grid frame. Use one X and one Y range on the primary grid, or one A and one B range on a [rotated AB frame](grid.md#rotated-orthogonal-frames). Their order is free. Both side lengths are measured along that frame.

```muro-part
space /L1/room room X1..X3 Y2..Y3 name:Bedroom
```

Give three, or one, and you get `A region is given as two ranges, X?..X? and Y?..Y?`.

### Unions of rectangles

**`+` is a token of its own** — put whitespace around it. L shapes, U shapes, any number of rectangles.

```muro-part
space /L1/ldk ldk X1..X2 Y1..Y2 + X2..X3 Y1..Y1+2800 name:LDK
```

Each side of `+` supplies its own pair of ranges and may use its own grid frame. **Rectangles that overlap inside one space are an error** (`GEO01`), and so is an overlap with another space on the same level (`GEO02`). No wall stands on the internal seam of a union — an L written as two rectangles behaves as one room.

**A space may have no region at all.** For example, `space /out name:Outside outside:1` declares an unbounded exterior. A space with a region needs a level (`SUF02`). In building mode an indoor space with a region also needs an effective height, subject to the [SUF01 exceptions](../diagnostics/suf.md#suf01).

## Points

A primary grid **point** is an X reference and a Y reference joined by a comma. For a [rotated frame](grid.md#rotated-orthogonal-frames), a pair such as `A2+500,B1-200` locates a point in its own orthogonal basis. For an [inclined Y family](grid.md#inclining-the-y-grid-family), the pair selects the actual intersection at that X. From muro 1.8 a pair containing a [named axis](grid.md#named-lines-and-their-intersections) resolves to the intersection instead. A space can use these points as the vertices of a [cell](space.md#grid-intersection-cells).

```muro-part
boundary /L1/a /L1/b
  line X3,Y1 X3+600,Y2-900
```

- **On the primary grid, write X first, then Y.** The other order gives `A point is written X grid line first, then Y`
- Both ends at the same point is an error
- **Neither raw coordinates nor angles can be written.** The endpoints of a line are always grid language

## Deciding a position without writing a region

Two constructs give dimensions and let the position follow.

**`band` supplies the extent, and its members carry only a width `w:`.** The cut positions are derived by addition, and the widths must sum to the extent of the band or the file stops.

```muro
muro 2.1.0
grid X 0 3600 5400
grid Y 0 4000
level L1 0 h:2400 slab:150
band X X1..X3 Y1..Y2
  space /L1/a room w:2000
  space /L1/b room w:rest
space /out outside:1
boundary /L1/a /out
boundary /L1/b /out
```

A derived cut is spelled as **an offset from the largest grid line at or below that coordinate** (the floor rule). The cut at 2000 above becomes `X1+2000`, never `X3-3400`. The two ends of the band, and both ends across it, keep the spelling that was written.

A column array uses eligible grid intersections. Use `x:` and `y:` to select grid lines. For a single centre on each specified level, use [`at:`](column.md#explicit-continuous-centre) instead.

## Site polygon coordinates {#the-one-place-raw-coordinates-are-allowed}

```muro-part
polygon /site -2600,-7000 38000,-7000 38000,19600 2000,21000 -2600,15000
```

A site `polygon` takes three or more `x,y` vertices in millimetres in the model coordinate system. A [detail](detail.md) uses its own local coordinates.

## Positions on a wall

Use a [centre ratio or a gap from one end](door.md#at--where-along-the-segment) on a door, window or `seg`. Select one segment. An end gap that puts the interval outside that segment fails with `OPN08` or `SEG08`.
