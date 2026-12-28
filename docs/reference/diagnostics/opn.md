---
title: OPN — opening diagnostics
mode: reference
---

# OPN — opening diagnostics

An opening (`door`, `window` and the rest) rides **on a segment** of a boundary. The segment is derived from the layout of the spaces, so with no segment there is nowhere to put it, and with several segments there is no telling which. These checks catch the placement and the consistency of what was placed.

Omitted, it is `at:0.5` (the middle). `at` points at the opening's **center**.

| Code | severity | One line |
|---|---|---|
| [OPN01](#opn01) | error | The wrong axis for `hinge` |
| [OPN02](#opn02) | error | The openings overlap |
| [OPN03](#opn03) | warning | An opening on an open boundary has no effect on passage |
| [OPN04](#opn04) | error | There is no boundary segment on which to place the opening |
| [OPN05](#opn05) | error | There is more than one boundary segment — ambiguous |
| [OPN06](#opn06) | error | The opening is wider than the boundary segment |
| [OPN07](#opn07) | error | The wrong axis for an explicit opening position |
| [OPN08](#opn08) | error | An explicit opening position runs off the segment |
| [OPN09](#opn09) | error | The opening operation belongs to the other opening kind |
| [OPN10](#opn10) | error | A curtain-wall panel count is incompatible or fractional |
| [OPN11](#opn11) | error | The wall must contain the specified opening height |
| [OPN12](#opn12) | error | A detail disagrees with its host or lacks the selected scope or seams |
| [OPN13](#opn13) | error | An opening crosses the finished floor or ceiling of an adjacent space |
| [OPN14](#opn14) | warning | An opening dimension overrides a different written value |

A `seg` follows the same placement rules, and [SEG04–SEG08](seg.md) correspond one to one with OPN04–OPN08. An opening on a vertical boundary (`stair`, `shaft`, `void`) is not interpreted, which [VRT05](vrt.md#vrt05) says. How to get a code is on [Reading a diagnostic](reading.md).

**An opening that could not be placed receives no further check.** One that failed on any of OPN04–OPN08 is not examined for its `hinge` axis (OPN01), and drops out of the population for overlap (OPN02). You cannot ask the direction or the distance of something that has no position.

For a [curved run](../muro/paths.md), OPN02 compares centre distances measured along the path. OPN06 checks width against the same run length and OPN08 measures the gap from the selected end of that run.

Every wrong example below exits 1 under `koyu check --strict`, producing **exactly one** instance of that code.

## OPN01 — the wrong axis for hinge {#opn01}

`error`

```muro-bad
grid X 0 3600 7200
grid Y 0 4000
level L1 0 h:2400 slab:150
space /L1/a room X1..X2 Y1..Y2
space /L1/b room X2..X3 Y1..Y2
space /out outside:1
boundary /L1/a /L1/b t:120
  door w:800 hinge:E
boundary /L1/a /out
boundary /L1/b /out
```

`hinge:E: a vertical segment takes N/S`

**Cause** — `hinge` says which **end** the hinge is at. A compass value must distinguish the two jambs on the segment. Muro 1.8 also accepts `hinge:L` and `hinge:R` from the swing side on any segment. The two rooms here sit east and west, so the edge they share is a **vertical segment running north–south**, whose ends are N and S.

**Fix** — for a vertical segment (running north–south) use `hinge:N` or `hinge:S`; for a horizontal one (running east–west) use `hinge:W` or `hinge:E`. Omitted, it takes the starting end of the segment.

## OPN02 — the openings overlap {#opn02}

`error`

```muro-bad
grid X 0 3600 7200
grid Y 0 4000
level L1 0 h:2400 slab:150
space /L1/a room X1..X2 Y1..Y2
space /L1/b room X2..X3 Y1..Y2
space /out outside:1
boundary /L1/a /L1/b t:120
  door w:2000 at:0.4
  door w:2000 at:0.6
boundary /L1/a /out
boundary /L1/b /out
```

`Openings overlap (door and door — center to center 800mm < the required 2000mm)`

**Cause** — two openings on the same segment cut into each other. The required center-to-center distance is `(w₁ + w₂) / 2`, and the message prints both the measured and the required value.

**Fix** — look at the numbers in the message and move the `at`s apart, or narrow the widths. A ratio `at` is a proportion of the segment length, so the shorter the segment the smaller the real distance for the same difference in ratio. Use `from-start` or `from-end` to hold a fixed gap in muro 1.9.

**Note** — what is checked is **openings riding on the same segment**. Openings on different edges (separated by `edge:`) are never compared, however close their coordinates.

## OPN03 — an opening on an open boundary has no effect on passage {#opn03}

`warning`

```muro-warn
grid X 0 3600 7200
grid Y 0 4000
level L1 0 h:2400 slab:150
space /L1/a room X1..X2 Y1..Y2
space /L1/b room X2..X3 Y1..Y2
space /out outside:1
boundary /L1/a /L1/b type:open
  door w:800
boundary /L1/a /out
boundary /L1/b /out
```

`A door on an open boundary has no effect on passage (it is always passable)`

**Cause** — `open` declares that there is nothing there. It is always passable to begin with, so adding a door changes nothing about passability. It is not counted by `koyu doors` either.

**Fix** — if you want the door counted (that is, a real door exists), make the boundary a `wall` (the default — write no `type:`) and put the door on it. If it is merely an opening, delete the `door` line.

**Note** — the warning does not stop the opening being checked for placement and overlap. A door on an `open` boundary that is wider than the segment produces OPN03 and [OPN06](#opn06) side by side.

## OPN04 — there is no boundary segment on which to place the opening {#opn04}

`error`

```muro-bad
grid X 0 3600 7200
grid Y 0 4000
level L1 0 h:2400 slab:150
space /L1/a room X1..X2 Y1..Y2
space /L1/b room X2..X3 Y1..Y2
space /out outside:1
boundary /L1/a /L1/b t:120
  door w:800 edge:N
boundary /L1/a /out
boundary /L1/b /out
```

`No boundary segment can hold the door (/L1/a | /L1/b)`

**Cause** — there is no segment where the opening's `edge:` narrowed to. The two rooms here sit east and west, so their shared edge is on E (seen from the a side) and there is nothing on N. The same code also appears when the boundary itself has no segment — **arriving together with [BND04](bnd.md#bnd04) / [BND06](bnd.md#bnd06)**.

**Fix** — correct the compass of `edge:`. It is read **from the rectangle of the space written first**: **N=+Y, S=−Y, E=+X, W=−X**. X is east-positive and Y is north-positive. On a boundary with only one segment, `edge:` is unnecessary.

## OPN05 — there is more than one boundary segment {#opn05}

`error`

```muro-bad
grid X 0 3600 7200
grid Y 0 4000
level L1 0 h:2400 slab:150
space /L1/a room X1..X2 Y1..Y2
space /L1/b room X2..X3 Y1..Y2
space /out outside:1
boundary /L1/a /out t:150
  door w:800
boundary /L1/b /out t:150
```

`There is more than one boundary segment; pick an edge with edge:N/E/S/W (/L1/a | /out)`

**Cause** — several segments of the boundary remain candidates for the opening. This often happens on exterior boundaries or on shared sides of concave rooms.

**Fix** — select the side with `edge:`. The compass is read **from the rectangle of the space written first (here `/L1/a`): N=+Y, S=−Y, E=+X, W=−X**. To put the entrance on the south, `door w:900 edge:S`.

In muro 1.8, an absolute grid reference at `at:` resolves the ambiguity if exactly one candidate admits the entire opening at that position. Fractions such as `at:0.5` refer to a position along a single selected segment.

## OPN06 — the opening is wider than the boundary segment {#opn06}

`error`

```muro-bad
grid X 0 3600 7200
grid Y 0 4000
level L1 0 h:2400 slab:150
space /L1/a room X1..X2 Y1..Y2
space /L1/b room X2..X3 Y1..Y2
space /out outside:1
boundary /L1/a /L1/b t:120
  door w:5000
boundary /L1/a /out
boundary /L1/b /out
```

`The door width 5000 exceeds the boundary segment length 4000`

**Cause** — the width is longer than the wall. The message prints the segment's real length, so you can reconcile it against the layout right there. When using an asset reference (`door SD1`), the width may be coming from the asset.

**Fix** — narrow the `w`, or widen the layout. To override an asset's width for one instance, write `w:` on the instance — the instance beats the asset.

## OPN07 — the wrong axis for an explicit opening position {#opn07}

`error`

```muro-bad
muro 1.8
grid X 0 3600
grid Y 0 4000 8000
level L1 0 h:2400 slab:150
space /L1/a room X1..X2 Y1..Y2
space /L1/b room X1..X2 Y2..Y3
space /out outside:1
boundary /L1/a /L1/b t:120
  door w:800 at:Y1+2000
boundary /L1/a /out
boundary /L1/b /out
```

Through muro 1.8, the grid position must use the axis along the wall. Use X for a horizontal wall, Y for a vertical wall, or a centre ratio for any wall.

## OPN08 — an explicit opening position runs off the segment {#opn08}

`error`

```muro-bad
muro 1.9
grid X 0 3600 7200
grid Y 0 4000
level L1 0 h:2400 slab:150
space /L1/a room X1..X2 Y1..Y2
space /L1/b room X2..X3 Y1..Y2
space /out outside:1
boundary /L1/a /L1/b t:120
  door w:900 from-start:3200
boundary /L1/a /out
boundary /L1/b /out
```

The 3200 mm gap leaves 800 mm for a 900 mm interval. Reduce the gap to 3100 mm or less.

## OPN09 — the opening operation belongs to the other opening kind {#opn09}

`error`

```muro-bad
muro 1.5
grid X 0 4000 8000
grid Y 0 4000
level L1 0 h:2600 slab:150
space /L1/a room X1..X2 Y1..Y2
space /L1/b room X2..X3 Y1..Y2
space /out outside:1
boundary /L1/a /L1/b
  door w:900 style:fixed
boundary /L1/a /out
boundary /L1/b /out
```

`style:fixed is a window-only operation and cannot be used on a door`

**Cause** — `fixed` is a recognized opening operation, but it describes a window rather than a
door. The vocabulary is shared so common hinged and sliding operations keep one spelling; the
opening kind still limits which operations apply. An unrecognized spelling produces ATT02 instead
of OPN09.

**Fix** — choose an operation from the [`door`](../muro/door.md#style--the-kind-of-leaf) or
[`window`](../muro/window.md#style--the-window-plan-presentation) table that matches the declaration. If
the value comes from an asset, correct the asset. An incompatible asset is reported at its own
declaration and is not reported again on every instance that inherits it.

## OPN10 — a curtain-wall panel count is incompatible or fractional {#opn10}

`error`

```muro-bad
muro 1.5
grid X 0 4000
grid Y 0 4000
level L1 0 h:2600 slab:150
space /L1/a room X1..X2 Y1..Y2
space /out outside:1
boundary /L1/a /out edge:N
  window w:3200 h:2400 style:curtain-wall panels:2.5
boundary /L1/a /out edge:S
boundary /L1/a /out edge:E
boundary /L1/a /out edge:W
```

`panels on a curtain wall is a positive whole number: panels:2.5`

**Cause** — `panels:` is the number of equal facade panels. A count cannot be fractional, and the
attribute has no meaning on a door or on a window without `style:curtain-wall`. The renderer does
not round or infer a different layout.

**Fix** — write a positive whole count on a curtain-wall window, or remove `panels:`. When the
value comes from an asset, correct the asset; unchanged instances are not reported again.

## OPN11 — opening outside a wall {#opn11}

`error`

```muro-bad
muro 2.0.0
grid X 0 4000
grid Y 0 3000
level L1 100 h:2600 slab:150
space /L1/r room X1..X2 Y1..Y2
space /out outside:1
detail A
  plan point L 0,0
  plan point R 1200,0
  section point S 0,500
  section point H 0,3500
  bind opening width:R.x-L.x bottom:S.y top:H.y
  plan line p glass L R
  section line s glass S H
boundary /L1/r /out
  window detail:A edge:S
```

In muro 2.0.0 a written door height or an explicit sill fixes the opening
head, including a height inherited from a door type. The bottom plus the
height must fit the storey. A door with no sill starts at the level.
An explicit wall top uses the surface checks. A [detail](../muro/detail.md)
requires a solid wall with a known height. Place its bottom at or above
FL and its head at or below the wall top. Check the boundary kind, level
and section coordinates.

## OPN12 — detail inconsistent at an opening {#opn12}

`error`

```muro-bad
muro 2.0.0
grid X 0 4000
grid Y 0 3000
level L1 0 h:2800 slab:150
space /L1/r room X1..X2 Y1..Y2
space /out outside:1
detail A
  plan point L 0,0
  plan point R 1200,0
  plan point P -20,-110
  plan point Q -20,110
  match wall.faces P Q
  plan line edge base P Q
  plan line p glass L R
  section point S 0,500
  section point H 0,2100
  section line s glass S H
  bind opening width:R.x-L.x bottom:S.y top:H.y
boundary /L1/r /out t:300
  window detail:A edge:S name:W
```

The two marked faces span 220 mm on a 300 mm wall. Read `-host.half` and `host.half` at these points. The same check compares an included ceiling with the room, checks the requested group and replacement edges, and evaluates lengths and paths at the host. Correct the [detail or its application](../muro/detail.md). The diagnostic identifies the opening and both sides of the boundary.
The reported file and line locate the placement. For an imported expression
or arc, the message also gives the file and line of the failing instruction.

In muro 2.1.0 both wall replacement seams must fit within explicit
wall limits. The message identifies the seam and the wall elevation
in millimetres. A local section part has no implied width. The drawing
check compares it with the floor, platform and ceiling on each actual cut
after slab joins. Positive area shared by an independent fitting and a
slab is an error. A part continuous with the corresponding wall seam
can terminate in the slab, so the drawing check reports that contact
as a warning. Lines, isolated touches and remote cuts do not count.

## OPN13 — opening crosses the finished floor or ceiling {#opn13}

`error`

```muro-bad
muro 2.0.0
grid X 0 6000
grid Y 0 5000
level L1 0 h:3000 slab:200
level R 4000 slab:200
space /out outside:1
space /L1/a room X1..X2 Y1..Y2
  floor X1,L1 X2,L1+300
boundary /L1/a /out edge:S t:200
  door w:900 h:2100
boundary /L1/a /out edge:N
boundary /L1/a /out edge:E
boundary /L1/a /out edge:W
```

The floor rises across the door. In muro 2.0.0, for rooms with explicit finish geometry the check intersects the sill and head footprints with each adjacent floor and ceiling cell. This includes the underside of a [roof lining](../muro/roof.md) where one is fitted. A floor above the sill or a ceiling below the head by more than the [length tolerance](../form/index.md) fails. The message identifies the opening, room, face and largest penetration in millimetres. Check the entire width. Provide a matching landing, set the opening bottom with `sill`, or revise the profile. The check only covers derived faces and frames. It does not check clearances for moving leaves.

## OPN14 — a bound opening overrides a written dimension {#opn14}

`warning`

```muro-warn
muro 2.1.0
grid X 0 6000
grid Y 0 4000
level L1 100 h:3000 slab:180
space /L1/a room X1..X2 Y1..Y2
space /out outside:1
detail Bay
  let width host.width
  plan point L 0,0
  plan point R width,0
  section point S 0,500
  section point H 0,2100
  bind opening width:R.x-L.x bottom:S.y top:H.y
  plan line Axis metal L R
  section line Edge metal S H
  part Glass glass
    section 0,500 8,500 8,2100 0,2100
  plan dim widthDim Glass.p1 Glass.p2 -60
asset W window w:1500 detail:Bay
boundary /L1/a /out
  window W name:N3 edge:S w:1600 h:1900
```

In muro 2.1.0 the placement supplies `host.width` before the type does.
The projection binds the width to 1600 mm. Its head at 2100 mm and sill
at 500 mm give a height of 1600 mm. Run `koyu check <file> --json`.
The warning messages, in order, are

```text
N3 resolves w to 1600 mm in Bay (type 1500, placement 1600)
N3 resolves h to 1600 mm in Bay (placement 1900)
```

For each of `w`, `h` and `sill`, koyu compares the final dimension
with **each written input**, including an overridden type value.
If either or both inputs differ, the placement receives one warning
for that dimension. Related locations identify the detail and the
type if it supplied that dimension. Changing only the type width to
1600 removes the width warning. Check the [input order](../muro/detail.md#opening-projections)
before removing a redundant request or revising the binding.
